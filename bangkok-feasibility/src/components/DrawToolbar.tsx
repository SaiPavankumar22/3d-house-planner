import type { DrawToolMode } from './MapView'
import { t, type Language } from '../i18n'

type DrawToolbarProps = {
  mode: DrawToolMode
  onModeChange: (mode: DrawToolMode) => void
  onClear: () => void
  hasPlot: boolean
  areaM2: number | null
  frontEdgeIndex: number | null
  roadWidthM: number
  onRoadWidthChange: (widthM: number) => void
  language: Language
}

export function DrawToolbar({
  mode,
  onModeChange,
  onClear,
  hasPlot,
  areaM2,
  frontEdgeIndex,
  roadWidthM,
  onRoadWidthChange,
  language,
}: DrawToolbarProps) {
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
