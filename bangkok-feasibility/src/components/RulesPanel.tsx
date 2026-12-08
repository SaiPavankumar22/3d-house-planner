import type { ZoneRules } from '../types/rules'
import type { ZoneLookupResult } from '../types/zone'
import type { BuildingType } from '../engine/types'
import { t, type Language, zoneMessage } from '../i18n'

type RulesPanelProps = {
  rules: ZoneRules | null
  lookup: ZoneLookupResult
  loadError?: string | null
  language: Language
  frontEdgeIndex: number | null
  buildingType: BuildingType
}

function RuleRow({
  label,
  value,
  unit,
  clause,
}: {
  label: string
  value: string | number
  unit?: string
  clause: string
}) {
  return (
    <li className="rule-row">
      <div className="rule-main">
        <span className="rule-label">{label}</span>
        <span className="rule-value">
          {value}
          {unit ? ` ${unit}` : ''}
        </span>
      </div>
      <p className="rule-clause">{clause}</p>
    </li>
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
          <dd>{buildingType === 'condo' ? t(language, 'condo') : buildingType}</dd>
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
            Zone {rules.zoneLabelTh}{' '}
            <span className="code">({rules.zoneCode})</span>
          </h3>
          <p className="zone-name">
            {rules.zoneNameEn}
            <br />
            <span lang="th">{rules.zoneNameTh}</span>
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
          {rules.sourceNote ? <p className="regulation">{rules.sourceNote}</p> : null}
          <p className="regulation">{rules.regulation}</p>
          <ul className="rule-list">
            <RuleRow
              label={t(language, 'ruleFar')}
              value={rules.farMax.value}
              clause={rules.farMax.clause}
            />
            <RuleRow
              label={t(language, 'ruleOpenSpace')}
              value={rules.openSpaceRatioMin.value}
              clause={rules.openSpaceRatioMin.clause}
            />
            <RuleRow
              label={t(language, 'ruleHeight')}
              value={rules.heightMaxM.value}
              unit="m"
              clause={rules.heightMaxM.clause}
            />
            <RuleRow
              label={t(language, 'ruleFront')}
              value={rules.setbacksM.front.value}
              unit="m"
              clause={rules.setbacksM.front.clause}
            />
            <RuleRow
              label={t(language, 'ruleSide')}
              value={rules.setbacksM.side.value}
              unit="m"
              clause={rules.setbacksM.side.clause}
            />
            <RuleRow
              label={t(language, 'ruleRear')}
              value={rules.setbacksM.rear.value}
              unit="m"
              clause={rules.setbacksM.rear.clause}
            />
            <RuleRow
              label={t(language, 'ruleWidth')}
              value={rules.minPlotWidthM.value}
              unit="m"
              clause={rules.minPlotWidthM.clause}
            />
          </ul>
        </>
      )}
    </aside>
  )
}
