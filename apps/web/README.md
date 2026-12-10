# RouteSphere web

Next.js App Router frontend for the RouteSphere logistics workspace.

## Run

From the repository root, set up `.env`, install dependencies, and start the API and tracking services as described in [the root README](../../README.md). Run `npm run dev:web` and open `http://localhost:3000`.

## Screens

- `/` — public product home.
- `/sign-in` — existing user login or first workspace creation. The creator becomes the first fleet admin; the organization starts with an empty database.
- `/workspace` — responsive operations overview, shipment list/create, fleet/driver/warehouse record views, tracking lookup, and the progressive assistant.
- `/track/[code]` — public tracking view for an opaque tracking code; exposes status history and destination labels, not GPS history.

The visual system pairs deep teal and warm copper with quiet operational neutrals. The desktop view keeps navigation and records visible; tablet and phone layouts collapse navigation, stack panels, and use full-width forms. CSS breakpoints are at 900px and 680px. Tailwind is configured for standard utilities, while the RouteSphere visual components use named CSS classes so product styling remains consistent. TanStack Query handles workspace shipment and summary reads. Zod validation on the server remains authoritative.

Session cookies are HTTP-only; client components do not store JWTs in localStorage. The assistant conversation is scoped to the current browser tab via session storage. It progressively displays API responses, supports cancellation, has an unavailable state, shows source labels, and records feedback locally. Assistant output is advisory. Shipment create and tracking remain usable without the model.

## Known frontend gaps

There is no live map rendering, driver mobile task interaction, proof photo/signature capture, team invitation UI, or browser end-to-end result yet. Fleet and warehouse records can be read from their APIs; vehicle and warehouse creation are currently API-only. The screen should not be described as a complete five-role production frontend until these flows and E2E evidence are added.
