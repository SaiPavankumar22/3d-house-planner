import type { Feature, FeatureCollection, Polygon } from 'geojson'
import { booleanIntersects } from '@turf/turf'

export type ViewBBox = {
  west: number
  south: number
  east: number
  north: number
}

type CacheEntry = {
  bbox: ViewBBox
  data: FeatureCollection<Polygon>
}

const ENDPOINTS = [
  'https://overpass.openstreetmap.fr/api/interpreter',
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
]

const PAD_DEG = 0.0015
const MAX_FEATURES = 500

let cache: CacheEntry | null = null
let inflightKey: string | null = null
let inflight: Promise<FeatureCollection<Polygon>> | null = null

const empty: FeatureCollection<Polygon> = { type: 'FeatureCollection', features: [] }

export function centerInsideCache(lng: number, lat: number): boolean {
  if (!cache) return false
  const { west, south, east, north } = cache.bbox
  return lng >= west && lng <= east && lat >= south && lat <= north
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
  cacheHit: boolean
}> {
  const centerLng = (view.west + view.east) / 2
  const centerLat = (view.south + view.north) / 2
  if (centerInsideCache(centerLng, centerLat) && cache) {
    return { data: cache.data, cacheHit: true }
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

  const data = await inflight
  cache = { bbox, data }
  return { data, cacheHit: false }
}

async function fetchBuildings(bbox: ViewBBox): Promise<FeatureCollection<Polygon>> {
  const query = `[out:json][timeout:25];way["building"](${bbox.south},${bbox.west},${bbox.north},${bbox.east});out geom;`
  const body = new URLSearchParams({ data: query })
  let lastError: unknown = null

  for (const endpoint of ENDPOINTS) {
    try {
      const res = await fetch(endpoint, { method: 'POST', body })
      if (!res.ok) throw new Error(`${endpoint} returned ${res.status}`)
      const text = await res.text()
      if (!text.trimStart().startsWith('{')) {
        throw new Error(`${endpoint} did not return JSON`)
      }
      const json = JSON.parse(text) as OverpassResponse
      return toFeatureCollection(json)
    } catch (err) {
      lastError = err
    }
  }

  throw lastError instanceof Error ? lastError : new Error('OSM context request failed')
}

type OverpassResponse = {
  elements?: Array<{
    type?: string
    tags?: Record<string, string>
    geometry?: Array<{ lat: number; lon: number }>
  }>
}

function toFeatureCollection(json: OverpassResponse): FeatureCollection<Polygon> {
  const features: Feature<Polygon>[] = []
  for (const element of json.elements ?? []) {
    if (element.type !== 'way' || !element.geometry || element.geometry.length < 3) continue
    const ring = element.geometry.map((node) => [node.lon, node.lat])
    const first = ring[0]
    const last = ring[ring.length - 1]
    if (first[0] !== last[0] || first[1] !== last[1]) ring.push([first[0], first[1]])
    if (ring.length < 4) continue
    const height = buildingHeightM(element.tags)
    features.push({
      type: 'Feature',
      properties: {
        height: height.value,
        estimated: height.estimated,
        heightSource: height.source,
      },
      geometry: { type: 'Polygon', coordinates: [ring] },
    })
    if (features.length >= MAX_FEATURES) break
  }
  return { type: 'FeatureCollection', features }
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

export function emptyBuildings(): FeatureCollection<Polygon> {
  return empty
}

export function excludeBuildingsInsidePlot(
  buildings: FeatureCollection<Polygon>,
  plot: Polygon | null,
): FeatureCollection<Polygon> {
  if (!plot) return buildings
  return {
    type: 'FeatureCollection',
    features: buildings.features.filter((building) => !booleanIntersects(building, plot)),
  }
}
