import type { ZoneRules } from '../types/rules'
import { BOUNDARY_REVIEW_DISTANCE_M, type ZoneLookupResult } from '../types/zone'
import type { BuildingType } from '../engine/types'
import { t, type Language, zoneMessage } from '../i18n'
import { localizeText, ruleLabel, type RuleLabelKey } from '../i18nRules'

type RulesPanelProps = {
  rules: ZoneRules | null
  lookup: ZoneLookupResult
  loadError?: string | null
  language: Language
  frontEdgeIndex: number | null
  buildingType: BuildingType
}

type RuleRowProps = {
  language: Language
  label: string
  value: string | number | null
  unit?: string
  clause: string
  status?: 'verified' | 'reported' | 'not-transcribed'
}

function RuleRow({ language, label, value, unit, clause, status }: RuleRowProps) {
  const statusNote =
    status === 'reported'
      ? ` — ${ruleLabel(language, 'reportedNote')}`
      : status === 'not-transcribed'
        ? ` — ${ruleLabel(language, 'notTranscribedNote')}`
        : ''
  const shown =
    value == null
      ? ruleLabel(language, 'notTranscribed')
      : typeof value === 'string'
        ? localizeText(language, value)
        : value
  return (
    <li className="rule-row">
      <div className="rule-main">
        <span className="rule-label">{label}</span>
        <span className="rule-value">
          {shown}
          {unit ? ` ${unit}` : ''}
          {statusNote}
        </span>
      </div>
      <p className="rule-clause">{localizeText(language, clause)}</p>
    </li>
  )
}

/**
 * "Check zone for this plot" only when the loaded zoning data says the plot is
 * split across zones or close to a zone edge. Otherwise a neutral source note.
 */
function BoundaryNotice({
  lookup,
  language,
  boundaryNote,
}: {
  lookup: ZoneLookupResult
  language: Language
  boundaryNote: string
}) {
  const boundary = lookup.boundary
  if (!boundary) return null
  if (boundary.splitPlot || boundary.nearBoundary) {
    const text = boundary.splitPlot
      ? t(language, 'boundarySplit')
      : t(language, 'boundaryNear').replace('{m}', String(Math.round(boundary.nearestEdgeM ?? 0)))
    return (
      <div className="boundary-warning" role="alert">
        <p>{text}</p>
        <p className="boundary-detail">{boundaryNote}</p>
        {boundary.overlaps.length > 0 ? (
          <ul>
            {boundary.overlaps.map((overlap) => (
              <li key={overlap.zoneCode}>
                {overlap.zoneLabelTh}: {(overlap.share * 100).toFixed(0)}%
              </li>
            ))}
            {boundary.outsideShare > 0.01 ? (
              <li>
                {ruleLabel(language, 'outsideLoadedZones')}: {(boundary.outsideShare * 100).toFixed(0)}%
              </li>
            ) : null}
          </ul>
        ) : null}
      </div>
    )
  }
  return (
    <p className="regulation">
      {t(language, 'boundaryClear').replace('{m}', String(BOUNDARY_REVIEW_DISTANCE_M))}
    </p>
  )
}

export function RulesPanel({
  rules,
  lookup,
  loadError,
  language,
  frontEdgeIndex,
  buildingType,
}: RulesPanelProps) {
  if (loadError) {
    return (
      <aside className="panel">
        <h2>{t(language, 'zoneRules')}</h2>
        <p className="error">{loadError}</p>
      </aside>
    )
  }

  const label = (key: RuleLabelKey) => ruleLabel(language, key)

  return (
    <aside className="panel">
      <h2>{t(language, 'zoneLookup')}</h2>
      <p
        className={
          lookup.status === 'outside'
            ? 'lookup-banner outside'
            : lookup.status === 'inside'
              ? 'lookup-banner inside'
              : 'lookup-banner muted-banner'
        }
      >
        {zoneMessage(language, lookup.status, lookup.provisional)}
      </p>
      <dl className="selection-summary">
        <div>
          <dt>{t(language, 'chosenEdge')}</dt>
          <dd>{frontEdgeIndex == null ? '—' : `#${frontEdgeIndex}`}</dd>
        </div>
        <div>
          <dt>{t(language, 'buildingType')}</dt>
          <dd>{t(language, buildingType)}</dd>
        </div>
      </dl>

      {lookup.status === 'outside' ? (
        <p className="error">
          {t(language, 'outsideNoRules')}
        </p>
      ) : null}

      {lookup.status !== 'inside' || !rules ? (
        lookup.status === 'no-plot' ? (
          <p className="muted">{t(language, 'rulesAfterMatch')}</p>
        ) : null
      ) : (
        <>
          <h3>
            {label('zone')} {rules.zoneLabelTh}{' '}
            <span className="code">({rules.zoneCode})</span>
          </h3>
          <p className="zone-name">
            {language === 'th' ? rules.zoneNameTh : rules.zoneNameEn}
            <br />
            <span lang={language === 'th' ? 'en' : 'th'}>
              {language === 'th' ? rules.zoneNameEn : rules.zoneNameTh}
            </span>
          </p>
          {rules.mock || lookup.provisional ? (
            <p className="mock-banner">
              {rules.mock
              ? t(language, 'mockRules')
                : null}
              {lookup.provisional
                ? t(language, 'provisionalLup')
                : null}
            </p>
          ) : null}
          {rules.sourceNote ? (
            <p className="regulation">{localizeText(language, rules.sourceNote)}</p>
          ) : null}
          <p className="regulation">{rules.regulation}</p>
          <BoundaryNotice
            lookup={lookup}
            language={language}
            boundaryNote={localizeText(language, rules.boundaryNote)}
          />
          <ul className="rule-list">
            <RuleRow
              language={language}
              label={label('subZone')}
              value={rules.subZone.value}
              clause={rules.subZone.clause}
              status={rules.subZone.status}
            />
            <RuleRow
              language={language}
              label={label('effectiveDate')}
              value={rules.effectiveDate.value}
              clause={rules.effectiveDate.clause}
              status={rules.effectiveDate.status}
            />
            <RuleRow
              language={language}
              label={t(language, 'ruleFar')}
              value={rules.farMax.value}
              clause={rules.farMax.clause}
              status={rules.farMax.status}
            />
            <RuleRow
              language={language}
              label={t(language, 'ruleOpenSpace')}
              value={rules.openSpaceRatioMin.value}
              clause={rules.openSpaceRatioMin.clause}
              status={rules.openSpaceRatioMin.status}
            />
            <RuleRow
              language={language}
              label={t(language, 'ruleHeight')}
              value={label('heightPlaneValue')}
              clause={rules.heightPlane.clause}
              status={rules.heightPlane.status}
            />
            <RuleRow
              language={language}
              label={label('heightMeasurement')}
              value={rules.heightMeasurement.value}
              clause={rules.heightMeasurement.clause}
              status={rules.heightMeasurement.status}
            />
            <RuleRow
              language={language}
              label={t(language, 'ruleFront')}
              value={rules.setbacksM.front.value}
              unit={language === 'th' ? 'ม.' : 'm'}
              clause={rules.setbacksM.front.clause}
              status={rules.setbacksM.front.status}
            />
            <RuleRow
              language={language}
              label={t(language, 'ruleSide')}
              value={rules.setbacksM.side.value}
              unit={language === 'th' ? 'ม.' : 'm'}
              clause={rules.setbacksM.side.clause}
              status={rules.setbacksM.side.status}
            />
            <RuleRow
              language={language}
              label={t(language, 'ruleRear')}
              value={rules.setbacksM.rear.value}
              unit={language === 'th' ? 'ม.' : 'm'}
              clause={rules.setbacksM.rear.clause}
              status={rules.setbacksM.rear.status}
            />
            <RuleRow
              language={language}
              label={t(language, 'ruleWidth')}
              value={rules.minPlotWidthM.value}
              unit={language === 'th' ? 'ม.' : 'm'}
              clause={rules.minPlotWidthM.clause}
              status={rules.minPlotWidthM.status}
            />
            <RuleRow
              language={language}
              label={label('highRiseTrigger')}
              value={label('highRiseTriggerValue')}
              clause={`${rules.highRise.heightThresholdM.clause}; ${rules.highRise.floorAreaThresholdM2.clause}`}
              status="verified"
            />
            <RuleRow
              language={language}
              label={label('highRiseRoad')}
              value={
                language === 'th'
                  ? `≤ 30,000 ตร.ม.: ${rules.highRise.roadWidthUpTo30kM.value} ม.; เกินกว่านั้น: ${rules.highRise.roadWidthAbove30kM.value} ม.`
                  : `≤ 30,000 m²: ${rules.highRise.roadWidthUpTo30kM.value} m; above: ${rules.highRise.roadWidthAbove30kM.value} m`
              }
              clause={`${rules.highRise.roadWidthUpTo30kM.clause} ${rules.highRise.roadWidthAbove30kM.clause}`}
              status="verified"
            />
            <RuleRow
              language={language}
              label={label('highRiseFrontage')}
              value={rules.highRise.frontageM.value}
              unit={language === 'th' ? 'ม.' : 'm'}
              clause={rules.highRise.frontageM.clause}
              status="verified"
            />
            <RuleRow
              language={language}
              label={label('highRiseFireRoad')}
              value={rules.highRise.fireRoadM.value}
              unit={language === 'th' ? 'ม.' : 'm'}
              clause={rules.highRise.fireRoadM.clause}
              status="verified"
            />
            <RuleRow
              language={language}
              label={label('farBonusCap')}
              value={`${rules.farBonusCap.value}:1`}
              clause={rules.farBonusCap.clause}
              status={rules.farBonusCap.status}
            />
            <RuleRow
              language={language}
              label={label('residentialOpenSpace')}
              value={`${rules.residentialOpenSpace.value * 100}%`}
              clause={rules.residentialOpenSpace.clause}
              status={rules.residentialOpenSpace.status}
            />
            <RuleRow
              language={language}
              label={label('reportedFront10to20')}
              value={`${rules.reportedSetbacks.frontRoad10to20Ratio.value * 100}% ${label('ofRoadWidth')}`}
              clause={rules.reportedSetbacks.frontRoad10to20Ratio.clause}
              status={rules.reportedSetbacks.frontRoad10to20Ratio.status}
            />
            <RuleRow
              language={language}
              label={label('reportedFrontOver20')}
              value={rules.reportedSetbacks.frontRoadOver20M.value}
              unit={language === 'th' ? 'ม.' : 'm'}
              clause={rules.reportedSetbacks.frontRoadOver20M.clause}
              status={rules.reportedSetbacks.frontRoadOver20M.status}
            />
            <RuleRow
              language={language}
              label={label('reportedSideRear')}
              value={
                language === 'th'
                  ? `≤ 9 ม.: ${rules.reportedSetbacks.sideRearOpeningsUpTo9M.value} ม.; 9–23 ม.: ${rules.reportedSetbacks.sideRearOpenings9to23M.value} ม.`
                  : `≤ 9 m: ${rules.reportedSetbacks.sideRearOpeningsUpTo9M.value} m; 9–23 m: ${rules.reportedSetbacks.sideRearOpenings9to23M.value} m`
              }
              clause={`${rules.reportedSetbacks.sideRearOpeningsUpTo9M.clause} ${rules.reportedSetbacks.sideRearOpenings9to23M.clause}`}
              status="reported"
            />
          </ul>
          <p className="regulation">{localizeText(language, rules.draftNote)}</p>
        </>
      )}
    </aside>
  )
}
