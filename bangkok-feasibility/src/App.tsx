import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Polygon } from 'geojson'
import { DesignCards } from './components/DesignCards'
import { DrawToolbar } from './components/DrawToolbar'
import { EnvelopePanel } from './components/EnvelopePanel'
import {
  MapView,
  type CameraPreset,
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
import type { BuildingLook, FrontEdge } from './layers/buildingLooks'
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
  const [roadWidthM, setRoadWidthM] = useState(12)
  const [buildingHeightM, setBuildingHeightM] = useState<number | null>(null)
  const [buildingType, setBuildingType] = useState<BuildingType>('condo')
  const [designId, setDesignId] = useState<DesignId>('slab')
  const [viewMode, setViewMode] = useState<ViewMode>('massing')
  const [cameraPreset, setCameraPreset] = useState<CameraPreset>('street')
  const [buildingLook, setBuildingLook] = useState<BuildingLook>('apartment')
  const [language, setLanguage] = useState<Language>('en')
  const [contextStatus, setContextStatus] = useState<ContextStatus>('idle')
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

  const feasibilityInput = useMemo<FeasibilityInput | null>(() => {
    if (!plot || lookup.status !== 'inside' || !lookup.zoneCode) return null
    return {
      plot,
      frontEdgeIndex: frontEdgeIndex ?? 0,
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
    if (!ring || ring.length < 4) return null
    const count = ring.length - 1
    const index = (((frontEdgeIndex ?? 0) % count) + count) % count
    return [ring[index], ring[index + 1]]
  }, [plot, frontEdgeIndex])
  const changeBuildingType = useCallback((type: BuildingType) => {
    setBuildingType(type)
    setBuildingLook(type === 'condo' ? 'apartment' : type === 'house' ? 'house' : 'shophouse')
  }, [])
  const changeBuildingLook = useCallback((look: BuildingLook) => {
    setBuildingLook(look)
    setBuildingType(look === 'apartment' ? 'condo' : look === 'house' ? 'house' : 'shop')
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
          <div className="header-row">
            <p className="eyebrow">Bangkok plot feasibility · {t(language, 'prototype')}</p>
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
          <h1>Phra Khanong · ย.5 (Y5)</h1>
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
        onCameraPresetChange={setCameraPreset}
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
              footprint={result?.footprint2d ?? null}
              envelopeHeightM={result?.achievableHeightM ?? 0}
              designFootprint={selectedDesign?.footprint2d ?? null}
              designHeightM={selectedDesign?.heightM ?? 0}
              designColor={selectedDesign?.color ?? '#1d6f5c'}
              viewMode={viewMode}
              cameraPreset={cameraPreset}
              buildingLook={buildingLook}
              designFrontEdge={designFrontEdge}
              onContextStatus={setContextStatus}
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
            <p className="map-hint">{t(language, 'edgeHint')}</p>
          ) : null}
          {lookup.status === 'outside' ? (
            <p className="map-hint warn">{t(language, 'outsideHint')}</p>
          ) : null}
          {contextStatus === 'loading' ? (
            <p className="map-hint context">{t(language, 'loadingContext')}</p>
          ) : null}
          {contextStatus === 'error' ? (
            <p className="map-hint warn">{t(language, 'contextError')}</p>
          ) : null}
          {contextStatus === 'ready' ? (
            <p className="map-hint context">{t(language, 'contextReady')}</p>
          ) : null}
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
          <EnvelopePanel result={result} pending={lookup.status !== 'outside'} language={language} />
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
