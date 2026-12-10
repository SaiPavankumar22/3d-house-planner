import type { Polygon, Position } from 'geojson'

type XY = { x: number; y: number }

const M_PER_DEG_LAT = 110540

function metersPerDegLng(latDeg: number): number {
  return 111320 * Math.cos((latDeg * Math.PI) / 180)
}

function toLocal(lng: number, lat: number, originLng: number, originLat: number): XY {
  return {
    x: (lng - originLng) * metersPerDegLng(originLat),
    y: (lat - originLat) * M_PER_DEG_LAT,
  }
}

function toLngLat(point: XY, originLng: number, originLat: number): Position {
  return [
    originLng + point.x / metersPerDegLng(originLat),
    originLat + point.y / M_PER_DEG_LAT,
  ]
}

function signedArea(ring: XY[]): number {
  let sum = 0
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]
    const b = ring[(i + 1) % ring.length]
    sum += a.x * b.y - b.x * a.y
  }
  return sum / 2
}

function ringOrigin(ring: Position[]): { lng: number; lat: number } {
  let lng = 0
  let lat = 0
  const n = ring.length > 1 && samePoint(ring[0], ring[ring.length - 1])
    ? ring.length - 1
    : ring.length
  for (let i = 0; i < n; i++) {
    lng += ring[i][0]
    lat += ring[i][1]
  }
  return { lng: lng / n, lat: lat / n }
}

function samePoint(a: Position, b: Position): boolean {
  return a[0] === b[0] && a[1] === b[1]
}

function openRing(ring: Position[]): Position[] {
  if (ring.length > 1 && samePoint(ring[0], ring[ring.length - 1])) {
    return ring.slice(0, -1)
  }
  return ring.slice()
}

function ccwRingWithFront(
  ring: XY[],
  frontEdgeIndex: number,
): { ring: XY[]; frontEdgeIndex: number } {
  const n = ring.length
  const front = ((frontEdgeIndex % n) + n) % n
  if (signedArea(ring) >= 0) return { ring, frontEdgeIndex: front }
  // Reversing vertices maps original edge k to edge (n - 2 - k).
  const reversed = ring.slice().reverse()
  return { ring: reversed, frontEdgeIndex: (n - 2 - front + n) % n }
}

/** Inward offset (meters) for each open-ring edge. Front grows with road width. */
export function setbacksForEdges(
  edgeCount: number,
  frontEdgeIndex: number,
  frontM: number,
  sideM: number,
  rearM: number,
  ring: XY[],
): number[] {
  const setbacks = new Array<number>(edgeCount).fill(sideM)
  const front = ((frontEdgeIndex % edgeCount) + edgeCount) % edgeCount
  setbacks[front] = frontM

  const frontOut = outwardNormal(ring[front], ring[(front + 1) % edgeCount])
  let rear = -1
  let best = -Infinity
  for (let i = 0; i < edgeCount; i++) {
    if (i === front) continue
    const outward = outwardNormal(ring[i], ring[(i + 1) % edgeCount])
    const alignment = -(outward.x * frontOut.x + outward.y * frontOut.y)
    if (alignment > best) {
      best = alignment
      rear = i
    }
  }
  if (rear >= 0) setbacks[rear] = rearM
  return setbacks
}

function outwardNormal(a: XY, b: XY): XY {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const len = Math.hypot(dx, dy) || 1
  // CCW ring: inward is left of travel, so outward is right = (dy, -dx)
  return { x: dy / len, y: -dx / len }
}

function clipHalfPlane(poly: XY[], px: number, py: number, nx: number, ny: number): XY[] {
  if (poly.length === 0) return []
  const inside = (p: XY) => (p.x - px) * nx + (p.y - py) * ny >= -1e-4
  const out: XY[] = []
  for (let i = 0; i < poly.length; i++) {
    const prev = poly[(i + poly.length - 1) % poly.length]
    const cur = poly[i]
    const prevIn = inside(prev)
    const curIn = inside(cur)
    if (curIn) {
      if (!prevIn) out.push(intersect(prev, cur, px, py, nx, ny))
      out.push(cur)
    } else if (prevIn) {
      out.push(intersect(prev, cur, px, py, nx, ny))
    }
  }
  return dedupe(out)
}

function intersect(a: XY, b: XY, px: number, py: number, nx: number, ny: number): XY {
  const da = (a.x - px) * nx + (a.y - py) * ny
  const db = (b.x - px) * nx + (b.y - py) * ny
  const denom = da - db
  const t = Math.abs(denom) < 1e-12 ? 0 : da / denom
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }
}

function dedupe(ring: XY[]): XY[] {
  const out: XY[] = []
  for (const point of ring) {
    const prev = out[out.length - 1]
    if (!prev || Math.hypot(point.x - prev.x, point.y - prev.y) > 0.05) {
      out.push(point)
    }
  }
  if (out.length > 1) {
    const first = out[0]
    const last = out[out.length - 1]
    if (Math.hypot(first.x - last.x, first.y - last.y) <= 0.05) out.pop()
  }
  return out
}

/**
 * Build the setback footprint. Distances are meters.
 * Front / side / rear are assigned on the CCW ring so a clockwise GeoJSON
 * ring still insets the edge the user picked.
 */
export function footprintAfterSetbacks(
  polygon: Polygon,
  frontEdgeIndex: number,
  frontM: number,
  sideM: number,
  rearM: number,
): Polygon | null {
  const source = openRing(polygon.coordinates[0] ?? [])
  if (source.length < 3) return null
  const origin = ringOrigin(source)
  const local = source.map((p) => toLocal(p[0], p[1], origin.lng, origin.lat))
  const normalized = ccwRingWithFront(local, frontEdgeIndex)
  const distances = setbacksForEdges(
    normalized.ring.length,
    normalized.frontEdgeIndex,
    frontM,
    sideM,
    rearM,
    normalized.ring,
  )
  return insetLocalRing(normalized.ring, distances, origin.lng, origin.lat)
}

/**
 * Inset a polygon by a distance per edge (meters), using half-planes in a
 * local equirectangular frame at the ring centroid (site-scale stand-in for UTM47N).
 */
export function insetPolygon(polygon: Polygon, setbackPerEdgeM: number[]): Polygon | null {
  const source = openRing(polygon.coordinates[0] ?? [])
  if (source.length < 3 || setbackPerEdgeM.length !== source.length) return null

  const origin = ringOrigin(source)
  let local = source.map((p) => toLocal(p[0], p[1], origin.lng, origin.lat))
  let setbacks = setbackPerEdgeM.slice()

  if (signedArea(local) < 0) {
    local.reverse()
    setbacks.reverse()
  }

  return insetLocalRing(local, setbacks, origin.lng, origin.lat)
}

function insetLocalRing(
  original: XY[],
  setbacks: number[],
  originLng: number,
  originLat: number,
): Polygon | null {
  let current = original.slice()

  for (let i = 0; i < original.length; i++) {
    const a = original[i]
    const b = original[(i + 1) % original.length]
    const dx = b.x - a.x
    const dy = b.y - a.y
    const len = Math.hypot(dx, dy)
    if (len < 1e-6) continue
    const nx = -dy / len
    const ny = dx / len
    const distance = Math.max(0, setbacks[i] ?? 0)
    current = clipHalfPlane(current, a.x + nx * distance, a.y + ny * distance, nx, ny)
    if (current.length < 3) return null
  }

  const coordinates = current.map((p) => toLngLat(p, originLng, originLat))
  coordinates.push(coordinates[0])
  return { type: 'Polygon', coordinates: [coordinates] }
}

export function localRing(polygon: Polygon): XY[] {
  const source = openRing(polygon.coordinates[0] ?? [])
  const origin = ringOrigin(source)
  let local = source.map((p) => toLocal(p[0], p[1], origin.lng, origin.lat))
  if (signedArea(local) < 0) local = local.slice().reverse()
  return local
}

/** Axis-aligned width of the plot in the local meter frame. */
export function minAxisWidthM(polygon: Polygon): number {
  const ring = localRing(polygon)
  if (ring.length === 0) return 0
  let minX = Infinity
  let maxX = -Infinity
  let minY = Infinity
  let maxY = -Infinity
  for (const p of ring) {
    minX = Math.min(minX, p.x)
    maxX = Math.max(maxX, p.x)
    minY = Math.min(minY, p.y)
    maxY = Math.max(maxY, p.y)
  }
  return Math.min(maxX - minX, maxY - minY)
}

/**
 * Verified MR 55 Clauses 44-46 sloped height plane: at any point the building
 * height may not exceed 2 x the horizontal distance to the opposite road boundary.
 * The chosen front edge is the road edge and `roadWidthM` is the road reserve, so the
 * distance to the opposite boundary at a point is `roadWidthM + depth into the plot`.
 * Returns the plane height (m) at any lng/lat, or null if the plot is invalid.
 */
export function createHeightPlane(
  plot: Polygon,
  frontEdgeIndex: number,
  roadWidthM: number,
): ((lng: number, lat: number) => number) | null {
  const source = openRing(plot.coordinates[0] ?? [])
  if (source.length < 3) return null
  const origin = ringOrigin(source)
  const local = source.map((point) => toLocal(point[0], point[1], origin.lng, origin.lat))
  const normalized = ccwRingWithFront(local, frontEdgeIndex)
  const front = normalized.frontEdgeIndex
  const a = normalized.ring[front]
  const b = normalized.ring[(front + 1) % normalized.ring.length]
  const dx = b.x - a.x
  const dy = b.y - a.y
  const length = Math.hypot(dx, dy) || 1
  const inward = { x: -dy / length, y: dx / length }
  return (lng, lat) => {
    const point = toLocal(lng, lat, origin.lng, origin.lat)
    const depth = (point.x - a.x) * inward.x + (point.y - a.y) * inward.y
    return 2 * Math.max(0, roadWidthM + depth)
  }
}

/**
 * Highest uniform-height building the plane allows on this footprint: the plane at the
 * footprint corner nearest the road. This is the worst case; a taller building would
 * poke through the plane at that corner.
 */
export function heightPlaneLimitM(
  plot: Polygon,
  footprint: Polygon | null,
  frontEdgeIndex: number,
  roadWidthM: number,
): number {
  if (!footprint) return 0
  const plane = createHeightPlane(plot, frontEdgeIndex, roadWidthM)
  const built = openRing(footprint.coordinates[0] ?? [])
  if (!plane || built.length < 3) return 0
  return Math.max(0, Math.min(...built.map((point) => plane(point[0], point[1]))))
}