# RouteSphere service and data flow

```mermaid
flowchart LR
  Browser[Next.js responsive workspace] -->|HTTP-only session cookie| API[Express REST API]
  API --> DB[(PostgreSQL / Prisma)]
  API -->|service key| Track[FastAPI tracking and routing]
  Track --> DB
  API --> Redis[(Redis / BullMQ)]
  Redis --> Worker[Notification worker]
  Worker --> Adapters[Sandbox notification adapter]
```

## Core journey: create and dispatch freight

1. A fleet administrator creates an organization and first account. Express hashes the password, creates both records in one transaction, records an audit event, then issues short-lived access and rotating refresh cookies.
2. An authorized dispatcher validates a shipment request with Zod. Express resolves addresses through the sandbox geocoder, creates the shipment and initial status event atomically, and returns an opaque tracking code.
3. Dispatch assignment checks the tenant boundary, shipment state, driver status, vehicle status, capacity, and idempotency key. The assignment, status transition, vehicle status and audit event are committed together.
4. A vehicle event is sent over a service-authenticated API to FastAPI. FastAPI validates coordinates and timestamps, inserts the immutable event with a tenant/event-key uniqueness constraint, then updates `LatestPosition` only if its timestamp is newer.
5. The public tracking page looks up the opaque shipment tracking code and shows shipment state history. Sensitive GPS history remains behind authorized API routes.

```mermaid
sequenceDiagram
  participant D as Dispatcher
  participant W as Next.js
  participant A as Express
  participant P as PostgreSQL
  D->>W: Submit shipment
  W->>A: POST /v1/shipments (session cookie)
  A->>A: Validate and geocode via sandbox adapter
  A->>P: Transaction: shipment + status + audit
  P-->>A: Commit
  A-->>W: Tracking code and shipment
  W-->>D: Show shipment in workspace
```

## AI request path

The API derives tenant and role from the signed user session; clients cannot choose either. FastAPI filters non-revoked knowledge by tenant and permitted roles, ranks deterministic text features, and returns source titles/references. Express includes only those authorized chunks in the prompt and persists a hash, model/provider label, prompt version, outcome, latency and correlation ID. The browser progressively renders the returned response and source labels. AI output does not invoke tools automatically. The separate agent workflow creates an approval record and only applies an allowed status change after an authorized dispatcher/admin accepts it.

## Incident exercise notes

Use unique `eventKey` values to replay duplicate GPS deliveries. Send an event with a later `recordedAt`, then an older event: both should remain in `GpsEvent`, while `LatestPosition.recordedAt` remains at the later time. Set `NOTIFY_FAIL=1` to exercise bounded notification retries and the failed-job recovery route. Set `AI_ENABLED=false` to verify core shipment screens work without the assistant. Route optimization reports capacity errors and delivery-window warnings rather than silently claiming an optimal road route.
