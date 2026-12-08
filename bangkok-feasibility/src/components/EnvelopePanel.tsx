import type { FeasibilityResult } from '../engine/types'
import { t, type Language } from '../i18n'

type EnvelopePanelProps = {
  result: FeasibilityResult | null
  pending: boolean
  language: Language
}

function meters(value: number): string {
  return `${Math.round(value).toLocaleString()} m²`
}

export function EnvelopePanel({ result, pending, language }: EnvelopePanelProps) {
  if (!result) {
    return (
      <section className="envelope">
        <h2>{t(language, 'envelope')}</h2>
        <p className="muted">
          {pending
            ? t(language, 'drawToCompute')
            : t(language, 'outsideNoEnvelope')}
        </p>
      </section>
    )
  }

  const bindingLabel =
    result.binding === 'far'
      ? t(language, 'farBinds')
      : result.binding === 'height'
        ? t(language, 'heightBinds')
        : result.binding === 'both'
          ? t(language, 'bothBind')
          : result.binding === 'setbacks'
            ? t(language, 'setbacksBind')
            : t(language, 'noBinding')

  return (
    <section className="envelope">
      <h2>{t(language, 'envelope')}</h2>
      <p className="formula">
        {t(language, 'frontInset')} (
        {result.appliedFrontSetbackM.toFixed(1)} m). Side {result.appliedSideSetbackM} m, rear{' '}
        {result.appliedRearSetbackM} m.
      </p>
      {!result.usePermitted ? (
        <p className="error">{t(language, 'buildingNotListed')}</p>
      ) : null}
      {result.footprint2d == null ? (
        <p className="error">{t(language, 'noFootprint')}</p>
      ) : null}
      <dl className="stats">
        <div>
          <dt>{t(language, 'footprint')}</dt>
          <dd>{meters(result.footprintAreaM2)}</dd>
        </div>
        <div>
          <dt>{t(language, 'heightCap')}</dt>
          <dd>{result.heightLimitM} m</dd>
        </div>
        <div>
          <dt>{t(language, 'floors')}</dt>
          <dd>
            {result.floorCount} × {result.floorHeightM} m
          </dd>
        </div>
        <div>
          <dt>{t(language, 'gfa')}</dt>
          <dd>
            {meters(result.totalFloorAreaM2)}
            <span className="stat-note"> / {meters(result.gfaMaxM2)} {t(language, 'max')}</span>
          </dd>
        </div>
        <div>
          <dt>{t(language, 'openSpace')}</dt>
          <dd>
            <span className={result.openSpace.pass ? 'pass' : 'fail'}>
              {result.openSpace.pass ? t(language, 'pass') : t(language, 'fail')}
            </span>
            <span className="stat-note">
              {' '}
              {meters(result.openSpace.actualM2)} vs {meters(result.openSpace.requiredM2)} required
            </span>
          </dd>
        </div>
        <div>
          <dt>{t(language, 'plotWidth')}</dt>
          <dd>
            <span className={result.minPlotWidthPass ? 'pass' : 'fail'}>
              {result.minPlotWidthPass ? t(language, 'pass') : t(language, 'fail')}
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
