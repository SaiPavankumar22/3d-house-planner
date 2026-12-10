import type { Polygon, Position } from 'geojson'

/** Normalize GeoJSON winding: outer ring CCW, holes CW. */
export function normalizePolygonWinding(polygon: Polygon): Polygon {
  const rings = polygon.coordinates.map((ring, index) => {
    const closed = closeRing(ring)
    const ccw = signedArea(closed) >= 0
    const shouldBeCcw = index === 0
    if (ccw === shouldBeCcw) return closed
    return closeRing(closed.slice().reverse())
  })
  return { type: 'Polygon', coordinates: rings }
}

function signedArea(ring: Position[]): number {
  let total = 0
  for (let index = 0; index < ring.length - 1; index += 1) {
    const current = ring[index]
    const next = ring[index + 1]
    total += current[0] * next[1] - next[0] * current[1]
  }
  return total / 2
}

function closeRing(ring: Position[]): Position[] {
  if (ring.length === 0) return []
  const copy = ring.slice()
  const first = copy[0]
  const last = copy[copy.length - 1]
  if (first[0] !== last[0] || first[1] !== last[1]) copy.push([first[0], first[1]])
  return copy
}
