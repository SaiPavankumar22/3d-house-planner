export type ClauseValue<T> = {
  value: T
  clause: string
}

export type ZoneRules = {
  zoneCode: string
  zoneLabelTh: string
  zoneNameTh: string
  zoneNameEn: string
  regulation: string
  mock?: boolean
  sourceNote?: string
  allowedUses: Array<{
    use: string
    labelTh?: string
    clause: string
  }>
  farMax: ClauseValue<number>
  openSpaceRatioMin: ClauseValue<number>
  heightMaxM: ClauseValue<number>
  setbacksM: {
    front: ClauseValue<number>
    side: ClauseValue<number>
    rear: ClauseValue<number>
  }
  minPlotWidthM: ClauseValue<number>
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
