import type { FeatureCollection, MultiPolygon, Polygon } from 'geojson'

export type LupZoneProperties = {
  zoneCode: string
  zoneLabelTh?: string
  zoneNameTh?: string
  zoneNameEn?: string
  provisional?: boolean
  note?: string
}

export type LupFeatureCollection = FeatureCollection<
  Polygon | MultiPolygon,
  LupZoneProperties
>

export type ZoneLookupStatus = 'no-plot' | 'inside' | 'outside'

/**
 * Review distance for the "check zone for this plot" warning. This is a UI
 * review threshold, not a legal value.
 */
export const BOUNDARY_REVIEW_DISTANCE_M = 50

export type ZoneOverlap = {
  zoneCode: string
  zoneLabelTh: string
  /** Share of the plot area (0..1) inside this zone polygon. */
  share: number
}

export type BoundaryCheck = {
  overlaps: ZoneOverlap[]
  /** Share of the plot that lies outside every loaded zone polygon. */
  outsideShare: number
  /** More than one zone overlaps, or part of the plot is outside the loaded zones. */
  splitPlot: boolean
  /** Metres from the plot to the nearest edge of the matched zone polygon. */
  nearestEdgeM: number | null
  nearBoundary: boolean
}

export type ZoneLookupResult = {
  status: ZoneLookupStatus
  boundary: BoundaryCheck | null
  zoneCode: string | null
  zoneLabelTh: string | null
  zoneNameTh: string | null
  zoneNameEn: string | null
  provisional: boolean
  message: string
}
