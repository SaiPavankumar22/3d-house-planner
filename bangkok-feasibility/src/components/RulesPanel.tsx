import type { ZoneRules } from '../types/rules'

type RulesPanelProps = {
  rules: ZoneRules | null
  error?: string | null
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

export function RulesPanel({ rules, error }: RulesPanelProps) {
  if (error) {
    return (
      <aside className="panel">
        <h2>Zone rules</h2>
        <p className="error">{error}</p>
      </aside>
    )
  }

  if (!rules) {
    return (
      <aside className="panel">
        <h2>Zone rules</h2>
        <p className="muted">Loading…</p>
      </aside>
    )
  }

  return (
    <aside className="panel">
      <h2>
        Zone {rules.zoneLabelTh}{' '}
        <span className="code">({rules.zoneCode})</span>
      </h2>
      <p className="zone-name">
        {rules.zoneNameEn}
        <br />
        <span lang="th">{rules.zoneNameTh}</span>
      </p>
      {rules.mock ? (
        <p className="mock-banner">
          Mock rules — replace numbers and clauses from MR 2556 before submit.
        </p>
      ) : null}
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
    </aside>
  )
}
