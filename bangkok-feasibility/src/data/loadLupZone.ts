import type { LupFeatureCollection } from '../types/zone'

export async function loadLupZone(): Promise<LupFeatureCollection> {
  const res = await fetch('/data/lup-zone.geojson')
  if (!res.ok) {
    throw new Error(`Failed to load lup-zone.geojson: ${res.status}`)
  }
  return (await res.json()) as LupFeatureCollection
}
