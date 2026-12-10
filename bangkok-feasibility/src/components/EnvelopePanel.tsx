import type { FeasibilityResult } from '../engine/types'
import { t, type Language } from '../i18n'
import { ruleLabel } from '../i18nRules'

type EnvelopePanelProps = {
  result: FeasibilityResult | null
  pending: boolean
  /** Plot is inside the zone but no road edge has been picked yet. */
  awaitingEdge?: boolean
  language: Language
}

function areaText(value: number, language: Language): string {
  return `${Math.round(value).toLocaleString()} ${language === 'th' ? 'ตร.ม.' : 'm²'}`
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

  const unit = language === 'th' ? 'ม.' : 'm'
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
        {result.frontSetbackVerified
          ? `${result.appliedFrontSetbackM.toFixed(1)} ${unit}`
          : ruleLabel(language, 'notTranscribed')}
        ). {ruleLabel(language, 'side')} {result.appliedSideSetbackM} {unit}, {ruleLabel(language, 'rear')}{' '}
        {result.appliedRearSetbackM} {unit}.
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
          <dd>{areaText(result.footprintAreaM2, language)}</dd>
        </div>
        <div>
          <dt>{t(language, 'heightCap')}</dt>
          <dd>
            {Math.round(result.heightLimitM * 10) / 10} {unit}
            <span className="stat-note"> · {Math.round(result.achievableHeightM / result.floorHeightM)} {t(language, 'floors')}</span>
          </dd>
        </div>
        <div>
          <dt>{t(language, 'farLimitedHeight')}</dt>
          <dd>
            <span className="reported">{t(language, 'reportedNotVerified')}</span>
            <span className="stat-note"> {result.farLimitedHeightM} {unit}</span>
          </dd>
        </div>
        <div>
          <dt>{t(language, 'floors')}</dt>
          <dd>
            {result.floorCount} × {result.floorHeightM} {unit}
          </dd>
        </div>
        <div>
          <dt>{t(language, 'gfa')}</dt>
          <dd>
            {areaText(result.totalFloorAreaM2, language)}
            <span className="stat-note"> / {areaText(result.gfaMaxM2, language)} {t(language, 'max')}</span>
          </dd>
        </div>
        <div>
          <dt>{t(language, 'openSpace')}</dt>
          <dd>
            <span className="reported">{t(language, 'reportedNotVerified')}</span>
            <span className="stat-note">
              {' '}
              {areaText(result.openSpace.actualM2, language)} vs {areaText(result.openSpace.requiredM2, language)} reported
            </span>
          </dd>
        </div>
        <div>
          <dt>{t(language, 'plotWidth')}</dt>
          <dd>
            <span className="reported">{t(language, 'notTranscribed')}</span>
            <span className="stat-note">
              {' '}
              {result.minPlotWidthM.toFixed(1)} {unit} /{' '}
              {result.minPlotWidthRequiredM == null
                ? ruleLabel(language, 'notTranscribed')
                : `${result.minPlotWidthRequiredM} ${unit}`}
            </span>
          </dd>
        </div>
      </dl>
      <p className="binding">{bindingLabel}</p>
    </section>
  )
}
