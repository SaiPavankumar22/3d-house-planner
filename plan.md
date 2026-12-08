# Bangkok plot feasibility tool — build plan

Assignment: **Founding Team Engineer, Generalist** (General Machines / Silicon Bricks).  
Clock: **48 hours** from `start_assignment` (started **2026-12-08 ~11:54 IST** → deadline **2026-12-10 ~11:54 IST**). Submit via MCP `submit_application`. After **each phase**, run MCP **`time_left`** (email + access key).

This document is the **architecture and execution plan** to research, decide, build, and ship. Check off steps as you go; record decisions in **§12** (for your one-pager).

---

## 0. Success criteria (do not lose sight)

| Requirement | How we prove it |
|-------------|-----------------|
| One Bangkok **zone**, done properly | Named land-use code + source citation (MR 2556 schedule row) |
| Any **plot shape** on map | Polygon draw/edit; area in m² |
| **Rules**: FAR, open space, setbacks, height | UI lists values; envelope changes when each tightens |
| **≥2 designs** + pass/fail checklist | Two massings inside same envelope; checklist from same math |
| **Real site** (not empty grid) | Surrounding OSM (or basemap) buildings + roads |
| **Live** updates | No full page reload; recompute on plot/road/type change |
| **Client-ready** | Legible UI, stable on laptop, public HTTPS URLs |

**Out of scope (state explicitly in doc):** full Bangkok coverage, legal advice, survey-grade parcels, Thai NLP on all regulations.

---

## 1. Finalized architecture (locked)

### Frontend

| Layer | Choice |
|-------|--------|
| App | **Vite + React + TypeScript** |
| Map | **MapLibre GL JS** + **free raster/vector tiles** (no API token) |
| Drawing | **terra-draw** (plot polygon + front-edge selection) |
| Geometry | **@turf/turf** |
| 3D | **Three.js** as a **MapLibre custom layer** (solid OSM context + envelope + generated user massing) |

### Data

| Layer | Source | Loading |
|-------|--------|---------|
| Zone boundaries | **GeoJSON** bundled in app (`public/data/`), cut from **LUP** land-use polygons for the study area | Fetch once at startup |
| Zone rules | **JSON per zone** (`public/data/rules/`) — each numeric/text value includes a **`clause`** pointer to the Thai regulation | Load by `zoneCode` |
| Site context | **OpenStreetMap** (buildings + roads in map view) | **Fetch once per map view (bbox)**; cache in memory; invalidate when view moves outside cached bbox |

### Rule engine

- **Plain TypeScript only** — no AI at runtime.
- **Inputs:** plot polygon, front edge index, road width (m), building type, zone code (from LUP lookup).
- **Output:** single **`FeasibilityResult`** containing:
  - applied rules (with clause refs surfaced in UI),
  - buildable **footprint** after setbacks,
  - **height** limit, **floor count**, **total floor area (GFA)**,
  - **open space** requirement vs actual (pass/fail),
  - **two designs**, each with a **checklist** derived from the same numbers.

### Reactive flow (no page reload)

```
User edits plot | front edge | road width | building type
        │
        ▼  debounce ~150 ms
   runFeasibility(input)  ──►  FeasibilityResult (one object)
        │
        ├──► MapLibre sources/layers (footprint, zone, OSM context)
        ├──► Three.js custom layer (envelope + design A/B meshes)
        ├──► Rules panel (values + clause citations)
        └──► Design cards + pass/fail checklists
```

All UI reads the **same** result object so map, 3D, rules, and checklists stay in sync.

### Diagram

```
┌─────────────────────────────────────────────────────────────────┐
│  Browser (Vite + React + MapLibre GL JS + Three.js custom layer)  │
├──────────────┬──────────────┬──────────────┬────────────────────┤
│ terra-draw   │ Zone lookup  │ Rule engine  │ 3D + panels        │
│ plot + edge  │ point-in-poly│ pure TS      │ envelope + 2 opts  │
└──────┬───────┴──────┬───────┴──────┬───────┴─────────┬────────┘
       │              │              │                 │
       v              v              v                 v
  Free tiles    lup-zone.geojson   rules/*.json    FeasibilityResult
  OSM context   (bundled LUP)      + clause refs   → all consumers
  (view cache)
```

**Principles**

- Rules = **transcribed JSON + deterministic code**; clauses are for auditability in the one-pager.
- OSM context = **memory cache per view**, not refetch on every keystroke.
- **Single source of truth:** `FeasibilityResult` only.

---

## 2. Tech stack & tile sources

| Layer | Package / source | Notes |
|-------|------------------|--------|
| Framework | Vite, React, TypeScript | |
| Map | `maplibre-gl` | Pitch 45–60° for context |
| Tiles | **Free** — pick one and document in §12 | e.g. [OpenFreeMap](https://openfreemap.org/), [Protomaps](https://protomaps.com/) (API key optional for PMTiles CDN), OSM raster via [tile.openstreetmap.org](https://tile.openstreetmap.org/) (attribution required) |
| Draw | `terra-draw` + MapLibre adapter | Polygon + mode for picking front edge |
| Geo | `@turf/turf` | Metric work via local projection (e.g. centroid → EPSG:32647) |
| 3D | `three` | Custom layer: `map.transform` matrix each frame |
| OSM | Overpass API or compatible endpoint | Throttle; store in `src/data/osmCache.ts` |
| Deploy | Vercel / Cloudflare Pages | Static SPA |
| Repo | Public GitHub | |

**No map token in env** — reduces submission friction and keeps the repo public-safe.

**Research links**

- MapLibre custom layer (Three.js): https://maplibre.org/maplibre-gl-js/docs/examples/add-a-3d-model-using-threejs/
- terra-draw: https://github.com/JamesLMilner/terra-draw  
- MapLibre + fill-extrusion for OSM buildings you inject as GeoJSON

---

## 3. Scope lock (**decided** — see `docs/zone-scope.md`)

| Decision | **Locked choice** |
|----------|-------------------|
| Area | **Phra Khanong (แขวงพระโขนง), Watthana** — BTS **On Nut** corridor |
| Land-use code | **ย.5** (`Y5`) — medium-density residential (MR 2556 ข้อ 12 / บัญชีท้าย) |
| Building types in UI | **Condo (อาคารชุด)** default + one alternate scenario type; legal permission remains data-driven |
| Max map bounds | ~**1 km²** bbox: 100.602–100.615° E, 13.702–13.714° N (WGS84) |

**Rationale:** Written in [`docs/zone-scope.md`](docs/zone-scope.md) (study area + zone code). **§12** rows 1–2 match this table.

**Still required during build (parallel with P1):**

1. Download **LUP** / land-use GIS: https://data.go.th/dataset/lup_polygon → cut bbox → `public/data/lup-zone.geojson`  
2. Transcribe **ย.5** schedule row from MR 2556 into `public/data/rules/y5.json` (each value + **`clause`**). The indexed summary verifies FAR 4:1 and OSR 7.5%; remaining fields are still provisional.
3. **Validate** at map center: LUP polygon label is **ย.5** after the real export is available.

**Sources:** BMA page https://webportal.bangkok.go.th/cpud/page/sub/25970/ · MR PDF https://download.asa.or.th/03media/04law/cpa/mr56-bma.pdf · summary https://www.feasyonline.com/assets/documents/landuse/1001.pdf

---

## 4. Data plan

### 4.1 Zoning / land use (required)

| Source | Use | Fallback |
|--------|-----|----------|
| `LUP_POLYGON` (data.go.th) | Point-in-polygon → zone code | Manual polygon if download fails |
| BMA ArcGIS | Live zone query | **Not relied on** (login/TLS issues) |

**Implementation**

- On plot centroid: `turf.booleanPointInPolygon` → `zoneId`, `zoneNameTh`, `zoneNameEn`.
- If outside bundled LUP: show error “outside study area”.

### 4.2 Site context (required)

| Source | Use | How |
|--------|-----|-----|
| Free tile style | Basemap roads + labels | MapLibre `style.json` or raster OSM |
| **OSM** (Overpass) | Building footprints + `height` / `building:levels`; highways | **One fetch per map view bbox** (expand slightly past viewport); store in module-level cache |
| MapLibre layers | Neighbor massing | GeoJSON source → `fill-extrusion` (tagged height; otherwise `levels × 3m`; otherwise `10m`; mark estimates) |

**Cache policy**

- Key cache by rounded bbox (e.g. 4 decimal degrees) or tile grid.
- On `moveend`, if new center still inside cached bbox → **reuse**; else fetch once and replace cache.
- Show small “Loading site context…” only on cache miss.

**Building-height fallback and rendering contract**

- Parse `height` first, then `building:levels × 3m`, then `10m` when neither is
  available.
- Keep an `estimated` property on every fallback-height feature so the UI can
  distinguish sourced heights from estimates without changing legal rules.
- Every building returned for the active view must render as a solid extruded
  shape; missing height tags must never cause a building to be dropped.

**Do not** use paid CAD Atlas / Anyscape in the live app (license + static); OK for manual reference offline.

### 4.3 Parcel boundaries (optional)

- No reliable free chanote API → **user-drawn plot** is acceptable.
- Show computed area (m², optional ตร.ว.).

### 4.4 Road frontage (required)

User marks **which polygon edge faces the road** (click edge or compass sector).

| Input | Rule use |
|-------|----------|
| Selected front edge | Front setback plane |
| Road reserve width (m) | User input **or** lookup table from OSM `highway=*` |

**Research:** OSM `width` tag coverage in your bbox (often sparse). Prepare **defaults**: e.g. local 6 m, secondary 12 m, primary 16 m — **document assumptions**.

---

## 5. Rule engine design

### 5.1 Inputs

```ts
type FeasibilityInput = {
  plot: GeoJSON.Polygon;           // WGS84
  frontEdgeIndex: number;          // which ring segment is road
  roadReserveWidthM: number;
  buildingType: 'condo' | '...';
  zoneCode: string;                // from LUP lookup
};
```

### 5.2 Rules file shape (one JSON per zone; values linked to clauses)

Every regulated value carries a **`clause`** string (Thai MR 2556: ข้อ / บัญชีท้าย / วรรค) for the rules panel and one-pager.

```json
{
  "zoneCode": "Y5",
  "regulation": "กฎกระทรวงให้ใช้บังคับผังเมืองรวมกรุงเทพมหานคร พ.ศ. 2556",
  "allowedUses": [
    { "use": "condo", "clause": "ข้อ … บัญชีท้าย (…)" }
  ],
  "farMax": {
    "value": 6.0,
    "clause": "ข้อ … — อัตราส่วนพื้นที่อาคารรวมต่อพื้นที่ดิน"
  },
  "openSpaceRatioMin": {
    "value": 0.4,
    "clause": "ข้อ … — อัตราส่วนของที่ว่างต่อพื้นที่อาคารรวม"
  },
  "heightMaxM": { "value": 60, "clause": "ข้อ …" },
  "setbacksM": {
    "front": { "value": 6, "clause": "ข้อ … — ระยะห่างจากถนน" },
    "side": { "value": 3, "clause": "ข้อ …" },
    "rear": { "value": 3, "clause": "ข้อ …" }
  },
  "minPlotWidthM": { "value": 6, "clause": "ข้อ …" }
}
```

**Research:** Map Thai schedule columns to these fields for **your** zone only; keep clause text copy-pasteable from the MR PDF.

### 5.3 Geometry pipeline (order matters for visuals)

1. **Plot area** `A_plot` (m²) — Turf `area` (project to local metric CRS for accuracy: e.g. reproject center to EPSG:32647).
2. **Setback footprint** — inset polygon: front = offset from front edge normal; sides/rear per rules (simplified: uniform buffer minus front special case, or manual edge classification).
3. **Height cap** — extrude footprint to `heightMaxM` (or FAR-limited height).
4. **FAR cap** — `GFA_max = farMax * A_plot`; distribute across floors: `floorCount = ceil(height / floorHeight)`, `GFA_per_floor ≤ footprint_area`.
5. **Open space** — `A_open = A_plot - footprint`; require `A_open / A_built ≥ openSpaceRatioMin` (define `A_built` consistently: footprint at grade or total GFA — **pick one, document**).

### 5.4 Outputs (single object — sole UI state after compute)

```ts
type FeasibilityResult = {
  rulesApplied: RuleSummary; // includes clause refs for display
  footprint2d: GeoJSON.Polygon; // after setbacks
  heightLimitM: number;
  floorCount: number;
  totalFloorAreaM2: number; // GFA
  openSpace: { requiredM2: number; actualM2: number; pass: boolean };
  envelope3d: { floorHeightM: number; maxHeightM: number }; // for Three.js extrusion
  designs: [DesignOption, DesignOption]; // each: massing params + checklist rows
};
```

`runFeasibility(input): FeasibilityResult` — called from `useFeasibility` hook after **150 ms debounce** on any input change.

### 5.5 Checklist (per design)

Derive from same numbers, e.g.:

- FAR ≤ max  
- Open space ≥ min  
- Height ≤ max  
- Setbacks respected (footprint inside setback poly)  
- Min plot width (bbox min dimension)  
- Use permitted for zone  

**Research:** Add 2–3 zone-specific rows from Thai law (e.g. road width gate for certain uses).

---

## 6. Two design concepts (parametric, not architectural beauty)

Keep both **inside** `footprint2d` and below height/FAR.

| Design | Idea | Params |
|--------|------|--------|
| **A — Slab** | Max footprint, uniform floors | max floors that satisfy GFA |
| **B — Tower** | Smaller footprint, more height | 60% footprint, same GFA |

Render as simple **extruded meshes** (different colors). Checklist compares each to `FeasibilityResult` thresholds.

---

## 7. UI / UX flow

1. **Welcome** — study area map; hint: draw plot inside highlighted zone.  
2. **Draw plot** — polygon tool; show area.  
3. **Zone** — auto label from LUP + rules summary card.  
4. **Frontage** — select road edge + road width (slider/input).  
5. **Building type** — dropdown with condo plus one clearly labelled alternate
   scenario type (house or shophouse). The type changes the use check and
   road-width check through existing rule data; it does not create new legal
   values.
6. **Height** — user-building height slider starting at 3 m and synchronized
   with floor count. The rule cap remains the source of truth: an over-cap
   test value is allowed only to demonstrate a numeric FAIL and is labelled
   as such.
7. **Viewpoint** — buttons for Top, Street, Front, Side, and free orbit, with
   smooth camera transitions between presets.
8. **3D view mode** — opaque design-coloured Massing is the default;
   Envelope is optional, with Massing and Both as the other choices.
9. **Building looks** — selectable generated Three.js shapes (for example
   apartment block with window rows, pitched-roof house, and shophouse).
   Selecting a look places it on the plot at the chosen height.
10. **Results** — split panel: rules | 3D | Design A/B tabs + checklists.
11. **Disclaimer** — illustrative feasibility, not legal advice.

**Live updates:** plot / front edge / road width / building type → **debounce 150 ms** → `runFeasibility` → set `FeasibilityResult` → map layers + Three.js + panels re-render. **No full page reload.**

**Performance:** Web Worker for heavy Turf optional; OSM obeys view-cache (§4.2) and does not refetch on every debounced engine run. Camera presets
should use MapLibre's animated camera methods rather than rebuilding the map.

### 7.1 Requested implementation sequence and reporting

Implement the following in order. These are product/UI steps, not new legal
research; all legal numbers and clauses continue to come only from the loaded
zone rules.

| Step | Change | Exit check | Still open after the step |
|------|--------|------------|----------------------------|
| 1 | Fix OSM building fallback heights and render every loaded building as a solid extrusion; expose an estimated-height marker in feature properties or legend | A view containing buildings with and without height tags shows all buildings extruded; fallback source is inspectable | Validate fallback output against a representative OSM response |
| 2 | Add user-building height control and floor-count synchronization | Height begins at 3 m; changing height updates floors; over-cap input produces a numeric FAIL without changing the rule cap | Decide the final over-cap test affordance and wording |
| 3 | Add the condo + alternate building-type dropdown | Type changes use and road-width checks; no new zone/legal values appear | Confirm alternate type against the eventual cited Y5 schedule |
| 4 | Add Top, Street, Front, Side, and free-orbit viewpoints with smooth transitions | Each preset reaches a stable camera; orbit remains user-controlled | Tune camera bearings/pitch for plot orientation |
| 5 | Make opaque design-coloured Massing the default and retain Envelope/Massing/Both | Default is opaque massing; each toggle isolates or combines the intended layers | Visual QA for depth ordering when Envelope and Massing overlap |
| 6 | Add generated Three.js building looks and place the selected look on the plot | Apartment, house, and shophouse prototypes render at the selected height | Replace prototypes or add details only if time permits; no BIM/legal claims |

**After each step, report:** what changed, the validation performed, and what
is still open. Do not mark an exit check complete when the only evidence is a
mock legal value.

---

## 8. Project structure

```
general-machines/
  plan.md                    ← this file
  README.md
  public/
    data/
      lup-zone.geojson       # LUP cut for study area
      study-area-bounds.json
      rules/
        y5.json              # ย.5 rules; clause-linked values
  src/
    components/              MapView, DrawToolbar, RulesPanel, DesignCards,
                              ViewControls, BuildingLooks
    data/
      osmCache.ts            # bbox-keyed in-memory OSM context
      loadZoneRules.ts
    engine/
      types.ts
      zoneLookup.ts
      setbacks.ts
      farAndHeight.ts
      designs.ts
      checklist.ts
      runFeasibility.ts      # orchestrator → FeasibilityResult
    layers/
      threeEnvelope.ts       # MapLibre custom layer + Three.js
      buildingLooks.ts       # generated Three.js apartment/house/shophouse shapes
      osmContextLayers.ts    # solid fill-extrusion from cached OSM + estimates
    hooks/
      useFeasibility.ts      # debounce 150ms, holds result state
  docs/
    zone-scope.md            assumptions + legal source pointers
```

---

## 9. Phased schedule (48h)

**Anchor times (IST):** start **2026-12-08 ~11:54** → hard stop **2026-12-10 ~11:54**.

**Final push (feature freeze):** **2026-12-10 ~05:54 IST** (T−6h). After this — no new features; only fix blockers, deploy, test incognito, finish Google Doc, MCP `submit_application`.

**Deploy target:** first production URL by **~2026-12-09 ~00:00 IST** (hour ~12) so the second day is engine + 3D + polish.

### After every phase

1. MCP **`time_left`** with your email + access key.  
2. Log remaining hours in chat or a one-line note in the doc.  
3. If **&lt;12 h** left → drop nice-to-have polish (P6 scope). If **&lt;6 h** left → freeze features; run **§11** + submit only.

| Phase | Target window (IST) | Goals | Exit gate |
|-------|---------------------|--------|-----------|
| **P0 — Data (parallel)** | Dec 8, 12:00 → 18:00 | `lup-zone.geojson` (or temp single polygon); **`y5.json` provisional → real** transcription started; `study-area-bounds.json` | Zone file loads; rules file validates |
| **P1 — Scaffold (start now)** | Dec 8, 12:00 → 16:00 | **Same day as P0:** `npm create vite`; MapLibre + **free tiles**; **terra-draw** polygon + area; load **provisional** `y5.json`; map centered on On Nut | Draw polygon, see m², no API keys |
| **P2 — Zone lookup** | Dec 8, 16:00 → 20:00 | Point-in-polygon; rules panel shows clauses | Plot inside study area → **ย.5** + rules |
| **P3 — Engine v1** | Dec 8, 20:00 → Dec 9, 04:00 | Setbacks + FAR + height + open space (2D footprint) | Changing road width moves envelope |
| **P4 — 3D + OSM** | Dec 9, 04:00 → 12:00 | Three custom layer; OSM view-cache extrusions; pitch | Context buildings visible |
| **P5 — Designs + checklist** | Dec 9, 12:00 → 18:00 | Slab + tower; pass/fail from same `FeasibilityResult` | Two designs + checklists |
| **P6 — Polish** | Dec 9, 18:00 → Dec 10, 06:00 | UX, errors, disclaimer, attribution | **§11** mostly green |
| **P7 — Ship & doc** | Dec 10, 06:00 → 11:54 | Public `live_url` + `repo_url`; **you** write Google Doc (7 parts); MCP submit | Incognito OK; `time_left` &gt; 0 at submit |

**Buffer:** If behind at P3, ship **ย.5 + simpler setbacks** (uniform buffer) rather than broken 3D.

### Follow-up feature track

These items extend the shipped P4–P6 work and must be completed in the
sequence in §7.1. They are not permission to invent missing Y5 values:

| Follow-up | Scope | Status / evidence |
|-----------|-------|------------------|
| Context heights | OSM fallback height + estimated marker + solid extrusion for every feature | **Implemented; lint/build pass.** Representative live OSM fixture validation remains open |
| User height | Height input, floor synchronization, explicit over-cap numeric FAIL | **Implemented; lint/build pass.** Drawn-plot over-cap interaction remains open |
| Building types | Condo + alternate scenario; use and road checks recompute | **Implemented; lint/build pass.** Validate House against the cited Y5 schedule |
| Camera | Five presets + free orbit + smooth movement | **Implemented; local browser controls verified.** Tune bearings against a selected plot edge |
| Massing looks | Generated Three.js apartment/house/shophouse prototypes | **Implemented; build pass.** Visual QA on a drawn plot remains open |

After each follow-up, report the changed behavior, validation evidence, and
remaining open work before starting the next one.

**First command (P1 — do not wait for LUP):** scaffold Vite React TS, add `maplibre-gl`, `terra-draw`, `@turf/turf`, wire `public/data/rules/y5.json` provisional per **§5.2**.

---

## 10. Deployment & submission

### 10.1 URLs (all public, no login)

| Item | Where |
|------|--------|
| `live_url` | Vercel production URL |
| `repo_url` | GitHub public repo |
| `doc_url` | Google Doc (anyone with link) |
| `resume_url` | Drive/PDF |

### 10.2 Doc seven parts (you write; agent submits)

1. Live link  
2. Repo  
3. One-pager (4 headings from brief)  
4. Transcripts (this chat + planning session links)  
5. Your setup (6 questions)  
6. Best project link  
7. About you + links  

### 10.3 MCP submit

Call `submit_application` with email + `access_key` before **2026-12-10 ~11:54 IST**. Use **`time_left` after every phase** (§9). Feature freeze **~05:54 IST** same day.

Test links in incognito before submit.

---

## 11. Testing checklist (before submit)

- [ ] Plot: L-shape and triangle, not only rectangle  
- [ ] Change road width → front setback / envelope changes  
- [ ] Change building type (if multiple) → rules text updates  
- [ ] FAR binding vs height binding (force with small/large plot)  
- [ ] Design A vs B: different GFA layout, both checklists consistent  
- [ ] Pan/zoom: context buildings visible; no crash  
- [ ] Outside study area: clear message  
- [ ] Incognito: live app loads; OSM/tile **attribution** visible  

---

## 12. Decision log (fill for one-pager §3)

| # | Decision | Options considered | Why chosen |
|---|----------|-------------------|------------|
| 1 | Study area | All BTS Bangkok vs **one bbox** | **Phra Khanong (Watthana), On Nut corridor** — ~1 km²; strong OSM + LUP; see `docs/zone-scope.md` |
| 2 | Zone code | **ย.1** vs **พ.** vs **ย.5** | **ย.5 (`Y5`)** medium-density residential; condo-first; one MR 2556 schedule row |
| 3 | Map provider | Mapbox vs **MapLibre + free tiles** | **No token**; public repo + judges worldwide |
| 4 | Drawing | mapbox-gl-draw vs **terra-draw** | **terra-draw** (MapLibre-friendly) |
| 5 | Setback algorithm | uniform buffer vs **per-edge half-planes** | Per-edge inset in a local meter frame. **Front = zone front + half road reserve** so the envelope moves with road width. Side/rear from the zone JSON. |
| 6 | GFA definition | footprint vs **total floor area** | **GFA** = floors × footprint, capped by `FAR × plot area`. Open space = (plot − footprint) / GFA. |
| 7 | Site context | **OSM once per map view**, memory cache | Real buildings/roads without paid APIs |
| 8 | Rule data | JSON **per zone** with **clause** on each value | Traceable to MR 2556 for grading |
| 9 | Runtime | **No AI** in engine | Deterministic, testable, honest one-pager |
| 10 | CRS for area math | WGS84 geodesic vs projected | **Turf area** (geodesic m²) for plot/GFA. Setback inset uses a **local equirectangular meter frame** at the plot centroid (site-scale stand-in for UTM47N). |

---

## 13. Research index (quick links)

**Assignment**

- Brief PDF: https://siliconbricks.co/hiring/brief/bf9c82d35019d4f880e09b36b17c7230.pdf  
- MCP: https://generalmachines.ai/hiring/mcp/  

**Bangkok planning**

- LUP polygons: https://data.go.th/dataset/lup_polygon  
- BMA MR 2556 page: https://webportal.bangkok.go.th/cpud/page/sub/25970/  
- MR PDF (ASA): https://download.asa.or.th/03media/04law/cpa/mr56-bma.pdf  
- Land-use summary PDF: https://www.feasyonline.com/assets/documents/landuse/1001.pdf  

**Maps / 3D**

- OSM Bangkok extract: https://download.geofabrik.de/asia/thailand.html  
- NextGIS Bangkok: https://data.nextgis.com/en/region/TH-10/base/  
- Cesium OSM Buildings: https://cesium.com/platform/cesium-ion/content/cesium-osm-buildings/  
**Prior art (patterns)**

- Parametric zoning massing (Envelope, NYC): search “Envelope startup zoning”  
- MapLibre + Three.js custom layer: MapLibre docs examples  

**Deliverable paths (rules)**

- `public/data/lup-zone.geojson` + `public/data/rules/<zoneCode>.json` (not single flat `rules-zone.json` unless only one zone)

**Esri / 3D GIS (domain literacy, not runtime stack)** — see **§15**.

---

## 15. Esri / 3D GIS research bibliography

**Why read this:** Esri’s stack is the commercial reference for urban 3D, scenes, and AEC. We build with **MapLibre + terra-draw + Turf + Three.js** (no ArcGIS org or session limits), but these sources define vocabulary (scene, layer types, time-enabled viz) and UX patterns worth mirroring.

| Resource | What it teaches | Relevance to Bangkok feasibility tool |
|----------|-----------------|--------------------------------------|
| [Google Photorealistic 3D basemap in ArcGIS Online](https://www.esri.com/arcgis-blog/products/arcgis-online/3d-gis/experience-the-google-photorealistic-3d-basemap-in-arcgis-online) | Photoreal mesh basemap (2500+ cities per Esri); overlay own layers; mesh masking; **WGS84**; usage restrictions (no extract / derivative DB / ML on basemap content, per Esri KB on preview basemap) | Same *product story* as “real site + proposed massing”—we use **OSM footprints + fill-extrusion + Three.js massing only** (**§2:** no map API keys; no Google 3D Tiles in this app). **One-pager note:** if you cite ArcGIS+Google licensing, use Esri’s figures: eligible ArcGIS Online orgs get **20,000 preview sessions** during preview ([blog](https://www.esri.com/arcgis-blog/products/arcgis-online/3d-gis/experience-the-google-photorealistic-3d-basemap-in-arcgis-online)); a session runs until the app closes or **3 hours** elapse; extra capacity sold in **60,000-session** blocks via Esri Store—not applicable to our stack. |
| [Local or global scene for your 3D app](https://www.esri.com/arcgis-blog/products/developers/developers/local-or-global-scene-for-your-3d-app) | **Local scene** = projected CRS, site-scale (AEC); **global scene** = globe/WGS84 | Maps to **UTM47N (EPSG:32647)** for area/setbacks on one plot; map view can stay Web Mercator for tiles |
| [4D simulation — Part 1](https://www.esri.com/arcgis-blog/products/arcgis-pro/aec/create-a-4d-simulation-with-a-scene-layer-and-hosted-3d-object-part-1) | IFC → gdb → schedule fields → time-enabled layers → hosted **3D Object scene layers** → web scene + time slider | **Out of scope** (BIM/4D); illustrates hosted 3D objects + time = construction viz, not zoning massing |
| [4D simulation — Part 2](https://www.esri.com/arcgis-blog/products/arcgis-pro/aec/4d-simulation-leveraging-scene-layer-3d-object-hosted-part-2) | Update schedule → edit hosted feature layer → **rebuild scene cache** → patch web scene time slider | Pattern for “live updates” is **edit source + refresh derivative**; our analog: debounced recompute `FeasibilityResult` → sync map + Three layer |
| [3D print city / City Download Portal](https://www.esri.com/arcgis-blog/products/js-api-arcgis/3d-gis/3d-print-a-city-creation-and-export-of-a-3d-object-feature-layer-using-arcgis-city-download-portal) | Query ground + **3D Object** layers → **GLB** (glTF); browser **GLB→STL** via **Three.js**; Overture buildings → extrude → multipatch → publish | Confirms **glTF/Three** as common export path; we generate massing meshes in Three directly, no Scene Layer publish |
| [Esri/3dgis-demos](https://github.com/Esri/3dgis-demos) | Vite monorepo, **ArcGIS JS API** + **Calcite**; demos e.g. urban change over time, Urban TV | Reference for **client UX** (panels, 3D + time); stack differs from ours |
| [esri/jsapi-resources](https://github.com/esri/jsapi-resources) | Templates for ArcGIS Maps SDK + React/Vite/webpack | Useful if we ever spike ArcGIS; not needed for locked stack |
| [Esri/calcite-design-system](https://github.com/Esri/calcite-design-system) | Web components (panels, switches, shell) tuned for map apps | Optional polish for **client-ready UI** without adopting ArcGIS map runtime |

### Concepts to keep (Esri ↔ our build)

```mermaid
flowchart LR
  subgraph esri [Esri web scene model]
    Basemap[Basemap / photoreal mesh]
    OpLayers[Operational layers: zones, massing, OSM]
    Time[Optional time slider]
  end
  subgraph ours [Our app]
    ML2D[MapLibre 2D base + draw]
    Three3D[Three.js custom layer: envelope + designs]
    Engine[FeasibilityResult engine]
    OSM[OSM context cache]
  end
  Basemap -.->|analog| ML2D
  OpLayers -.->|analog| Three3D
  Time -.->|not in MVP| Engine
  Engine --> ML2D
  Engine --> Three3D
  OSM --> ML2D
  OSM --> Three3D
```

- **2.5D vs 3D objects:** Extruded polygons (footprint × height) are fine for OSM neighbors and zoning envelopes; “true” closed meshes matter only if we add export (GLB) later.
- **Operational vs basemap:** Zone polygons and user plot stay vector overlays; context buildings are secondary—must not obscure pass/fail readouts (Calcite/Esri apps separate legend, layer list, and analysis panels).
- **Height / gravity-related height:** Treat building heights as meters above ground unless BMA rules specify otherwise; align 3D vertical datum with map terrain if we add elevation (optional).

### Explicitly not adopting (and why)

| Esri capability | Reason |
|-----------------|--------|
| ArcGIS Online / Enterprise auth | Judges need frictionless public URL |
| Google photoreal basemap via ArcGIS | Sessions, org admin, licensing |
| Scene layers / hosted 3D objects | Server publish + cache rebuild; overkill for 48h |
| 4D BIM pipeline | Assignment is **zoning feasibility**, not construction schedule |

---

## 14. Start now (ordered)

Scope is locked (**ย.5**, On Nut — **§3**, `docs/zone-scope.md`, **§12** rows 1–2). Run **P1 and P0 in parallel**.

| Step | Action | Owner |
|------|--------|--------|
| **1** | **P1 scaffold (done in `bangkok-feasibility/`):** Vite React TS; MapLibre + OpenFreeMap (no keys); terra-draw polygon + front-edge pick; Turf area; provisional `y5.json`; map On Nut | Done |
| **2** | Add **`public/data/rules/y5.json`** **provisional** (schema **§5.2**) + `loadZoneRules.ts`; rules panel shows source clauses | Done |
| **3** | Add **`public/data/study-area-bounds.json`** from `docs/zone-scope.md` bbox; optional `maxBounds` on map | Done |
| **4** | **P2:** provisional `lup-zone.geojson` + point-in-polygon (`zoneLookup.ts`); outside → clear message | Done (replace GeoJSON with real LUP cut later) |
| **5** | **P3:** `runFeasibility` setbacks + FAR + height + open space; amber footprint; road-width slider | Done |
| **6** | **P4:** Three.js envelope extrusion; OSM buildings via Overpass, cached per view; map pitch 55° | Done |
| **7** | **P0 data:** replace provisional LUP with real `data.go.th` cut; finish transcribing **ย.5** into `y5.json` | You |
| **8** | MCP **`time_left`** after each phase | You |
| **9** | **P5 (done):** slab fills the setback plate; tower is ~60% of that plate with extra floors for the same GFA; both checklists use the same result | Done |
| **10** | **P6 (done):** accessible controls, persistent mock/provisional disclaimer, attribution footer, responsive polish; build and §11 engine checks green | Done |
| **11** | **P7:** production deploy, incognito verification, Google Doc, and your MCP submission before the hard stop | Both |
| **12** | **P8 (done):** release checklist and deployment/limitations documentation; code audit remains warning-free | Done |

No re-architecture needed; mock rules unblock engine and UI while LUP and transcription catch up.