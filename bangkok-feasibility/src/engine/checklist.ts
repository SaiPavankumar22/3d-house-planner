import type { ZoneRules } from '../types/rules'
import type { BuildingType, CheckRow, DesignOption, FeasibilityResult } from './types'

type Plate = Pick<
  DesignOption,
  'footprint2d' | 'footprintAreaM2' | 'floorCount' | 'heightM' | 'gfaM2'
>

/**
 * Pass/fail rows for one massing. Every threshold comes from the shared
 * feasibility result and the zone rules, not from a second calculation path.
 * Each row has an English `detail` and a `detailKey` + `detailParams` pair the UI uses
 * to show the same line in another language.
 */
export function checklistForDesign(
  plate: Plate,
  envelope: Omit<FeasibilityResult, 'designs'>,
  rules: ZoneRules,
  roadReserveWidthM: number,
  buildingType: BuildingType,
  insideSetbacks: boolean,
): CheckRow[] {
  const far = envelope.plotAreaM2 > 0 ? plate.gfaM2 / envelope.plotAreaM2 : 0
  const openActual = Math.max(0, envelope.plotAreaM2 - plate.footprintAreaM2)
  const openRatio = plate.gfaM2 > 0 ? openActual / plate.gfaM2 : Number.POSITIVE_INFINITY
  const useClause = rules.allowedUses.find((use) => use.use === buildingType)?.clause
    ?? `Condo/use conditions not transcribed for ${buildingType}.`
  const verifiedSetback = plate.heightM <= 15 && roadReserveWidthM < 6
  const highRiseRoadThreshold =
    plate.gfaM2 > 30000
      ? rules.highRise.roadWidthAbove30kM.value
      : rules.highRise.roadWidthUpTo30kM.value
  const notApplicable = 'Not applicable below the high-rise trigger'

  return [
    {
      id: 'use',
      label: 'Use',
      pass: false,
      status: 'not-transcribed',
      detail: `${buildingType} conditions not transcribed`,
      detailKey: 'useNotTranscribed',
      detailParams: { type: buildingType },
      clause: useClause,
    },
    {
      id: 'far',
      label: 'FAR',
      pass: false,
      status: 'reported',
      detail: `${far.toFixed(2)} reported vs ${rules.farMax.value}:1 (${m2(plate.gfaM2)} / ${m2(envelope.gfaMaxM2)})`,
      detailKey: 'far',
      detailParams: {
        far: far.toFixed(2),
        max: rules.farMax.value,
        gfa: m2(plate.gfaM2),
        gfaMax: m2(envelope.gfaMaxM2),
      },
      clause: rules.farMax.clause,
    },
    {
      id: 'height',
      label: 'Height',
      pass: plate.heightM <= envelope.heightLimitM + 1e-6,
      status: plate.heightM <= envelope.heightLimitM + 1e-6 ? 'pass' : 'fail',
      detail: `${plate.heightM.toFixed(0)} m ≤ ${envelope.heightLimitM} m (${plate.floorCount} × ${envelope.floorHeightM} m)`,
      detailKey: 'height',
      detailParams: {
        h: plate.heightM.toFixed(0),
        cap: envelope.heightLimitM,
        floors: plate.floorCount,
        floorH: envelope.floorHeightM,
      },
      clause: rules.heightPlane.clause,
    },
    {
      id: 'open-space',
      label: 'Open space',
      pass: false,
      status: 'reported',
      detail:
        plate.gfaM2 <= 0
          ? 'Reported assumption; not enforced'
          : `${openRatio.toFixed(2)} reported vs ${rules.openSpaceRatioMin.value} (${m2(openActual)} open)`,
      detailKey: plate.gfaM2 <= 0 ? 'openNone' : 'open',
      detailParams: {
        ratio: openRatio.toFixed(2),
        min: rules.openSpaceRatioMin.value,
        open: m2(openActual),
      },
      clause: rules.openSpaceRatioMin.clause,
    },
    {
      id: 'setbacks',
      label: 'Setbacks',
      pass: verifiedSetback && insideSetbacks,
      status: !verifiedSetback ? 'not-transcribed' : insideSetbacks ? 'pass' : 'fail',
      detail: !verifiedSetback
        ? 'Front setback for this road width or wall condition is not transcribed'
        : insideSetbacks
          ? 'Solid wall up to 15 m sits inside the verified setback footprint'
          : 'No plate inside the verified setback footprint',
      detailKey: !verifiedSetback
        ? 'setbackUnverified'
        : insideSetbacks
          ? 'setbackInside'
          : 'setbackOutside',
      clause: `Side/rear ${rules.setbacksM.side.clause}; front ${rules.setbacksM.front.clause}`,
    },
    {
      id: 'plot-width',
      label: 'Plot width',
      pass: false,
      status: 'not-transcribed',
      detail: `${envelope.minPlotWidthM.toFixed(1)} m; minimum plot width not transcribed`,
      detailKey: 'plotWidth',
      detailParams: { w: envelope.minPlotWidthM.toFixed(1) },
      clause: rules.minPlotWidthM.clause,
    },
    {
      id: 'road',
      label: 'Road reserve',
      pass:
        !envelope.highRise
          ? false
          : plate.gfaM2 > 30000
            ? roadReserveWidthM + 1e-6 >= highRiseRoadThreshold
            : false,
      status: !envelope.highRise
        ? 'not-applicable'
        : plate.gfaM2 > 30000
          ? roadReserveWidthM + 1e-6 >= highRiseRoadThreshold ? 'pass' : 'fail'
          : 'not-transcribed',
      detail:
        !envelope.highRise
          ? notApplicable
          : plate.gfaM2 > 30000
            ? `${roadReserveWidthM} m vs ${highRiseRoadThreshold} m`
            : `${roadReserveWidthM} m; connection to another road ≥ 10 m is not transcribed`,
      detailKey: !envelope.highRise
        ? 'notApplicableHighRise'
        : plate.gfaM2 > 30000
          ? 'roadCompare'
          : 'roadConnection',
      detailParams: { road: roadReserveWidthM, need: highRiseRoadThreshold },
      clause:
        rules.highRise.roadWidthUpTo30kM.clause,
    },
    {
      id: 'envelope-gfa',
      label: 'Envelope GFA',
      pass: false,
      status: 'not-transcribed',
      detail: `${m2(plate.gfaM2)} vs envelope ${m2(envelope.totalFloorAreaM2)}`,
      detailKey: 'envelopeGfa',
      detailParams: { gfa: m2(plate.gfaM2), env: m2(envelope.totalFloorAreaM2) },
      clause: 'Not transcribed as a legal pass/fail rule',
    },
    {
      id: 'frontage',
      label: 'High-rise frontage',
      pass: envelope.highRise && envelope.frontageM >= rules.highRise.frontageM.value,
      status: !envelope.highRise
        ? 'not-applicable'
        : envelope.frontageM >= rules.highRise.frontageM.value ? 'pass' : 'fail',
      detail: !envelope.highRise
        ? notApplicable
        : `${envelope.frontageM.toFixed(1)} m vs ${rules.highRise.frontageM.value} m`,
      detailKey: !envelope.highRise ? 'notApplicableHighRise' : 'frontageCompare',
      detailParams: { f: envelope.frontageM.toFixed(1), need: rules.highRise.frontageM.value },
      clause: rules.highRise.frontageM.clause,
    },
    {
      id: 'fire-road',
      label: 'High-rise fire road',
      pass: false,
      status: envelope.highRise ? 'not-transcribed' : 'not-applicable',
      detail: envelope.highRise
        ? `${rules.highRise.fireRoadM.value} m unobstructed around the building; geometry not transcribed`
        : notApplicable,
      detailKey: envelope.highRise ? 'fireRoad' : 'notApplicableHighRise',
      detailParams: { m: rules.highRise.fireRoadM.value },
      clause: rules.highRise.fireRoadM.clause,
    },
  ]
}

function m2(value: number): string {
  return `${Math.round(value).toLocaleString('en-US')} m²`
}
