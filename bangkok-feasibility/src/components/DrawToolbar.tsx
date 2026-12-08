import type { DrawToolMode } from './MapView'

type DrawToolbarProps = {
  mode: DrawToolMode
  onModeChange: (mode: DrawToolMode) => void
  onClear: () => void
  hasPlot: boolean
  areaM2: number | null
  frontEdgeIndex: number | null
  roadWidthM: number
  onRoadWidthChange: (widthM: number) => void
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
}: DrawToolbarProps) {
  return (
    <div className="toolbar">
      <div className="toolbar-group">
        <button
          type="button"
          className={mode === 'polygon' ? 'active' : undefined}
          onClick={() => onModeChange('polygon')}
        >
          Draw plot
        </button>
        <button
          type="button"
          className={mode === 'select' ? 'active' : undefined}
          onClick={() => onModeChange('select')}
          disabled={!hasPlot}
        >
          Edit plot
        </button>
        <button
          type="button"
          className={mode === 'front-edge' ? 'active' : undefined}
          onClick={() => onModeChange('front-edge')}
          disabled={!hasPlot}
          title="Click the edge that faces the road"
        >
          Pick front edge
        </button>
        <button type="button" onClick={onClear} disabled={!hasPlot}>
          Clear
        </button>
      </div>
      <label className="road-width">
        Road width
        <input
          type="range"
          min={4}
          max={30}
          step={1}
          value={roadWidthM}
          onChange={(event) => onRoadWidthChange(Number(event.target.value))}
        />
        <strong>{roadWidthM} m</strong>
      </label>
      <div className="toolbar-stats">
        <span>
          Area:{' '}
          <strong>
            {areaM2 == null ? '—' : `${Math.round(areaM2).toLocaleString()} m²`}
          </strong>
        </span>
        <span>
          Front edge:{' '}
          <strong>{frontEdgeIndex == null ? '—' : `#${frontEdgeIndex}`}</strong>
        </span>
      </div>
    </div>
  )
}
