# Bug fix plan

Source: code review of `bangkok-feasibility` after commit `d8b1b46`.
Rule: do not add or change any legal value. Anything not supplied stays "not transcribed" and never PASS.

Verification gate after every phase: `npm run lint`, `npm run build`, `npm test` (Vitest, replaces the old `scripts/check-engine.ts`), `npm run e2e` (Playwright smoke), then a browser check with `window.__drawPlot` (dev only).

## Status

- Phase 1 (B1 to B5): done and pushed in `26258e6`.
- Phase 2 (B6 to B14): done and pushed in `eb59d47`.
- Phase 3 (L1 to L6): done, see the notes below the Phase 3 table.

## Phase 1: wrong information on screen (do first)

| ID | Bug | Fix | Files | Done when |
|---|---|---|---|---|
| B1 | Tabs and "failing rules" count reported / not-transcribed / not-applicable rows as fails ("Slab 9 fails"). | Count and list only rows with `status === 'fail'`. Show a separate count for "not verified". | `DesignCards.tsx` | A plot with no real failures shows "0 fails" and a "N not verified" note. |
| B2 | Condo shows "This building type is not listed for the zone". | Replace with "Use permitted with conditions, conditions not transcribed". Remove the `buildingNotListed` error for condo. | `EnvelopePanel.tsx`, `i18n.ts`, `runFeasibility.ts` | No false "not listed" message for any of condo, house, shop. |
| B3 | Over-cap FAIL never appears because `heightMaxM` is `null`. | Pass `result.heightLimitM` to the toolbar for the slider cap and the FAIL text. | `App.tsx`, `DrawToolbar.tsx` | Slider above the limit shows FAIL with both numbers. |
| B4 | Boundary warning is always shown. | Show it only when the plot is within a set distance of a ย.6-30 boundary or overlaps another zone (see B5). Keep the text from the supplied rules. | `RulesPanel.tsx`, `zoneLookup.ts` | Warning hidden for a plot far from the boundary, shown near it. |
| B5 | Zone is decided from the centroid only. | Compute overlap share per zone polygon and distance to the nearest boundary. Warn when more than one zone overlaps. Do not auto-pick a zone silently. | `zoneLookup.ts`, `types/zone.ts`, `RulesPanel.tsx` | A plot straddling two zones shows a split-plot warning. |

## Phase 2: wrong behaviour

| ID | Bug | Fix | Files | Done when |
|---|---|---|---|---|
| B6 | OSM exclusion uses the setback footprint, not the drawn plot. | Use `plotRef` / the plot polygon in the `[footprint]` effect. Update when the plot changes, not when the footprint changes. | `MapView.tsx` | Buildings anywhere inside the plot, including the setback band, are hidden. |
| B7 | Half-drawn polygon runs the feasibility check. | Only pass the plot on when drawing has finished and the polygon has at least 3 distinct vertices. Keep a "drawing…" state. | `MapView.tsx` | No "0 m²" or "setbacks consume" flash while drawing. |
| B8 | OSM loading can hang, skips relations and building parts, stops silently at 500. | Add `AbortController` timeout per mirror, retry with backoff, include relations and `building:part`, show "N of M loaded" when capped. | `osmCache.ts`, `App.tsx` | Context loads or fails within a bounded time with a clear message and a retry button. |
| B9 | Front-edge index goes stale when the plot is edited. | Store the front edge by its two coordinates, re-match to the nearest edge after each edit. Clear it if it no longer matches. | `MapView.tsx`, `plotMetrics.ts`, `App.tsx` | Dragging or adding a vertex keeps the highlighted road edge correct. |
| B10 | Edge 0 is silently treated as the road. | Require a picked edge, or show "road edge not chosen" and mark front-dependent rows as not verified. | `App.tsx`, `runFeasibility.ts`, `RulesPanel.tsx` | No front-dependent result appears before an edge is chosen. |
| B11 | Height limit is a flat cap, not a sloped plane. | Compute the limit per point as 2 × distance to the opposite road boundary, clipped to the plot. Draw it as a sloped surface. Keep the flat value as the worst case. | `setbacks.ts`, `runFeasibility.ts`, `threeEnvelope.ts` | The wedge matches the supplied rule; a building is checked against the plane at its highest corner. |
| B12 | Camera preset does nothing when already active, no fly-to on new plot. | Re-run on every click and on first plot completion. | `MapView.tsx`, `App.tsx` | Clicking Street twice re-centres. |
| B13 | Height slider and label disagree, height not reset on clear. | Set `min` and `step` to the floor height, round to whole floors, reset `buildingHeightM` on clear. | `DrawToolbar.tsx`, `App.tsx` | Slider value equals the label at every step. |
| B14 | Default height is driven by the reported FAR. | Default to the verified height-plane limit, show FAR-limited height as a separate reported value. | `runFeasibility.ts`, `EnvelopePanel.tsx` | Default envelope uses verified rules only; reported FAR is shown beside it. |

### Phase 2 implementation notes

- B6: `MapView` now gets the drawn `plot`; OSM buildings that touch the plot are hidden, including the setback band.
- B7: a polygon with `currentlyDrawing` or fewer than 3 distinct vertices is not passed on. A "Drawing…" hint shows meanwhile.
- B8: all three Overpass mirrors are tried in parallel with a 10 s abort each, one retry with backoff, relations and `building:part` are loaded (a building with parts is drawn from its parts), the nearest 500 are kept and "N of M" is shown when capped, with a Retry button. Courtyards (inner rings) of relations are not cut out.
- B9: the road edge is stored by coordinates and re-matched after every edit; it is dropped with a message if no edge matches.
- B10: no road edge means no front-dependent result. The app switches to "Pick front edge" after the plot is finished and the Envelope panel says the road edge is not chosen.
- B11: `createHeightPlane` gives the MR 55 plane at any point; it is drawn as a sloped surface over the footprint in Envelope and Both views. For a uniform-height building the flat cap (plane at the corner nearest the road) is the exact worst case, so it stays as the limit.
- B12: camera presets use a request counter, so clicking the active preset re-centres; finishing a plot flies to it.
- B13: the height slider works in whole floors, so value, label and model agree; clearing the plot resets the height.
- B14: the default height is the verified height-plane limit. The height the reported FAR would allow is shown beside it as "reported, not verified". Slab and tower are no longer shrunk by the reported FAR (a 20 m road now reaches the high-rise trigger, with its road check "not transcribed").

## Phase 3: cleanup and quality

| ID | Item | Fix |
|---|---|---|
| L1 | Thai toggle incomplete | Move rule labels, engine `detail` strings and clause text into `i18n.ts` keys; English remains the fallback. |
| L2 | Stale front-setback formula text | Replace with the verified rule wording from `y5.json`. |
| L3 | Dead code | Remove `appliedFrontSetbackM` and `ILLUSTRATIVE_CONDO_ROAD_M`. |
| L4 | 2 MB bundle | Import individual `@turf/*` modules, lazy-load the 3D layer. |
| L5 | Drag performance | Pre-filter buildings by bbox and throttle exclusion while dragging. |
| L6 | No automated tests | Add Vitest for the engine (height plane, high-rise tests, status rules) and one Playwright smoke test. Add a GitHub Action running lint, build, tests. |

### Phase 3 implementation notes

- L1: rule labels, checklist details and clause text go through `src/i18nRules.ts`; the engine emits `detailKey` / `detailParams`; unknown text falls back to English.
- L2: front-setback wording now comes from the verified rule text.
- L3: `appliedFrontSetbackM` function and `ILLUSTRATIVE_CONDO_ROAD_M` removed.
- L4: individual `@turf/*` imports; the three.js layer is a lazy chunk (about 580 kB) loaded on first map ready, with the latest props replayed once it arrives.
- L5: `excludeBuildingsInsidePlot` pre-filters by bounding box; the exclusion effect is debounced by 80 ms.
- L6: Vitest suite in `src/engine/engine.test.ts` (16 tests), Playwright smoke test in `e2e/smoke.spec.ts` (draw, pick edge, Thai toggle, no page errors), CI in `.github/workflows/ci.yml` (lint, test, build, then e2e).
- Static OSM follow-up: `public/data/osm-onnut-buildings.geojson` contains 4,212 building footprints and `public/data/osm-onnut-roads.geojson` contains 729 road segments. The app loads buildings from the extract first and uses one `overpass-api.de` request only if the extract fails. Estimated heights use levels × 3 m, otherwise 10 m, and are labelled estimated. The extract script is `scripts/extract-osm.ts`.
- Still open: the main chunk is about 1.6 MB (maplibre-gl dominates), roads are extracted but not yet used for automatic frontage detection, and the live Overpass fallback may fail on networks that rate-limit or ban clients.

## Order of work

1. B1, B2, B3, B6, B7, B13 (quick, visible, low risk).
2. B4 + B5 (zone boundary logic), B9 + B10 (front edge).
3. B11 + B14 (height plane and verified-only default), B8, B12.
4. L1 to L6.

## Regression checks to add

- No row that is `reported`, `not-transcribed` or `not-applicable` is ever `pass: true`.
- Condo, house and shop never show a legal PASS for use.
- Front setback geometry is applied only for road width under 6 m.
- High-rise rules trigger at height of at least 23 m or total floor area of at least 10,000 m².
- Changing building type, front edge, road width or plot vertices updates the 3D model and checklist without reloading the map.
