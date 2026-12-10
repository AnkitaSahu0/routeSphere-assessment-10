from __future__ import annotations
import hashlib
import hmac
import math
import os
from datetime import datetime, timezone
from typing import Literal
from fastapi import Depends, FastAPI, Header, HTTPException, Query
from pydantic import BaseModel, Field, field_validator, model_validator

app = FastAPI(title="RouteSphere Tracking & Routing", version="1.0.0")

class Stop(BaseModel):
    id: str = Field(min_length=1, max_length=80)
    lat: float = Field(ge=-90, le=90)
    lng: float = Field(ge=-180, le=180)
    weight_kg: float = Field(default=0, ge=0)
    service_min: float = Field(default=10, ge=0, le=600)
    window_start: datetime | None = None
    window_end: datetime | None = None

    @field_validator("window_start", "window_end")
    @classmethod
    def normalize_window(cls, value: datetime | None) -> datetime | None:
        if value is None: return None
        if value.tzinfo is None: return value.replace(tzinfo=timezone.utc)
        return value.astimezone(timezone.utc)

    @model_validator(mode="after")
    def ordered_window(self):
        if self.window_start and self.window_end and self.window_end <= self.window_start:
            raise ValueError("window_end must be after window_start")
        return self

class OptimizeRequest(BaseModel):
    origin_lat: float = Field(ge=-90, le=90)
    origin_lng: float = Field(ge=-180, le=180)
    stops: list[Stop] = Field(min_length=1, max_length=200)
    capacity_kg: float = Field(gt=0)
    average_speed_kph: float = Field(default=48, gt=1, le=140)

    @field_validator("stops")
    @classmethod
    def unique_stop_ids(cls, value: list[Stop]) -> list[Stop]:
        ids=[stop.id for stop in value]
        if len(ids)!=len(set(ids)): raise ValueError("Stop ids must be unique in a route.")
        return value

class GpsEvent(BaseModel):
    tenantId: str
    vehicleId: str
    shipmentId: str | None = None
    lat: float = Field(ge=-90, le=90)
    lng: float = Field(ge=-180, le=180)
    speedKph: float = Field(ge=0, le=250)
    heading: float = Field(ge=0, lt=360)
    recordedAt: datetime
    eventKey: str = Field(min_length=8, max_length=160)

    @field_validator("recordedAt")
    @classmethod
    def utc_recorded_at(cls, value: datetime) -> datetime:
        if value.tzinfo is None:
            return value.replace(tzinfo=timezone.utc)
        return value.astimezone(timezone.utc)

def distance_km(a_lat: float, a_lng: float, b_lat: float, b_lng: float) -> float:
    """Haversine great-circle distance. Road distance is typically longer."""
    radius = 6371.0
    p1, p2 = math.radians(a_lat), math.radians(b_lat)
    dp, dl = math.radians(b_lat-a_lat), math.radians(b_lng-a_lng)
    x = math.sin(dp/2)**2 + math.cos(p1)*math.cos(p2)*math.sin(dl/2)**2
    return radius * (2 * math.atan2(math.sqrt(x), math.sqrt(1-x)))

def optimize_route(request: OptimizeRequest) -> dict:
    total_load = sum(s.weight_kg for s in request.stops)
    if total_load > request.capacity_kg:
        raise ValueError(f"Route payload ({total_load:g} kg) exceeds vehicle capacity ({request.capacity_kg:g} kg).")
    # Deterministic nearest-neighbor route heuristic. Delivery windows are checked against a simple clock estimate.
    remaining = list(request.stops)
    ordered: list[dict] = []
    lat, lng = request.origin_lat, request.origin_lng
    elapsed_min, distance = 0.0, 0.0
    warnings: list[str] = []
    while remaining:
        nxt = min(remaining, key=lambda s: distance_km(lat, lng, s.lat, s.lng))
        leg = distance_km(lat, lng, nxt.lat, nxt.lng)
        arrival_min = elapsed_min + leg / request.average_speed_kph * 60
        if nxt.window_start:
            start_min = max(0, (nxt.window_start - datetime.now(timezone.utc)).total_seconds() / 60)
            arrival_min = max(arrival_min, start_min)
        eta = datetime.now(timezone.utc).timestamp() + arrival_min * 60
        arrival = datetime.fromtimestamp(eta, timezone.utc)
        if nxt.window_end and arrival > nxt.window_end:
            warnings.append(f"Stop {nxt.id} is projected after its delivery window.")
        ordered.append({"id":nxt.id,"sequence":len(ordered)+1,"leg_km":round(leg,2),"arrival_estimate":arrival.isoformat()})
        elapsed_min = arrival_min + nxt.service_min
        distance += leg
        lat,lng=nxt.lat,nxt.lng
        remaining.remove(nxt)
    return {"stops":ordered,"distance_km":round(distance,2),"duration_min":round(elapsed_min,1),"total_weight_kg":round(total_load,2),"algorithm":"nearest-neighbor-haversine-v1","estimate":"straight-line distance at configured average speed; excludes traffic and road network constraints","warnings":warnings}

async def database():
    import asyncpg
    url=os.environ.get("DATABASE_URL")
    if not url:
        raise HTTPException(503,"Tracking database is not configured.")
    conn=await asyncpg.connect(url)
    try: yield conn
    finally: await conn.close()

async def service_auth(x_service_key: str | None = Header(default=None)):
    expected=os.environ.get("TRACKING_SHARED_SECRET", "change-me-service-secret")
    if not x_service_key or not hmac.compare_digest(hashlib.sha256(x_service_key.encode()).digest(),hashlib.sha256(expected.encode()).digest()):
        raise HTTPException(401,"Service authentication required.")

@app.get("/health")
async def health(): return {"status":"ok"}

@app.get("/ready")
async def ready(conn=Depends(database)):
    await conn.fetchval("SELECT 1")
    return {"status":"ready","dependencies":{"postgres":"ok"}}

@app.post("/v1/routes/optimize", dependencies=[Depends(service_auth)])
async def route_optimize(body: OptimizeRequest):
    try: return optimize_route(body)
    except ValueError as exc: raise HTTPException(422,str(exc)) from exc

@app.post("/v1/gps/events", dependencies=[Depends(service_auth)])
async def ingest_gps(body: GpsEvent, conn=Depends(database)):
    vehicle=await conn.fetchrow('SELECT "id" FROM "Vehicle" WHERE "id"=$1 AND "tenantId"=$2',body.vehicleId,body.tenantId)
    if not vehicle: raise HTTPException(404,"Vehicle not found in this workspace.")
    if body.shipmentId:
        shipment=await conn.fetchrow('SELECT "id" FROM "Shipment" WHERE "id"=$1 AND "tenantId"=$2',body.shipmentId,body.tenantId)
        if not shipment: raise HTTPException(404,"Shipment not found in this workspace.")
    async with conn.transaction():
        event=await conn.fetchrow('''INSERT INTO "GpsEvent" ("id","tenantId","vehicleId","shipmentId","lat","lng","speedKph","heading","recordedAt","eventKey")
        VALUES (gen_random_uuid()::text,$1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT ("tenantId","eventKey") DO NOTHING RETURNING "id"''',body.tenantId,body.vehicleId,body.shipmentId,body.lat,body.lng,body.speedKph,body.heading,body.recordedAt,body.eventKey)
        if not event: return {"accepted":False,"duplicate":True,"latestUpdated":False}
        updated=await conn.fetchrow('''INSERT INTO "LatestPosition" ("id","tenantId","vehicleId","lat","lng","speedKph","heading","recordedAt","eventId","updatedAt")
        VALUES (gen_random_uuid()::text,$1,$2,$3,$4,$5,$6,$7,$8,NOW())
        ON CONFLICT ("vehicleId") DO UPDATE SET "lat"=EXCLUDED."lat","lng"=EXCLUDED."lng","speedKph"=EXCLUDED."speedKph","heading"=EXCLUDED."heading","recordedAt"=EXCLUDED."recordedAt","eventId"=EXCLUDED."eventId","updatedAt"=NOW()
        WHERE "LatestPosition"."tenantId"=EXCLUDED."tenantId" AND "LatestPosition"."recordedAt" < EXCLUDED."recordedAt" RETURNING "vehicleId"''',body.tenantId,body.vehicleId,body.lat,body.lng,body.speedKph,body.heading,body.recordedAt.replace(tzinfo=None),event["id"])
    return {"accepted":True,"duplicate":False,"latestUpdated":bool(updated),"eventId":event["id"]}

@app.get("/v1/positions/{vehicle_id}", dependencies=[Depends(service_auth)])
async def latest_position(vehicle_id: str, tenant_id: str = Query(...), conn=Depends(database)):
    row=await conn.fetchrow('SELECT "lat","lng","speedKph","heading","recordedAt" FROM "LatestPosition" WHERE "vehicleId"=$1 AND "tenantId"=$2',vehicle_id,tenant_id)
    if not row: raise HTTPException(404,"No position is available.")
    return dict(row)

@app.get("/v1/eta/{shipment_id}", dependencies=[Depends(service_auth)])
async def shipment_eta(shipment_id: str, tenant_id: str = Query(...), conn=Depends(database)):
    row=await conn.fetchrow('''SELECT s."id",s."trackingCode",s."status",s."destLat",s."destLng",p."lat",p."lng",p."speedKph",p."recordedAt"
    FROM "Shipment" s LEFT JOIN "Assignment" a ON a."shipmentId"=s."id" LEFT JOIN "LatestPosition" p ON p."vehicleId"=a."vehicleId"
    WHERE s."id"=$1 AND s."tenantId"=$2 ORDER BY p."recordedAt" DESC LIMIT 1''',shipment_id,tenant_id)
    if not row: raise HTTPException(404,"Shipment not found.")
    if row["lat"] is None or row["speedKph"] is None or row["speedKph"] < 5:
        return {"shipmentId":shipment_id,"eta":None,"confidence":"unavailable","reason":"No recent, usable vehicle position."}
    km=distance_km(row["lat"],row["lng"],row["destLat"],row["destLng"])*1.25
    eta=datetime.now(timezone.utc).timestamp()+km/row["speedKph"]*3600
    return {"shipmentId":shipment_id,"eta":datetime.fromtimestamp(eta,timezone.utc).isoformat(),"distanceRemainingKm":round(km,1),"confidence":"indicative","reason":"Estimated from straight-line distance with a 25% road-distance factor; excludes traffic."}

@app.get("/v1/fleet/report", dependencies=[Depends(service_auth)])
async def fleet_report(tenant_id: str = Query(...), conn=Depends(database)):
    rows=await conn.fetch('''SELECT v."status",COUNT(*)::int AS count FROM "Vehicle" v WHERE v."tenantId"=$1 GROUP BY v."status"''',tenant_id)
    positions=await conn.fetchval('SELECT COUNT(*)::int FROM "LatestPosition" WHERE "tenantId"=$1 AND "recordedAt">NOW()-INTERVAL \'10 minutes\'',tenant_id)
    return {"vehiclesByStatus":{r["status"]:r["count"] for r in rows},"recentlyReporting":positions}

@app.post("/v1/ai/ingest", dependencies=[Depends(service_auth)])
async def ingest_knowledge(payload: dict, conn=Depends(database)):
    roles=payload.get("accessRoles",[])
    if not isinstance(roles,list) or not roles or any(r not in ["FLEET_ADMIN","DISPATCHER","DRIVER","WAREHOUSE","CUSTOMER"] for r in roles): raise HTTPException(422,"A valid access role list is required.")
    content=str(payload.get("content", ""))[:100000]
    if not content.strip(): raise HTTPException(422,"Document content cannot be empty.")
    title=str(payload.get("title","Untitled source"))[:180]
    source=str(payload.get("sourceRef","manual"))[:500]
    tenant=str(payload.get("tenantId",""))
    digest=hashlib.sha256(content.encode()).hexdigest()
    existing=await conn.fetchrow('SELECT "id" FROM "KnowledgeDocument" WHERE "tenantId"=$1 AND "sourceRef"=$2 AND "revoked"=FALSE ORDER BY "createdAt" DESC LIMIT 1',tenant,source)
    if existing:
        await conn.execute('UPDATE "KnowledgeDocument" SET "revoked"=TRUE WHERE "id"=$1',existing["id"])
    doc_id=await conn.fetchval('''INSERT INTO "KnowledgeDocument"("id","tenantId","title","sourceRef","accessRoles","content","embeddingVer","revoked","createdAt") VALUES(gen_random_uuid()::text,$1,$2,$3,$4,$5,$6,FALSE,NOW()) RETURNING "id"''',tenant,title,source,roles,content,"hash-bow-v1:"+digest[:12])
    chunks=[content[i:i+850] for i in range(0,len(content),700)]
    async with conn.transaction():
        for idx,chunk in enumerate(chunks):
            vec=feature_vector(chunk)
            await conn.execute('INSERT INTO "KnowledgeChunk"("id","documentId","ordinal","text","embedding") VALUES(gen_random_uuid()::text,$1,$2,$3,$4::jsonb)',doc_id,idx,chunk,__import__("json").dumps(vec))
    return {"documentId":doc_id,"chunks":len(chunks),"featureVersion":"hash-bow-v1","contentHash":digest}

def feature_vector(text: str) -> dict[str,int]:
    words=[w.strip(".,;:!?()[]{}\"'`).").lower() for w in text.split()]
    return {w:words.count(w) for w in set(words) if len(w)>2}

@app.post("/v1/ai/retrieve", dependencies=[Depends(service_auth)])
async def retrieve(payload: dict, conn=Depends(database)):
    tenant=str(payload.get("tenantId","")); query=str(payload.get("query",""))[:2000]; top_k=min(8,max(1,int(payload.get("topK",4))))
    roles=payload.get("roles",[])
    if not tenant or not query.strip(): raise HTTPException(422,"Tenant and query are required.")
    docs=await conn.fetch('''SELECT c."text",d."title",d."sourceRef",c."embedding" FROM "KnowledgeChunk" c JOIN "KnowledgeDocument" d ON d."id"=c."documentId"
    WHERE d."tenantId"=$1 AND d."revoked"=FALSE AND d."accessRoles" && $2::"Role"[] ORDER BY c."ordinal" ASC LIMIT 500''',tenant,roles)
    q=feature_vector(query)
    ranked=[]
    import json
    for row in docs:
        vector=row["embedding"] if isinstance(row["embedding"],dict) else json.loads(row["embedding"])
        score=sum(count*vector.get(word,0) for word,count in q.items())
        if score: ranked.append((score,row))
    ranked.sort(key=lambda x:x[0],reverse=True)
    return {"chunks":[{"text":r["text"],"title":r["title"],"sourceRef":r["sourceRef"],"score":s} for s,r in ranked[:top_k]],"featureVersion":"hash-bow-v1"}

@app.post("/v1/ai/ask", dependencies=[Depends(service_auth)])
async def ai_ask(payload: dict):
    raise HTTPException(410,"AI generation is owned by the Node API. Use /v1/ai/chat.")

