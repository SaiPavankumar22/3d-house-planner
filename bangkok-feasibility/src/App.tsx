import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Polygon } from 'geojson'
import { DrawToolbar } from './components/DrawToolbar'
import { MapView, type DrawToolMode } from './components/MapView'
import { RulesPanel } from './components/RulesPanel'
import { loadLupZone } from './data/loadLupZone'
import { loadStudyArea } from './data/loadStudyArea'
import { loadZoneRules } from './data/loadZoneRules'
import { lookupZoneFromPlot } from './engine/zoneLookup'
import type { StudyAreaBounds, ZoneRules } from './types/rules'
import type { LupFeatureCollection } from './types/zone'
import './App.css'

function App() {
  const [studyArea, setStudyArea] = useState<StudyAreaBounds | null>(null)
  const [lup, setLup] = useState<LupFeatureCollection | null>(null)
  const [rulesByCode, setRulesByCode] = useState<Record<string, ZoneRules>>({})
  const [loadError, setLoadError] = useState<string | null>(null)
  const [toolMode, setToolMode] = useState<DrawToolMode>('polygon')
  const [plot, setPlot] = useState<Polygon | null>(null)
  const [areaM2, setAreaM2] = useState<number | null>(null)
  const [frontEdgeIndex, setFrontEdgeIndex] = useState<number | null>(null)
  const clearDrawRef = useRef<(() => void) | null>(null)

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        const [area, lupData] = await Promise.all([
          loadStudyArea(),
          loadLupZone(),
        ])
        if (cancelled) return
        setStudyArea(area)
        setLup(lupData)

        const zoneRules = await loadZoneRules(area.zoneCode)
        if (cancelled) return
        setRulesByCode({ [zoneRules.zoneCode]: zoneRules })
      } catch (err) {
        if (!cancelled) {
          setLoadError(err instanceof Error ? err.message : String(err))
        }
      }
    })()
    return () => {
      cancelled = true
    }
  }, [])

  const lookup = useMemo(
    () => lookupZoneFromPlot(plot, lup),
    [plot, lup],
  )

  const activeRules =
    lookup.status === 'inside' && lookup.zoneCode
      ? (rulesByCode[lookup.zoneCode] ?? null)
      : null

  const onPlotChange = useCallback((next: Polygon | null, nextArea: number | null) => {
    setPlot(next)
    setAreaM2(nextArea)
    if (!next) setFrontEdgeIndex(null)
  }, [])

  const onClear = useCallback(() => {
    clearDrawRef.current?.()
    setToolMode('polygon')
  }, [])

  return (
    <div className="app-shell">
      <header className="app-header">
        <div>
          <p className="eyebrow">Bangkok plot feasibility · P2 zone lookup</p>
          <h1>Phra Khanong · ย.2 (Y2)</h1>
          <p className="subtitle">
            Draw a plot inside the highlighted zoning polygon. Centroid
            point-in-polygon selects the zone and loads clause-linked rules.
          </p>
        </div>
      </header>

      <DrawToolbar
        mode={toolMode}
        onModeChange={setToolMode}
        onClear={onClear}
        hasPlot={plot != null}
        areaM2={areaM2}
        frontEdgeIndex={frontEdgeIndex}
      />

      <div className="workspace">
        <div className="map-pane">
          {studyArea ? (
            <MapView
              studyArea={studyArea}
              lup={lup}
              toolMode={toolMode}
              frontEdgeIndex={frontEdgeIndex}
              onPlotChange={onPlotChange}
              onFrontEdgeChange={setFrontEdgeIndex}
              onDrawReady={(api) => {
                clearDrawRef.current = api.clear
              }}
            />
          ) : (
            <div className="map-placeholder">
              {loadError ?? 'Loading study area…'}
            </div>
          )}
          {toolMode === 'front-edge' && plot ? (
            <p className="map-hint">Click the edge that faces the road.</p>
          ) : null}
          {lookup.status === 'outside' ? (
            <p className="map-hint warn">Outside study area — redraw inside the green zone.</p>
          ) : null}
        </div>
        <RulesPanel
          rules={activeRules}
          lookup={lookup}
          loadError={loadError}
        />
      </div>
    </div>
  )
}

export default App
