import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Polygon } from 'geojson'
import { DesignCards } from './components/DesignCards'
import { DrawToolbar } from './components/DrawToolbar'
import { EnvelopePanel } from './components/EnvelopePanel'
import {
  MapView,
  type CameraPreset,
  type CameraRequest,
  type ContextStatus,
  type DrawToolMode,
  type ViewMode,
} from './components/MapView'
import { RulesPanel } from './components/RulesPanel'
import { loadLupZone } from './data/loadLupZone'
import { loadStudyArea } from './data/loadStudyArea'
import { loadZoneRules } from './data/loadZoneRules'
import { lookupZoneFromPlot } from './engine/zoneLookup'
import type { BuildingType, DesignId, FeasibilityInput } from './engine/types'
import { useFeasibility } from './hooks/useFeasibility'
import type { StudyAreaBounds, ZoneRules } from './types/rules'
import type { LupFeatureCollection } from './types/zone'
import { t, type Language } from './i18n'
import { ruleLabel } from './i18nRules'
import type { BuildingLook, FrontEdge } from './layers/buildingLooks'
import { createHeightPlane } from './engine/setbacks'
import type { OsmLoadInfo } from './data/osmCache'
import { edgeCoords, rematchFrontEdge, type EdgeCoords } from './geo/plotMetrics'
import './App.css'

/** The road edge is stored by its coordinates so it survives plot edits. */
type ChosenEdge = { index: number; coords: EdgeCoords }

function App() {
  const [studyArea, setStudyArea] = useState<StudyAreaBounds | null>(null)
  const [lup, setLup] = useState<LupFeatureCollection | null>(null)
  const [rulesByCode, setRulesByCode] = useState<Record<string, ZoneRules>>({})
  const [loadError, setLoadError] = useState<string | null>(null)
  const [toolMode, setToolMode] = useState<DrawToolMode>('polygon')
  const [plot, setPlot] = useState<Polygon | null>(null)
  const [areaM2, setAreaM2] = useState<number | null>(null)
  const [frontEdge, setFrontEdge] = useState<ChosenEdge | null>(null)
  const [edgeLost, setEdgeLost] = useState(false)
  const [drawing, setDrawing] = useState(false)
  const frontEdgeIndex = frontEdge?.index ?? null
  const [roadWidthM, setRoadWidthM] = useState(12)
  const [buildingHeightM, setBuildingHeightM] = useState<number | null>(null)
  const [buildingType, setBuildingType] = useState<BuildingType>('condo')
  const [designId, setDesignId] = useState<DesignId>('slab')
  const [viewMode, setViewMode] = useState<ViewMode>('massing')
  const [cameraRequest, setCameraRequest] = useState<CameraRequest>({ preset: 'street', nonce: 0 })
  const cameraPreset = cameraRequest.preset
  const requestCamera = useCallback((preset: CameraPreset) => {
    setCameraRequest((prev) => ({ preset, nonce: prev.nonce + 1 }))
  }, [])
  const [buildingLook, setBuildingLook] = useState<BuildingLook>('apartment')
  const [language, setLanguage] = useState<Language>('en')
  const [contextStatus, setContextStatus] = useState<ContextStatus>('idle')
  const [contextInfo, setContextInfo] = useState<OsmLoadInfo | null>(null)
  const clearDrawRef = useRef<(() => void) | null>(null)
  const retryContextRef = useRef<(() => void) | null>(null)
  const onContextStatus = useCallback((status: ContextStatus, info?: OsmLoadInfo) => {
    setContextStatus(status)
    setContextInfo(status === 'ready' ? (info ?? null) : null)
  }, [])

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

  const feasibilityInput = useMemo<FeasibilityInput | null>(() => {
    // No road edge, no front-dependent result: never assume edge 0 is the road.
    if (!plot || frontEdgeIndex == null) return null
    if (lookup.status !== 'inside' || !lookup.zoneCode) return null
    return {
      plot,
      frontEdgeIndex,
      roadReserveWidthM: roadWidthM,
      buildingType,
      ...(buildingHeightM == null ? {} : { buildingHeightM }),
      zoneCode: lookup.zoneCode,
    }
  }, [plot, lookup, frontEdgeIndex, roadWidthM, buildingHeightM, buildingType])

  const result = useFeasibility(feasibilityInput, activeRules)
  const selectedDesign =
    result?.designs.find((design) => design.id === designId) ?? result?.designs[0] ?? null
  const designFrontEdge = useMemo<FrontEdge>(() => {
    const ring = plot?.coordinates[0]
    if (!ring || frontEdgeIndex == null) return null
    return edgeCoords(ring, frontEdgeIndex)
  }, [plot, frontEdgeIndex])
  const heightPlane = useMemo(
    () =>
      plot && frontEdgeIndex != null && result?.footprint2d
        ? createHeightPlane(plot, frontEdgeIndex, roadWidthM)
        : null,
    [plot, frontEdgeIndex, roadWidthM, result?.footprint2d],
  )
  const changeBuildingType = useCallback((type: BuildingType) => {
    setBuildingType(type)
    setBuildingLook(type === 'condo' ? 'apartment' : type === 'house' ? 'house' : 'shophouse')
  }, [])
  const changeBuildingLook = useCallback((look: BuildingLook) => {
    setBuildingLook(look)
    setBuildingType(look === 'apartment' ? 'condo' : look === 'house' ? 'house' : 'shop')
  }, [])

  const plotRef = useRef<Polygon | null>(null)
  const frontEdgeRef = useRef<ChosenEdge | null>(null)

  const onPlotChange = useCallback(
    (next: Polygon | null, nextArea: number | null) => {
      const previousPlot = plotRef.current
      plotRef.current = next
      setPlot(next)
      setAreaM2(nextArea)

      if (!next) {
        frontEdgeRef.current = null
        setFrontEdge(null)
        setEdgeLost(false)
        setBuildingHeightM(null)
        return
      }

      // First finished polygon: ask for the road edge and fly to the plot.
      if (!previousPlot) {
        setToolMode('front-edge')
        setCameraRequest((prev) => ({ preset: prev.preset, nonce: prev.nonce + 1, focusPlot: true }))
        return
      }

      // Plot edited: keep following the road edge, or drop it if it no longer matches.
      const previousEdge = frontEdgeRef.current
      if (previousEdge) {
        const matched = rematchFrontEdge(next.coordinates[0], previousEdge.coords)
        frontEdgeRef.current = matched
        setFrontEdge(matched)
        setEdgeLost(matched == null)
      }
    },
    [],
  )

  const onFrontEdgeChange = useCallback((edgeIndex: number | null) => {
    const ring = plotRef.current?.coordinates[0]
    const coords = ring && edgeIndex != null ? edgeCoords(ring, edgeIndex) : null
    const chosen = coords && edgeIndex != null ? { index: edgeIndex, coords } : null
    frontEdgeRef.current = chosen
    setFrontEdge(chosen)
    setEdgeLost(false)
    if (chosen) setToolMode((mode) => (mode === 'front-edge' ? 'select' : mode))
  }, [])

  const onClear = useCallback(() => {
    clearDrawRef.current?.()
    setToolMode('polygon')
  }, [])

  return (
    <div className="app-shell">
      <header className="app-header">
        <div>
          <div className="header-row">
            <p className="eyebrow">{ruleLabel(language, 'appTitle')} · {t(language, 'prototype')}</p>
            <div className="language-toggle" aria-label="Language">
              <button
                type="button"
                className={language === 'en' ? 'active' : undefined}
                onClick={() => setLanguage('en')}
                aria-pressed={language === 'en'}
              >
                {t(language, 'english')}
              </button>
              <button
                type="button"
                className={language === 'th' ? 'active' : undefined}
                onClick={() => setLanguage('th')}
                aria-pressed={language === 'th'}
              >
                {t(language, 'thai')}
              </button>
            </div>
          </div>
          <h1>{ruleLabel(language, 'studyTitle')}</h1>
          <p className="subtitle">{t(language, 'subtitle')} {t(language, 'illustrative')}</p>
        </div>
      </header>

      <DrawToolbar
        mode={toolMode}
        language={language}
        onModeChange={setToolMode}
        onClear={onClear}
        viewMode={viewMode}
        onViewModeChange={setViewMode}
        cameraPreset={cameraPreset}
        onCameraPresetChange={requestCamera}
        buildingLook={buildingLook}
        onBuildingLookChange={changeBuildingLook}
        buildingHeightM={buildingHeightM ?? result?.selectedHeightM ?? 3}
        heightCapM={result?.footprint2d ? result.heightLimitM : null}
        floorHeightM={result?.floorHeightM ?? activeRules?.floorHeightM?.value ?? 3}
        onBuildingHeightChange={setBuildingHeightM}
        buildingType={buildingType}
        onBuildingTypeChange={changeBuildingType}
        hasPlot={plot != null}
        areaM2={areaM2}
        frontEdgeIndex={frontEdgeIndex}
        roadWidthM={roadWidthM}
        onRoadWidthChange={setRoadWidthM}
      />

      <div className="workspace">
        <div className="map-pane">
          {studyArea ? (
            <MapView
              studyArea={studyArea}
              lup={lup}
              plot={plot}
              footprint={result?.footprint2d ?? null}
              envelopeHeightM={result?.achievableHeightM ?? 0}
              designFootprint={selectedDesign?.footprint2d ?? null}
              designHeightM={selectedDesign?.heightM ?? 0}
              designColor={selectedDesign?.color ?? '#1d6f5c'}
              viewMode={viewMode}
              cameraRequest={cameraRequest}
              buildingLook={buildingLook}
              designFrontEdge={designFrontEdge}
              heightPlane={heightPlane}
              onContextStatus={onContextStatus}
              onDrawingChange={setDrawing}
              toolMode={toolMode}
              frontEdgeIndex={frontEdgeIndex}
              onPlotChange={onPlotChange}
              onFrontEdgeChange={onFrontEdgeChange}
              onDrawReady={(api) => {
                clearDrawRef.current = api.clear
                retryContextRef.current = api.retryContext
              }}
            />
          ) : (
            <div className="map-placeholder">
              {loadError ?? ruleLabel(language, 'loadingStudyArea')}
            </div>
          )}
          <div className="map-hints">
            {drawing ? <p className="map-hint">{t(language, 'drawingHint')}</p> : null}
            {toolMode === 'front-edge' && plot ? (
              <p className="map-hint">{t(language, 'edgeHint')}</p>
            ) : null}
            {edgeLost ? <p className="map-hint warn">{t(language, 'edgeLost')}</p> : null}
            {lookup.status === 'outside' ? (
              <p className="map-hint warn">{t(language, 'outsideHint')}</p>
            ) : null}
            {contextStatus === 'loading' ? (
              <p className="map-hint context">{t(language, 'loadingContext')}</p>
            ) : null}
            {contextStatus === 'error' ? (
              <p className="map-hint warn">
                {t(language, 'contextError')}{' '}
                <button type="button" className="map-hint-action" onClick={() => retryContextRef.current?.()}>
                  {t(language, 'retry')}
                </button>
              </p>
            ) : null}
            {contextStatus === 'ready' ? (
              <p className="map-hint context">
                {[
                  t(language, 'osmAttribution'),
                  contextInfo
                    ? t(language, 'contextEstimated')
                        .replace('{estimated}', String(contextInfo.estimated))
                        .replace('{loaded}', String(contextInfo.loaded))
                    : null,
                  contextInfo?.truncated
                    ? t(language, 'contextNearest')
                        .replace('{loaded}', String(contextInfo.loaded))
                        .replace('{total}', String(contextInfo.total))
                    : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
            ) : null}
          </div>
          <p className="map-disclaimer">
            {t(language, 'disclaimer')}
          </p>
        </div>
        <div className="side-stack">
          <RulesPanel
            rules={activeRules}
            lookup={lookup}
            loadError={loadError}
            language={language}
            frontEdgeIndex={frontEdgeIndex}
            buildingType={buildingType}
          />
          <EnvelopePanel
            result={result}
            pending={lookup.status !== 'outside'}
            awaitingEdge={plot != null && lookup.status === 'inside' && frontEdgeIndex == null}
            language={language}
          />
          <DesignCards
            designs={result?.designs ?? null}
            selectedId={designId}
            onSelect={setDesignId}
            language={language}
          />
        </div>
      </div>
      <footer className="app-footer">
        <span>{t(language, 'dataFooter')}</span>
        <span>{t(language, 'legalFooter')}</span>
      </footer>
    </div>
  )
}

export default App
