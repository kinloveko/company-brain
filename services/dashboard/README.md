# Company Brain — Dashboard

React + Vite + TypeScript + Recharts. A read-only window into the knowledge graph,
served entirely from the `brain-ai` API. **No secrets in the frontend** — only the
public base URL.

## Panels

1. **Ask the brain** (centerpiece) — question → `POST /ask`; shows the grounded
   answer and cited sources (label + node id), with a clear multi-second loading state.
2. **Nodes by type & source** — two bar charts (`GET /stats`).
3. **Recent activity** — latest nodes across sources, newest first (`GET /recent`).
4. **Stale items** — nodes not updated in 14 days (`GET /stats`).

`/stats` is fetched once and shared between panels 2 and 4 (no duplicate request).

## Run

```sh
cd services/dashboard
npm install
npm run dev        # http://localhost:5173
```

`brain-ai` must be running (default `http://localhost:8000`) and must allow the
dashboard origin via its `CORS_ALLOW_ORIGINS` env var (it includes
`http://localhost:5173` by default).

### Pointing at a different brain-ai

The API base URL is a build-time env var (`VITE_` prefix = exposed to the browser;
it is not a secret):

```sh
VITE_BRAIN_AI_URL=http://localhost:8001 npm run dev
# or for a deployed backend:
VITE_BRAIN_AI_URL=https://brain-ai.example.com npm run build
```

## Scripts

| Script | What |
|---|---|
| `npm run dev` | Vite dev server |
| `npm run build` | Type-check + production bundle to `dist/` |
| `npm run preview` | Serve the production build |
| `npm run lint` | ESLint |
| `npm run typecheck` | `tsc --noEmit` |
| `npm test` | vitest (api client) |

## Notes

- All SQL lives in `brain-ai` / `queries/`; the frontend only calls HTTP endpoints.
- Loading, error, and empty states are handled in every panel. If `brain-ai` is
  down, panels show a "Cannot reach brain-ai" message rather than a blank screen.
