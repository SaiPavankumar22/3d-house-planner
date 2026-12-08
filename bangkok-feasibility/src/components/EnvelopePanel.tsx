import type { FeasibilityResult } from '../engine/types'

type EnvelopePanelProps = {
  result: FeasibilityResult | null
  pending: boolean
}

function meters(value: number): string {
  return `${Math.round(value).toLocaleString()} m²`
}

export function EnvelopePanel({ result, pending }: EnvelopePanelProps) {
  if (!result) {
    return (
      <section className="envelope">
        <h2>Envelope</h2>
        <p className="muted">
          {pending
            ? 'Draw a plot inside ย.5 to compute setbacks, FAR, height, and open space.'
            : 'Outside the study area — envelope is not computed.'}
        </p>
      </section>
    )
  }

  const bindingLabel =
    result.binding === 'far'
      ? 'FAR limits floors'
      : result.binding === 'height'
        ? 'Height limit binds before FAR'
        : result.binding === 'both'
          ? 'FAR and height allow the same floor count'
          : result.binding === 'setbacks'
            ? 'Setbacks consume the buildable area'
            : 'No binding'

  return (
    <section className="envelope">
      <h2>Envelope</h2>
      <p className="formula">
        Front inset = zone front setback + half the road reserve (
        {result.appliedFrontSetbackM.toFixed(1)} m). Side {result.appliedSideSetbackM} m, rear{' '}
        {result.appliedRearSetbackM} m.
      </p>
      {!result.usePermitted ? (
        <p className="error">This building type is not listed for the zone.</p>
      ) : null}
      {result.footprint2d == null ? (
        <p className="error">Setbacks leave no buildable footprint. Widen the plot or reduce road width.</p>
      ) : null}
      <dl className="stats">
        <div>
          <dt>Footprint</dt>
          <dd>{meters(result.footprintAreaM2)}</dd>
        </div>
        <div>
          <dt>Height cap</dt>
          <dd>{result.heightLimitM} m</dd>
        </div>
        <div>
          <dt>Floors</dt>
          <dd>
            {result.floorCount} × {result.floorHeightM} m
          </dd>
        </div>
        <div>
          <dt>GFA</dt>
          <dd>
            {meters(result.totalFloorAreaM2)}
            <span className="stat-note"> / {meters(result.gfaMaxM2)} max</span>
          </dd>
        </div>
        <div>
          <dt>Open space</dt>
          <dd>
            <span className={result.openSpace.pass ? 'pass' : 'fail'}>
              {result.openSpace.pass ? 'Pass' : 'Fail'}
            </span>
            <span className="stat-note">
              {' '}
              {meters(result.openSpace.actualM2)} vs {meters(result.openSpace.requiredM2)} required
            </span>
          </dd>
        </div>
        <div>
          <dt>Plot width</dt>
          <dd>
            <span className={result.minPlotWidthPass ? 'pass' : 'fail'}>
              {result.minPlotWidthPass ? 'Pass' : 'Fail'}
            </span>
            <span className="stat-note">
              {' '}
              {result.minPlotWidthM.toFixed(1)} m / {result.minPlotWidthRequiredM} m
            </span>
          </dd>
        </div>
      </dl>
      <p className="binding">{bindingLabel}</p>
    </section>
  )
}
