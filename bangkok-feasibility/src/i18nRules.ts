import type { CheckRow } from './engine/types'
import { t, type Language } from './i18n'

/**
 * Thai wording for rule labels, clause text and checklist details.
 * English is the source text and the fallback: any string without a Thai entry is
 * shown as written in the rules data, never guessed. Only wording is translated;
 * every number comes from the rules data or the engine.
 */

const labels = {
  en: {
    subZone: 'Sub-zone',
    effectiveDate: 'Effective date',
    heightMeasurement: 'Height measurement',
    highRiseTrigger: 'High-rise trigger',
    highRiseRoad: 'High-rise road width',
    highRiseFrontage: 'High-rise frontage',
    highRiseFireRoad: 'High-rise fire road',
    farBonusCap: 'FAR bonus cap',
    residentialOpenSpace: 'Residential plot open space',
    reportedFront10to20: 'Reported front setback, 10–20 m roads',
    reportedFrontOver20: 'Reported front setback, over 20 m',
    reportedSideRear: 'Reported side/rear walls with openings',
    zone: 'Zone',
    notTranscribed: 'not transcribed',
    reportedNote: 'reported, not verified',
    notTranscribedNote: 'not transcribed',
    heightPlaneValue: '2 × horizontal distance to opposite road boundary',
    highRiseTriggerValue: '≥ 23 m or ≥ 10,000 m² total floor area',
    ofRoadWidth: 'of road width',
    checkUse: 'Use',
    checkFar: 'FAR',
    checkHeight: 'Height',
    checkOpenSpace: 'Open space',
    checkSetbacks: 'Setbacks',
    checkPlotWidth: 'Plot width',
    checkRoad: 'Road reserve',
    checkEnvelopeGfa: 'Envelope GFA',
    checkFrontage: 'High-rise frontage',
    checkFireRoad: 'High-rise fire road',
    side: 'Side',
    rear: 'rear',
    loadingStudyArea: 'Loading study area…',
    outsideLoadedZones: 'Outside loaded zones',
    appTitle: 'Bangkok plot feasibility',
    studyTitle: 'Phra Khanong · ย.5 (Y5)',
  },
  th: {
    subZone: 'โซนย่อย',
    effectiveDate: 'วันที่มีผลบังคับใช้',
    heightMeasurement: 'การวัดความสูง',
    highRiseTrigger: 'เกณฑ์อาคารสูง',
    highRiseRoad: 'ความกว้างถนนสำหรับอาคารสูง',
    highRiseFrontage: 'ความกว้างด้านหน้าของอาคารสูง',
    highRiseFireRoad: 'ถนนดับเพลิงของอาคารสูง',
    farBonusCap: 'เพดาน FAR โบนัส',
    residentialOpenSpace: 'พื้นที่ว่างของแปลงที่อยู่อาศัย',
    reportedFront10to20: 'ระยะร่นด้านหน้าที่รายงาน ถนนกว้าง 10–20 ม.',
    reportedFrontOver20: 'ระยะร่นด้านหน้าที่รายงาน ถนนกว้างเกิน 20 ม.',
    reportedSideRear: 'ระยะร่นด้านข้าง/หลังที่รายงาน กรณีผนังมีช่องเปิด',
    zone: 'โซน',
    notTranscribed: 'ยังไม่ได้ถอดความ',
    reportedNote: 'ค่าที่รายงาน ยังไม่ยืนยัน',
    notTranscribedNote: 'ยังไม่ได้ถอดความ',
    heightPlaneValue: '2 × ระยะราบถึงแนวเขตถนนด้านตรงข้าม',
    highRiseTriggerValue: 'สูง ≥ 23 ม. หรือพื้นที่รวม ≥ 10,000 ตร.ม.',
    ofRoadWidth: 'ของความกว้างถนน',
    checkUse: 'การใช้ประโยชน์',
    checkFar: 'FAR',
    checkHeight: 'ความสูง',
    checkOpenSpace: 'พื้นที่ว่าง',
    checkSetbacks: 'ระยะร่น',
    checkPlotWidth: 'ความกว้างแปลง',
    checkRoad: 'ความกว้างถนน',
    checkEnvelopeGfa: 'พื้นที่รวมตามกรอบอาคาร',
    checkFrontage: 'ความกว้างด้านหน้าอาคารสูง',
    checkFireRoad: 'ถนนดับเพลิงอาคารสูง',
    side: 'ด้านข้าง',
    rear: 'ด้านหลัง',
    loadingStudyArea: 'กำลังโหลดพื้นที่ศึกษา…',
    outsideLoadedZones: 'นอกข้อมูลผัง',
    appTitle: 'ประเมินความเป็นไปได้ของแปลงที่ดินกรุงเทพมหานคร',
    studyTitle: 'พระโขนง · ย.5 (Y5)',
  },
} as const

export type RuleLabelKey = keyof typeof labels.en

export function ruleLabel(language: Language, key: RuleLabelKey): string {
  return labels[language][key]
}

/** Row label for a checklist id; falls back to the English label from the engine. */
export function checkLabel(language: Language, id: string, fallback: string): string {
  const map: Record<string, RuleLabelKey> = {
    use: 'checkUse',
    far: 'checkFar',
    height: 'checkHeight',
    'open-space': 'checkOpenSpace',
    setbacks: 'checkSetbacks',
    'plot-width': 'checkPlotWidth',
    road: 'checkRoad',
    'envelope-gfa': 'checkEnvelopeGfa',
    frontage: 'checkFrontage',
    'fire-road': 'checkFireRoad',
  }
  const key = map[id]
  return key ? ruleLabel(language, key) : fallback
}

// ---- clause and note text -------------------------------------------------

/** Whole strings from the rules data, matched first. */
const wholeTh: Record<string, string> = {
  'Not transcribed.': 'ยังไม่ได้ถอดความ',
  'Secondary source, Clause 12 not checked.': 'แหล่งอ้างอิงรอง ยังไม่ได้ตรวจข้อ 12',
  'Draft 4th revision is not in force and is not applied.':
    'ร่างแก้ไขครั้งที่ 4 ยังไม่มีผลบังคับใช้และไม่ได้นำมาใช้',
  'Prototype massing assumption; not a zoning clause.':
    'สมมติฐานการจัดมวลอาคารของต้นแบบ ไม่ใช่ข้อกำหนดผังเมือง',
  'Not transcribed as a legal pass/fail rule': 'ไม่ได้ถอดความเป็นกฎผ่าน/ไม่ผ่านตามกฎหมาย',
  'Prototype assumption — secondary source; bonus formulas not applied.':
    'สมมติฐานของต้นแบบ — แหล่งอ้างอิงรอง ไม่ได้ใช้สูตรโบนัส',
  'Prototype assumption — plot open space for residential; not enforced as law.':
    'สมมติฐานของต้นแบบ — พื้นที่ว่างของแปลงสำหรับที่อยู่อาศัย ไม่ได้บังคับเป็นกฎหมาย',
  'Prototype assumption — front setback = 1/10 of road width for roads 10–20 m; conflicts at exactly 20 m.':
    'สมมติฐานของต้นแบบ — ระยะร่นด้านหน้า = 1/10 ของความกว้างถนน สำหรับถนนกว้าง 10–20 ม. ขัดแย้งกันที่ 20 ม. พอดี',
  'Prototype assumption — front setback for roads over 20 m.':
    'สมมติฐานของต้นแบบ — ระยะร่นด้านหน้าสำหรับถนนกว้างเกิน 20 ม.',
  'Prototype assumption — side/rear setback for walls with openings at height ≤ 9 m.':
    'สมมติฐานของต้นแบบ — ระยะร่นด้านข้าง/หลังสำหรับผนังที่มีช่องเปิด ความสูงไม่เกิน 9 ม.',
  'Prototype assumption — side/rear setback for walls with openings at height 9–23 m.':
    'สมมติฐานของต้นแบบ — ระยะร่นด้านข้าง/หลังสำหรับผนังที่มีช่องเปิด ความสูง 9–23 ม.',
  'BMA map 1034.pdf; check the plot against the ย.6-30 block on On Nut Road by Khlong Phra Khanong.':
    'BMA map 1034.pdf; ตรวจแปลงเทียบกับบล็อก ย.6-30 บนถนนอ่อนนุชริมคลองพระโขนง',
  'Check zone for this plot near the ย.5-20 / ย.6-30 boundary. The On Nut Road block by Khlong Phra Khanong is ย.6-30.':
    'ตรวจสอบโซนของแปลงนี้ใกล้ขอบเขต ย.5-20 / ย.6-30 บล็อกถนนอ่อนนุชริมคลองพระโขนงคือ ย.6-30',
  'Verified sources: MR 2556, MR 55 Clauses 41 and 44–46 and Clause 50, MR 33 Clauses 1–3, and BMA map 1034.pdf. Secondary assumptions are reported only.':
    'แหล่งที่ตรวจแล้ว: กฎกระทรวง พ.ศ. 2556, กฎกระทรวงฉบับที่ 55 ข้อ 41 และข้อ 44–46 และข้อ 50, กฎกระทรวงฉบับที่ 33 ข้อ 1–3 และ BMA map 1034.pdf ส่วนสมมติฐานรองแสดงเป็นค่าที่รายงานเท่านั้น',
  'Road level or construction ground level to the highest part; for gable or hip roofs, to the top of the highest floor wall.':
    'จากระดับถนนหรือระดับพื้นดินที่ก่อสร้างถึงส่วนที่สูงที่สุด สำหรับหลังคาจั่วหรือปั้นหยา ถึงด้านบนของผนังชั้นสูงสุด',
  '16 May 2556': '16 พฤษภาคม 2556',
  'MR 2556 — condo is permitted in ย.5 with conditions not transcribed.':
    'กฎกระทรวง พ.ศ. 2556 — อาคารชุดอนุญาตใน ย.5 โดยมีเงื่อนไข ซึ่งยังไม่ได้ถอดความ',
  'Use the verified sloped height plane: 2 × horizontal distance to the opposite road boundary.':
    'ใช้ระนาบความสูงแบบลาดเอียงที่ยืนยันแล้ว: 2 × ระยะราบถึงแนวเขตถนนด้านตรงข้าม',
}

/** Wording fragments inside a clause; citations are rewritten by the regex below. */
const fragmentsTh: Array<[string, string]> = [
  [' — height at any point ≤ 2 × horizontal distance to the opposite road boundary.', ' — ความสูงทุกจุดต้องไม่เกิน 2 เท่าของระยะราบถึงแนวเขตถนนด้านตรงข้าม'],
  [' — for a road under 6 m, from the road centreline.', ' — กรณีถนนกว้างน้อยกว่า 6 ม. วัดจากกึ่งกลางถนน'],
  [' — solid wall up to 15 m tall.', ' — ผนังทึบสูงไม่เกิน 15 ม.'],
  [
    ' — for total floor area ≤ 30,000 m², including connection to another road ≥ 10.00 m.',
    ' — กรณีพื้นที่รวมไม่เกิน 30,000 ตร.ม. รวมถึงการเชื่อมกับถนนอีกสายกว้างไม่น้อยกว่า 10.00 ม.',
  ],
  [' — for total floor area above 30,000 m².', ' — กรณีพื้นที่รวมเกิน 30,000 ตร.ม.'],
  ['Side/rear ', 'ด้านข้าง/หลัง '],
  ['; front ', '; ด้านหน้า '],
]

function localizeCitations(text: string): string {
  return text
    .replace(/MR 2556/g, 'กฎกระทรวง พ.ศ. 2556')
    .replace(/MR (\d{2}) Clauses? ([\d–]+) paragraph 1/g, 'กฎกระทรวงฉบับที่ $1 ข้อ $2 วรรคหนึ่ง')
    .replace(/MR (\d{2}) Clauses? ([\d–]+)/g, 'กฎกระทรวงฉบับที่ $1 ข้อ $2')
}

/** Rule clause / note text in the chosen language; unknown text stays in English. */
export function localizeText(language: Language, text: string): string {
  if (language === 'en') return text
  const whole = wholeTh[text]
  if (whole) return whole
  let out = text
  for (const [from, to] of fragmentsTh) out = out.split(from).join(to)
  out = localizeCitations(out)
  const useMatch = /^Condo\/use conditions not transcribed for (\w+)\.$/.exec(out)
  if (useMatch) return `ยังไม่ได้ถอดความเงื่อนไขการใช้ประโยชน์สำหรับ ${t(language, useMatch[1] as 'condo' | 'house' | 'shop')}`
  return out
}

// ---- checklist details ----------------------------------------------------

const details = {
  en: {
    useNotTranscribed: '{type} conditions not transcribed',
    far: '{far} reported vs {max}:1 ({gfa} / {gfaMax})',
    height: '{h} m ≤ {cap} m ({floors} × {floorH} m)',
    openNone: 'Reported assumption; not enforced',
    open: '{ratio} reported vs {min} ({open} open)',
    setbackUnverified: 'Front setback for this road width or wall condition is not transcribed',
    setbackInside: 'Solid wall up to 15 m sits inside the verified setback footprint',
    setbackOutside: 'No plate inside the verified setback footprint',
    plotWidth: '{w} m; minimum plot width not transcribed',
    notApplicableHighRise: 'Not applicable below the high-rise trigger',
    roadCompare: '{road} m vs {need} m',
    roadConnection: '{road} m; connection to another road ≥ 10 m is not transcribed',
    envelopeGfa: '{gfa} vs envelope {env}',
    frontageCompare: '{f} m vs {need} m',
    fireRoad: '{m} m unobstructed around the building; geometry not transcribed',
  },
  th: {
    useNotTranscribed: 'ยังไม่ได้ถอดความเงื่อนไขของ {type}',
    far: '{far} (รายงาน) เทียบกับ {max}:1 ({gfa} / {gfaMax})',
    height: '{h} ม. ≤ {cap} ม. ({floors} × {floorH} ม.)',
    openNone: 'สมมติฐานที่รายงาน ไม่ได้บังคับใช้',
    open: '{ratio} (รายงาน) เทียบกับ {min} (ว่าง {open})',
    setbackUnverified: 'ยังไม่ได้ถอดความระยะร่นด้านหน้าสำหรับความกว้างถนนหรือลักษณะผนังนี้',
    setbackInside: 'ผนังทึบสูงไม่เกิน 15 ม. อยู่ภายในแนวระยะร่นที่ยืนยันแล้ว',
    setbackOutside: 'ไม่มีส่วนอาคารอยู่ภายในแนวระยะร่นที่ยืนยันแล้ว',
    plotWidth: '{w} ม.; ยังไม่ได้ถอดความความกว้างแปลงขั้นต่ำ',
    notApplicableHighRise: 'ไม่ใช้บังคับต่ำกว่าเกณฑ์อาคารสูง',
    roadCompare: '{road} ม. เทียบกับ {need} ม.',
    roadConnection: '{road} ม.; ยังไม่ได้ถอดความเงื่อนไขการเชื่อมกับถนนอีกสายกว้าง ≥ 10 ม.',
    envelopeGfa: '{gfa} เทียบกับกรอบอาคาร {env}',
    frontageCompare: '{f} ม. เทียบกับ {need} ม.',
    fireRoad: 'ถนนดับเพลิง {m} ม. รอบอาคารโดยไม่มีสิ่งกีดขวาง; ยังไม่ได้ถอดความรูปทรงเรขาคณิต',
  },
} as const

export type CheckDetailKey = keyof typeof details.en

/** Checklist detail line in the chosen language, built from the engine's values. */
export function checkDetail(language: Language, row: CheckRow): string {
  if (language === 'en' || !row.detailKey) return row.detail
  const template = (details.th as Record<string, string>)[row.detailKey]
  if (!template) return row.detail
  const params = row.detailParams ?? {}
  return template
    .replace(/\{(\w+)\}/g, (_match, name: string) => {
      const value = params[name]
      if (value == null) return `{${name}}`
      return name === 'type' ? t(language, String(value) as 'condo' | 'house' | 'shop') : String(value)
    })
    .replace(/ m²/g, ' ตร.ม.')
}
