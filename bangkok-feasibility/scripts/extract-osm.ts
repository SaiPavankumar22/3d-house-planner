/**
 * One-off OSM extract for the study area. Run it again only when the data should be refreshed:
 *
 *   node scripts/extract-osm.ts
 *
 * Writes public/data/osm-onnut-buildings.geojson and public/data/osm-onnut-roads.geojson with
 * only the tags the app needs. Overpass is used from Node here (no CORS involved). The area is
 * asked for in small tiles, one at a time, with several public servers and patient retries,
 * because the public servers rate limit (429) and time out (502/504) under load. This script
 * is not part of the app.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { overpassToBuildings, overpassToRoads, type OverpassResponse } from '../src/data/osmGeometry.ts'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const study = JSON.parse(readFileSync(join(root, 'public/data/study-area-bounds.json'), 'utf8')) as {
  bbox: [number, number, number, number]
}

/** Extra margin around the study bbox so buildings at the zone edge are not cut in half. */
const PAD_DEG = 0.002
const TILES = 3 // TILES x TILES queries
const ROUNDS = 8
const WAIT_BETWEEN_ROUNDS_MS = 20_000

const [west0, south0, east0, north0] = study.bbox
const west = west0 - PAD_DEG
const south = south0 - PAD_DEG
const east = east0 + PAD_DEG
const north = north0 + PAD_DEG

// overpass-api.de is last: it permanently bans IPs it considers abusive (and said so for ours).
const SERVERS = [
  'https://overpass.kumi.systems/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
  'https://overpass-api.de/api/interpreter',
]

const USER_AGENT = 'bangkok-feasibility-extract/1.0 (one-off OSM extract for a feasibility prototype)'

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))
const f = (n: number) => n.toFixed(5)

async function ask(query: string): Promise<OverpassResponse> {
  for (let round = 1; round <= ROUNDS; round++) {
    for (const server of SERVERS) {
      try {
        const res = await fetch(server, {
          method: 'POST',
          headers: { 'User-Agent': USER_AGENT },
          body: new URLSearchParams({ data: query }),
          signal: AbortSignal.timeout(90_000),
        })
        const text = await res.text()
        if (!res.ok || !text.trimStart().startsWith('{')) throw new Error(`status ${res.status}`)
        const json = JSON.parse(text) as OverpassResponse & { remark?: string; error?: string }
        if (json.error) throw new Error(json.error.slice(0, 80))
        if (json.remark) throw new Error(`remark: ${json.remark}`)
        console.log(`    ok from ${new URL(server).host}: ${json.elements?.length ?? 0} elements`)
        return json
      } catch (err) {
        console.log(`    ${new URL(server).host} failed: ${err instanceof Error ? err.message : err}`)
      }
    }
    console.log(`    round ${round}/${ROUNDS} failed, waiting ${WAIT_BETWEEN_ROUNDS_MS / 1000} s`)
    await sleep(WAIT_BETWEEN_ROUNDS_MS)
  }
  throw new Error('Every Overpass server kept failing; try again later.')
}

/** Runs one query per tile and merges the answers, dropping elements seen in two tiles. */
async function askTiled(label: string, body: (bbox: string) => string): Promise<OverpassResponse> {
  const merged = new Map<string, NonNullable<OverpassResponse['elements']>[number]>()
  for (let row = 0; row < TILES; row++) {
    for (let col = 0; col < TILES; col++) {
      const s = south + ((north - south) * row) / TILES
      const n = south + ((north - south) * (row + 1)) / TILES
      const w = west + ((east - west) * col) / TILES
      const e = west + ((east - west) * (col + 1)) / TILES
      console.log(`  ${label} tile ${row * TILES + col + 1}/${TILES * TILES}`)
      const json = await ask(`[out:json][timeout:60];${body(`${f(s)},${f(w)},${f(n)},${f(e)}`)}`)
      for (const element of json.elements ?? []) {
        merged.set(`${element.type}/${element.id}`, element)
      }
      await sleep(1500) // be polite between tiles
    }
  }
  return { elements: [...merged.values()] }
}

function write(name: string, features: unknown[]) {
  const path = join(root, 'public/data', name)
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, JSON.stringify({ type: 'FeatureCollection', features }))
  console.log(`wrote ${name}: ${features.length} features`)
}

console.log(`Extract bbox: south ${f(south)}, west ${f(west)}, north ${f(north)}, east ${f(east)}`)

const buildingsJson = await askTiled(
  'buildings',
  (bbox) =>
    `(way["building"](${bbox});way["building:part"](${bbox});relation["building"]["type"="multipolygon"](${bbox}););out geom;`,
)
write('osm-onnut-buildings.geojson', overpassToBuildings(buildingsJson))

const roadsJson = await askTiled('roads', (bbox) => `way["highway"](${bbox});out geom;`)
write('osm-onnut-roads.geojson', overpassToRoads(roadsJson))
