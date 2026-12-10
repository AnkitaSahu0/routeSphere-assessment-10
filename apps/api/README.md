# RouteSphere API

Express 4 REST API and Prisma persistence. The API owns identity, tenant membership, shipment lifecycle, vehicle/driver/warehouse records, assignments, maintenance, proof metadata, notification records, audit events, AI request metadata, and agent approvals.

Run locally with the root `.env`, PostgreSQL and Redis available: `npm run db:generate`, `npm run db:setup`, `npm run dev:api`. Swagger UI is available at `/docs`; OpenAPI JSON is `/openapi.json`.

## Session and access rules

- `POST /v1/auth/register` creates a workspace and its first fleet administrator. No shared/demo account or password exists.
- Passwords are bcrypt hashes. Access and refresh tokens are signed separately; browser cookies are HTTP-only, same-site strict, and refresh tokens rotate/revoke. Login and registration share a bounded rate limit.
- API clients may use the short-lived access token returned by login in the `Authorization: Bearer` header.
- Shipment and vehicle reads are tenant-scoped. Customer shipment lists are filtered by account. Drivers may transition only assigned shipments. Dispatch is restricted to fleet administrators and dispatchers, validates driver/vehicle/workspace/capacity/state, uses a tenant-scoped idempotency key, locks the driver row and conditionally claims an available vehicle.
- Status transitions and corresponding history/audit entries are transactional. External notifications are queued after the domain transaction and retried with BullMQ; provider failure does not roll back the shipment state.
- Errors use safe messages and a request ID. The app exposes liveness/readiness and basic aggregate metrics. Do not expose operational endpoints publicly without an access policy.

## Important routes

See [the Postman collection](../../docs/RouteSphere.postman_collection.json) and the generated OpenAPI. `GET /v1/analytics/overview` is tenant-scoped. `POST /v1/webhooks/tracking` requires `TRACKING_WEBHOOK_SECRET`, `x-webhook-timestamp`, and an HMAC-SHA256 signature over the timestamp, a dot, and compact JSON body. Duplicate events are handled by the tracking event key.

## Persistence and migration status

Prisma models include tenants/users/tokens, shipment states/history, stops/routes/assignments, immutable GPS events plus latest projection, proof metadata, maintenance, notifications/failed jobs, audit events, role-scoped knowledge chunks, AI requests, and agent approvals. `npm run db:setup` uses `prisma db push` for local first setup. This checkout does not yet include a reviewed baseline migration directory; create and review migrations before deployment. `db:migrate` is for a repository with checked-in Prisma migrations.
