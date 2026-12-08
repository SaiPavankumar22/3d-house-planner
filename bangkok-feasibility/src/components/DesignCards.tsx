import type { DesignId, DesignOption } from '../engine/types'

type DesignCardsProps = {
  designs: [DesignOption, DesignOption] | null
  selectedId: DesignId
  onSelect: (id: DesignId) => void
}

function meters(value: number): string {
  return `${Math.round(value).toLocaleString()} m²`
}

export function DesignCards({ designs, selectedId, onSelect }: DesignCardsProps) {
  if (!designs) {
    return (
      <section className="designs">
        <h2>Designs</h2>
        <p className="muted">Draw a plot inside ย.5 to compare a slab and a tower.</p>
      </section>
    )
  }

  return (
    <section className="designs">
      <h2>Designs</h2>
      <p className="formula">
        Both sit inside the setback envelope. The checklist uses the same FAR, height, open
        space, and setback numbers as the envelope. Mock rules — not a permit.
      </p>
      <div className="design-tabs" role="tablist">
        {designs.map((design) => {
          const fails = design.checklist.filter((row) => !row.pass).length
          const selected = design.id === selectedId
          return (
            <button
              key={design.id}
              type="button"
              role="tab"
              aria-selected={selected}
              className={selected ? 'design-tab active' : 'design-tab'}
              onClick={() => onSelect(design.id)}
            >
              <span className="swatch" style={{ background: design.color }} />
              {design.name}
              <span className={fails === 0 ? 'pass' : 'fail'}>
                {fails === 0 ? 'All pass' : `${fails} fail`}
              </span>
            </button>
          )
        })}
      </div>
      {designs
        .filter((design) => design.id === selectedId)
        .map((design) => (
          <article key={design.id} className="design-card">
            <p className="formula">{design.summary}</p>
            <dl className="stats">
              <div>
                <dt>Plate</dt>
                <dd>{meters(design.footprintAreaM2)}</dd>
              </div>
              <div>
                <dt>Floors</dt>
                <dd>{design.floorCount}</dd>
              </div>
              <div>
                <dt>Height</dt>
                <dd>{design.heightM.toFixed(0)} m</dd>
              </div>
              <div>
                <dt>GFA</dt>
                <dd>{meters(design.gfaM2)}</dd>
              </div>
            </dl>
            <ul className="checklist">
              {design.checklist.map((row) => (
                <li key={row.id} className={row.pass ? 'check pass' : 'check fail'}>
                  <span className="check-mark">{row.pass ? 'Pass' : 'Fail'}</span>
                  <span>
                    <strong>{row.label}</strong>
                    <span className="check-detail">{row.detail}</span>
                    <span className="rule-clause">{row.clause}</span>
                  </span>
                </li>
              ))}
            </ul>
          </article>
        ))}
    </section>
  )
}
