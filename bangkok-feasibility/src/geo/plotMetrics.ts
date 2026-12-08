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
