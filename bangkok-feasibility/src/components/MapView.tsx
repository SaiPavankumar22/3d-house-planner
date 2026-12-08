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
import type { Feature, Polygon } from 'geojson'
import type { StudyAreaBounds } from '../types/rules'
import type { LupFeatureCollection } from '../types/zone'
import {
  frontEdgeFeature,
  nearestEdgeIndex,
  plotAreaM2,
  ringEdgeCount,
} from '../geo/plotMetrics'

export type DrawToolMode = 'polygon' | 'select' | 'front-edge'

type MapViewProps = {
  studyArea: StudyAreaBounds
  lup: LupFeatureCollection | null
  footprint: Polygon | null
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

/** OpenFreeMap — free vector tiles, no API key. */
const FREE_STYLE = 'https://tiles.openfreemap.org/styles/bright'

export function MapView({
  studyArea,
  lup,
  footprint,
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

  toolModeRef.current = toolMode
  onPlotChangeRef.current = onPlotChange
  onFrontEdgeChangeRef.current = onFrontEdgeChange
  lupRef.current = lup

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return

    const [west, south, east, north] = studyArea.bbox
    const map = new Map({
      container: containerRef.current,
      style: FREE_STYLE,
      center: studyArea.center,
      zoom: studyArea.defaultZoom,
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
        new TerraDrawPolygonMode(),
        new TerraDrawSelectMode({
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

    map.on('load', () => {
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
          'fill-opacity': 0.35,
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
    })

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

    return () => {
      map.off('click', onMapClick)
      try {
        draw.stop()
      } catch {
        /* ignore */
      }
      map.remove()
      mapRef.current = null
      drawRef.current = null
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
    const source = map.getSource(LUP_SOURCE) as GeoJSONSource | undefined
    if (!source) return
    source.setData(lup ?? { type: 'FeatureCollection', features: [] })
  }, [lup])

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
