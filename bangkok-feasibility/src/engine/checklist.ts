import type { ZoneRules } from '../types/rules'
import type { BuildingType, CheckRow, DesignOption, FeasibilityResult } from './types'

/** Illustrative condo frontage gate until MR 2556 is transcribed. */
export const ILLUSTRATIVE_CONDO_ROAD_M = 10

type Plate = Pick<
  DesignOption,
  'footprint2d' | 'footprintAreaM2' | 'floorCount' | 'heightM' | 'gfaM2'
>

/**
 * Pass/fail rows for one massing. Every threshold comes from the shared
 * feasibility result and the zone rules, not from a second calculation path.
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
  const open =
    plate.gfaM2 <= 0
      ? { pass: plate.footprint2d != null, ratio: Number.POSITIVE_INFINITY, required: 0 }
      : {
          pass: openActual / plate.gfaM2 + 1e-9 >= rules.openSpaceRatioMin.value,
          ratio: openActual / plate.gfaM2,
          required: rules.openSpaceRatioMin.value * plate.gfaM2,
        }
  const gfaGap = Math.abs(plate.gfaM2 - envelope.totalFloorAreaM2)
  const gfaMatch =
    plate.footprint2d != null &&
    gfaGap <= Math.max(1, envelope.totalFloorAreaM2 * 0.01)

  const useClause = rules.allowedUses.find((use) => use.use === buildingType)?.clause
    ?? `MOCK — verify ${buildingType} from MR 2556 ข้อ 12 and บัญชีท้าย ย.5`

  return [
    {
      id: 'use',
      label: 'Use',
      pass: envelope.usePermitted,
      detail: envelope.usePermitted
        ? `${buildingType} is listed for ย.5`
        : `${buildingType} is not listed for this zone`,
      clause: useClause,
    },
    {
      id: 'far',
      label: 'FAR',
      pass: plate.gfaM2 <= envelope.gfaMaxM2 + 1e-6,
      detail: `${far.toFixed(2)} ≤ ${rules.farMax.value} (${m2(plate.gfaM2)} / ${m2(envelope.gfaMaxM2)} max)`,
      clause: rules.farMax.clause,
    },
    {
      id: 'height',
      label: 'Height',
      pass: plate.heightM <= envelope.heightLimitM + 1e-6,
      detail: `${plate.heightM.toFixed(0)} m ≤ ${envelope.heightLimitM} m (${plate.floorCount} × ${envelope.floorHeightM} m)`,
      clause: rules.heightMaxM.clause,
    },
    {
      id: 'open-space',
      label: 'Open space',
      pass: open.pass,
      detail:
        plate.gfaM2 <= 0
          ? 'No floor area to compare'
          : `${open.ratio.toFixed(2)} vs ${rules.openSpaceRatioMin.value} (${m2(openActual)} open / ${m2(open.required)} required)`,
      clause: rules.openSpaceRatioMin.clause,
    },
    {
      id: 'setbacks',
      label: 'Setbacks',
      pass: insideSetbacks,
      detail: insideSetbacks
        ? 'Plate sits inside the setback footprint'
        : 'No plate inside the setbacks',
      clause: `Front ${rules.setbacksM.front.clause}`,
    },
    {
      id: 'plot-width',
      label: 'Plot width',
      pass: envelope.minPlotWidthPass,
      detail: `${envelope.minPlotWidthM.toFixed(1)} m / ${envelope.minPlotWidthRequiredM} m minimum`,
      clause: rules.minPlotWidthM.clause,
    },
    {
      id: 'road',
      label: 'Road reserve',
      pass:
        buildingType === 'condo'
          ? roadReserveWidthM + 1e-6 >= ILLUSTRATIVE_CONDO_ROAD_M
          : true,
      detail:
        buildingType === 'condo'
          ? `${roadReserveWidthM} m vs ${ILLUSTRATIVE_CONDO_ROAD_M} m illustrative minimum for อาคารชุด`
          : `${roadReserveWidthM} m; no house road-width gate is configured`,
      clause:
        buildingType === 'condo'
          ? 'MOCK — illustrative road-width gate for condo; not transcribed from MR 2556'
          : 'MOCK — verify house road-width treatment from MR 2556',
    },
    {
      id: 'envelope-gfa',
      label: 'Envelope GFA',
      pass: gfaMatch,
      detail: `${m2(plate.gfaM2)} vs envelope ${m2(envelope.totalFloorAreaM2)}`,
      clause: 'Same floor area as the setback envelope, still inside FAR and height',
    },
  ]
}

function m2(value: number): string {
  return `${Math.round(value).toLocaleString('en-US')} m²`
}
