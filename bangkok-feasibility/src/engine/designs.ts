import { area } from '@turf/turf'
import type { Polygon, Position } from 'geojson'
import type { ZoneRules } from '../types/rules'
import { checklistForDesign } from './checklist'
import type { DesignOption, FeasibilityInput, FeasibilityResult } from './types'

/** Tower plate is 60% of the setback footprint, pulled toward the centroid. */
export const TOWER_FOOTPRINT_RATIO = 0.6

const SLAB_COLOR = '#1d6f5c'
const TOWER_COLOR = '#2457a6'

type Envelope = Omit<FeasibilityResult, 'designs'>

export function buildDesigns(
  input: FeasibilityInput,
  rules: ZoneRules,
  envelope: Envelope,
): [DesignOption, DesignOption] {
  const slab = buildSlab(input, rules, envelope)
  const tower = buildTower(input, rules, envelope)
  return [slab, tower]
}

function buildSlab(
  input: FeasibilityInput,
  rules: ZoneRules,
  envelope: Envelope,
): DesignOption {
  const plate = {
    footprint2d: envelope.footprint2d,
    footprintAreaM2: envelope.footprintAreaM2,
    floorCount: envelope.floorCount,
    heightM: envelope.selectedHeightM,
    gfaM2: envelope.totalFloorAreaM2,
  }
  return {
    id: 'slab',
    name: 'Slab',
    summary: 'Full setback footprint and uniform floors, up to the FAR and height caps.',
    color: SLAB_COLOR,
    ...plate,
    checklist: checklistForDesign(
      plate,
      envelope,
      rules,
      input.roadReserveWidthM,
      input.buildingType,
      envelope.footprint2d != null && envelope.footprintAreaM2 >= 0.5,
    ),
  }
}

function buildTower(
  input: FeasibilityInput,
  rules: ZoneRules,
  envelope: Envelope,
): DesignOption {
  const scaled = envelope.footprint2d ? towerPlate(envelope.footprint2d) : null
  const footprintAreaM2 = scaled ? area(scaled) : 0
  const floorHeight = envelope.floorHeightM
  const floorsByHeight = Math.max(0, Math.floor(envelope.heightLimitM / floorHeight))
  const floorsByFar =
    footprintAreaM2 > 0.5 ? Math.floor((envelope.gfaMaxM2 + 1e-6) / footprintAreaM2) : 0
  const target = envelope.totalFloorAreaM2
  const floorsForTarget =
    footprintAreaM2 > 0.5 ? Math.ceil(target / footprintAreaM2 - 1e-6) : 0

  let floorCount = 0
  let gfaM2 = 0
  if (
    scaled &&
    floorsForTarget > 0 &&
    floorsForTarget <= floorsByHeight &&
    floorsForTarget <= floorsByFar
  ) {
    floorCount = floorsForTarget
    gfaM2 = Math.min(target, envelope.gfaMaxM2, floorCount * footprintAreaM2)
  } else if (scaled) {
    floorCount = Math.max(0, Math.min(floorsByHeight, floorsByFar))
    gfaM2 = Math.min(envelope.gfaMaxM2, target, floorCount * footprintAreaM2)
  }

  const plate = {
    footprint2d: scaled,
    footprintAreaM2,
    floorCount,
    heightM: floorCount * floorHeight,
    gfaM2,
  }
  const inside = scaled != null && ringInside(scaled, envelope.footprint2d)

  return {
    id: 'tower',
    name: 'Tower',
    summary: 'About 60% of the setback plate, with extra floors aimed at the same floor area.',
    color: TOWER_COLOR,
    ...plate,
    checklist: checklistForDesign(
      plate,
      envelope,
      rules,
      input.roadReserveWidthM,
      input.buildingType,
      inside,
    ),
  }
}

function towerPlate(footprint: Polygon): Polygon | null {
  let factor = Math.sqrt(TOWER_FOOTPRINT_RATIO)
  let last: Polygon | null = null
  for (let attempt = 0; attempt < 6; attempt++) {
    const scaled = scalePolygon(footprint, factor)
    last = scaled
    if (scaled && ringInside(scaled, footprint)) return scaled
    factor *= 0.92
  }
  return last
}

function scalePolygon(polygon: Polygon, factor: number): Polygon | null {
  const ring = polygon.coordinates[0]
  if (!ring || ring.length < 4) return null
  const open = openRing(ring)
  if (open.length < 3) return null
  let lng = 0
  let lat = 0
  for (const point of open) {
    lng += point[0]
    lat += point[1]
  }
  lng /= open.length
  lat /= open.length
  const scaled = open.map((point) => [
    lng + (point[0] - lng) * factor,
    lat + (point[1] - lat) * factor,
  ])
  scaled.push([scaled[0][0], scaled[0][1]])
  return { type: 'Polygon', coordinates: [scaled] }
}

function ringInside(inner: Polygon, outer: Polygon | null): boolean {
  if (!outer) return false
  const ring = openRing(inner.coordinates[0] ?? [])
  return ring.length >= 3 && ring.every((point) => pointInRing(point[0], point[1], outer.coordinates[0] ?? []))
}

function pointInRing(lng: number, lat: number, ring: Position[]): boolean {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0]
    const yi = ring[i][1]
    const xj = ring[j][0]
    const yj = ring[j][1]
    if (yj === yi) continue
    const crosses = yi > lat !== yj > lat
    const atX = ((xj - xi) * (lat - yi)) / (yj - yi) + xi
    if (crosses && lng < atX) inside = !inside
  }
  return inside
}

function openRing(ring: Position[]): Position[] {
  if (
    ring.length > 1 &&
    ring[0][0] === ring[ring.length - 1][0] &&
    ring[0][1] === ring[ring.length - 1][1]
  ) {
    return ring.slice(0, -1)
  }
  return ring
}
