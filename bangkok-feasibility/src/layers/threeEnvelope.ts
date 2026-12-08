import {
  MercatorCoordinate,
  type CustomLayerInterface,
  type CustomRenderMethodInput,
  type Map as MapLibreMap,
} from 'maplibre-gl'
import type { Polygon, Position } from 'geojson'
import {
  AmbientLight,
  Camera,
  Color,
  DirectionalLight,
  ExtrudeGeometry,
  Group,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  Scene,
  Shape,
  Vector3,
  WebGLRenderer,
} from 'three'
import { createBuildingLook, type BuildingLook } from './buildingLooks'

export type EnvelopeLayerHandle = CustomLayerInterface & {
  setEnvelope: (footprint: Polygon | null, heightM: number) => void
  setDesign: (footprint: Polygon | null, heightM: number, color: string) => void
  setLook: (look: BuildingLook) => void
  setViewMode: (mode: ViewMode) => void
}

export type ViewMode = 'envelope' | 'massing' | 'both'

const M_PER_DEG_LAT = 110540

/**
 * MapLibre custom layer that extrudes the setback footprint with Three.js.
 * Mesh axes: +x east, +y north, +z up. Mercator Y is flipped in the model matrix.
 */
export function createEnvelopeLayer(map: MapLibreMap): EnvelopeLayerHandle {
  const scene = new Scene()
  const camera = new Camera()
  camera.matrixAutoUpdate = false

  let renderer: WebGLRenderer | null = null
  let mesh: Mesh | null = null
  let designMesh: Group | null = null
  let originLng = map.getCenter().lng
  let originLat = map.getCenter().lat
  let pendingFootprint: Polygon | null = null
  let pendingHeight = 0
  let pendingDesign: Polygon | null = null
  let pendingDesignHeight = 0
  let pendingDesignColor = '#1d6f5c'
  let pendingLook: BuildingLook = 'apartment'
  let pendingViewMode: ViewMode = 'massing'
  let added = false

  scene.add(new AmbientLight(0xffffff, 0.65))
  const sun = new DirectionalLight(0xffffff, 1.05)
  sun.position.set(30, -50, 80)
  scene.add(sun)

  const apply = () => {
    if (!added) return
    if (mesh) {
      scene.remove(mesh)
      mesh.geometry.dispose()
      const material = mesh.material
      if (!Array.isArray(material)) material.dispose()
      mesh = null
    }

    if (!pendingFootprint || pendingHeight <= 0) {
      map.triggerRepaint()
      return
    }

    const built = buildExtrusion(pendingFootprint, pendingHeight, '#c45c26', 0.38)
    if (!built) {
      map.triggerRepaint()
      return
    }
    originLng = built.originLng
    originLat = built.originLat
    mesh = built.mesh
    mesh.visible = pendingViewMode !== 'massing'
    scene.add(mesh)
    map.triggerRepaint()
  }

  const applyDesign = () => {
    if (!added) return
    if (designMesh) {
      scene.remove(designMesh)
      disposeObject(designMesh)
      designMesh = null
    }
    if (!pendingDesign || pendingDesignHeight <= 0) {
      map.triggerRepaint()
      return
    }
    const built = createBuildingLook(
      pendingDesign,
      pendingDesignHeight,
      pendingDesignColor,
      pendingLook,
    )
    if (!built) {
      map.triggerRepaint()
      return
    }
    designMesh = built.group
    designMesh.visible = pendingViewMode !== 'envelope'
    scene.add(designMesh)
    map.triggerRepaint()
  }

  const layer: EnvelopeLayerHandle = {
    id: 'envelope-3d',
    type: 'custom',
    renderingMode: '3d',
    onAdd(_map, gl) {
      renderer = new WebGLRenderer({
        canvas: map.getCanvas(),
        context: gl,
        antialias: true,
      })
      renderer.autoClear = false
      added = true
      apply()
      applyDesign()
    },
    onRemove() {
      if (mesh) {
        mesh.geometry.dispose()
        const material = mesh.material
        if (!Array.isArray(material)) material.dispose()
        mesh = null
      }
      if (designMesh) {
        disposeObject(designMesh)
        designMesh = null
      }
      renderer?.dispose()
      renderer = null
      added = false
    },
    setEnvelope(footprint, heightM) {
      pendingFootprint = footprint
      pendingHeight = heightM
      apply()
    },
    setDesign(footprint, heightM, color) {
      pendingDesign = footprint
      pendingDesignHeight = heightM
      pendingDesignColor = color
      applyDesign()
    },
    setLook(look) {
      pendingLook = look
      applyDesign()
    },
    setViewMode(mode) {
      pendingViewMode = mode
      if (mesh) mesh.visible = mode !== 'massing'
      if (designMesh) designMesh.visible = mode !== 'envelope'
      map.triggerRepaint()
    },
    render(_gl, options: CustomRenderMethodInput) {
      if (!renderer) return
      const mercator = MercatorCoordinate.fromLngLat([originLng, originLat], 0)
      const scale = mercator.meterInMercatorCoordinateUnits()
      const projection = new Matrix4().fromArray(
        options.defaultProjectionData.mainMatrix as unknown as ArrayLike<number>,
      )
      const model = new Matrix4()
        .makeTranslation(mercator.x, mercator.y, mercator.z)
        .scale(new Vector3(scale, -scale, scale))
      camera.projectionMatrix = projection.multiply(model)
      camera.matrixWorldInverse.identity()
      renderer.resetState()
      renderer.render(scene, camera)
    },
  }

  return layer
}

function buildExtrusion(
  polygon: Polygon,
  heightM: number,
  color: string,
  opacity: number,
  lateralScale = 1,
): { mesh: Mesh; originLng: number; originLat: number } | null {
  const ring = openRing(polygon.coordinates[0] ?? [])
  if (ring.length < 3) return null

  let originLng = 0
  let originLat = 0
  for (const point of ring) {
    originLng += point[0]
    originLat += point[1]
  }
  originLng /= ring.length
  originLat /= ring.length

  const metersPerDegLng = 111320 * Math.cos((originLat * Math.PI) / 180)
  const shape = new Shape()
  ring.forEach((point, index) => {
    const east = (point[0] - originLng) * metersPerDegLng * lateralScale
    const north = (point[1] - originLat) * M_PER_DEG_LAT * lateralScale
    if (index === 0) shape.moveTo(east, north)
    else shape.lineTo(east, north)
  })

  const geometry = new ExtrudeGeometry(shape, { depth: heightM, bevelEnabled: false })
  const material = new MeshStandardMaterial({
    color: new Color(color),
    roughness: 0.55,
    metalness: 0.04,
    transparent: opacity < 1,
    opacity,
  })
  return { mesh: new Mesh(geometry, material), originLng, originLat }
}

function disposeObject(object: Group): void {
  object.traverse((child) => {
    if (!(child instanceof Mesh)) return
    child.geometry.dispose()
    const materials = Array.isArray(child.material) ? child.material : [child.material]
    materials.forEach((material) => material.dispose())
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
