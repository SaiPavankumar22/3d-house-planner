import { area } from '@turf/turf'
import type { Polygon } from 'geojson'
import { footprintAfterSetbacks } from '../src/engine/setbacks.ts'
import { runFeasibility } from '../src/engine/runFeasibility.ts'
import type { ZoneRules } from '../src/types/rules.ts'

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
  farMax: { value: 4, clause: 'verified summary' },
  openSpaceRatioMin: { value: 0.075, clause: 'verified summary' },
  heightMaxM: { value: 45, clause: 'mock' },
  setbacksM: {
    front: { value: 6, clause: 'mock' },
    side: { value: 2, clause: 'mock' },
    rear: { value: 2, clause: 'mock' },
  },
  minPlotWidthM: { value: 6, clause: 'mock' },
  floorHeightM: { value: 3, clause: 'mock' },
}

const a = runFeasibility(
  { plot, frontEdgeIndex: 0, roadReserveWidthM: 8, buildingType: 'condo', zoneCode: 'Y5' },
  rules,
)
const b = runFeasibility(
  { plot, frontEdgeIndex: 0, roadReserveWidthM: 20, buildingType: 'condo', zoneCode: 'Y5' },
  rules,
)
assert(b.footprintAreaM2 < a.footprintAreaM2, 'road width 20 should shrink envelope vs 8')
assert(b.appliedFrontSetbackM > a.appliedFrontSetbackM, 'front setback should increase with road width')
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
assert(slabFar?.pass === true, 'slab FAR row should pass')
assert(slabOpen?.pass === a.openSpace.pass, 'slab open-space row matches the envelope')
const road8 = slab.checklist.find((row) => row.id === 'road')
const road20 = b.designs[0].checklist.find((row) => row.id === 'road')
assert(road8?.pass === false, '8 m road fails the illustrative condo gate')
assert(road20?.pass === true, '20 m road passes the illustrative condo gate')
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
