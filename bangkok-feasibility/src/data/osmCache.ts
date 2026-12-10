import type { Feature, FeatureCollection, Polygon, Position } from 'geojson'
import { booleanIntersects } from '@turf/boolean-intersects'
import { booleanPointInPolygon } from '@turf/boolean-point-in-polygon'

export type ViewBBox = {
  west: number
  south: number
  east: number
  north: number
}

/** How much of the area's building data is on the map. */
export type OsmLoadInfo = {
  loaded: number
  total: number
  truncated: boolean
}

type CacheEntry = {
  bbox: ViewBBox
  data: FeatureCollection<Polygon>
  info: OsmLoadInfo
}

/**
 * CORS-friendly Overpass endpoints, tried in order. overpass.openstreetmap.fr is left out on
 * purpose: it sends no CORS headers, so browsers on localhost cannot read its answers.
 */
const ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
  // Third fallback: slower, but answers when the two above are overloaded or their database
  // is down (both happened while testing). Browser fetch from localhost works (CORS open).
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
]

const PAD_DEG = 0.0015
const MAX_FEATURES = 500
/** Server-side limit sent in the query header; keeps slow queries from turning into 502s. */
const SERVER_TIMEOUT_S = 15
/** Client-side limit per mirror. Slow mirrors still stream a large answer after the server limit. */
const REQUEST_TIMEOUT_MS = 30_000
/** If the first mirror has not answered after this long, the next one is started as well. */
const HEDGE_DELAY_MS = 4_000
/** After every mirror failed, repeat requests inside this window reuse the failure. */
const FAILURE_COOLDOWN_MS = 8_000
const MAX_CACHE_ENTRIES = 6

type LoadResult = { data: FeatureCollection<Polygon>; info: OsmLoadInfo }

/** Session cache: the most recent areas, newest last. */
const cache: CacheEntry[] = []
/** Only one network request is ever in flight; a different area aborts it. */
let inflight: { key: string; controller: AbortController; promise: Promise<LoadResult> } | null = null
let lastFailure: { key: string; at: number; error: Error } | null = null

const empty: FeatureCollection<Polygon> = { type: 'FeatureCollection', features: [] }

function findCovering(lng: number, lat: number): CacheEntry | null {
  for (let i = cache.length - 1; i >= 0; i--) {
    const { west, south, east, north } = cache[i].bbox
    if (lng >= west && lng <= east && lat >= south && lat <= north) return cache[i]
  }
  return null
}

export function centerInsideCache(lng: number, lat: number): boolean {
  return findCovering(lng, lat) !== null
}

/** Forget every cached area (and the last failure) so the next load asks the servers again. */
export function clearOsmCache(): void {
  cache.length = 0
  lastFailure = null
}

/** Cancels the request that is currently in flight, if any. */
export function abortOsmLoad(): void {
  inflight?.controller.abort()
  inflight = null
}

/**
 * A pitched map view reports a very wide bounding box (it includes the horizon). Querying all
 * of it is slow and mostly invisible, so the request is limited to this half-span around the
 * view centre, about 440 m each way.
 */
const MAX_HALF_SPAN_DEG = 0.004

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

/**
 * OSM building footprints for the current map view.
 *
 * - Answers from the session cache while the view centre stays inside a cached area.
 * - Joins an identical request that is already in flight (deduplication).
 * - Aborts an in-flight request for a different area before starting the new one.
 * - Backs off after a total failure so a rate-limited (429) server is not hammered.
 */
export async function loadOsmBuildings(view: ViewBBox): Promise<{
  data: FeatureCollection<Polygon>
  info: OsmLoadInfo
  cacheHit: boolean
}> {
  const centerLng = (view.west + view.east) / 2
  const centerLat = (view.south + view.north) / 2
  const hit = findCovering(centerLng, centerLat)
  if (hit) return { data: hit.data, info: hit.info, cacheHit: true }

  const bbox = expand(view)
  const key = cacheKey(bbox)

  if (lastFailure && Date.now() - lastFailure.at < FAILURE_COOLDOWN_MS) {
    throw lastFailure.error
  }

  if (!inflight || inflight.key !== key) {
    inflight?.controller.abort()
    const controller = new AbortController()
    const promise = fetchBuildings(bbox, controller.signal)
    const current = { key, controller, promise }
    inflight = current
    const settle = () => {
      if (inflight === current) inflight = null
    }
    promise.then(settle, settle)
  }

  const request = inflight
  try {
    const { data, info } = await request.promise
    lastFailure = null
    cache.push({ bbox, data, info })
    if (cache.length > MAX_CACHE_ENTRIES) cache.shift()
    return { data, info, cacheHit: false }
  } catch (err) {
    if (!isAbort(err)) {
      lastFailure = { key, at: Date.now(), error: err instanceof Error ? err : new Error('OSM request failed') }
    }
    throw err
  }
}

/**
 * Asks the mirrors one after another. The next mirror starts when the previous one fails, or
 * after HEDGE_DELAY_MS if it is merely slow; the first good answer wins and the rest are aborted.
 */
async function fetchBuildings(bbox: ViewBBox, signal: AbortSignal): Promise<LoadResult> {
  const b = `${bbox.south},${bbox.west},${bbox.north},${bbox.east}`
  const query =
    `[out:json][timeout:${SERVER_TIMEOUT_S}];(` +
    `way["building"](${b});` +
    `way["building:part"](${b});` +
    `relation["building"]["type"="multipolygon"](${b});` +
    `);out geom qt;`
  const centre: Position = [(bbox.west + bbox.east) / 2, (bbox.south + bbox.north) / 2]

  const json = await fetchFromMirrors(query, signal)
  return toFeatureCollection(json, centre)
}

function fetchFromMirrors(query: string, outer: AbortSignal): Promise<OverpassResponse> {
  return new Promise((resolve, reject) => {
    if (outer.aborted) {
      reject(new DOMException('Aborted', 'AbortError'))
      return
    }
    const controllers: AbortController[] = []
    const errors: unknown[] = []
    let started = 0
    let failed = 0
    let done = false
    let hedgeTimer: ReturnType<typeof setTimeout> | undefined

    const finish = (action: () => void) => {
      if (done) return
      done = true
      clearTimeout(hedgeTimer)
      outer.removeEventListener('abort', onOuterAbort)
      for (const controller of controllers) controller.abort()
      action()
    }
    const onOuterAbort = () => finish(() => reject(new DOMException('Aborted', 'AbortError')))
    outer.addEventListener('abort', onOuterAbort)

    const startNext = () => {
      if (done || started >= ENDPOINTS.length) return
      const endpoint = ENDPOINTS[started++]
      const controller = new AbortController()
      controllers.push(controller)
      const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)
      clearTimeout(hedgeTimer)
      if (started < ENDPOINTS.length) hedgeTimer = setTimeout(startNext, HEDGE_DELAY_MS)

      requestMirror(endpoint, query, controller.signal)
        .then((json) => finish(() => resolve(json)))
        .catch((err) => {
          errors.push(err)
          failed += 1
          if (failed >= ENDPOINTS.length) {
            finish(() => reject(new Error(`All OSM mirrors failed (${failed})`)))
          } else {
            startNext()
          }
        })
        .finally(() => clearTimeout(timer))
    }

    startNext()
  })
}

async function requestMirror(endpoint: string, query: string, signal: AbortSignal): Promise<OverpassResponse> {
  const res = await fetch(endpoint, {
    method: 'POST',
    body: new URLSearchParams({ data: query }),
    signal,
  })
  if (!res.ok) throw new Error(`${endpoint} returned ${res.status}`)
  const text = await res.text()
  if (!text.trimStart().startsWith('{')) throw new Error(`${endpoint} did not return JSON`)
  return JSON.parse(text) as OverpassResponse
}

type OverpassNode = { lat: number; lon: number }

type OverpassElement = {
  type?: string
  tags?: Record<string, string>
  geometry?: OverpassNode[]
  members?: Array<{ type?: string; role?: string; geometry?: OverpassNode[] }>
}

type OverpassResponse = { elements?: OverpassElement[] }

type RawBuilding = {
  ring: Position[]
  tags: Record<string, string> | undefined
  isPart: boolean
}

function closeRing(ring: Position[]): Position[] | null {
  if (ring.length < 3) return null
  const first = ring[0]
  const last = ring[ring.length - 1]
  const closed = first[0] === last[0] && first[1] === last[1] ? ring : [...ring, [first[0], first[1]]]
  return closed.length >= 4 ? closed : null
}

/** Joins the open outer-way segments of a multipolygon relation into closed rings. */
function stitchRings(segments: Position[][]): Position[][] {
  const key = (p: Position) => `${p[0]},${p[1]}`
  const remaining = segments.filter((segment) => segment.length >= 2).map((segment) => [...segment])
  const rings: Position[][] = []

  while (remaining.length) {
    const current = remaining.shift() as Position[]
    let progressed = true
    while (key(current[0]) !== key(current[current.length - 1]) && progressed) {
      progressed = false
      const end = key(current[current.length - 1])
      for (let i = 0; i < remaining.length; i++) {
        const segment = remaining[i]
        if (key(segment[0]) === end) {
          current.push(...segment.slice(1))
        } else if (key(segment[segment.length - 1]) === end) {
          current.push(...[...segment].reverse().slice(1))
        } else {
          continue
        }
        remaining.splice(i, 1)
        progressed = true
        break
      }
    }
    if (key(current[0]) === key(current[current.length - 1])) {
      const ring = closeRing(current)
      if (ring) rings.push(ring)
    }
  }
  return rings
}

function toRaw(json: OverpassResponse): RawBuilding[] {
  const out: RawBuilding[] = []
  for (const element of json.elements ?? []) {
    const isPart = element.tags?.['building:part'] != null && element.tags?.building == null
    if (element.type === 'way' && element.geometry) {
      const ring = closeRing(element.geometry.map((node) => [node.lon, node.lat]))
      if (ring) out.push({ ring, tags: element.tags, isPart })
    } else if (element.type === 'relation' && element.members) {
      // Outer rings only; courtyards (inner rings) are not cut out of the extrusion.
      const outers = element.members
        .filter((member) => member.role === 'outer' && member.geometry)
        .map((member) => (member.geometry as OverpassNode[]).map((node) => [node.lon, node.lat]))
      for (const ring of stitchRings(outers)) out.push({ ring, tags: element.tags, isPart })
    }
  }
  return out
}

function ringBox(ring: Position[]): [number, number, number, number] {
  let west = Infinity
  let south = Infinity
  let east = -Infinity
  let north = -Infinity
  for (const [x, y] of ring) {
    if (x < west) west = x
    if (x > east) east = x
    if (y < south) south = y
    if (y > north) north = y
  }
  return [west, south, east, north]
}

function toFeatureCollection(json: OverpassResponse, centre: Position): LoadResult {
  const raw = toRaw(json)
  const parts = raw.filter((item) => item.isPart)
  const shells = raw.filter((item) => !item.isPart)

  // A building that is made of building:part pieces is drawn from its parts only,
  // otherwise the shell and its parts would overlap in the same space.
  const partPoints = parts.map((part) => ({ point: part.ring[0], part }))
  const shellsKept = shells.filter((shell) => {
    const [west, south, east, north] = ringBox(shell.ring)
    const polygon: Polygon = { type: 'Polygon', coordinates: [shell.ring] }
    return !partPoints.some(({ point }) => {
      if (point[0] < west || point[0] > east || point[1] < south || point[1] > north) return false
      return booleanPointInPolygon(point, polygon)
    })
  })

  const features: Feature<Polygon>[] = [...shellsKept, ...parts].map((item) => {
    const height = buildingHeightM(item.tags)
    const minHeight = Math.min(minHeightM(item.tags), Math.max(0, height.value - 0.5))
    return {
      type: 'Feature',
      properties: {
        height: height.value,
        minHeight,
        estimated: height.estimated,
        heightSource: height.source,
        part: item.isPart,
      },
      geometry: { type: 'Polygon', coordinates: [item.ring] },
    }
  })

  // When there are too many, keep the buildings nearest the view centre.
  const total = features.length
  const distance = (feature: Feature<Polygon>) => {
    const [west, south, east, north] = ringBox(feature.geometry.coordinates[0])
    return Math.hypot((west + east) / 2 - centre[0], (south + north) / 2 - centre[1])
  }
  const kept =
    total > MAX_FEATURES
      ? features
          .map((feature) => ({ feature, d: distance(feature) }))
          .sort((a, b) => a.d - b.d)
          .slice(0, MAX_FEATURES)
          .map((entry) => entry.feature)
      : features

  return {
    data: { type: 'FeatureCollection', features: kept },
    info: { loaded: kept.length, total, truncated: total > kept.length },
  }
}

function buildingHeightM(tags: Record<string, string> | undefined): {
  value: number
  estimated: boolean
  source: 'height' | 'levels' | 'default'
} {
  const rawHeight = Number.parseFloat(tags?.height ?? '')
  if (Number.isFinite(rawHeight) && rawHeight > 0) {
    return { value: Math.min(rawHeight, 400), estimated: false, source: 'height' }
  }
  const levels = Number.parseFloat(tags?.['building:levels'] ?? '')
  if (Number.isFinite(levels) && levels > 0) {
    return { value: Math.min(levels * 3, 400), estimated: true, source: 'levels' }
  }
  return { value: 10, estimated: true, source: 'default' }
}

function minHeightM(tags: Record<string, string> | undefined): number {
  const raw = Number.parseFloat(tags?.min_height ?? '')
  if (Number.isFinite(raw) && raw > 0) return raw
  const levels = Number.parseFloat(tags?.['building:min_level'] ?? '')
  if (Number.isFinite(levels) && levels > 0) return levels * 3
  return 0
}

export function emptyBuildings(): FeatureCollection<Polygon> {
  return empty
}

export function excludeBuildingsInsidePlot(
  buildings: FeatureCollection<Polygon>,
  plot: Polygon | null,
): FeatureCollection<Polygon> {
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

const boxCache = new WeakMap<Feature<Polygon>, [number, number, number, number]>()

function buildingBox(building: Feature<Polygon>): [number, number, number, number] {
  let box = boxCache.get(building)
  if (!box) {
    box = ringBox(building.geometry.coordinates[0] ?? [])
    boxCache.set(building, box)
  }
  return box
}
