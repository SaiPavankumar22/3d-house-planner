import { useEffect, useRef } from 'react'
import { Map, GeoJSONSource, NavigationControl, type MapMouseEvent } from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import {
  TerraDraw,
  TerraDrawPolygonMode,
  TerraDrawRenderMode,
  TerraDrawSelectMode,
} from 'terra-draw'
import { TerraDrawMapLibreGLAdapter } from 'terra-draw-maplibre-gl-adapter'
import type { Feature, FeatureCollection, Polygon } from 'geojson'
import type { StudyAreaBounds } from '../types/rules'
import type { LupFeatureCollection } from '../types/zone'
import {
  frontEdgeFeature,
  nearestEdgeIndex,
  plotAreaM2,
  ringEdgeCount,
} from '../geo/plotMetrics'
import {
  centerInsideCache,
  emptyBuildings,
  excludeBuildingsInsidePlot,
  loadOsmBuildings,
} from '../data/osmCache'
import { createEnvelopeLayer, type EnvelopeLayerHandle } from '../layers/threeEnvelope'
import type { BuildingLook, FrontEdge } from '../layers/buildingLooks'

export type ContextStatus = 'idle' | 'loading' | 'ready' | 'error'

export type DrawToolMode = 'polygon' | 'select' | 'front-edge'
export type ViewMode = 'envelope' | 'massing' | 'both'
export type CameraPreset = 'top' | 'street' | 'front' | 'side' | 'free'

type MapViewProps = {
  studyArea: StudyAreaBounds
  lup: LupFeatureCollection | null
  footprint: Polygon | null
  envelopeHeightM: number
  designFootprint: Polygon | null
  designHeightM: number
  designColor: string
  viewMode: ViewMode
  cameraPreset: CameraPreset
  buildingLook: BuildingLook
  designFrontEdge: FrontEdge
  onContextStatus?: (status: ContextStatus) => void
  toolMode: DrawToolMode
  frontEdgeIndex: number | null
  onPlotChange: (plot: Polygon | null, areaM2: number | null) => void
  onFrontEdgeChange: (edgeIndex: number | null) => void
  onDrawReady?: (api: { clear: () => void }) => void
}

const FRONT_SOURCE = 'front-edge-source'
const FRONT_LAYER = 'front-edge-layer'
const FOOTPRINT_SOURCE = 'footprint-source'
const FOOTPRINT_FILL = 'footprint-fill'
const FOOTPRINT_LINE = 'footprint-line'
const LUP_SOURCE = 'lup-zone-source'
const LUP_FILL = 'lup-zone-fill'
const LUP_LINE = 'lup-zone-line'
const OSM_SOURCE = 'osm-buildings'
const OSM_LAYER = 'osm-buildings-extrusion'
const OSM_LINE_LAYER = 'osm-buildings-outline'

/** OpenFreeMap — free vector tiles, no API key. */
const FREE_STYLE = 'https://tiles.openfreemap.org/styles/bright'

export function MapView({
  studyArea,
  lup,
  footprint,
  envelopeHeightM,
  designFootprint,
  designHeightM,
  designColor,
  viewMode,
  cameraPreset,
  buildingLook,
  designFrontEdge,
  onContextStatus,
  toolMode,
  frontEdgeIndex,
  onPlotChange,
  onFrontEdgeChange,
  onDrawReady,
}: MapViewProps) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const mapRef = useRef<Map | null>(null)
  const drawRef = useRef<TerraDraw | null>(null)
  const plotRef = useRef<Polygon | null>(null)
  const toolModeRef = useRef(toolMode)
  const onPlotChangeRef = useRef(onPlotChange)
  const onFrontEdgeChangeRef = useRef(onFrontEdgeChange)
  const lupRef = useRef(lup)
  const osmDataRef = useRef<FeatureCollection<Polygon>>(emptyBuildings())
  const envelopeRef = useRef<EnvelopeLayerHandle | null>(null)
  const onContextStatusRef = useRef(onContextStatus)

  useEffect(() => {
    toolModeRef.current = toolMode
    onPlotChangeRef.current = onPlotChange
    onFrontEdgeChangeRef.current = onFrontEdgeChange
    lupRef.current = lup
    onContextStatusRef.current = onContextStatus
  }, [toolMode, onPlotChange, onFrontEdgeChange, lup, onContextStatus])

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return

    const [west, south, east, north] = studyArea.bbox
    const map = new Map({
      container: containerRef.current,
      style: FREE_STYLE,
      center: studyArea.center,
      zoom: studyArea.defaultZoom,
      pitch: 55,
      bearing: -20,
      maxBounds: [
        [west - 0.01, south - 0.01],
        [east + 0.01, north + 0.01],
      ],
      attributionControl: { compact: true },
    })

    map.addControl(new NavigationControl({ visualizePitch: true }), 'top-right')
    mapRef.current = map

    const draw = new TerraDraw({
      adapter: new TerraDrawMapLibreGLAdapter({ map }),
      modes: [
        // Keep the drawn plot as an outline so it never washes out the 3D building.
        new TerraDrawPolygonMode({
          styles: { fillColor: '#2f8fe0', fillOpacity: 0.03, outlineColor: '#2f8fe0', outlineWidth: 3 },
        }),
        new TerraDrawSelectMode({
          styles: { selectedPolygonFillOpacity: 0.03, selectedPolygonOutlineColor: '#2f8fe0' },
          flags: {
            polygon: {
              feature: {
                draggable: true,
                coordinates: {
                  midpoints: true,
                  draggable: true,
                  deletable: true,
                },
              },
            },
          },
        }),
        new TerraDrawRenderMode({
          modeName: 'static',
          styles: {},
        }),
      ],
    })

    drawRef.current = draw

    let contextRequest = 0
    const refreshContext = () => {
      const center = map.getCenter()
      if (centerInsideCache(center.lng, center.lat)) return
      const bounds = map.getBounds()
      const requestId = ++contextRequest
      onContextStatusRef.current?.('loading')
      void loadOsmBuildings({
        west: bounds.getWest(),
        south: bounds.getSouth(),
        east: bounds.getEast(),
        north: bounds.getNorth(),
      })
        .then(({ data }) => {
          if (requestId !== contextRequest) return
          const source = map.getSource(OSM_SOURCE) as GeoJSONSource | undefined
          if (!source) return
          osmDataRef.current = data
          source.setData(excludeBuildingsInsidePlot(data, plotRef.current))
          onContextStatusRef.current?.('ready')
        })
        .catch(() => {
          if (requestId !== contextRequest) return
          onContextStatusRef.current?.('error')
        })
    }

    const syncPlotFromSnapshot = () => {
      const snapshot = draw.getSnapshot()
      const poly = snapshot.find(
        (f) => f.geometry.type === 'Polygon' && f.properties?.mode === 'polygon',
      ) as Feature<Polygon> | undefined

      if (!poly) {
        plotRef.current = null
        onPlotChangeRef.current(null, null)
        onFrontEdgeChangeRef.current(null)
        updateFrontEdgeLayer(map, null)
        return
      }

      plotRef.current = poly.geometry
      onPlotChangeRef.current(poly.geometry, plotAreaM2(poly.geometry))
    }

    let styleReady = false
    const onStyleReady = () => {
      if (styleReady) return
      styleReady = true
      onContextStatusRef.current?.('loading')
      hideBasemapBuildingLayers(map)
      map.addSource(LUP_SOURCE, {
        type: 'geojson',
        data: lupRef.current ?? { type: 'FeatureCollection', features: [] },
      })

      map.addLayer({
        id: LUP_FILL,
        type: 'fill',
        source: LUP_SOURCE,
        paint: {
          'fill-color': '#1d6f5c',
          'fill-opacity': 0.14,
        },
      })

      map.addLayer({
        id: LUP_LINE,
        type: 'line',
        source: LUP_SOURCE,
        paint: {
          'line-color': '#1d6f5c',
          'line-width': 2,
          'line-dasharray': [2, 1],
        },
      })

      map.addSource(FOOTPRINT_SOURCE, {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      })

      map.addLayer({
        id: FOOTPRINT_FILL,
        type: 'fill',
        source: FOOTPRINT_SOURCE,
        paint: {
          'fill-color': '#c45c26',
          'fill-opacity': 0.12,
        },
      })

      map.addLayer({
        id: FOOTPRINT_LINE,
        type: 'line',
        source: FOOTPRINT_SOURCE,
        paint: {
          'line-color': '#8a3d12',
          'line-width': 2,
        },
      })

      map.addSource(OSM_SOURCE, {
        type: 'geojson',
        data: emptyBuildings(),
      })

      map.addLayer({
        id: OSM_LAYER,
        type: 'fill-extrusion',
        source: OSM_SOURCE,
        paint: {
          'fill-extrusion-color': [
            'interpolate',
            ['linear'],
            ['coalesce', ['get', 'height'], 10],
            0,
            '#d8d6cc',
            12,
            '#bbbcb4',
            60,
            '#858a84',
          ],
          'fill-extrusion-height': ['coalesce', ['get', 'height'], 10],
          'fill-extrusion-base': 0,
          'fill-extrusion-opacity': 0.9,
        },
      })
      map.addLayer({
        id: OSM_LINE_LAYER,
        type: 'line',
        source: OSM_SOURCE,
        paint: {
          'line-color': '#70766f',
          'line-width': 0.7,
          'line-opacity': 0.58,
        },
      })

      refreshContext()

      try {
        const envelope = createEnvelopeLayer(map)
        envelopeRef.current = envelope
        map.addLayer(envelope)
      } catch (err) {
        console.error('Envelope layer failed', err)
      }

      map.addSource(FRONT_SOURCE, {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      })

      map.addLayer({
        id: FRONT_LAYER,
        type: 'line',
        source: FRONT_SOURCE,
        paint: {
          'line-color': '#c45c26',
          'line-width': 5,
        },
      })

      draw.start()
      draw.setMode('polygon')

      if (import.meta.env.DEV) {
        // Dev-only helper for scripted visual checks: window.__drawPlot(ring)
        ;(window as unknown as { __drawPlot?: (ring: [number, number][]) => void }).__drawPlot = (ring) => {
          const ids = draw.getSnapshot().map((f) => f.id).filter(Boolean) as (string | number)[]
          if (ids.length) draw.removeFeatures(ids)
          draw.addFeatures([
            {
              type: 'Feature',
              properties: { mode: 'polygon' },
              geometry: { type: 'Polygon', coordinates: [[...ring, ring[0]]] },
            },
          ])
          syncPlotFromSnapshot()
        }
      }

      onDrawReady?.({
        clear: () => {
          const ids = draw.getSnapshot().map((f) => f.id).filter(Boolean) as (string | number)[]
          if (ids.length) draw.removeFeatures(ids)
          plotRef.current = null
          onPlotChangeRef.current(null, null)
          onFrontEdgeChangeRef.current(null)
          updateFrontEdgeLayer(map, null)
          draw.setMode('polygon')
        },
      })
    }

    map.on('load', onStyleReady)
    if (map.loaded()) onStyleReady()

    draw.on('finish', () => {
      syncPlotFromSnapshot()
    })

    draw.on('change', () => {
      syncPlotFromSnapshot()
    })

    const onMapClick = (e: MapMouseEvent) => {
      if (toolModeRef.current !== 'front-edge') return
      const plot = plotRef.current
      if (!plot) return
      const ring = plot.coordinates[0]
      if (ringEdgeCount(ring) === 0) return
      const edge = nearestEdgeIndex(ring, [e.lngLat.lng, e.lngLat.lat])
      onFrontEdgeChangeRef.current(edge)
      updateFrontEdgeLayer(map, frontEdgeFeature(plot, edge))
    }

    map.on('click', onMapClick)
    map.on('moveend', refreshContext)

    return () => {
      contextRequest += 1
      map.off('click', onMapClick)
      map.off('load', onStyleReady)
      map.off('moveend', refreshContext)
      try {
        draw.stop()
      } catch {
        /* ignore */
      }
      map.remove()
      mapRef.current = null
      drawRef.current = null
      envelopeRef.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- mount once for studyArea
  }, [studyArea])

  useEffect(() => {
    const draw = drawRef.current
    if (!draw) return

    try {
      if (toolMode === 'polygon') {
        draw.setMode('polygon')
      } else if (toolMode === 'select') {
        draw.setMode('select')
      } else {
        // Front-edge picking uses map clicks; freeze draw interactions.
        draw.setMode('static')
      }
    } catch {
      /* draw not started yet */
    }
  }, [toolMode])

  useEffect(() => {
    const map = mapRef.current
    const plot = plotRef.current
    if (!map?.getSource(FRONT_SOURCE)) return
    if (plot == null || frontEdgeIndex == null) {
      updateFrontEdgeLayer(map, null)
      return
    }
    updateFrontEdgeLayer(map, frontEdgeFeature(plot, frontEdgeIndex))
  }, [frontEdgeIndex])

  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    const source = map.getSource(OSM_SOURCE) as GeoJSONSource | undefined
    if (!source) return
    source.setData(excludeBuildingsInsidePlot(osmDataRef.current, footprint))
  }, [footprint])

  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    const source = map.getSource(LUP_SOURCE) as GeoJSONSource | undefined
    if (!source) return
    source.setData(lup ?? { type: 'FeatureCollection', features: [] })
  }, [lup])

  useEffect(() => {
    envelopeRef.current?.setEnvelope(footprint, envelopeHeightM)
  }, [footprint, envelopeHeightM])

  useEffect(() => {
    envelopeRef.current?.setDesign(designFootprint, designHeightM, designColor)
  }, [designFootprint, designHeightM, designColor])

  useEffect(() => {
    envelopeRef.current?.setFrontEdge(designFrontEdge)
  }, [designFrontEdge])

  useEffect(() => {
    envelopeRef.current?.setLook(buildingLook)
  }, [buildingLook])

  useEffect(() => {
    envelopeRef.current?.setViewMode(viewMode)
  }, [viewMode])

  useEffect(() => {
    const map = mapRef.current
    if (!map || cameraPreset === 'free') return
    const camera: Record<Exclude<CameraPreset, 'free'>, { pitch: number; bearing: number }> = {
      top: { pitch: 0, bearing: 0 },
      street: { pitch: 65, bearing: 0 },
      front: { pitch: 45, bearing: 0 },
      side: { pitch: 45, bearing: 90 },
    }
    const plot = plotRef.current
    const ring = plot?.coordinates[0] ?? []
    const target =
      ring.length > 2
        ? ([
            ring.reduce((sum, point) => sum + point[0], 0) / ring.length,
            ring.reduce((sum, point) => sum + point[1], 0) / ring.length,
          ] as [number, number])
        : null
    map.easeTo({
      ...camera[cameraPreset],
      ...(target ? { center: target, zoom: Math.max(map.getZoom(), 18.3) } : {}),
      duration: 700,
      easing: (value) => value * (2 - value),
    })
  }, [cameraPreset])

  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    const source = map.getSource(FOOTPRINT_SOURCE) as GeoJSONSource | undefined
    if (!source) return
    source.setData({
      type: 'FeatureCollection',
      features: footprint
        ? [{ type: 'Feature', properties: { role: 'envelope' }, geometry: footprint }]
        : [],
    })
  }, [footprint])

  return <div ref={containerRef} className="map-canvas" />
}

function updateFrontEdgeLayer(
  map: Map,
  feature: Feature | null,
): void {
  const source = map.getSource(FRONT_SOURCE) as GeoJSONSource | undefined
  if (!source) return
  source.setData({
    type: 'FeatureCollection',
    features: feature ? [feature] : [],
  })
}

function hideBasemapBuildingLayers(map: Map): void {
  for (const layer of map.getStyle().layers ?? []) {
    const id = layer.id.toLowerCase()
    const isBuilding =
      id.includes('building') ||
      (layer.type === 'fill-extrusion' && typeof layer.source === 'string')
    if (isBuilding) map.setLayoutProperty(layer.id, 'visibility', 'none')
  }
}
