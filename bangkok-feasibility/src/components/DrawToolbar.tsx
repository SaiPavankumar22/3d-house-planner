import type { CameraPreset, DrawToolMode, ViewMode } from './MapView'
import type { BuildingType } from '../engine/types'
import type { BuildingLook } from '../layers/buildingLooks'
import { t, type Language } from '../i18n'

type DrawToolbarProps = {
  mode: DrawToolMode
  onModeChange: (mode: DrawToolMode) => void
  onClear: () => void
  viewMode: ViewMode
  onViewModeChange: (mode: ViewMode) => void
  cameraPreset: CameraPreset
  onCameraPresetChange: (preset: CameraPreset) => void
  buildingLook: BuildingLook
  onBuildingLookChange: (look: BuildingLook) => void
  buildingHeightM: number
  heightCapM: number | null
  floorHeightM: number
  onBuildingHeightChange: (heightM: number) => void
  buildingType: BuildingType
  onBuildingTypeChange: (type: BuildingType) => void
  hasPlot: boolean
  areaM2: number | null
  frontEdgeIndex: number | null
  roadWidthM: number
  onRoadWidthChange: (widthM: number) => void
  language: Language
}

function roundMetres(value: number): number {
  return Math.round(value * 10) / 10
}

export function DrawToolbar({
  mode,
  onModeChange,
  onClear,
  viewMode,
  onViewModeChange,
  cameraPreset,
  onCameraPresetChange,
  buildingLook,
  onBuildingLookChange,
  buildingHeightM,
  heightCapM,
  floorHeightM,
  onBuildingHeightChange,
  buildingType,
  onBuildingTypeChange,
  hasPlot,
  areaM2,
  frontEdgeIndex,
  roadWidthM,
  onRoadWidthChange,
  language,
}: DrawToolbarProps) {
  const floorM = floorHeightM > 0 ? floorHeightM : 3
  const floors = Math.max(1, Math.round(buildingHeightM / floorM))
  const shownHeightM = roundMetres(floors * floorM)
  const maxFloors = Math.max(floors, Math.ceil(((heightCapM ?? 60) + 30) / floorM))
  return (
    <div className="toolbar" aria-label={t(language, 'plotControls')}>
      <div className="toolbar-group">
        <button
          type="button"
          className={mode === 'polygon' ? 'active' : undefined}
          onClick={() => onModeChange('polygon')}
          aria-pressed={mode === 'polygon'}
        >
          {t(language, 'drawPlot')}
        </button>
        <button
          type="button"
          className={mode === 'select' ? 'active' : undefined}
          onClick={() => onModeChange('select')}
          disabled={!hasPlot}
          aria-pressed={mode === 'select'}
        >
          {t(language, 'editPlot')}
        </button>
        <button
          type="button"
          className={mode === 'front-edge' ? 'active' : undefined}
          onClick={() => onModeChange('front-edge')}
          disabled={!hasPlot}
          title={t(language, 'edgeHint')}
          aria-pressed={mode === 'front-edge'}
        >
          {t(language, 'pickFrontEdge')}
        </button>
        <button type="button" onClick={onClear} disabled={!hasPlot}>
          {t(language, 'clear')}
        </button>
      </div>
      <div className="view-toggle" role="group" aria-label={t(language, 'viewMode')}>
        {(['envelope', 'massing', 'both'] as const).map((mode) => (
          <button
            key={mode}
            type="button"
            className={viewMode === mode ? 'active' : undefined}
            onClick={() => onViewModeChange(mode)}
            aria-pressed={viewMode === mode}
          >
            {t(language, mode)}
          </button>
        ))}
      </div>
      <div className="camera-toggle" role="group" aria-label={t(language, 'viewpoint')}>
        {(['top', 'street', 'front', 'side', 'free'] as const).map((preset) => (
          <button
            key={preset}
            type="button"
            className={cameraPreset === preset ? 'active' : undefined}
            onClick={() => onCameraPresetChange(preset)}
            aria-pressed={cameraPreset === preset}
          >
            {t(language, preset)}
          </button>
        ))}
      </div>
      <div className="look-toggle" role="group" aria-label={t(language, 'buildingLook')}>
        {(['apartment', 'house', 'shophouse'] as const).map((look) => (
          <button
            key={look}
            type="button"
            className={buildingLook === look ? 'active' : undefined}
            onClick={() => onBuildingLookChange(look)}
            aria-pressed={buildingLook === look}
          >
            {t(language, look)}
          </button>
        ))}
      </div>
      <label className="road-width" htmlFor="road-width">
        {t(language, 'roadWidth')}
        <input
          id="road-width"
          type="range"
          min={4}
          max={30}
          step={1}
          value={roadWidthM}
          onChange={(event) => onRoadWidthChange(Number(event.target.value))}
          aria-valuetext={`${roadWidthM} metres`}
        />
        <strong>{roadWidthM} m</strong>
      </label>
      <label className="building-height" htmlFor="building-height">
        {t(language, 'buildingHeight')}
        {/* The slider works in whole floors so the value, the label and the model always agree. */}
        <input
          id="building-height"
          type="range"
          min={1}
          max={maxFloors}
          step={1}
          value={floors}
          onChange={(event) => onBuildingHeightChange(roundMetres(Number(event.target.value) * floorHeightM))}
          aria-valuetext={`${shownHeightM} metres, ${floors} floors`}
        />
        <strong>{shownHeightM} m · {floors} {t(language, 'floors')}</strong>
        {heightCapM != null && shownHeightM > heightCapM ? (
          <span className="fail">
            {t(language, 'overCap')} ({shownHeightM} m &gt; {roundMetres(heightCapM)} m)
          </span>
        ) : null}
      </label>
      <label className="building-type" htmlFor="building-type">
        {t(language, 'buildingType')}
        <select
          id="building-type"
          value={buildingType}
          onChange={(event) => onBuildingTypeChange(event.target.value as BuildingType)}
        >
          <option value="condo">{t(language, 'condo')}</option>
          <option value="house">{t(language, 'house')}</option>
          <option value="shop">{t(language, 'shop')}</option>
        </select>
      </label>
      <div className="toolbar-stats" aria-live="polite">
        <span>
          {t(language, 'area')}:{' '}
          <strong>
            {areaM2 == null ? '—' : `${Math.round(areaM2).toLocaleString()} m²`}
          </strong>
        </span>
        <span>
          {t(language, 'frontEdge')}:{' '}
          <strong>{frontEdgeIndex == null ? '—' : `#${frontEdgeIndex}`}</strong>
        </span>
      </div>
    </div>
  )
}
