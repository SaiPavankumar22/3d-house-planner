import { area } from '@turf/turf'
import type { Polygon } from 'geojson'
import { footprintAfterSetbacks } from '../src/engine/setbacks.ts'
import { runFeasibility } from '../src/engine/runFeasibility.ts'
import { lookupZoneFromPlot } from '../src/engine/zoneLookup.ts'
import type { ZoneRules } from '../src/types/rules.ts'
import type { LupFeatureCollection } from '../src/types/zone.ts'

function assert(cond: unknown, message: string): void {
  if (!cond) throw new Error(message)
}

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

const narrow = footprintAfterSetbacks(plot, 0, 6, 2, 2)
const wide = footprintAfterSetbacks(plot, 0, 14, 2, 2)
assert(narrow, 'narrow footprint exists')
assert(wide, 'wide footprint exists')
const narrowArea = area(narrow!)
const wideArea = area(wide!)
assert(wideArea < narrowArea, `wider front setback should shrink footprint (${wideArea} < ${narrowArea})`)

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

const a = runFeasibility(
  { plot, frontEdgeIndex: 0, roadReserveWidthM: 8, buildingType: 'condo', zoneCode: 'Y5' },
  rules,
)
const b = runFeasibility(
  { plot, frontEdgeIndex: 0, roadReserveWidthM: 20, buildingType: 'condo', zoneCode: 'Y5' },
  rules,
)
assert(
  Math.abs(b.footprintAreaM2 - a.footprintAreaM2) < 1e-6,
  'reported front setbacks must not alter the verified envelope',
)
assert(!a.frontSetbackVerified && !b.frontSetbackVerified, 'front setback must remain untranscribed for these road widths')
assert(a.floorCount > 0, 'expected at least one floor')
assert(a.totalFloorAreaM2 <= a.gfaMaxM2 + 1e-6, 'GFA stays within FAR')

const [slab, tower] = a.designs
assert(slab.id === 'slab' && tower.id === 'tower', 'design order is slab then tower')
assert(tower.footprintAreaM2 < slab.footprintAreaM2 * 0.75, 'tower plate is about 60% of the slab')
assert(tower.footprintAreaM2 > slab.footprintAreaM2 * 0.45, 'tower plate did not collapse')
assert(tower.floorCount >= slab.floorCount, 'tower uses at least as many floors as the slab')
assert(tower.heightM <= a.heightLimitM + 1e-6, 'tower stays under the height cap')
assert(slab.gfaM2 <= a.gfaMaxM2 + 1e-6 && tower.gfaM2 <= a.gfaMaxM2 + 1e-6, 'both designs stay inside FAR')
assert(slab.checklist.length === tower.checklist.length && slab.checklist.length >= 8, 'both checklists share the same rows')
assert(slab.checklist.every((row, i) => row.id === tower.checklist[i].id), 'checklist ids match')
const slabFar = slab.checklist.find((row) => row.id === 'far')
const slabOpen = slab.checklist.find((row) => row.id === 'open-space')
assert(slabFar?.pass === false && slabFar.status === 'reported', 'slab FAR must be reported, not pass')
assert(slabOpen?.pass === false && slabOpen.status === 'reported', 'slab open space must be reported, not pass')
const road8 = slab.checklist.find((row) => row.id === 'road')
const road20 = b.designs[0].checklist.find((row) => row.id === 'road')
assert(road8?.pass === false && road8.status === 'not-applicable', '8 m road is not a high-rise check')
assert(road20?.pass === false && road20.status === 'not-applicable', '20 m road is not a high-rise check')

// Regression: reported / not-transcribed / not-applicable rows are never PASS or FAIL.
for (const design of a.designs) {
  for (const row of design.checklist) {
    if (row.status === 'reported' || row.status === 'not-transcribed' || row.status === 'not-applicable') {
      assert(row.pass === false, `${row.id} must never be pass while ${row.status}`)
    }
  }
  assert(design.checklist.find((row) => row.id === 'use')?.status === 'not-transcribed', 'use is never a legal pass')
}

// Regression: zone boundary logic uses only the loaded zoning data.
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
const centre = lookupZoneFromPlot(plot, lup)
assert(centre.status === 'inside' && centre.boundary != null, 'centre plot matches Y5 with a boundary check')
assert(centre.boundary!.splitPlot === false, 'plot inside one zone is not a split plot')
assert(centre.boundary!.nearBoundary === false, 'plot far from the zone edge is not flagged')
const nearEdge: Polygon = {
  type: 'Polygon',
  coordinates: [
    [
      [100.6146, 13.705],
      [100.6150, 13.705],
      [100.6150, 13.70525],
      [100.6146, 13.70525],
      [100.6146, 13.705],
    ],
  ],
}
const nearResult = lookupZoneFromPlot(nearEdge, lup)
assert(nearResult.boundary?.nearBoundary === true, 'plot at the zone edge is flagged as near the boundary')
const straddle: Polygon = {
  type: 'Polygon',
  coordinates: [
    [
      [100.6146, 13.705],
      [100.6152, 13.705],
      [100.6152, 13.70525],
      [100.6146, 13.70525],
      [100.6146, 13.705],
    ],
  ],
}
const straddleResult = lookupZoneFromPlot(straddle, lup)
assert(straddleResult.boundary?.splitPlot === true, 'plot partly outside the loaded zones is a split plot')

console.log(
  JSON.stringify(
    {
      narrowArea: Math.round(narrowArea),
      wideArea: Math.round(wideArea),
      road8: Math.round(a.footprintAreaM2),
      road20: Math.round(b.footprintAreaM2),
      floors: a.floorCount,
      binding: a.binding,
      openPass: a.openSpace.pass,
    },
    null,
    2,
  ),
)
