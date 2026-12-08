import type { ZoneRules } from '../types/rules'
import type { ZoneLookupResult } from '../types/zone'

type RulesPanelProps = {
  rules: ZoneRules | null
  lookup: ZoneLookupResult
  loadError?: string | null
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

export function RulesPanel({ rules, lookup, loadError }: RulesPanelProps) {
  if (loadError) {
    return (
      <aside className="panel">
        <h2>Zone rules</h2>
        <p className="error">{loadError}</p>
      </aside>
    )
  }

  return (
    <aside className="panel">
      <h2>Zone lookup</h2>
      <p
        className={
          lookup.status === 'outside'
            ? 'lookup-banner outside'
            : lookup.status === 'inside'
              ? 'lookup-banner inside'
              : 'lookup-banner muted-banner'
        }
      >
        {lookup.message}
      </p>

      {lookup.status === 'outside' ? (
        <p className="error">
          Outside study area — no rules applied until the plot centroid sits
          inside a zoning polygon.
        </p>
      ) : null}

      {lookup.status !== 'inside' || !rules ? (
        lookup.status === 'no-plot' ? (
          <p className="muted">Rules appear here after a plot matches ย.5.</p>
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
                ? 'Mock rules — replace numbers and clauses from MR 2556 before submit.'
                : null}
              {lookup.provisional
                ? ' LUP polygon is provisional until replaced with a real data.go.th cut.'
                : null}
            </p>
          ) : null}
          {rules.sourceNote ? <p className="regulation">{rules.sourceNote}</p> : null}
          <p className="regulation">{rules.regulation}</p>
          <ul className="rule-list">
            <RuleRow
              label="FAR max"
              value={rules.farMax.value}
              clause={rules.farMax.clause}
            />
            <RuleRow
              label="Open space ratio min"
              value={rules.openSpaceRatioMin.value}
              clause={rules.openSpaceRatioMin.clause}
            />
            <RuleRow
              label="Height max"
              value={rules.heightMaxM.value}
              unit="m"
              clause={rules.heightMaxM.clause}
            />
            <RuleRow
              label="Front setback"
              value={rules.setbacksM.front.value}
              unit="m"
              clause={rules.setbacksM.front.clause}
            />
            <RuleRow
              label="Side setback"
              value={rules.setbacksM.side.value}
              unit="m"
              clause={rules.setbacksM.side.clause}
            />
            <RuleRow
              label="Rear setback"
              value={rules.setbacksM.rear.value}
              unit="m"
              clause={rules.setbacksM.rear.clause}
            />
            <RuleRow
              label="Min plot width"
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
