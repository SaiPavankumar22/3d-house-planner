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

export type ZoneLookupResult = {
  status: ZoneLookupStatus
  zoneCode: string | null
  zoneLabelTh: string | null
  zoneNameTh: string | null
  zoneNameEn: string | null
  provisional: boolean
  message: string
}
