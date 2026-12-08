import { booleanPointInPolygon, centroid } from '@turf/turf'
import type { Feature, Polygon } from 'geojson'
import type { LupFeatureCollection, ZoneLookupResult } from '../types/zone'

const OUTSIDE: ZoneLookupResult = {
  status: 'outside',
  zoneCode: null,
  zoneLabelTh: null,
  zoneNameTh: null,
  zoneNameEn: null,
  provisional: false,
  message:
    'Plot centroid is outside the study-area zoning polygons. Redraw inside the highlighted zone.',
}

export function lookupZoneFromPlot(
  plot: Polygon | null,
  lup: LupFeatureCollection | null,
): ZoneLookupResult {
  if (!plot) {
    return {
      status: 'no-plot',
      zoneCode: null,
      zoneLabelTh: null,
      zoneNameTh: null,
      zoneNameEn: null,
      provisional: false,
      message: 'Draw a plot to look up the land-use zone.',
    }
  }

  if (!lup || lup.features.length === 0) {
    return {
      ...OUTSIDE,
      message: 'Zoning data is not loaded.',
    }
  }

  const plotFeature: Feature<Polygon> = {
    type: 'Feature',
    properties: {},
    geometry: plot,
  }
  const center = centroid(plotFeature)

  for (const feature of lup.features) {
    if (
      feature.geometry?.type !== 'Polygon' &&
      feature.geometry?.type !== 'MultiPolygon'
    ) {
      continue
    }
    if (!booleanPointInPolygon(center, feature)) continue

    const props = feature.properties ?? { zoneCode: 'UNKNOWN' }
    const zoneCode = props.zoneCode ?? 'UNKNOWN'
    return {
      status: 'inside',
      zoneCode,
      zoneLabelTh: props.zoneLabelTh ?? zoneCode,
      zoneNameTh: props.zoneNameTh ?? null,
      zoneNameEn: props.zoneNameEn ?? null,
      provisional: Boolean(props.provisional),
      message: props.provisional
        ? `Matched ${props.zoneLabelTh ?? zoneCode} (provisional LUP polygon — replace with real LUP cut).`
        : `Matched ${props.zoneLabelTh ?? zoneCode}.`,
    }
  }

  return OUTSIDE
}
