# RouteSphere tracking and routing service

FastAPI service that owns GPS event ingestion/projection, ETA estimates, fleet telemetry aggregation, route sequencing, and role-filtered knowledge retrieval. The Express API calls private routes using `x-service-key`; user tokens are not accepted as service credentials.

## Run and test

From the repository root, install `apps/tracking/requirements.txt`, then run `npm run tracking:dev`. Run `python -m pytest apps/tracking/tests -q` for the deterministic unit/contract checks. `GET /health` is liveness; `/ready` checks PostgreSQL.

## GPS behavior

Each event has a tenant event key, vehicle, optional shipment, coordinate bounds, speed, heading and recorded time. The service verifies that the referenced vehicle and shipment belong to the given tenant. A duplicate `(tenantId,eventKey)` is acknowledged without another insert. Events remain in `GpsEvent`; `LatestPosition` changes only for a more recent timestamp. This preserves history and prevents delayed device updates from moving the current position backwards. A stale event is not discarded from history.

## Route estimate limits

The nearest-neighbor heuristic checks total payload, orders valid stops, estimates each leg with haversine distance, and reports delivery-window warnings. The reported distance is straight-line and the duration uses configured average speed plus stop service time. It does not include roads, traffic, driver hours, elevation, vehicle dimensions, or live map data; the output is an estimate, not an optimal route.

## Retrieval limits

Knowledge sources are chunked and tagged with source reference, tenant, permitted roles, revocation state, and a feature version. Retrieval filters tenant and role before deterministic hash bag-of-words ranking. It excludes revoked sources. This local feature is a transparent alternative for offline tests; it is not an embedding model or pgvector index and should not be marketed as semantic search.
