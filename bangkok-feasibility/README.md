# Bangkok plot feasibility

Vite + React + TypeScript app for the General Machines / Silicon Bricks assignment.

## Scope (locked)

- **Study area:** Phra Khanong (Watthana), BTS On Nut corridor (~1 km²)
- **Zone:** ย.5 (`Y5`) — provisional rules in `public/data/rules/y5.json`
- **Map:** MapLibre GL JS + [OpenFreeMap](https://openfreemap.org/) style (**no API key**)
- **Draw:** terra-draw polygon + front-edge pick
- **3D:** Three.js envelope and slab/tower massing on a MapLibre custom layer
- **Context:** cached Overpass building footprints, with OpenStreetMap attribution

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

## Important limitations

- `public/data/rules/y5.json` keeps the remaining Y5 fields provisional until the
  applicable values and clauses are transcribed directly from MR 2556.
- `public/data/lup-zone.geojson` is a provisional single polygon and must be replaced
  with the real Bangkok LUP cut before treating results as authoritative.
- Results are illustrative feasibility calculations, not legal advice or a permit.
