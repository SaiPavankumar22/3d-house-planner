# Bangkok Plot Feasibility

Live app: https://bangkok-plot-feasibility-y5.onrender.com/

An interactive browser tool for testing an illustrative building envelope on a
user-drawn plot in the Phra Khanong / BTS On Nut corridor of Bangkok.

## Features

- Plot drawing and editing with geodesic area in square metres.
- Provisional Y5 land-use lookup from the bundled GeoJSON polygon.
- Deterministic setback, road-reserve, FAR, height, open-space, and width checks.
- Three.js massing for the setback envelope, slab, and tower options.
- Cached Overpass building context with OpenStreetMap attribution.
- Shared pass/fail checklists for both design options.

## Scope and limitations

- Study area: Phra Khanong / BTS On Nut, Watthana, approximately 1 km².
- Zone: **ย.5 (Y5), medium-density residential**.
- FAR `4:1` and OSR `7.5%` are recorded from the indexed Bangkok land-use
  summary; remaining Y5 legal fields are explicitly marked `MOCK`/provisional.
- The bundled LUP polygon is provisional because the `data.go.th` endpoint was
  inaccessible from the build environment.
- Results are illustrative feasibility calculations, not legal advice, a survey,
  or a building permit.

## Run locally

```bash
cd bangkok-feasibility
npm ci
npm run dev
```

Open the local URL shown by Vite. For a production smoke test:

```bash
npm run lint
npm run build
npx --yes tsx scripts/check-engine.ts
npm run preview -- --host 127.0.0.1 --port 4174
```

## Render deployment

The Render static site is configured from the repository root:

- Build command: `cd bangkok-feasibility && npm ci && npm run build`
- Publish directory: `bangkok-feasibility/dist`
- Branch: `main`
- Runtime environment variables: none

The browser needs network access to OpenFreeMap and the selected Overpass endpoint.

## Repository guide

- `bangkok-feasibility/` — Vite React TypeScript application
- `docs/zone-scope.md` — study-area and zone decision record
- `docs/ship-checklist.md` — release checks and remaining data tasks
- `plan.md` — phased implementation plan and decision log
