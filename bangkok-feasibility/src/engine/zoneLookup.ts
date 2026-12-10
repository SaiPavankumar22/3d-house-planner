import { area } from '@turf/area'
import { booleanPointInPolygon } from '@turf/boolean-point-in-polygon'
import { centroid } from '@turf/centroid'
import { featureCollection } from '@turf/helpers'
import { intersect } from '@turf/intersect'
import type { Feature, MultiPolygon, Polygon, Position } from 'geojson'
import {
  BOUNDARY_REVIEW_DISTANCE_M,
  type BoundaryCheck,
  type LupFeatureCollection,
  type ZoneLookupResult,
} from '../types/zone'

const OUTSIDE: ZoneLookupResult = {
  status: 'outside',
  boundary: null,
  zoneCode: null,
  zoneLabelTh: null,
  zoneNameTh: null,
  zoneNameEn: null,
  provisional: false,
  message:
    'Plot centroid is outside the study-area zoning polygons. Redraw inside the highlighted zone.',
}

/** Overlap shares below this are treated as numerical noise. */
const MIN_SHARE = 0.001

export function lookupZoneFromPlot(
  plot: Polygon | null,
  lup: LupFeatureCollection | null,
): ZoneLookupResult {
  if (!plot) {
    return {
      status: 'no-plot',
      boundary: null,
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
      boundary: checkBoundary(plotFeature, feature, lup),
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

/**
 * Which zone polygons the plot overlaps, and how close it is to the edge of
 * the matched polygon. Uses only the loaded zoning data; boundaries that are
 * not in the data cannot be detected.
 */
function checkBoundary(
  plot: Feature<Polygon>,
  matched: LupFeatureCollection['features'][number],
  lup: LupFeatureCollection,
): BoundaryCheck {
  const plotArea = area(plot)
  const overlaps: BoundaryCheck['overlaps'] = []
  let covered = 0

  for (const feature of lup.features) {
    if (feature.geometry?.type !== 'Polygon' && feature.geometry?.type !== 'MultiPolygon') continue
    let shared = 0
    try {
      const common = intersect(
        featureCollection<Polygon | MultiPolygon>([plot, feature as Feature<Polygon | MultiPolygon>]),
      )
      shared = common ? area(common) : 0
    } catch {
      shared = 0
    }
    const share = plotArea > 0 ? Math.min(1, shared / plotArea) : 0
    if (share < MIN_SHARE) continue
    covered += share
    const zoneCode = feature.properties?.zoneCode ?? 'UNKNOWN'
    overlaps.push({
      zoneCode,
      zoneLabelTh: feature.properties?.zoneLabelTh ?? zoneCode,
      share,
    })
  }

  const outsideShare = Math.max(0, 1 - covered)
  const nearestEdgeM = nearestEdgeDistanceM(plot.geometry, matched.geometry)
  return {
    overlaps,
    outsideShare,
    splitPlot: overlaps.length > 1 || outsideShare > 0.01,
    nearestEdgeM,
    nearBoundary: nearestEdgeM != null && nearestEdgeM <= BOUNDARY_REVIEW_DISTANCE_M,
  }
}

type XY = [number, number]

/** Smallest distance in metres between the plot outline and the zone polygon edges. */
function nearestEdgeDistanceM(plot: Polygon, zone: Polygon | MultiPolygon): number | null {
  const plotRing = plot.coordinates[0]
  if (!plotRing || plotRing.length < 4) return null
  const origin = plotRing[0]
  const toXY = (point: Position): XY => {
    const metersPerDegLng = 111320 * Math.cos((origin[1] * Math.PI) / 180)
    return [(point[0] - origin[0]) * metersPerDegLng, (point[1] - origin[1]) * 110540]
  }

  const plotPoints = plotRing.map(toXY)
  const zoneRings = zone.type === 'Polygon' ? zone.coordinates : zone.coordinates.flat()
  let best = Number.POSITIVE_INFINITY

  for (const ring of zoneRings) {
    const zonePoints = ring.map(toXY)
    for (let i = 0; i < zonePoints.length - 1; i += 1) {
      for (const point of plotPoints) {
        best = Math.min(best, distanceToSegment(point, zonePoints[i], zonePoints[i + 1]))
      }
    }
    for (const point of zonePoints) {
      for (let i = 0; i < plotPoints.length - 1; i += 1) {
        best = Math.min(best, distanceToSegment(point, plotPoints[i], plotPoints[i + 1]))
      }
    }
  }
  return Number.isFinite(best) ? best : null
}

function distanceToSegment(p: XY, a: XY, b: XY): number {
  const dx = b[0] - a[0]
  const dy = b[1] - a[1]
  const lengthSquared = dx * dx + dy * dy
  if (lengthSquared === 0) return Math.hypot(p[0] - a[0], p[1] - a[1])
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / lengthSquared))
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy))
}
