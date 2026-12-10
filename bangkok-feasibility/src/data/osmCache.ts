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

const ENDPOINTS = [
  'https://overpass.openstreetmap.fr/api/interpreter',
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
]

const PAD_DEG = 0.0015
const MAX_FEATURES = 500
/** Per-mirror request limit. All mirrors run in parallel, so one attempt is bounded by this. */
const REQUEST_TIMEOUT_MS = 10_000
const MAX_ATTEMPTS = 2
const RETRY_DELAY_MS = 1_000

type LoadResult = { data: FeatureCollection<Polygon>; info: OsmLoadInfo }

let cache: CacheEntry | null = null
let inflightKey: string | null = null
let inflight: Promise<LoadResult> | null = null

const empty: FeatureCollection<Polygon> = { type: 'FeatureCollection', features: [] }

export function centerInsideCache(lng: number, lat: number): boolean {
  if (!cache) return false
  const { west, south, east, north } = cache.bbox
  return lng >= west && lng <= east && lat >= south && lat <= north
}

/** Forget the cached area so the next load asks the servers again. */
export function clearOsmCache(): void {
  cache = null
}

function expand(view: ViewBBox): ViewBBox {
  return {
    west: view.west - PAD_DEG,
    south: view.south - PAD_DEG,
    east: view.east + PAD_DEG,
    north: view.north + PAD_DEG,
  }
}

function cacheKey(bbox: ViewBBox): string {
  const r = (n: number) => n.toFixed(4)
  return `${r(bbox.west)},${r(bbox.south)},${r(bbox.east)},${r(bbox.north)}`
}

/**
 * OSM building footprints for the current map view.
 * Reuses the in-memory result while the view center stays inside the cached bbox.
 */
export async function loadOsmBuildings(view: ViewBBox): Promise<{
  data: FeatureCollection<Polygon>
  info: OsmLoadInfo
  cacheHit: boolean
}> {
  const centerLng = (view.west + view.east) / 2
  const centerLat = (view.south + view.north) / 2
  if (centerInsideCache(centerLng, centerLat) && cache) {
    return { data: cache.data, info: cache.info, cacheHit: true }
  }

  const bbox = expand(view)
  const key = cacheKey(bbox)
  if (!inflight || inflightKey !== key) {
    inflightKey = key
    inflight = fetchBuildings(bbox).finally(() => {
      if (inflightKey === key) {
        inflight = null
        inflightKey = null
      }
    })
  }

  const { data, info } = await inflight
  cache = { bbox, data, info }
  return { data, info, cacheHit: false }
}

/**
 * Tries every mirror in parallel (first good answer wins, the rest are aborted), so a
 * hung mirror cannot block the load. A failed round is retried once after a short backoff.
 */
async function fetchBuildings(bbox: ViewBBox): Promise<LoadResult> {
  const b = `${bbox.south},${bbox.west},${bbox.north},${bbox.east}`
  const query =
    `[out:json][timeout:10];(` +
    `way["building"](${b});` +
    `way["building:part"](${b});` +
    `relation["building"]["type"="multipolygon"](${b});` +
    `);out geom qt;`
  const centre: Position = [(bbox.west + bbox.east) / 2, (bbox.south + bbox.north) / 2]
  let lastError: unknown = null

  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    if (attempt > 0) await sleep(RETRY_DELAY_MS * attempt)
    try {
      const json = await fetchFromAnyMirror(query)
      return toFeatureCollection(json, centre)
    } catch (err) {
      lastError = err
    }
  }

  if (lastError instanceof AggregateError) {
    throw new Error(`All OSM mirrors failed (${lastError.errors.length})`)
  }
  throw lastError instanceof Error ? lastError : new Error('OSM context request failed')
}

async function fetchFromAnyMirror(query: string): Promise<OverpassResponse> {
  const controllers = ENDPOINTS.map(() => new AbortController())
  const requests = ENDPOINTS.map(async (endpoint, index) => {
    const timer = setTimeout(() => controllers[index].abort(), REQUEST_TIMEOUT_MS)
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        body: new URLSearchParams({ data: query }),
        signal: controllers[index].signal,
      })
      if (!res.ok) throw new Error(`${endpoint} returned ${res.status}`)
      const text = await res.text()
      if (!text.trimStart().startsWith('{')) {
        throw new Error(`${endpoint} did not return JSON`)
      }
      return JSON.parse(text) as OverpassResponse
    } finally {
      clearTimeout(timer)
    }
  })
  try {
    return await Promise.any(requests)
  } finally {
    for (const controller of controllers) controller.abort()
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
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
