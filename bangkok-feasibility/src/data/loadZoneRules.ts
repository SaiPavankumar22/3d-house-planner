import type { ZoneRules } from '../types/rules'

export async function loadZoneRules(zoneCode: string): Promise<ZoneRules> {
  const key = zoneCode.toLowerCase()
  const res = await fetch(`/data/rules/${key}.json`)
  if (!res.ok) {
    throw new Error(`Failed to load rules for zone ${zoneCode}: ${res.status}`)
  }
  return (await res.json()) as ZoneRules
}
