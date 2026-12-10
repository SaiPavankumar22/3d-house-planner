export type RuleStatus = 'verified' | 'reported' | 'not-transcribed'

export type ClauseValue<T> = {
  value: T
  clause: string
  status: RuleStatus
}

export type ZoneRules = {
  zoneCode: string
  zoneLabelTh: string
  zoneNameTh: string
  zoneNameEn: string
  mock?: boolean
  regulation: string
  subZone: ClauseValue<string>
  effectiveDate: ClauseValue<string>
  boundaryNote: string
  heightPlane: {
    multiplier: number
    clause: string
    status: 'verified'
  }
  heightMeasurement: ClauseValue<string>
  highRise: {
    heightThresholdM: ClauseValue<number>
    floorAreaThresholdM2: ClauseValue<number>
    roadWidthUpTo30kM: ClauseValue<number>
    roadWidthAbove30kM: ClauseValue<number>
    frontageM: ClauseValue<number>
    fireRoadM: ClauseValue<number>
    connectionRequired: ClauseValue<string>
  }
  farBonusCap: ClauseValue<number>
  residentialOpenSpace: ClauseValue<number>
  reportedSetbacks: {
    frontRoad10to20Ratio: ClauseValue<number>
    frontRoadOver20M: ClauseValue<number>
    sideRearOpeningsUpTo9M: ClauseValue<number>
    sideRearOpenings9to23M: ClauseValue<number>
  }
  draftNote: string
  sourceNote?: string
  allowedUses: Array<{
    use: string
    labelTh?: string
    clause: string
  }>
  farMax: ClauseValue<number>
  openSpaceRatioMin: ClauseValue<number>
  heightMaxM: ClauseValue<number | null>
  setbacksM: {
    front: ClauseValue<number>
    side: ClauseValue<number>
    rear: ClauseValue<number>
  }
  minPlotWidthM: ClauseValue<number | null>
  floorHeightM?: ClauseValue<number>
}

export type StudyAreaBounds = {
  name: string
  zoneCode: string
  zoneLabelTh: string
  center: [number, number]
  defaultZoom: number
  bbox: [number, number, number, number]
  notes?: string
}
