import type { Feature, LineString, Polygon, Position } from 'geojson'
import { booleanPointInPolygon } from '@turf/boolean-point-in-polygon'

/**
 * Pure helpers that turn Overpass JSON (`out geom`) into GeoJSON, and GeoJSON building
 * footprints into the properties the map layers draw. No network or browser APIs here, so the
 * one-off extract script (scripts/extract-osm.ts) and the app share exactly the same code.
 */

type OverpassNode = { lat: number; lon: number }

type OverpassElement = {
  type?: string
  id?: number
  tags?: Record<string, string>
  geometry?: OverpassNode[]
  members?: Array<{ type?: string; role?: string; geometry?: OverpassNode[] }>
}

export type OverpassResponse = { elements?: OverpassElement[] }

/** The only OSM tags kept in the static extract (and read by the app). */
export const BUILDING_TAGS = ['building', 'building:levels', 'height', 'building:part', 'min_height', 'roof:shape'] as const
export const ROAD_TAGS = ['highway', 'width', 'lanes'] as const

export type OsmTags = Partial<Record<(typeof BUILDING_TAGS)[number] | (typeof ROAD_TAGS)[number], string>>

export type HeightSource = 'height' | 'levels' | 'default'

/** Default storey height used when only `building:levels` is known. */
export const LEVEL_HEIGHT_M = 3
/** Height used when a building has neither `height` nor `building:levels`. */
export const DEFAULT_HEIGHT_M = 10

function pick<K extends string>(tags: Record<string, string> | undefined, keys: readonly K[]): Partial<Record<K, string>> {
  const out: Partial<Record<K, string>> = {}
  for (const key of keys) {
    const value = tags?.[key]
    if (value != null && value !== '') out[key] = value
  }
  return out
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

const round6 = (n: number) => Math.round(n * 1e6) / 1e6

/** Building footprints (ways and multipolygon relations) with only the kept tags as properties. */
export function overpassToBuildings(json: OverpassResponse): Feature<Polygon, OsmTags>[] {
  const out: Feature<Polygon, OsmTags>[] = []
  const add = (ring: Position[], tags: Record<string, string> | undefined) => {
    out.push({
      type: 'Feature',
      properties: pick(tags, BUILDING_TAGS),
      geometry: { type: 'Polygon', coordinates: [ring.map(([x, y]) => [round6(x), round6(y)])] },
    })
  }
  for (const element of json.elements ?? []) {
    if (element.type === 'way' && element.geometry) {
      const ring = closeRing(element.geometry.map((node) => [node.lon, node.lat]))
      if (ring) add(ring, element.tags)
    } else if (element.type === 'relation' && element.members) {
      // Outer rings only; courtyards (inner rings) are not cut out of the extrusion.
      const outers = element.members
        .filter((member) => member.role === 'outer' && member.geometry)
        .map((member) => (member.geometry as OverpassNode[]).map((node) => [node.lon, node.lat]))
      for (const ring of stitchRings(outers)) add(ring, element.tags)
    }
  }
  return out
}

/** Road centre lines with only highway, width and lanes as properties. */
export function overpassToRoads(json: OverpassResponse): Feature<LineString, OsmTags>[] {
  const out: Feature<LineString, OsmTags>[] = []
  for (const element of json.elements ?? []) {
    if (element.type !== 'way' || !element.geometry || element.geometry.length < 2) continue
    if (!element.tags?.highway) continue
    out.push({
      type: 'Feature',
      properties: pick(element.tags, ROAD_TAGS),
      geometry: {
        type: 'LineString',
        coordinates: element.geometry.map((node) => [round6(node.lon), round6(node.lat)]),
      },
    })
  }
  return out
}

export function ringBox(ring: Position[]): [number, number, number, number] {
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

/**
 * Height rule: `height` tag as given, otherwise `building:levels` x 3 m, otherwise 10 m.
 * Anything not read from the `height` tag is flagged as estimated.
 */
export function buildingHeightM(tags: OsmTags | undefined): { value: number; estimated: boolean; source: HeightSource } {
  const rawHeight = Number.parseFloat(tags?.height ?? '')
  if (Number.isFinite(rawHeight) && rawHeight > 0) {
    return { value: Math.min(rawHeight, 400), estimated: false, source: 'height' }
  }
  const levels = Number.parseFloat(tags?.['building:levels'] ?? '')
  if (Number.isFinite(levels) && levels > 0) {
    return { value: Math.min(levels * LEVEL_HEIGHT_M, 400), estimated: true, source: 'levels' }
  }
  return { value: DEFAULT_HEIGHT_M, estimated: true, source: 'default' }
}

function minHeightM(tags: OsmTags | undefined): number {
  const raw = Number.parseFloat(tags?.min_height ?? '')
  if (Number.isFinite(raw) && raw > 0) return raw
  return 0
}

export type BuildingProps = {
  height: number
  minHeight: number
  estimated: boolean
  heightSource: HeightSource
  part: boolean
}

/** Adds the drawing properties (height, minHeight, estimated, part) to a footprint. */
export function withRenderProps(feature: Feature<Polygon, OsmTags>): Feature<Polygon, BuildingProps> {
  const tags = feature.properties
  const height = buildingHeightM(tags)
  return {
    type: 'Feature',
    properties: {
      height: height.value,
      minHeight: Math.min(minHeightM(tags), Math.max(0, height.value - 0.5)),
      estimated: height.estimated,
      heightSource: height.source,
      part: tags?.['building:part'] != null && tags?.building == null,
    },
    geometry: feature.geometry,
  }
}

/**
 * A building that is made of building:part pieces is drawn from its parts only, otherwise the
 * outline and its parts would overlap in the same space.
 */
export function dropShellsWithParts<T extends Feature<Polygon, BuildingProps>>(features: T[]): T[] {
  const parts = features.filter((f) => f.properties.part)
  if (!parts.length) return features
  const points = parts.map((part) => part.geometry.coordinates[0][0])
  return features.filter((feature) => {
    if (feature.properties.part) return true
    const ring = feature.geometry.coordinates[0]
    const [west, south, east, north] = ringBox(ring)
    return !points.some((point) => {
      if (point[0] < west || point[0] > east || point[1] < south || point[1] > north) return false
      return booleanPointInPolygon(point, feature.geometry)
    })
  })
}
