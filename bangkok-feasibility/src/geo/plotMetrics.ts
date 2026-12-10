import { area } from '@turf/turf'
import type { Feature, LineString, Polygon, Position } from 'geojson'

/** Closed ring → edge count excluding closing duplicate. */
export function ringEdgeCount(ring: Position[]): number {
  if (ring.length < 4) return 0
  return ring.length - 1
}

export function plotAreaM2(polygon: Polygon): number {
  return area(polygon)
}

export function edgeAsLineString(
  ring: Position[],
  edgeIndex: number,
): LineString | null {
  const n = ringEdgeCount(ring)
  if (n === 0 || edgeIndex < 0 || edgeIndex >= n) return null
  return {
    type: 'LineString',
    coordinates: [ring[edgeIndex], ring[edgeIndex + 1]],
  }
}

export function nearestEdgeIndex(
  ring: Position[],
  lngLat: [number, number],
): number {
  const n = ringEdgeCount(ring)
  if (n === 0) return -1

  let best = 0
  let bestDist = Number.POSITIVE_INFINITY
  const [px, py] = lngLat

  for (let i = 0; i < n; i++) {
    const [ax, ay] = ring[i]
    const [bx, by] = ring[i + 1]
    const dist = pointToSegmentDistance(px, py, ax, ay, bx, by)
    if (dist < bestDist) {
      bestDist = dist
      best = i
    }
  }
  return best
}

function pointToSegmentDistance(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): number {
  const dx = bx - ax
  const dy = by - ay
  if (dx === 0 && dy === 0) {
    return Math.hypot(px - ax, py - ay)
  }
  const t = Math.max(
    0,
    Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)),
  )
  const qx = ax + t * dx
  const qy = ay + t * dy
  return Math.hypot(px - qx, py - qy)
}

/** Two ring vertices (lng/lat) that describe one plot edge. */
export type EdgeCoords = [Position, Position]

export function edgeCoords(ring: Position[], edgeIndex: number): EdgeCoords | null {
  const n = ringEdgeCount(ring)
  if (n === 0 || edgeIndex < 0 || edgeIndex >= n) return null
  return [ring[edgeIndex], ring[edgeIndex + 1]]
}

const M_PER_DEG_LAT = 110_574
const M_PER_DEG_LNG_AT_EQUATOR = 111_320

/** Local metres relative to a reference latitude; fine for plot-sized distances. */
function toMetres(point: Position, refLat: number): [number, number] {
  return [
    point[0] * M_PER_DEG_LNG_AT_EQUATOR * Math.cos((refLat * Math.PI) / 180),
    point[1] * M_PER_DEG_LAT,
  ]
}

/**
 * After the plot was edited, find which edge of the new ring is the previously
 * chosen road edge. The old edge midpoint must lie close to exactly one new edge;
 * if the edge moved too far (or was deleted) the choice is dropped (null) so the
 * user picks it again instead of silently getting a different road edge.
 */
export function rematchFrontEdge(
  ring: Position[],
  previous: EdgeCoords,
): { index: number; coords: EdgeCoords } | null {
  const n = ringEdgeCount(ring)
  if (n === 0) return null
  const refLat = (previous[0][1] + previous[1][1]) / 2
  const [ax, ay] = toMetres(previous[0], refLat)
  const [bx, by] = toMetres(previous[1], refLat)
  const mid: [number, number] = [(ax + bx) / 2, (ay + by) / 2]
  const previousLength = Math.hypot(bx - ax, by - ay)
  const tolerance = Math.max(8, previousLength * 0.25)

  let best = -1
  let bestDist = Number.POSITIVE_INFINITY
  for (let i = 0; i < n; i++) {
    const [cx, cy] = toMetres(ring[i], refLat)
    const [dx, dy] = toMetres(ring[i + 1], refLat)
    const dist = pointToSegmentDistance(mid[0], mid[1], cx, cy, dx, dy)
    if (dist < bestDist) {
      bestDist = dist
      best = i
    }
  }
  if (best < 0 || bestDist > tolerance) return null
  return { index: best, coords: [ring[best], ring[best + 1]] }
}

export function frontEdgeFeature(
  polygon: Polygon,
  edgeIndex: number,
): Feature<LineString> | null {
  const ring = polygon.coordinates[0]
  const geometry = edgeAsLineString(ring, edgeIndex)
  if (!geometry) return null
  return {
    type: 'Feature',
    properties: { role: 'front-edge', edgeIndex },
    geometry,
  }
}
