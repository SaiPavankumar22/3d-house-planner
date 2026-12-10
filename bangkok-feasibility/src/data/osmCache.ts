import type { Feature, FeatureCollection, GeoJsonProperties, LineString, Polygon, Position } from 'geojson'
import { booleanIntersects } from '@turf/boolean-intersects'
import {
  dropShellsWithParts,
  overpassToBuildings,
  ringBox,
  withRenderProps,
  type BuildingProps,
  type OsmTags,
  type OverpassResponse,
} from './osmGeometry'

export type ViewBBox = {
  west: number
  south: number
  east: number
  north: number
}

/** Where the building data on the map came from, and how much of it is shown. */
export type OsmLoadInfo = {
  loaded: number
  total: number
  truncated: boolean
  /** `static` = the extract in public/data; `live` = the Overpass fallback. */
  source: 'static' | 'live'
  /** Buildings whose height is estimated (levels x 3 m, otherwise 10 m). */
  estimated: number
}

type Buildings = FeatureCollection<Polygon, BuildingProps>
type LoadResult = { data: Buildings; info: OsmLoadInfo }

type CacheEntry = { bbox: ViewBBox } & LoadResult

export const STATIC_BUILDINGS_URL = '/data/osm-onnut-buildings.geojson'
export const STATIC_ROADS_URL = '/data/osm-onnut-roads.geojson'

/**
 * The only live fallback. overpass.openstreetmap.fr is not used (no CORS headers) and neither
 * is any other mirror: one request, no retries, so a rate-limited server is not hammered.
 */
const LIVE_ENDPOINT = 'https://overpass-api.de/api/interpreter'
const SERVER_TIMEOUT_S = 15
const REQUEST_TIMEOUT_MS = 20_000
/** After a failed live request, map moves reuse the failure for this long (Retry clears it). */
const FAILURE_COOLDOWN_MS = 30_000
const PAD_DEG = 0.0015
/**
 * A pitched map view reports a very wide bounding box (it includes the horizon). The live
 * query is limited to this half-span around the view centre, about 440 m each way.
 */
const MAX_HALF_SPAN_DEG = 0.004
/** The live fallback keeps only the nearest buildings; the static extract keeps all of them. */
const MAX_LIVE_FEATURES = 500
const MAX_CACHE_ENTRIES = 6

// --- state -----------------------------------------------------------------

let staticResult: LoadResult | null = null
let staticPromise: Promise<LoadResult> | null = null
let staticFailed = false

const liveCache: CacheEntry[] = []
let inflight: { key: string; controller: AbortController; promise: Promise<LoadResult> } | null = null
let lastFailure: { at: number; error: Error } | null = null

const empty: FeatureCollection<Polygon, BuildingProps> = { type: 'FeatureCollection', features: [] }

// --- public API --------------------------------------------------------------

export function emptyBuildings(): FeatureCollection<Polygon, BuildingProps> {
  return empty
}

/** True when the data for this map centre is already in memory and no request is needed. */
export function centerInsideCache(lng: number, lat: number): boolean {
  if (staticResult) return true
  return findCovering(lng, lat) !== null
}

/** Forget everything (including a failed static load) so the next load starts from scratch. */
export function clearOsmCache(): void {
  staticResult = null
  staticPromise = null
  staticFailed = false
  liveCache.length = 0
  lastFailure = null
}

/** Cancels the live request that is currently in flight, if any. */
export function abortOsmLoad(): void {
  inflight?.controller.abort()
  inflight = null
}

/**
 * OSM building footprints for the current map view.
 *
 * 1. The static extract (`/data/osm-onnut-buildings.geojson`) is tried first and covers the
 *    whole study area, so panning never triggers a request.
 * 2. Only if that file cannot be loaded, a single live Overpass request is made. It is cached,
 *    deduplicated, aborted by a newer area, and not repeated for a while after it fails.
 */
export async function loadOsmBuildings(view: ViewBBox): Promise<{
  data: Buildings
  info: OsmLoadInfo
  cacheHit: boolean
}> {
  if (staticResult) return { ...staticResult, cacheHit: true }

  if (!staticFailed) {
    const fresh = !staticPromise
    try {
      const result = await loadStaticBuildings()
      return { ...result, cacheHit: !fresh }
    } catch {
      staticFailed = true
    }
  }

  return loadLiveBuildings(view)
}

/** Road centre lines (highway, width, lanes) from the static extract. */
export async function loadOsmRoads(): Promise<FeatureCollection<LineString, OsmTags>> {
  const res = await fetch(STATIC_ROADS_URL)
  if (!res.ok) throw new Error(`Road extract returned ${res.status}`)
  const json = (await res.json()) as FeatureCollection<LineString, OsmTags>
  if (json.type !== 'FeatureCollection' || !Array.isArray(json.features)) {
    throw new Error('Road extract is not a FeatureCollection')
  }
  return json
}

export function excludeBuildingsInsidePlot<P extends GeoJsonProperties>(
  buildings: FeatureCollection<Polygon, P>,
  plot: Polygon | null,
): FeatureCollection<Polygon, P> {
  if (!plot) return buildings
  const [pWest, pSouth, pEast, pNorth] = ringBox(plot.coordinates[0] ?? [])
  return {
    type: 'FeatureCollection',
    features: buildings.features.filter((building) => {
      // Cheap box test first; the exact test only runs for buildings near the plot.
      const [west, south, east, north] = buildingBox(building)
      if (west > pEast || east < pWest || south > pNorth || north < pSouth) return true
      return !booleanIntersects(building, plot)
    }),
  }
}

// --- static extract ----------------------------------------------------------

function summarise(features: Feature<Polygon, BuildingProps>[], source: OsmLoadInfo['source'], total: number): LoadResult {
  return {
    data: { type: 'FeatureCollection', features },
    info: {
      loaded: features.length,
      total,
      truncated: total > features.length,
      source,
      estimated: features.filter((f) => f.properties.estimated).length,
    },
  }
}

function loadStaticBuildings(): Promise<LoadResult> {
  if (!staticPromise) {
    staticPromise = (async () => {
      const res = await fetch(STATIC_BUILDINGS_URL)
      if (!res.ok) throw new Error(`Building extract returned ${res.status}`)
      const json = (await res.json()) as FeatureCollection<Polygon, OsmTags>
      if (json.type !== 'FeatureCollection' || !Array.isArray(json.features) || json.features.length === 0) {
        throw new Error('Building extract is empty or not a FeatureCollection')
      }
      const features = dropShellsWithParts(json.features.map(withRenderProps))
      const result = summarise(features, 'static', features.length)
      staticResult = result
      return result
    })()
    // A failed attempt must not be remembered as the answer.
    staticPromise.catch(() => {
      staticPromise = null
    })
  }
  return staticPromise
}

// --- live Overpass fallback ----------------------------------------------------

function findCovering(lng: number, lat: number): CacheEntry | null {
  for (let i = liveCache.length - 1; i >= 0; i--) {
    const { west, south, east, north } = liveCache[i].bbox
    if (lng >= west && lng <= east && lat >= south && lat <= north) return liveCache[i]
  }
  return null
}

function expand(view: ViewBBox): ViewBBox {
  const centerLng = (view.west + view.east) / 2
  const centerLat = (view.south + view.north) / 2
  const halfLng = Math.min((view.east - view.west) / 2, MAX_HALF_SPAN_DEG)
  const halfLat = Math.min((view.north - view.south) / 2, MAX_HALF_SPAN_DEG)
  return {
    west: centerLng - halfLng - PAD_DEG,
    south: centerLat - halfLat - PAD_DEG,
    east: centerLng + halfLng + PAD_DEG,
    north: centerLat + halfLat + PAD_DEG,
  }
}

function cacheKey(bbox: ViewBBox): string {
  const r = (n: number) => n.toFixed(4)
  return `${r(bbox.west)},${r(bbox.south)},${r(bbox.east)},${r(bbox.north)}`
}

function isAbort(err: unknown): boolean {
  return err instanceof DOMException && err.name === 'AbortError'
}

async function loadLiveBuildings(view: ViewBBox): Promise<{ data: Buildings; info: OsmLoadInfo; cacheHit: boolean }> {
  const hit = findCovering((view.west + view.east) / 2, (view.south + view.north) / 2)
  if (hit) return { data: hit.data, info: hit.info, cacheHit: true }

  if (lastFailure && Date.now() - lastFailure.at < FAILURE_COOLDOWN_MS) throw lastFailure.error

  const bbox = expand(view)
  const key = cacheKey(bbox)
  if (!inflight || inflight.key !== key) {
    inflight?.controller.abort()
    const controller = new AbortController()
    const current = { key, controller, promise: fetchLive(bbox, controller.signal) }
    inflight = current
    const settle = () => {
      if (inflight === current) inflight = null
    }
    current.promise.then(settle, settle)
  }

  const request = inflight
  try {
    const result = await request.promise
    lastFailure = null
    liveCache.push({ bbox, ...result })
    if (liveCache.length > MAX_CACHE_ENTRIES) liveCache.shift()
    return { ...result, cacheHit: false }
  } catch (err) {
    if (!isAbort(err)) {
      lastFailure = { at: Date.now(), error: err instanceof Error ? err : new Error('OSM request failed') }
    }
    throw err
  }
}

async function fetchLive(bbox: ViewBBox, outer: AbortSignal): Promise<LoadResult> {
  const b = `${bbox.south},${bbox.west},${bbox.north},${bbox.east}`
  const query =
    `[out:json][timeout:${SERVER_TIMEOUT_S}];(` +
    `way["building"](${b});` +
    `way["building:part"](${b});` +
    `relation["building"]["type"="multipolygon"](${b});` +
    `);out geom qt;`

  // One request, one timeout. Aborting the outer signal (newer area) cancels it too.
  const controller = new AbortController()
  const onOuterAbort = () => controller.abort()
  outer.addEventListener('abort', onOuterAbort)
  if (outer.aborted) controller.abort()
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)
  try {
    const res = await fetch(LIVE_ENDPOINT, {
      method: 'POST',
      body: new URLSearchParams({ data: query }),
      signal: controller.signal,
    })
    if (!res.ok) throw new Error(`Overpass returned ${res.status}`)
    const text = await res.text()
    if (!text.trimStart().startsWith('{')) throw new Error('Overpass did not return JSON')
    const json = JSON.parse(text) as OverpassResponse & { error?: string }
    // Rate-limited or banned clients get HTTP 200 with {"error": "..."} instead of data.
    if (json.error) throw new Error(`Overpass refused the request: ${json.error.slice(0, 80)}`)
    return liveToResult(json, bbox)
  } catch (err) {
    if (outer.aborted) throw new DOMException('Aborted', 'AbortError')
    throw err
  } finally {
    clearTimeout(timer)
    outer.removeEventListener('abort', onOuterAbort)
  }
}

function liveToResult(json: OverpassResponse, bbox: ViewBBox): LoadResult {
  const centre: Position = [(bbox.west + bbox.east) / 2, (bbox.south + bbox.north) / 2]
  const all = dropShellsWithParts(overpassToBuildings(json).map(withRenderProps))
  const distance = (feature: Feature<Polygon>) => {
    const [west, south, east, north] = ringBox(feature.geometry.coordinates[0])
    return Math.hypot((west + east) / 2 - centre[0], (south + north) / 2 - centre[1])
  }
  const kept =
    all.length > MAX_LIVE_FEATURES
      ? all
          .map((feature) => ({ feature, d: distance(feature) }))
          .sort((a, b) => a.d - b.d)
          .slice(0, MAX_LIVE_FEATURES)
          .map((entry) => entry.feature)
      : all
  return summarise(kept, 'live', all.length)
}

// --- helpers -------------------------------------------------------------------

const boxCache = new WeakMap<Feature<Polygon>, [number, number, number, number]>()

function buildingBox(building: Feature<Polygon>): [number, number, number, number] {
  let box = boxCache.get(building)
  if (!box) {
    box = ringBox(building.geometry.coordinates[0] ?? [])
    boxCache.set(building, box)
  }
  return box
}