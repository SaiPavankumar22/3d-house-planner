import type { Polygon } from 'geojson'

export type BuildingType = 'condo'

export type FeasibilityInput = {
  plot: Polygon
  frontEdgeIndex: number
  roadReserveWidthM: number
  buildingType: BuildingType
  zoneCode: string
}

export type OpenSpaceCheck = {
  requiredM2: number
  actualM2: number
  ratio: number
  minRatio: number
  pass: boolean
  /** Open space is ground area not covered by the footprint, compared with GFA. */
  basis: 'open-ground-over-gfa'
}

export type FeasibilityResult = {
  zoneCode: string
  buildingType: BuildingType
  usePermitted: boolean
  plotAreaM2: number
  footprintAreaM2: number
  footprint2d: Polygon | null
  appliedFrontSetbackM: number
  appliedSideSetbackM: number
  appliedRearSetbackM: number
  heightLimitM: number
  achievableHeightM: number
  floorHeightM: number
  floorCount: number
  gfaMaxM2: number
  totalFloorAreaM2: number
  binding: 'far' | 'height' | 'both' | 'none' | 'setbacks'
  openSpace: OpenSpaceCheck
  minPlotWidthM: number
  minPlotWidthRequiredM: number
  minPlotWidthPass: boolean
  envelope3d: { floorHeightM: number; maxHeightM: number }
}
