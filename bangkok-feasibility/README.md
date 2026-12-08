# Bangkok Plot Feasibility

An interactive, browser-only feasibility study for a user-drawn plot in Bangkok's
Phra Khanong / BTS On Nut corridor. Draw a site, identify its provisional Y5 land-use
zone, choose the road frontage, and compare two simple massing options.

This is an illustrative planning tool for the General Machines / Silicon Bricks
assignment. It is not legal advice, a survey, or a building permit.

## Scope (locked)

- **Study area:** Phra Khanong (Watthana), BTS On Nut corridor (~1 km²)
- **Zone:** ย.5 (`Y5`) — provisional rules in `public/data/rules/y5.json`
- **Map:** MapLibre GL JS + [OpenFreeMap](https://openfreemap.org/) style (**no API key**)
- **Draw:** terra-draw polygon + front-edge pick
- **3D:** Three.js envelope and slab/tower massing on a MapLibre custom layer
- **Context:** cached Overpass building footprints, with OpenStreetMap attribution

## What it does

- Draws and edits a plot polygon and reports geodesic area in m².
- Looks up the plot centroid against the bundled land-use polygon.
- Applies deterministic per-edge setbacks, road reserve, FAR, height, open-space,
  and minimum-width checks.
- Renders the setback envelope plus slab and tower massing in 3D.
- Loads nearby building context from Overpass with an in-memory view cache.
- Shows the source clause or an explicit `MOCK` marker beside each rule value.

## Project layout

```text
src/
  components/   map, drawing toolbar, rules, envelope, design cards
  data/         bundled data loaders and cached Overpass client
  engine/       zone lookup, setbacks, feasibility, designs, checklists
  layers/       MapLibre custom layer backed by Three.js
public/data/
  study-area-bounds.json
  lup-zone.geojson
  rules/y5.json
```

## Run

```bash
npm install
npm run dev
```

## Scripts

| Command | Purpose |
|---------|---------|
| `npm run dev` | Local Vite server |
| `npm run build` | Typecheck + production build |
| `npm run preview` | Preview production build |

Parent repo notes: `../plan.md`, `../docs/zone-scope.md`.

## Production smoke test

Run the same checks used before shipping:

```bash
npm run lint
npm run build
npx --yes tsx scripts/check-engine.ts
npm run preview -- --host 127.0.0.1 --port 4174
```

Open `http://127.0.0.1:4174/` and verify:

1. The map loads with OpenFreeMap attribution.
2. The context status becomes “Context buildings © OpenStreetMap contributors”.
3. A polygon inside the green zone produces the envelope and both design cards.
4. The road-width control changes the front inset and massing.
5. The mock/provisional disclaimer remains visible.

## Deploy

This is a static Vite build. Deploy the `dist/` output with any static host, or connect
the repository to a Vite-compatible host. No runtime API key is required. The browser
still needs network access to OpenFreeMap and the selected Overpass endpoint.

Before sharing a URL, test it in a private/incognito window and confirm that the
OpenStreetMap/tiles attribution is visible.

### Render Static Site

The app is deployed from the repository root while the Vite project lives in
`bangkok-feasibility/`. Use:

- **Build command:** `cd bangkok-feasibility && npm ci && npm run build`
- **Publish directory:** `bangkok-feasibility/dist`
- **Branch:** `main`

No environment variables or API keys are required. The deployed browser still needs
network access to OpenFreeMap and the selected Overpass endpoint.

## Important limitations

- `public/data/rules/y5.json` keeps the remaining Y5 fields provisional until the
  applicable values and clauses are transcribed directly from MR 2556.
- `public/data/lup-zone.geojson` is a provisional single polygon and must be replaced
  with the real Bangkok LUP cut before treating results as authoritative.
- Results are illustrative feasibility calculations, not legal advice or a permit.
