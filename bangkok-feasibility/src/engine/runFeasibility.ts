import { area } from '@turf/turf'
import type { ZoneRules } from '../types/rules'
import { buildDesigns } from './designs'
import { footprintAfterSetbacks, heightPlaneLimitM, minAxisWidthM } from './setbacks'
import type { FeasibilityInput, FeasibilityResult, OpenSpaceCheck } from './types'

/**
 * Illustrative until MR 2556 transcription:
 * front inset = zone front setback + half the road reserve width,
 * so the envelope moves whenever the road-width control changes.
 */
export function appliedFrontSetbackM(zoneFrontM: number, roadReserveWidthM: number): number {
  return zoneFrontM + Math.max(0, roadReserveWidthM) / 2
}

export function runFeasibility(input: FeasibilityInput, rules: ZoneRules): FeasibilityResult {
  const plotAreaM2 = area(input.plot)
  const floorHeightM = rules.floorHeightM?.value ?? 3.2
  const frontM =
    input.roadReserveWidthM < 6
      ? Math.max(0, rules.setbacksM.front.value - input.roadReserveWidthM / 2)
      : 0
  const sideM = rules.setbacksM.side.value
  const rearM = rules.setbacksM.rear.value

  const footprint2d = footprintAfterSetbacks(input.plot, input.frontEdgeIndex, frontM, sideM, rearM)
  const footprintAreaM2 = footprint2d ? area(footprint2d) : 0
  const heightLimitM = heightPlaneLimitM(
    input.plot,
    footprint2d,
    input.frontEdgeIndex,
    input.roadReserveWidthM,
  )

  const gfaMaxM2 = Math.max(0, rules.farMax.value) * plotAreaM2
  const floorsByHeight = Math.max(0, Math.floor(heightLimitM / floorHeightM))
  const floorsByFar =
    footprintAreaM2 > 0.5 ? Math.floor(gfaMaxM2 / footprintAreaM2) : 0
  // Default envelope uses the verified height plane only (MR 55 Cl. 44-46). The FAR in the
  // rules is reported, not verified, so the height it would allow is shown separately.
  const maxFloorCount = footprint2d == null ? 0 : floorsByHeight
  const achievableHeightM = maxFloorCount * floorHeightM
  const farLimitedFloorCount =
    footprint2d == null ? 0 : Math.max(0, Math.min(floorsByHeight, floorsByFar))
  const farLimitedHeightM = farLimitedFloorCount * floorHeightM
  const requestedHeightM = input.buildingHeightM ?? achievableHeightM
  const floorCount =
    footprint2d == null
      ? 0
      : Math.max(1, Math.round(Math.max(floorHeightM, requestedHeightM) / floorHeightM))
  const selectedHeightM = floorCount * floorHeightM
  const totalFloorAreaM2 = footprint2d ? floorCount * footprintAreaM2 : 0

  let binding: FeasibilityResult['binding'] = 'none'
  if (!footprint2d || footprintAreaM2 < 0.5) binding = 'setbacks'
  else if (floorsByFar < floorsByHeight) binding = 'far'
  else if (floorsByHeight < floorsByFar) binding = 'height'
  else binding = 'both'

  const actualOpenM2 = Math.max(0, plotAreaM2 - footprintAreaM2)
  const openSpace = openSpaceCheck(actualOpenM2, totalFloorAreaM2, rules.openSpaceRatioMin.value)
  const minPlotWidthM = minAxisWidthM(input.plot)
  const usePermitted = false
  const frontageM = frontEdgeLengthM(input.plot, input.frontEdgeIndex)
  const highRise =
    selectedHeightM >= rules.highRise.heightThresholdM.value ||
    totalFloorAreaM2 >= rules.highRise.floorAreaThresholdM2.value

  const envelope = {
    zoneCode: input.zoneCode,
    buildingType: input.buildingType,
    usePermitted,
    plotAreaM2,
    footprintAreaM2,
    footprint2d,
    appliedFrontSetbackM: frontM,
    frontSetbackVerified: input.roadReserveWidthM < 6,
    appliedSideSetbackM: sideM,
    appliedRearSetbackM: rearM,
    heightLimitM,
    selectedHeightM,
    achievableHeightM,
    farLimitedHeightM,
    floorHeightM,
    floorCount,
    gfaMaxM2,
    totalFloorAreaM2,
    binding,
    openSpace,
    minPlotWidthM,
    minPlotWidthRequiredM: rules.minPlotWidthM.value,
    minPlotWidthPass: false,
    frontageM,
    highRise,
    envelope3d: { floorHeightM, maxHeightM: achievableHeightM },
  }

  return { ...envelope, designs: buildDesigns(input, rules, envelope) }
}

function frontEdgeLengthM(plot: FeasibilityInput['plot'], edgeIndex: number): number {
  const ring = plot.coordinates[0] ?? []
  if (ring.length < 2) return 0
  const edgeCount = ring.length - 1
  const index = ((edgeIndex % edgeCount) + edgeCount) % edgeCount
  const a = ring[index]
  const b = ring[index + 1]
  const metersPerLng = 111320 * Math.cos((a[1] * Math.PI) / 180)
  return Math.hypot(
    (b[0] - a[0]) * metersPerLng,
    (b[1] - a[1]) * 110540,
  )
}

function openSpaceCheck(actualM2: number, gfaM2: number, minRatio: number): OpenSpaceCheck {
  if (gfaM2 <= 0) {
    return {
      requiredM2: 0,
      actualM2,
      ratio: Number.POSITIVE_INFINITY,
      minRatio,
      pass: true,
      basis: 'open-ground-over-gfa',
    }
  }
  const ratio = actualM2 / gfaM2
  return {
    requiredM2: minRatio * gfaM2,
    actualM2,
    ratio,
    minRatio,
    pass: ratio + 1e-9 >= minRatio,
    basis: 'open-ground-over-gfa',
  }
}
