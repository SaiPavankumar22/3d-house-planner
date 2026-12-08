import { useCallback, useEffect, useRef, useState } from 'react'
import type { Polygon } from 'geojson'
import { DrawToolbar } from './components/DrawToolbar'
import { MapView, type DrawToolMode } from './components/MapView'
import { RulesPanel } from './components/RulesPanel'
import { loadStudyArea } from './data/loadStudyArea'
import { loadZoneRules } from './data/loadZoneRules'
import type { StudyAreaBounds, ZoneRules } from './types/rules'
import './App.css'

function App() {
  const [studyArea, setStudyArea] = useState<StudyAreaBounds | null>(null)
  const [rules, setRules] = useState<ZoneRules | null>(null)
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
        const area = await loadStudyArea()
        if (cancelled) return
        setStudyArea(area)
        const zoneRules = await loadZoneRules(area.zoneCode)
        if (cancelled) return
        setRules(zoneRules)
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
          <p className="eyebrow">Bangkok plot feasibility · scaffold</p>
          <h1>Phra Khanong · ย.2 (Y2)</h1>
          <p className="subtitle">
            Draw a plot inside the study area, then pick the road-facing edge.
            Mock zone rules load from <code>public/data/rules/y2.json</code> — no
            API keys.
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
        </div>
        <RulesPanel rules={rules} error={loadError} />
      </div>
    </div>
  )
}

export default App
