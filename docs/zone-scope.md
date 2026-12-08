# Zone scope (locked)

**Assignment decision:** one study area + one MR 2556 land-use type, documented for the one-pager (plan **§12** rows 1–2).

---

## 1. Study area

**Name:** **Phra Khanong subdistrict (แขวงพระโขนง), Watthana district (เขตวัฒนา)** — corridor around **BTS On Nut** (สถานีอ่อนนุช).

**Map bounds (WGS84, study cut ~1 km²):**

| Edge | Approx. |
|------|---------|
| West | 100.602° E |
| East | 100.615° E |
| South | 13.702° N |
| North | 13.714° N |

**Center / default map view:** 13.708° N, 100.609° E (zoom ~16).

### Why this area

1. **Assignment fit** — Dense inner-Bangkok strip with mix of low-rise and mid-rise housing; realistic “client” condo feasibility on small urban plots.
2. **Data** — Strong **OpenStreetMap** building and road coverage; no paid basemap or API keys.
3. **LUP** — Watthana appears in national **LUP_POLYGON** (`data.go.th`); one polygon export is enough for point-in-polygon demo.
4. **Judges** — Recognizable BTS corridor; easy to sanity-check on the live map without local knowledge of every district.

**Out of study polygon:** App shows “outside study area” (bundled GeoJSON only).

---

## 2. Zone code

**Code:** **ย.2** (Romanized key in app: **`Y2`**)

**Thai label (MR 2556 บัญชีท้าย):** ที่อยู่อาศัยหนาแน่นกลาง — **medium-density residential**.

**Primary building type in UI:** **อาคารชุด (condominium)** — common on ย.2 parcels in this corridor.

### Why this zone (not another)

| Alternative | Why not chosen |
|-------------|----------------|
| **ย.1** (low density) | Larger plots / lower FAR; less aligned with “condo on urban plot” story |
| **พ.*** (commercial) | Different setback/FAR schedule; condo brief reads residential-first |
| **Mixed corridor อ.*** | Harder to defend one clean schedule row in 48h |
| **Second zone** | Brief requires **one** zone done properly |

**Validation step (P0 data):** After exporting LUP for the bbox, confirm the dominant code at the default center is **ย.2** (or adjust the default draw hint if the polygon label differs — **do not** change zone code without updating **§12** and `public/data/rules/y2.json`).

---

## 3. Legal sources (transcription)

Transcribe numbers into `public/data/rules/y2.json` with a **`clause`** per value.

| Document | URL |
|----------|-----|
| BMA MR 2556 (CPA) landing | https://webportal.bangkok.go.th/cpud/page/sub/25970/ |
| MR PDF (ASA mirror) | https://download.asa.or.th/03media/04law/cpa/mr56-bma.pdf |
| Land-use summary (schedule index) | https://www.feasyonline.com/assets/documents/landuse/1001.pdf |
| LUP polygons | https://data.go.th/dataset/lup_polygon |

**Disclaimer (show in app):** Illustrative feasibility from transcribed rules; not legal advice, not a substitute for BMA/C.P.C. filings or survey.

---

## 4. Deliverable files for this scope

| File | Purpose |
|------|---------|
| `bangkok-feasibility/public/data/study-area-bounds.json` | `bbox`, `center`, `defaultZoom` (**exists**) |
| `bangkok-feasibility/public/data/lup-zone.geojson` | LUP features with `zoneCode` / labels for **ย.2** (and neighbors only if needed for context) |
| `bangkok-feasibility/public/data/rules/y2.json` | Rule values + `clause` — **mock** until transcription done; replace numbers before submit (**exists**) |

---

## 5. Mock rules (scaffold only)

Until MR transcription is finished, the app may load **placeholder** limits in `y2.json` marked `"clause": "MOCK — replace from MR 2556 บัญชีท้าย ย.2"`. Engine and UI wiring use the same schema as production rules.

**Clock:** Assignment deadline **2026-12-10 ~11:54 IST** (48h from `start_assignment`). Check remaining time with MCP `time_left` after each phase (plan **§9**).