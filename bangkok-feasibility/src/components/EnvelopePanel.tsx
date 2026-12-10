import type { FeasibilityResult } from '../engine/types'
import { t, type Language } from '../i18n'

type EnvelopePanelProps = {
  result: FeasibilityResult | null
  pending: boolean
  /** Plot is inside the zone but no road edge has been picked yet. */
  awaitingEdge?: boolean
  language: Language
}

function meters(value: number): string {
  return `${Math.round(value).toLocaleString()} m²`
}

export function EnvelopePanel({ result, pending, awaitingEdge, language }: EnvelopePanelProps) {
  if (!result) {
    return (
      <section className="envelope">
        <h2>{t(language, 'envelope')}</h2>
        <p className="muted">
          {awaitingEdge
            ? t(language, 'pickEdgeToCompute')
            : pending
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
        {result.frontSetbackVerified ? `${result.appliedFrontSetbackM.toFixed(1)} m` : 'not transcribed'}).
        Side {result.appliedSideSetbackM} m, rear {result.appliedRearSetbackM} m.
      </p>
      {!result.usePermitted ? (
        <p className="muted">
          {result.buildingType === 'condo'
            ? t(language, 'useCondoConditions')
            : t(language, 'useNotTranscribed')}
        </p>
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
          <dd>
            {result.heightLimitM} m
            <span className="stat-note"> · {Math.round(result.achievableHeightM / result.floorHeightM)} {t(language, 'floors')}</span>
          </dd>
        </div>
        <div>
          <dt>{t(language, 'farLimitedHeight')}</dt>
          <dd>
            <span className="reported">{t(language, 'reportedNotVerified')}</span>
            <span className="stat-note"> {result.farLimitedHeightM} m</span>
          </dd>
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
            <span className="reported">{t(language, 'reportedNotVerified')}</span>
            <span className="stat-note">
              {' '}
              {meters(result.openSpace.actualM2)} vs {meters(result.openSpace.requiredM2)} reported
            </span>
          </dd>
        </div>
        <div>
          <dt>{t(language, 'plotWidth')}</dt>
          <dd>
            <span className="reported">{t(language, 'notTranscribed')}</span>
            <span className="stat-note">
              {' '}
              {result.minPlotWidthM.toFixed(1)} m /{' '}
              {result.minPlotWidthRequiredM == null ? 'not transcribed' : `${result.minPlotWidthRequiredM} m`}
            </span>
          </dd>
        </div>
      </dl>
      <p className="binding">{bindingLabel}</p>
    </section>
  )
}
