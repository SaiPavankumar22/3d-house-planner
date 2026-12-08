import type { Polygon, Position } from 'geojson'
import {
  BoxGeometry,
  Color,
  ConeGeometry,
  ExtrudeGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  Shape,
} from 'three'

export type BuildingLook = 'apartment' | 'house' | 'shophouse'

const M_PER_DEG_LAT = 110540

export function createBuildingLook(
  polygon: Polygon,
  heightM: number,
  color: string,
  look: BuildingLook,
): { group: Group; originLng: number; originLat: number } | null {
  const ring = openRing(polygon.coordinates[0] ?? [])
  if (ring.length < 3 || heightM <= 0) return null

  const originLng = ring.reduce((sum, point) => sum + point[0], 0) / ring.length
  const originLat = ring.reduce((sum, point) => sum + point[1], 0) / ring.length
  const metersPerDegLng = 111320 * Math.cos((originLat * Math.PI) / 180)
  const points = ring.map(
    (point) =>
      [
        (point[0] - originLng) * metersPerDegLng,
        (point[1] - originLat) * M_PER_DEG_LAT,
      ] as [number, number],
  )

  const bounds = points.reduce(
    (current, [x, y]) => ({
      minX: Math.min(current.minX, x),
      maxX: Math.max(current.maxX, x),
      minY: Math.min(current.minY, y),
      maxY: Math.max(current.maxY, y),
    }),
    { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity },
  )
  const width = Math.max(4, bounds.maxX - bounds.minX)
  const depth = Math.max(4, bounds.maxY - bounds.minY)
  const centerX = (bounds.minX + bounds.maxX) / 2
  const centerY = (bounds.minY + bounds.maxY) / 2
  const shape = new Shape()
  points.forEach(([x, y], index) => {
    if (index === 0) shape.moveTo(x, y)
    else shape.lineTo(x, y)
  })
  shape.closePath()

  const group = new Group()
  const baseMaterial = material(color, 0.55)

  if (look === 'house') {
    const bodyHeight = Math.max(3, heightM * 0.62)
    group.add(new Mesh(new ExtrudeGeometry(shape, { depth: bodyHeight, bevelEnabled: false }), baseMaterial))
    const roofMaterial = material('#7a3d2a', 0.7)
    const roof = new Mesh(
      new ConeGeometry(Math.max(width, depth) * 0.72, Math.max(2, heightM - bodyHeight), 4),
      roofMaterial,
    )
    roof.position.set(centerX, centerY, bodyHeight + (heightM - bodyHeight) / 2)
    roof.rotation.z = Math.PI / 4
    group.add(roof)
  } else {
    group.add(new Mesh(new ExtrudeGeometry(shape, { depth: heightM, bevelEnabled: false }), baseMaterial))
    if (look === 'apartment') addWindowRows(group, width, bounds.minX, bounds.minY, heightM)
    if (look === 'shophouse') addShopfronts(group, width, bounds.minX, bounds.minY, heightM)
  }

  return { group, originLng, originLat }
}

function addWindowRows(group: Group, width: number, minX: number, minY: number, heightM: number): void {
  const windowMaterial = material('#d9eff0', 0.2)
  const columns = Math.max(2, Math.min(8, Math.floor(width / 4)))
  const rows = Math.max(1, Math.min(12, Math.floor(heightM / 3)))
  const windowWidth = Math.min(2.2, Math.max(0.8, width / (columns * 2.4)))
  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      const window = new Mesh(new BoxGeometry(windowWidth, 0.12, 1.1), windowMaterial)
      window.position.set(
        minX + ((column + 0.5) * width) / columns,
        minY - 0.08,
        1.2 + row * 3,
      )
      group.add(window)
    }
  }
}

function addShopfronts(group: Group, width: number, minX: number, minY: number, heightM: number): void {
  const awningMaterial = material('#e2a04b', 0.35)
  const rows = Math.max(1, Math.min(8, Math.floor(heightM / 3.5)))
  for (let row = 0; row < rows; row += 1) {
    const awning = new Mesh(new BoxGeometry(width * 0.9, 1.1, 0.18), awningMaterial)
    awning.position.set(minX + width / 2, minY - 0.55, 2.2 + row * 3.5)
    group.add(awning)
  }
}

function material(hex: string, roughness: number): MeshStandardMaterial {
  return new MeshStandardMaterial({
    color: new Color(hex),
    roughness,
    metalness: 0.04,
    transparent: false,
    opacity: 1,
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
