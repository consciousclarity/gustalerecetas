# Admin E2E test (`pnpm test:admin-e2e`)

`scripts/test-admin-e2e.mjs` runs an offline, deterministic end-to-end Playwright test of the Gustale admin UI against a local built `apps/web/dist/` and an in-memory pretend server bound strictly to `127.0.0.1`.

## What it tests

1. **Loopback safety guard self-test** — triggers `fetch("https://example.invalid/canary-must-be-blocked")` inside a guarded browser page and asserts that the request is aborted and recorded.
2. **`/admin/`** — dashboard stats and recent dishes render with zero uncaught page errors.
3. **`/admin/dishes/`** — dish list renders from the pretend `/api/admin/dishes` endpoint.
4. **`/admin/translations/`** — translation review queue and summary render.
5. **`/admin/dishes/bouillabaisse/`** — full 7-step illustration workflow:
   1. Upload a finished plate (minimal in-memory PNG)
   2. Approve the uploaded plate
   3. Auto-place markers via pretend vision endpoint
   4. Move Marker 1 on the plate stage
   5. Edit Marker 1's label text
   6. Save the markers and assert the `PUT .../annotations` payload carries both the moved coordinates and edited text
   7. Upload a second plate and reject it

## Safety guarantees

- **No network access outside `127.0.0.1`**: `installLoopbackGuard` aborts any request whose hostname is not `127.0.0.1` (allowing only `data:` and `blob:` browser-local URLs) and fails the run if any external request is attempted.
- **No real credentials, keys, or tokens**: sign-in is mocked in memory by `GET /api/auth/get-session` on `127.0.0.1`.
- **No writes to live**: neither the live API, live Postgres, nor live MinIO is ever contacted.

## Running locally

First build `apps/web/dist/` (e.g., `pnpm --filter @gustale/web run build:geo` against `mock-api.mjs`), then run:

```bash
pnpm test:admin-e2e
```

To point at a different build output directory:

```bash
pnpm test:admin-e2e -- --dist /path/to/dist
```
