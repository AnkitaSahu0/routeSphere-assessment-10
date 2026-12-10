# RouteSphere

RouteSphere is a responsive logistics workspace for shipment operations. It is structured as a Next.js web app, an Express API backed by PostgreSQL/Prisma, and a FastAPI tracking and route-planning service. Redis and a BullMQ notification worker handle retryable delivery jobs.

The first workspace is created by its owner from the sign-up form. There are no seeded users, passwords, sample shipments or pre-populated dashboards. Use synthetic operating data when evaluating the system.

## Local setup

Prerequisites: Node.js 22, npm, Python 3.12, Docker Desktop with Compose.

1. Copy `.env.example` to `.env`. Set unique random `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, and `TRACKING_SHARED_SECRET` values of at least 32 characters. The values in `.env.example` are local placeholders only.
2. Start dependencies: `docker compose up -d postgres redis`.
3. Install JavaScript and Python dependencies: `npm install` and `python -m pip install -r apps/tracking/requirements.txt`.
4. Generate Prisma client: `npm run db:generate`.
5. For a fresh local database, apply the current schema: `npm run db:setup`.
6. Start the services in separate terminals: `npm run dev:api`, `npm run tracking:dev`, and `npm run dev:web`. Or use `npm run dev` to start all three.
7. Open [http://localhost:3000](http://localhost:3000), choose **Sign in**, then **Create a workspace**. Set your own password (12 or more characters). You become that workspace's fleet administrator.

To start the full container stack, first complete steps 1–4, then run `docker compose up --build`. The web app is at port 3000, Express at 4000, FastAPI at 8000. Do not expose the development database port, default Compose passwords, or development secrets to the internet.

For local development without Docker or a PostgreSQL server, the API also supports PGlite, an embedded PostgreSQL-compatible store. In `apps/api/.env`, set `DATABASE_ADAPTER=pglite` and `DATABASE_DIR=./.pglite`, then run `npm run db:local:setup -w api`. This local mode does not provide Redis-backed notification jobs; use the Compose setup for those.

## Vercel web preview

The web app is deployed at [routesphere-assessment-10.vercel.app](https://routesphere-assessment-10.vercel.app), with automatic deployments from `main`. The Vercel project root is `apps/web`. This deployment currently serves the frontend only: set `NEXT_PUBLIC_API_URL` to a publicly hosted RouteSphere API (and configure that API's CORS origin and secure cookie settings) before enabling hosted sign-in, tracking, and assistant requests. Until then, those screens explain that the backend is not connected, and sign-in does not send credentials to a visitor's localhost.

## Available screens and flows

- Public home page and customer tracking page.
- First-workspace registration and sign-in, HTTP-only access/refresh cookies, refresh rotation, logout revocation, bcrypt password hashing, sign-in throttling, and role gates.
- Responsive dispatcher overview and shipment list, create shipment form, legal shipment-state transitions, public tracking lookup, current shipment event timeline, and ETA API.
- Tenant-scoped vehicle, driver, and warehouse read views/APIs; fleet vehicle and warehouse creation APIs; assignment checks capacity/availability and is idempotent by tenant key.
- Driver task API, warehouse board API, proof-of-delivery API, maintenance APIs, GPS ingestion, route optimizer, and fleet report API.
- Grounded assistant panel with session conversation history, progressive response display, cancel, safe fallback, source labels, and local helpfulness feedback. It does not block core workflows.
- Bounded shipment recovery agent proposal and dispatcher approval. Writes are not executed before approval.
- Notification worker retries and records failed jobs. Fleet administrators can inspect and retry supported notification failures.

## Service ownership

| Service | Owns | Notes |
| --- | --- | --- |
| Next.js | Responsive user interface | Does not enforce authorization rules. |
| Express | Users, tenant, shipment lifecycle, fleet, assignments, warehouses, notifications, AI request audit, approvals | PostgreSQL is the system of record. |
| FastAPI | GPS event ingestion/projection, ETA estimate, route sequencing, role/tenant-filtered knowledge retrieval | Writes GPS and knowledge tables in PostgreSQL; never owns shipment or vehicle master records. |
| Redis/BullMQ | Retryable notification delivery work | Failed jobs are recorded in PostgreSQL and may be retried by a fleet admin. |

Shipment state changes, audit events, and assignment side effects use database transactions. `GpsEvent` preserves duplicate-safe event history. `LatestPosition` updates only when an event is newer than the current projection; an older event remains in history but cannot move the live pin backwards. Assignment idempotency is scoped by tenant and caller key.

## API and configuration

- OpenAPI JSON: `GET http://localhost:4000/openapi.json`; Swagger UI is served at `/docs` when enabled by Express configuration.
- Responses use `{ ok, data, meta }`; failures use `{ ok: false, error: { code, message }, meta: { requestId, apiVersion } }`.
- Browser auth uses strict same-site HTTP-only cookies. Sign-in responses also return a short-lived access token for API clients; use Bearer auth in Postman, and keep that token private. The service-to-service FastAPI key is separate from user JWTs. Tracking webhooks require an HMAC-SHA256 signature over `timestamp + "." + compact JSON body` plus a timestamp within five minutes.
- AI provider settings are server-side. `AI_PROVIDER=mock` provides a deterministic fallback; `AI_ENABLED=false` or `FEATURE_FLAG_AI=false` turns off the assistant without affecting other desks.
- The location dictionary and label/notification adapters are sandbox integrations. Their estimates and responses are not production geocoding, carrier telemetry, map tiles, email, or SMS. Route ordering uses a nearest-neighbor heuristic and straight-line distance; it is not a road-network optimizer.
- Knowledge retrieval uses deterministic hashed bag-of-words feature vectors and tenant/role filters, not a hosted embedding model or pgvector. It is a documented local alternative for evaluation, and should be upgraded before production.

## Tests and quality checks

- `npm test -w api` — shipment transition unit tests.
- `python -m pip install -r apps/tracking/requirements.txt` then `python -m pytest apps/tracking/tests -q` — routing, capacity, input validation, and service-auth checks.
- `npm run build -w api` and `npm run build -w web` — production builds.
- `.github/workflows/ci.yml` runs these deterministic checks on push and pull request. Database-backed security and end-to-end suites still need a disposable PostgreSQL/Redis service and are not represented as passing here.

## Current delivery limits

This repository was a partial scaffold. This pass supplies a working foundation and UI for the main dispatcher journey, but it is not an honest claim of complete 15-assessment or production readiness. In particular, the current UI does not yet include full CRUD/task workflows for every role, real map rendering, warehouse stop scans, signed/photo proof capture, team invitations/password recovery, live webhooks, deployed hosting/domain/HTTPS/backups, and a fully generated database migration history. `db:setup` uses Prisma `db push` for a clean local evaluation database. The sandbox adapters are deliberately identified above; do not represent them as production provider integrations.

Before deployment, create reviewed Prisma migrations, configure a production secret manager and TLS/reverse proxy, remove the development Compose credentials, add database-backed integration/E2E/security tests, and complete the assessment-specific evidence package.
