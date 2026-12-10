import { describe, expect, it } from 'vitest'
import { area } from '@turf/area'
import type { Polygon } from 'geojson'
import { createHeightPlane, footprintAfterSetbacks } from './setbacks'
import { runFeasibility } from './runFeasibility'
import { lookupZoneFromPlot } from './zoneLookup'
import { edgeCoords, rematchFrontEdge } from '../geo/plotMetrics'
import { checkDetail, localizeText } from '../i18nRules'
import type { ZoneRules } from '../types/rules'
import type { LupFeatureCollection } from '../types/zone'

const plot: Polygon = {
  type: 'Polygon',
  coordinates: [
    [
      [100.605, 13.705],
      [100.6054, 13.705],
      [100.6054, 13.70525],
      [100.605, 13.70525],
      [100.605, 13.705],
    ],
  ],
}

const rules: ZoneRules = {
  zoneCode: 'Y5',
  zoneLabelTh: 'ย.5',
  zoneNameTh: 'ที่อยู่อาศัยหนาแน่นปานกลาง',
  zoneNameEn: 'Medium-density residential',
  regulation: 'mock',
  allowedUses: [{ use: 'condo', clause: 'mock' }],
  farMax: { value: 4, clause: 'secondary source', status: 'reported' },
  openSpaceRatioMin: { value: 0.075, clause: 'secondary source', status: 'reported' },
  heightMaxM: { value: null, clause: 'height plane', status: 'verified' },
  subZone: { value: 'ย.5-20', clause: 'BMA map 1034.pdf', status: 'verified' },
  effectiveDate: { value: '16 May 2556', clause: 'MR 2556 Clause 1', status: 'verified' },
  boundaryNote: 'Check zone boundary',
  heightMeasurement: { value: 'mock', clause: 'mock', status: 'reported' },
  draftNote: 'mock draft note',
  heightPlane: { multiplier: 2, clause: 'MR 55 Clauses 44–46', status: 'verified' },
  highRise: {
    heightThresholdM: { value: 23, clause: 'MR 33 Clause 1', status: 'verified' },
    floorAreaThresholdM2: { value: 10000, clause: 'MR 33 Clause 1', status: 'verified' },
    roadWidthUpTo30kM: { value: 10, clause: 'MR 33 Clause 2', status: 'verified' },
    roadWidthAbove30kM: { value: 18, clause: 'MR 33 Clause 2', status: 'verified' },
    frontageM: { value: 12, clause: 'MR 33 Clause 2', status: 'verified' },
    fireRoadM: { value: 6, clause: 'MR 33 Clause 3', status: 'verified' },
    connectionRequired: { value: 'another road ≥ 10 m', clause: 'MR 33 Clause 2', status: 'verified' },
  },
  farBonusCap: { value: 4.8, clause: 'reported', status: 'reported' },
  residentialOpenSpace: { value: 0.3, clause: 'reported', status: 'reported' },
  reportedSetbacks: {
    frontRoad10to20Ratio: { value: 0.1, clause: 'reported', status: 'reported' },
    frontRoadOver20M: { value: 2, clause: 'reported', status: 'reported' },
    sideRearOpeningsUpTo9M: { value: 2, clause: 'reported', status: 'reported' },
    sideRearOpenings9to23M: { value: 3, clause: 'reported', status: 'reported' },
  },
  setbacksM: {
    front: { value: 3, clause: 'MR 55 Clause 41', status: 'verified' },
    side: { value: 0.5, clause: 'MR 55 Clause 50', status: 'verified' },
    rear: { value: 0.5, clause: 'MR 55 Clause 50', status: 'verified' },
  },
  minPlotWidthM: { value: null, clause: 'not transcribed', status: 'not-transcribed' },
  floorHeightM: { value: 3.2, clause: 'massing assumption', status: 'reported' },
}

const run = (roadReserveWidthM: number, extra: { buildingHeightM?: number; frontEdgeIndex?: number } = {}) =>
  runFeasibility(
    {
      plot,
      frontEdgeIndex: extra.frontEdgeIndex ?? 0,
      roadReserveWidthM,
      buildingType: 'condo',
      zoneCode: 'Y5',
      ...(extra.buildingHeightM == null ? {} : { buildingHeightM: extra.buildingHeightM }),
    },
    rules,
  )

describe('setbacks', () => {
  it('a wider front setback shrinks the footprint', () => {
    const narrow = footprintAfterSetbacks(plot, 0, 6, 2, 2)
    const wide = footprintAfterSetbacks(plot, 0, 14, 2, 2)
    expect(narrow).not.toBeNull()
    expect(wide).not.toBeNull()
    expect(area(wide!)).toBeLessThan(area(narrow!))
  })

  it('applies front setback geometry only for roads under 6 m', () => {
    expect(run(8).frontSetbackVerified).toBe(false)
    expect(run(20).frontSetbackVerified).toBe(false)
    expect(run(5).frontSetbackVerified).toBe(true)
    // reported front setbacks never change the verified envelope
    expect(run(20).footprintAreaM2).toBeCloseTo(run(8).footprintAreaM2, 6)
  })
})

describe('height plane (MR 55 Clauses 44-46)', () => {
  it('is 2 x the distance to the opposite road boundary and rises away from the road', () => {
    const plane = createHeightPlane(plot, 0, 12)!
    const atFront = plane(100.6052, 13.705)
    const atBack = plane(100.6052, 13.70525)
    expect(atFront).toBeCloseTo(24, 1)
    expect(atBack).toBeGreaterThan(atFront)
  })

  it('the flat cap equals the plane at the footprint corner nearest the road', () => {
    const result = run(12)
    const plane = createHeightPlane(plot, 0, 12)!
    const corners = result.footprint2d!.coordinates[0].map(([lng, lat]) => plane(lng, lat))
    expect(result.heightLimitM).toBeCloseTo(Math.min(...corners), 6)
  })

  it('the default height comes from the verified plane, not the reported FAR', () => {
    const result = run(12)
    expect(result.achievableHeightM).toBeCloseTo(
      Math.floor(result.heightLimitM / result.floorHeightM) * result.floorHeightM,
      6,
    )
    expect(result.farLimitedHeightM).toBeLessThanOrEqual(result.achievableHeightM + 1e-6)
  })
})

describe('high-rise triggers', () => {
  it('does not apply below 23 m and 10,000 m²', () => {
    const result = run(8)
    expect(result.heightLimitM).toBeLessThan(23)
    expect(result.highRise).toBe(false)
  })

  it('applies at 23 m or more, with its road check not transcribed (never PASS)', () => {
    const result = run(20)
    expect(result.highRise).toBe(true)
    const road = result.designs[0].checklist.find((row) => row.id === 'road')
    expect(road?.pass).toBe(false)
    expect(road?.status).toBe('not-transcribed')
  })
})

describe('checklist status rules', () => {
  it('never marks reported, not-transcribed or not-applicable rows as pass', () => {
    for (const road of [5, 8, 12, 20]) {
      for (const design of run(road).designs) {
        for (const row of design.checklist) {
          if (row.status === 'reported' || row.status === 'not-transcribed' || row.status === 'not-applicable') {
            expect(row.pass).toBe(false)
          }
        }
        expect(design.checklist.find((row) => row.id === 'use')?.status).toBe('not-transcribed')
      }
    }
  })

  it('both designs share the same checklist rows and stay under the height plane', () => {
    const result = run(12)
    const [slab, tower] = result.designs
    expect(slab.checklist.map((row) => row.id)).toEqual(tower.checklist.map((row) => row.id))
    expect(slab.heightM).toBeLessThanOrEqual(result.heightLimitM + 1e-6)
    expect(tower.heightM).toBeLessThanOrEqual(result.heightLimitM + 1e-6)
    expect(tower.footprintAreaM2).toBeLessThan(slab.footprintAreaM2 * 0.75)
    expect(tower.footprintAreaM2).toBeGreaterThan(slab.footprintAreaM2 * 0.45)
  })

  it('a height above the plane is a real FAIL', () => {
    const result = run(12, { buildingHeightM: 60 })
    const height = result.designs[0].checklist.find((row) => row.id === 'height')
    expect(height?.status).toBe('fail')
  })
})

describe('zone boundary', () => {
  const box = (west: number, east: number): Polygon => ({
    type: 'Polygon',
    coordinates: [
      [
        [west, 13.705],
        [east, 13.705],
        [east, 13.70525],
        [west, 13.70525],
        [west, 13.705],
      ],
    ],
  })
  const lup: LupFeatureCollection = {
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        properties: { zoneCode: 'Y5', zoneLabelTh: 'ย.5' },
        geometry: {
          type: 'Polygon',
          coordinates: [
            [
              [100.602, 13.702],
              [100.615, 13.702],
              [100.615, 13.714],
              [100.602, 13.714],
              [100.602, 13.702],
            ],
          ],
        },
      },
    ],
  }

  it('does not flag a plot far from the zone edge', () => {
    const result = lookupZoneFromPlot(plot, lup)
    expect(result.status).toBe('inside')
    expect(result.boundary?.splitPlot).toBe(false)
    expect(result.boundary?.nearBoundary).toBe(false)
  })

  it('flags a plot at the zone edge and a plot straddling it', () => {
    expect(lookupZoneFromPlot(box(100.6146, 100.615), lup).boundary?.nearBoundary).toBe(true)
    expect(lookupZoneFromPlot(box(100.6146, 100.6152), lup).boundary?.splitPlot).toBe(true)
  })
})

describe('road edge tracking', () => {
  const ring = plot.coordinates[0]
  const roadEdge = edgeCoords(ring, 0)!

  it('keeps the edge for an unchanged plot, a small drag and a split edge', () => {
    expect(rematchFrontEdge(ring, roadEdge)?.index).toBe(0)
    const nudged = [ring[0], [ring[1][0], ring[1][1] + 0.00002], ring[2], ring[3], ring[4]]
    expect(rematchFrontEdge(nudged, roadEdge)?.index).toBe(0)
    const withVertex = [ring[0], [100.6052, 13.705], ring[1], ring[2], ring[3], ring[4]]
    expect(rematchFrontEdge(withVertex, roadEdge)?.index).toBeLessThanOrEqual(1)
  })

  it('drops the edge when nothing matches', () => {
    const gone = [ring[2], ring[3], [ring[3][0] + 0.001, ring[3][1] + 0.001], ring[2]]
    expect(rematchFrontEdge(gone, roadEdge)).toBeNull()
  })
})

describe('Thai wording', () => {
  it('translates checklist detail and clause text without changing numbers', () => {
    const row = run(12).designs[0].checklist.find((r) => r.id === 'height')!
    const th = checkDetail('th', row)
    expect(th).toContain('ม.')
    expect(th).toContain(String(row.detailParams?.cap))
    expect(checkDetail('en', row)).toBe(row.detail)
  })

  it('keeps unknown clause text in English instead of guessing', () => {
    expect(localizeText('th', 'Some clause nobody translated')).toBe('Some clause nobody translated')
    expect(localizeText('th', 'MR 55 Clause 50 — solid wall up to 15 m tall.')).toBe(
      'กฎกระทรวงฉบับที่ 55 ข้อ 50 — ผนังทึบสูงไม่เกิน 15 ม.',
    )
  })
})
