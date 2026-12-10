import type { Polygon, Position } from 'geojson'
import { normalizePolygonWinding } from '../geo/polygonGeometry'
import {
  BoxGeometry,
  BufferGeometry,
  Color,
  DoubleSide,
  EdgesGeometry,
  ExtrudeGeometry,
  Float32BufferAttribute,
  Group,
  InstancedMesh,
  LineBasicMaterial,
  LineSegments,
  Material,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  Path,
  Shape,
} from 'three'

export type BuildingLook = 'apartment' | 'house' | 'shophouse'
/** Two plot vertices (lng/lat) of the edge that faces the road. */
export type FrontEdge = [Position, Position] | null

type XY = [number, number]

type Edge = {
  a: XY
  b: XY
  len: number
  /** unit vector along the edge (ring is CCW) */
  ux: number
  uy: number
  /** unit outward normal */
  nx: number
  ny: number
  angle: number
}

const M_PER_DEG_LAT = 110540
/** Small lift so the mass never z-fights with the ground overlays. */
const BASE_Z = 0.15
const FLOOR_M = 3.2
const SHOP_GROUND_M = 4.5

const dummy = new Object3D()

/**
 * Generates a recognisable 3D model that follows the real (possibly irregular)
 * footprint. All detail (windows, ledges, balconies, storefront, roofs) is placed
 * along the actual polygon edges, not an axis-aligned bounding box.
 *
 * Height rule (MR 55 Cl. 44): for gable/hip roofs the height is measured to the
 * top of the highest floor wall, so `heightM` is the wall height and the roof
 * sits above it.
 */
export function createBuildingLook(
  polygon: Polygon,
  heightM: number,
  color: string,
  look: BuildingLook,
  frontEdge: FrontEdge = null,
): { group: Group; originLng: number; originLat: number } | null {
  const normalized = normalizePolygonWinding(polygon)
  const ring = openRing(normalized.coordinates[0] ?? [])
  if (ring.length < 3 || heightM <= 0) return null

  const originLng = ring.reduce((sum, point) => sum + point[0], 0) / ring.length
  const originLat = ring.reduce((sum, point) => sum + point[1], 0) / ring.length
  const metersPerDegLng = 111320 * Math.cos((originLat * Math.PI) / 180)
  const toLocal = (point: Position): XY => [
    (point[0] - originLng) * metersPerDegLng,
    (point[1] - originLat) * M_PER_DEG_LAT,
  ]
  const rings = normalized.coordinates.map((sourceRing) => openRing(sourceRing).map(toLocal))
  const outer = rings[0]
  const edges = buildEdges(outer)
  const frontIndex = pickFrontEdge(edges, frontEdge ? [toLocal(frontEdge[0]), toLocal(frontEdge[1])] : null)
  const centre = centroid(outer)

  const group = new Group()
  const edgeMaterial = new LineBasicMaterial({ color: '#2b3633', transparent: true, opacity: 0.55 })
  const design = new Color(color)
  const palette = createPalette(design)
  const ctx: Ctx = { group, edgeMaterial, rings, outer, edges, frontIndex, centre }

  if (look === 'house') buildHouse(ctx, heightM, palette)
  else if (look === 'apartment') buildApartment(ctx, heightM, palette)
  else buildShophouse(ctx, heightM, palette)

  group.traverse((child) => {
    child.frustumCulled = false
  })
  return { group, originLng, originLat }
}

type Ctx = {
  group: Group
  edgeMaterial: LineBasicMaterial
  rings: XY[][]
  outer: XY[]
  edges: Edge[]
  frontIndex: number
  centre: XY
}

type Palette = ReturnType<typeof createPalette>

function createPalette(design: Color) {
  const tint = (hex: string, amount: number) =>
    new Color(hex).lerp(design, amount).getStyle()
  return {
    concrete: tint('#c4bfb2', 0.12),
    glassWall: tint('#8fb0c0', 0.28),
    houseWall: tint('#efe0c6', 0.1),
    shopWall: tint('#e4d8c3', 0.1),
    roofTile: '#a8452a',
    window: '#274a60',
    windowLight: '#7fc3dc',
    slab: '#f4f4ef',
    band: '#c9b693',
    dark: '#4b5350',
    door: '#5a3a24',
    accent: tint('#d9822b', 0.15),
    accentAlt: '#fbf1dc',
    design: design.getStyle(),
  }
}

/* ------------------------------------------------------------------ */
/* Condo / apartment: podium + glass tower, floor slabs, balconies,    */
/* rooftop core and mechanical penthouse.                              */
/* ------------------------------------------------------------------ */
function buildApartment(ctx: Ctx, heightM: number, p: Palette): void {
  const { group, edgeMaterial, rings, edges, frontIndex, centre } = ctx
  const podiumH = Math.min(SHOP_GROUND_M, heightM)
  const towerH = heightM - podiumH
  const hasTower = towerH >= FLOOR_M * 0.9

  // Podium (full plot-envelope footprint): concrete with ground-floor glazing.
  addExtrusion(group, shapeFromRings(rings, 1, centre), podiumH, mat(p.concrete, 0.8), BASE_Z, edgeMaterial)
  addPanels(group, edges, {
    mat: mat(p.window, 0.15),
    z: [BASE_Z + 0.5],
    height: Math.max(1.2, podiumH - 1.2),
    width: 2.4,
    pitch: 3.4,
    offset: 0.07,
  })
  addDoor(group, edges[frontIndex], p, 2.6)

  if (!hasTower) {
    parapet(group, ctx.outer, centre, BASE_Z + heightM, 0.8, mat(p.slab, 0.6))
    rooftopUnits(group, ctx.outer, centre, BASE_Z + heightM, p)
    return
  }

  // Tower: inset glass volume above the podium.
  const inset = 0.84
  const towerRings = rings.map((r) => r.map(([x, y]): XY => scaleAbout([x, y], centre, inset)))
  const towerEdges = buildEdges(towerRings[0])
  const towerBase = BASE_Z + podiumH
  addExtrusion(group, shapeFromRings(towerRings, 1, centre), towerH, mat(p.glassWall, 0.35), towerBase, edgeMaterial)

  const floors = Math.max(1, Math.round(towerH / FLOOR_M))
  const floorH = towerH / floors

  // Glazing ribbons on every floor and every tower face.
  addPanels(group, towerEdges, {
    mat: mat(p.window, 0.12),
    z: range(floors).map((f) => towerBase + f * floorH + floorH * 0.28),
    height: floorH * 0.5,
    width: 0,
    ribbon: 0.84,
    pitch: 0,
    offset: 0.08,
    skipShorterThan: 3,
  })

  // White floor slabs / ledges per level.
  addBands(group, towerEdges, {
    mat: mat(p.slab, 0.55),
    z: range(floors + 1).map((f) => towerBase + f * floorH - 0.12),
    height: 0.24,
    depth: 0.5,
  })

  // Balconies on the front and rear faces.
  const rearIndex = oppositeEdge(towerEdges, frontIndex)
  const balcony = new BoxGeometry(1, 1.3, 0.14)
  const rail = new BoxGeometry(1, 0.06, 0.9)
  const balconyMats: Matrix4[] = []
  const railMats: Matrix4[] = []
  for (const index of [frontIndex, rearIndex]) {
    const edge = towerEdges[index]
    if (!edge || edge.len < 5) continue
    const cols = Math.max(1, Math.floor((edge.len - 1.5) / 4.2))
    const start = edge.len / 2 - ((cols - 1) * 4.2) / 2
    for (let f = 1; f < floors; f += 1) {
      for (let c = 0; c < cols; c += 1) {
        const z = towerBase + f * floorH
        balconyMats.push(edgeMatrix(edge, start + c * 4.2, 0.7, z + 0.07, 2.8, 1))
        railMats.push(edgeMatrix(edge, start + c * 4.2, 1.32, z + 0.55, 2.8, 1))
      }
    }
  }
  addInstanced(group, balcony, mat(p.slab, 0.6), balconyMats)
  addInstanced(group, rail, matGlass(p.windowLight), railMats)

  // Rooftop: parapet, lift core, mechanical penthouse.
  const topZ = towerBase + towerH
  parapet(group, towerRings[0], centre, topZ, 0.9, mat(p.slab, 0.6))
  const span = Math.min(...boxSpan(towerRings[0]))
  const coreSize = Math.max(3, span * 0.3)
  const core = new Mesh(new BoxGeometry(coreSize, coreSize, 3), mat(p.dark, 0.7))
  core.position.set(centre[0], centre[1], topZ + 1.5)
  group.add(core)
  const mech = new Mesh(new BoxGeometry(coreSize * 0.6, coreSize * 0.5, 1.6), mat(p.concrete, 0.8))
  mech.position.set(centre[0] + coreSize * 0.9, centre[1] - coreSize * 0.4, topZ + 0.8)
  group.add(mech)
}

/* ------------------------------------------------------------------ */
/* House / townhouse: warm walls, window bands, hipped tile roof.      */
/* ------------------------------------------------------------------ */
function buildHouse(ctx: Ctx, heightM: number, p: Palette): void {
  const { group, edgeMaterial, rings, outer, edges, frontIndex, centre } = ctx
  const floors = Math.max(1, Math.round(heightM / FLOOR_M))
  const floorH = heightM / floors

  addExtrusion(group, shapeFromRings(rings, 1, centre), heightM, mat(p.houseWall, 0.85), BASE_Z, edgeMaterial)

  // Plinth and floor-division bands.
  addBands(group, edges, {
    mat: mat(p.band, 0.8),
    z: range(floors + 1).map((f) => BASE_Z + f * floorH - (f === floors ? 0.1 : 0)),
    height: 0.22,
    depth: 0.18,
  })

  // Window rows with lighter frames, doors on the road-facing wall.
  const zs = range(floors).map((f) => BASE_Z + f * floorH + floorH * 0.34)
  addPanels(group, edges, {
    mat: mat(p.slab, 0.7),
    z: zs,
    height: floorH * 0.5 + 0.2,
    width: 1.6,
    pitch: 3.2,
    offset: 0.06,
    extra: 0.2,
  })
  addPanels(group, edges, {
    mat: mat(p.window, 0.12),
    z: zs,
    height: floorH * 0.5,
    width: 1.4,
    pitch: 3.2,
    offset: 0.11,
  })
  addDoor(group, edges[frontIndex], p, 3)

  // Hipped roof that follows the footprint, sitting on top of the wall height.
  const ridgeAxis = longestEdgeAxis(edges)
  const rise = clamp(Math.min(...boxSpan(outer)) * 0.3, 1.8, 4.5)
  hipRoof(group, outer, centre, ridgeAxis, BASE_Z + heightM, rise, 0.7, mat(p.roofTile, 0.75), edgeMaterial)

  // Chimney.
  const chimney = new Mesh(new BoxGeometry(0.9, 0.9, rise + 1.4), mat(p.dark, 0.9))
  chimney.position.set(
    centre[0] - ridgeAxis[0] * 1.2,
    centre[1] - ridgeAxis[1] * 1.2,
    BASE_Z + heightM + (rise + 1.4) / 2,
  )
  group.add(chimney)
}

/* ------------------------------------------------------------------ */
/* Shophouse / retail: tall glazed ground floor, awning + sign band,   */
/* upper floors with window ribbons, flat roof with parapet.           */
/* ------------------------------------------------------------------ */
function buildShophouse(ctx: Ctx, heightM: number, p: Palette): void {
  const { group, edgeMaterial, rings, outer, edges, frontIndex, centre } = ctx
  const groundH = Math.min(SHOP_GROUND_M, heightM)
  const front = edges[frontIndex]

  addExtrusion(group, shapeFromRings(rings, 1, centre), groundH, mat(p.concrete, 0.75), BASE_Z, edgeMaterial)
  const upperH = heightM - groundH
  if (upperH > 0.1) {
    addExtrusion(group, shapeFromRings(rings, 1, centre), upperH, mat(p.shopWall, 0.8), BASE_Z + groundH, edgeMaterial)
  }

  // Storefront glazing along the road-facing facade (large panes with mullions).
  addPanels(group, [front], {
    mat: matGlass(p.windowLight),
    z: [BASE_Z + 0.35],
    height: Math.max(1.5, groundH - 1.6),
    width: 2.3,
    pitch: 2.6,
    offset: 0.07,
    margin: 0.8,
  })
  // Small windows on other ground-floor walls.
  addPanels(group, edges.filter((_, i) => i !== frontIndex), {
    mat: mat(p.window, 0.15),
    z: [BASE_Z + 1.3],
    height: 1.4,
    width: 1.6,
    pitch: 3.6,
    offset: 0.07,
  })
  addDoor(group, front, p, 2.2)

  // Sign band + striped canopy over the front edge.
  const sign = new Mesh(new BoxGeometry(1, 0.2, 1), mat(p.accent, 0.5))
  sign.applyMatrix4(edgeMatrix(front, front.len / 2, 0.12, BASE_Z + groundH - 0.55, front.len * 0.84, 0.9))
  group.add(sign)
  const stripe = 1.3
  const stripes = Math.max(2, Math.floor((front.len * 0.9) / stripe))
  const first = front.len / 2 - ((stripes - 1) * stripe) / 2
  const canopyA = new BoxGeometry(stripe, 1.7, 0.14)
  const canopyMatA: Matrix4[] = []
  const canopyMatB: Matrix4[] = []
  for (let i = 0; i < stripes; i += 1) {
    const m = edgeMatrix(front, first + i * stripe, 0.95, BASE_Z + groundH - 1.15, 1, 1)
    ;(i % 2 === 0 ? canopyMatA : canopyMatB).push(m)
  }
  addInstanced(group, canopyA, mat(p.accent, 0.6), canopyMatA)
  addInstanced(group, canopyA.clone(), mat(p.accentAlt, 0.6), canopyMatB)

  // Upper floors: window ribbons + floor bands.
  if (upperH > 2.4) {
    const upperFloors = Math.max(1, Math.round(upperH / FLOOR_M))
    const upperFloorH = upperH / upperFloors
    addPanels(group, edges, {
      mat: mat(p.window, 0.15),
      z: range(upperFloors).map((f) => BASE_Z + groundH + f * upperFloorH + upperFloorH * 0.3),
      height: upperFloorH * 0.48,
      width: 1.5,
      pitch: 3.2,
      offset: 0.07,
    })
    addBands(group, edges, {
      mat: mat(p.band, 0.8),
      z: range(upperFloors).map((f) => BASE_Z + groundH + f * upperFloorH),
      height: 0.22,
      depth: 0.16,
    })
  }

  // Flat roof: parapet + rooftop units.
  const topZ = BASE_Z + heightM
  parapet(group, outer, centre, topZ, 0.9, mat(p.shopWall, 0.8))
  rooftopUnits(group, outer, centre, topZ, p)
}

/* ------------------------------------------------------------------ */
/* Geometry helpers                                                    */
/* ------------------------------------------------------------------ */
type PanelOptions = {
  mat: Material
  /** bottom z of each row */
  z: number[]
  height: number
  width: number
  pitch: number
  offset: number
  /** ribbon = fraction of edge length covered by one continuous strip */
  ribbon?: number
  margin?: number
  skipShorterThan?: number
  /** extra size added to each panel (frames) */
  extra?: number
}

function addPanels(group: Group, edges: Edge[], options: PanelOptions): void {
  const geometry = new BoxGeometry(1, 0.12, 1)
  const matrices: Matrix4[] = []
  for (const edge of edges) {
    if (edge.len < (options.skipShorterThan ?? 2.4)) continue
    for (const z of options.z) {
      const zc = z + options.height / 2
      if (options.ribbon) {
        matrices.push(edgeMatrix(edge, edge.len / 2, options.offset, zc, edge.len * options.ribbon, options.height))
        continue
      }
      const usable = edge.len - 2 * (options.margin ?? 1)
      if (usable < options.width) continue
      const cols = Math.max(1, Math.floor(usable / options.pitch))
      const start = edge.len / 2 - ((cols - 1) * options.pitch) / 2
      for (let c = 0; c < cols; c += 1) {
        matrices.push(
          edgeMatrix(edge, start + c * options.pitch, options.offset, zc, options.width + (options.extra ?? 0), options.height),
        )
      }
    }
  }
  addInstanced(group, geometry, options.mat, matrices)
}

type BandOptions = { mat: Material; z: number[]; height: number; depth: number }

function addBands(group: Group, edges: Edge[], options: BandOptions): void {
  const geometry = new BoxGeometry(1, options.depth, 1)
  const matrices: Matrix4[] = []
  for (const edge of edges) {
    for (const z of options.z) {
      matrices.push(
        edgeMatrix(edge, edge.len / 2, options.depth / 2 - 0.02, z, edge.len + options.depth * 1.6, options.height),
      )
    }
  }
  addInstanced(group, geometry, options.mat, matrices)
}

function addDoor(group: Group, edge: Edge | undefined, p: Palette, width: number): void {
  if (!edge || edge.len < width + 1.5) return
  const door = new Mesh(new BoxGeometry(1, 0.16, 1), mat(p.door, 0.6))
  door.applyMatrix4(edgeMatrix(edge, edge.len / 2, 0.1, BASE_Z + 1.1, width * 0.55, 2.2))
  group.add(door)
}

function addInstanced(group: Group, geometry: BufferGeometry, material: Material, matrices: Matrix4[]): void {
  if (matrices.length === 0) {
    geometry.dispose()
    material.dispose()
    return
  }
  const mesh = new InstancedMesh(geometry, material, matrices.length)
  matrices.forEach((matrix, index) => mesh.setMatrixAt(index, matrix))
  mesh.instanceMatrix.needsUpdate = true
  group.add(mesh)
}

/** Matrix for a unit box laid along an edge, `outward` metres off the wall. */
function edgeMatrix(edge: Edge, along: number, outward: number, zCentre: number, sx: number, sz: number): Matrix4 {
  dummy.position.set(
    edge.a[0] + edge.ux * along + edge.nx * outward,
    edge.a[1] + edge.uy * along + edge.ny * outward,
    zCentre,
  )
  dummy.rotation.set(0, 0, edge.angle)
  dummy.scale.set(sx, 1, sz)
  dummy.updateMatrix()
  return dummy.matrix.clone()
}

function parapet(group: Group, ring: XY[], centre: XY, z: number, height: number, material: Material): void {
  const radius = meanRadius(ring, centre)
  const shape = new Shape()
  ring.forEach(([x, y], index) => (index === 0 ? shape.moveTo(x, y) : shape.lineTo(x, y)))
  shape.closePath()
  const hole = new Path()
  const k = Math.max(0.5, 1 - 0.4 / Math.max(radius, 1))
  ring.forEach((point, index) => {
    const [x, y] = scaleAbout(point, centre, k)
    if (index === 0) hole.moveTo(x, y)
    else hole.lineTo(x, y)
  })
  hole.closePath()
  shape.holes.push(hole)
  const mesh = new Mesh(new ExtrudeGeometry(shape, { depth: height, bevelEnabled: false }), material)
  mesh.position.z = z
  group.add(mesh)
}

function rooftopUnits(group: Group, ring: XY[], centre: XY, z: number, p: Palette): void {
  const span = Math.min(...boxSpan(ring))
  const unit = new Mesh(new BoxGeometry(Math.max(1.6, span * 0.14), Math.max(1.6, span * 0.1), 1.3), mat(p.dark, 0.7))
  unit.position.set(centre[0] + span * 0.12, centre[1] + span * 0.05, z + 0.65)
  group.add(unit)
  const unit2 = new Mesh(new BoxGeometry(1.2, 1.2, 1), mat(p.concrete, 0.8))
  unit2.position.set(centre[0] - span * 0.14, centre[1] - span * 0.08, z + 0.5)
  group.add(unit2)
}

/**
 * Hip roof built directly from the footprint: every footprint edge is joined to a
 * short ridge line, so the roof follows irregular outlines. Falls back to a
 * low pyramid for very squat plots and a flat parapet for non-convex shapes.
 */
function hipRoof(
  group: Group,
  ring: XY[],
  centre: XY,
  axis: XY,
  baseZ: number,
  rise: number,
  overhang: number,
  material: Material,
  edgeMaterial: LineBasicMaterial,
): void {
  if (!isConvex(ring)) {
    parapet(group, ring, centre, baseZ, 0.9, material)
    return
  }
  const radius = meanRadius(ring, centre)
  const grow = 1 + overhang / Math.max(radius, 2)
  const eaves = ring.map((point): XY => scaleAbout(point, centre, grow))
  const along = ring.map(([x, y]) => (x - centre[0]) * axis[0] + (y - centre[1]) * axis[1])
  const across = ring.map(([x, y]) => (x - centre[0]) * -axis[1] + (y - centre[1]) * axis[0])
  const spanAlong = Math.max(...along) - Math.min(...along)
  const spanAcross = Math.max(...across) - Math.min(...across)
  const half = Math.max(0, (spanAlong - spanAcross) / 2) * 0.8
  const ridgeA: [number, number, number] = [centre[0] - axis[0] * half, centre[1] - axis[1] * half, baseZ + rise]
  const ridgeB: [number, number, number] = [centre[0] + axis[0] * half, centre[1] + axis[1] * half, baseZ + rise]

  const positions: number[] = []
  const push = (...points: Array<[number, number, number]>) => {
    for (const point of points) positions.push(point[0], point[1], point[2])
  }
  const count = eaves.length
  for (let i = 0; i < count; i += 1) {
    const a = eaves[i]
    const b = eaves[(i + 1) % count]
    const A: [number, number, number] = [a[0], a[1], baseZ]
    const B: [number, number, number] = [b[0], b[1], baseZ]
    const aRidge = along[i] < 0 ? ridgeA : ridgeB
    const bRidge = along[(i + 1) % count] < 0 ? ridgeA : ridgeB
    if (aRidge === bRidge) push(A, B, aRidge)
    else push(A, B, bRidge, A, bRidge, aRidge)
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geometry.computeVertexNormals()
  const roof = new Mesh(geometry, material)
  if (!Array.isArray(roof.material)) roof.material.side = DoubleSide
  group.add(roof)
  group.add(new LineSegments(new EdgesGeometry(geometry, 12), edgeMaterial))

  // Closing soffit/ceiling so the underside never shows through.
  const cap = new Shape()
  eaves.forEach(([x, y], index) => (index === 0 ? cap.moveTo(x, y) : cap.lineTo(x, y)))
  cap.closePath()
  const capMesh = new Mesh(new ExtrudeGeometry(cap, { depth: 0.1, bevelEnabled: false }), mat('#6d3a28', 0.9))
  capMesh.position.z = baseZ - 0.1
  group.add(capMesh)
}

function addExtrusion(
  group: Group,
  shape: Shape,
  height: number,
  wallMaterial: MeshStandardMaterial,
  z: number,
  edgeMaterial: LineBasicMaterial,
): void {
  if (height <= 0) return
  const geometry = new ExtrudeGeometry(shape, { depth: height, bevelEnabled: false })
  const mesh = new Mesh(geometry, wallMaterial)
  mesh.position.z = z
  group.add(mesh)
  const edges = new LineSegments(new EdgesGeometry(geometry, 28), edgeMaterial)
  edges.position.z = z
  group.add(edges)
}

function shapeFromRings(rings: XY[][], factor: number, centre: XY): Shape {
  const shape = new Shape()
  rings[0].forEach((point, index) => {
    const [x, y] = scaleAbout(point, centre, factor)
    if (index === 0) shape.moveTo(x, y)
    else shape.lineTo(x, y)
  })
  shape.closePath()
  for (const holePoints of rings.slice(1)) {
    const hole = new Path()
    holePoints.forEach((point, index) => {
      const [x, y] = scaleAbout(point, centre, factor)
      if (index === 0) hole.moveTo(x, y)
      else hole.lineTo(x, y)
    })
    hole.closePath()
    shape.holes.push(hole)
  }
  return shape
}

function buildEdges(ring: XY[]): Edge[] {
  return ring.map((a, index) => {
    const b = ring[(index + 1) % ring.length]
    const dx = b[0] - a[0]
    const dy = b[1] - a[1]
    const len = Math.hypot(dx, dy) || 1e-6
    return { a, b, len, ux: dx / len, uy: dy / len, nx: dy / len, ny: -dx / len, angle: Math.atan2(dy, dx) }
  })
}

/** Footprint edge that best matches the picked road-facing plot edge. */
function pickFrontEdge(edges: Edge[], front: [XY, XY] | null): number {
  if (!front) {
    let best = 0
    let bestY = Infinity
    edges.forEach((edge, index) => {
      const y = (edge.a[1] + edge.b[1]) / 2
      if (y < bestY) {
        bestY = y
        best = index
      }
    })
    return best
  }
  const [p, q] = front
  const length = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1
  const fx = (q[0] - p[0]) / length
  const fy = (q[1] - p[1]) / length
  let best = 0
  let bestScore = Infinity
  edges.forEach((edge, index) => {
    const mx = (edge.a[0] + edge.b[0]) / 2
    const my = (edge.a[1] + edge.b[1]) / 2
    const parallel = Math.abs(edge.ux * fx + edge.uy * fy)
    const distance = Math.abs((mx - p[0]) * -fy + (my - p[1]) * fx)
    const score = distance + (1 - parallel) * 60
    if (score < bestScore) {
      bestScore = score
      best = index
    }
  })
  return best
}

function oppositeEdge(edges: Edge[], index: number): number {
  const front = edges[index]
  if (!front) return 0
  let best = index
  let bestDot = Infinity
  edges.forEach((edge, i) => {
    if (i === index) return
    const dot = edge.nx * front.nx + edge.ny * front.ny
    if (dot < bestDot) {
      bestDot = dot
      best = i
    }
  })
  return best
}

function longestEdgeAxis(edges: Edge[]): XY {
  let best = edges[0]
  for (const edge of edges) if (edge.len > best.len) best = edge
  return [best.ux, best.uy]
}

function centroid(ring: XY[]): XY {
  const n = ring.length
  return [ring.reduce((sum, p) => sum + p[0], 0) / n, ring.reduce((sum, p) => sum + p[1], 0) / n]
}

function meanRadius(ring: XY[], centre: XY): number {
  return ring.reduce((sum, p) => sum + Math.hypot(p[0] - centre[0], p[1] - centre[1]), 0) / ring.length
}

function boxSpan(ring: XY[]): [number, number] {
  const xs = ring.map((p) => p[0])
  const ys = ring.map((p) => p[1])
  return [Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)]
}

function scaleAbout(point: XY, centre: XY, factor: number): XY {
  return [centre[0] + (point[0] - centre[0]) * factor, centre[1] + (point[1] - centre[1]) * factor]
}

function isConvex(ring: XY[]): boolean {
  let sign = 0
  const n = ring.length
  for (let i = 0; i < n; i += 1) {
    const a = ring[i]
    const b = ring[(i + 1) % n]
    const c = ring[(i + 2) % n]
    const cross = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0])
    if (Math.abs(cross) < 1e-9) continue
    const s = cross > 0 ? 1 : -1
    if (sign === 0) sign = s
    else if (s !== sign) return false
  }
  return true
}

function range(count: number): number[] {
  return Array.from({ length: Math.max(0, count) }, (_, index) => index)
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

function mat(hex: string, roughness: number): MeshStandardMaterial {
  return new MeshStandardMaterial({
    color: new Color(hex),
    roughness,
    metalness: 0.04,
  })
}

function matGlass(hex: string): MeshStandardMaterial {
  return new MeshStandardMaterial({
    color: new Color(hex),
    roughness: 0.12,
    metalness: 0.35,
    emissive: new Color(hex),
    emissiveIntensity: 0.12,
  })
}

function openRing(ring: Position[]): Position[] {
  if (
    ring.length > 1 &&
    ring[0][0] === ring[ring.length - 1][0] &&
    ring[0][1] === ring[ring.length - 1][1]
  ) {
    return ring.slice(0, -1)
  }
  return ring
}
