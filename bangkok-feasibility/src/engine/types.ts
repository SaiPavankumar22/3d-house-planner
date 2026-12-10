import type { Polygon } from 'geojson'

export type BuildingType = 'condo' | 'house' | 'shop'

export type FeasibilityInput = {
  plot: Polygon
  frontEdgeIndex: number
  roadReserveWidthM: number
  buildingType: BuildingType
  buildingHeightM?: number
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

export type DesignId = 'slab' | 'tower'

export type CheckRow = {
  id: string
  label: string
  pass: boolean
  status?: 'pass' | 'fail' | 'reported' | 'not-transcribed' | 'not-applicable'
  /** English detail line; the UI uses `detailKey` + `detailParams` to localise it. */
  detail: string
  detailKey?: string
  detailParams?: Record<string, string | number>
  clause: string
}

export type DesignOption = {
  id: DesignId
  name: string
  summary: string
  footprint2d: Polygon | null
  footprintAreaM2: number
  floorCount: number
  heightM: number
  gfaM2: number
  color: string
  checklist: CheckRow[]
}

export type FeasibilityResult = {
  zoneCode: string
  buildingType: BuildingType
  usePermitted: boolean
  plotAreaM2: number
  footprintAreaM2: number
  footprint2d: Polygon | null
  appliedFrontSetbackM: number
  frontSetbackVerified: boolean
  appliedSideSetbackM: number
  appliedRearSetbackM: number
  heightLimitM: number
  selectedHeightM: number
  /** Tallest whole-floor height the verified height plane allows. Default height. */
  achievableHeightM: number
  /** Height the reported (not verified) FAR would allow; shown beside the verified one. */
  farLimitedHeightM: number
  floorHeightM: number
  floorCount: number
  gfaMaxM2: number
  totalFloorAreaM2: number
  binding: 'far' | 'height' | 'both' | 'none' | 'setbacks'
  openSpace: OpenSpaceCheck
  minPlotWidthM: number
  minPlotWidthRequiredM: number | null
  minPlotWidthPass: boolean
  frontageM: number
  highRise: boolean
  envelope3d: { floorHeightM: number; maxHeightM: number }
  designs: [DesignOption, DesignOption]
}
