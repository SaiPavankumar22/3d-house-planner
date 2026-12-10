import type { DesignId, DesignOption } from '../engine/types'
import { t, type Language } from '../i18n'
import { checkDetail, checkLabel, localizeText } from '../i18nRules'

type DesignCardsProps = {
  designs: [DesignOption, DesignOption] | null
  selectedId: DesignId
  onSelect: (id: DesignId) => void
  language: Language
}

function areaText(value: number, language: Language): string {
  return `${Math.round(value).toLocaleString()} ${language === 'th' ? 'ตร.ม.' : 'm²'}`
}

/** Only a rule that was actually checked and failed counts as a fail. */
function isFail(row: DesignOption['checklist'][number]): boolean {
  return row.status === 'fail'
}

/** Reported or not-transcribed rows are shown, but never counted as pass or fail. */
function isUnverified(row: DesignOption['checklist'][number]): boolean {
  return row.status === 'reported' || row.status === 'not-transcribed'
}

function statusLabel(
  status: NonNullable<DesignOption['checklist'][number]['status']> | undefined,
  language: Language,
): string {
  if (status === 'reported') return t(language, 'reportedNotVerified')
  if (status === 'not-transcribed') return t(language, 'notTranscribed')
  if (status === 'not-applicable') return t(language, 'notApplicable')
  return status === 'pass' ? t(language, 'pass') : t(language, 'fail')
}

export function DesignCards({ designs, selectedId, onSelect, language }: DesignCardsProps) {
  if (!designs) {
    return (
      <section className="designs">
        <h2>{t(language, 'designs')}</h2>
        <p className="muted">{t(language, 'drawToCompare')}</p>
      </section>
    )
  }

  return (
    <section className="designs">
      <h2>{t(language, 'designs')}</h2>
      <p className="formula">
        {t(language, 'designsIntro')}
      </p>
      <div className="design-tabs" role="tablist">
        {designs.map((design) => {
          const fails = design.checklist.filter(isFail).length
          const unverified = design.checklist.filter(isUnverified).length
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
              {design.id === 'slab' ? t(language, 'slab') : t(language, 'tower')}
              <span className={fails === 0 ? 'pass' : 'fail'}>
                {fails === 0
                  ? t(language, 'noFails')
                  : fails === 1
                    ? t(language, 'oneFail')
                    : `${fails} ${t(language, 'fails')}`}
              </span>
              {unverified > 0 ? (
                <span className="reported">
                  {' '}· {unverified} {t(language, 'notVerified')}
                </span>
              ) : null}
            </button>
          )
        })}
      </div>
      {designs
        .filter((design) => design.id === selectedId)
        .map((design) => (
          <article key={design.id} className="design-card">
            <p className="formula">
              {design.id === 'slab' ? t(language, 'slabSummary') : t(language, 'towerSummary')}
            </p>
            {design.checklist.some(isFail) ? (
              <div className="failing-rules">
                <strong>{t(language, 'failingRules')}</strong>
                <ul>
                  {design.checklist
                    .filter(isFail)
                    .map((row) => (
                      <li key={row.id}>
                        <strong>{checkLabel(language, row.id, row.label)}</strong>
                        <span>{checkDetail(language, row)}</span>
                      </li>
                    ))}
                </ul>
              </div>
            ) : null}
            <dl className="stats">
              <div>
                <dt>{t(language, 'plate')}</dt>
                <dd>{areaText(design.footprintAreaM2, language)}</dd>
              </div>
              <div>
                <dt>{t(language, 'floors')}</dt>
                <dd>{design.floorCount}</dd>
              </div>
              <div>
                <dt>{t(language, 'height')}</dt>
                <dd>{design.heightM.toFixed(0)} {language === 'th' ? 'ม.' : 'm'}</dd>
              </div>
              <div>
                <dt>{t(language, 'gfa')}</dt>
                <dd>{areaText(design.gfaM2, language)}</dd>
              </div>
            </dl>
            <ul className="checklist">
              {design.checklist.map((row) => (
                <li
                  key={row.id}
                  className={row.pass ? 'check pass' : row.status === 'reported' || row.status === 'not-transcribed' || row.status === 'not-applicable' ? 'check reported' : 'check fail'}
                >
                  <span className="check-mark">
                    {statusLabel(row.status, language)}
                  </span>
                  <span>
                    <strong>{checkLabel(language, row.id, row.label)}</strong>
                    <span className="check-detail">{checkDetail(language, row)}</span>
                    <span className="rule-clause">{localizeText(language, row.clause)}</span>
                  </span>
                </li>
              ))}
            </ul>
          </article>
        ))}
    </section>
  )
}
