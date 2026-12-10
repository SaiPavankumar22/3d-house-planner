import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { buildingHeightM, dropShellsWithParts, overpassToBuildings, overpassToRoads, withRenderProps } from './osmGeometry'
import {
  abortOsmLoad,
  centerInsideCache,
  clearOsmCache,
  loadOsmBuildings,
  STATIC_BUILDINGS_URL,
  type ViewBBox,
} from './osmCache'

const square = (west: number, south: number, size = 0.0002) => [
  [west, south],
  [west + size, south],
  [west + size, south + size],
  [west, south + size],
  [west, south],
]

const STATIC_BODY = JSON.stringify({
  type: 'FeatureCollection',
  features: [
    { type: 'Feature', properties: { building: 'yes', height: '24' }, geometry: { type: 'Polygon', coordinates: [square(100.609, 13.708)] } },
    { type: 'Feature', properties: { building: 'yes', 'building:levels': '5' }, geometry: { type: 'Polygon', coordinates: [square(100.61, 13.708)] } },
    { type: 'Feature', properties: { building: 'yes' }, geometry: { type: 'Polygon', coordinates: [square(100.611, 13.708)] } },
  ],
})

const LIVE_BODY = JSON.stringify({
  elements: [
    {
      type: 'way',
      tags: { building: 'yes', 'building:levels': '4', name: 'dropped tag' },
      geometry: [
        { lat: 13.7081, lon: 100.6091 },
        { lat: 13.7081, lon: 100.6093 },
        { lat: 13.7083, lon: 100.6093 },
        { lat: 13.7083, lon: 100.6091 },
      ],
    },
  ],
})

const VIEW: ViewBBox = { west: 100.606, south: 13.706, east: 100.612, north: 13.71 }
const FAR_VIEW: ViewBBox = { west: 100.62, south: 13.72, east: 100.626, north: 13.724 }

type Call = { url: string; query: string }
let calls: Call[]
type Handler = (url: string, query: string) => Response | 'hang'

function mockFetch(handler: Handler) {
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init?: RequestInit) => {
      const query = init?.body instanceof URLSearchParams ? (init.body.get('data') ?? '') : ''
      calls.push({ url, query })
      return new Promise<Response>((resolve, reject) => {
        const result = handler(url, query)
        const signal = init?.signal as AbortSignal | undefined
        const onAbort = () => reject(new DOMException('Aborted', 'AbortError'))
        if (signal?.aborted) return onAbort()
        signal?.addEventListener('abort', onAbort)
        if (result !== 'hang') resolve(result)
      })
    }),
  )
}

const isStatic = (url: string) => url === STATIC_BUILDINGS_URL

beforeEach(() => {
  calls = []
  clearOsmCache()
  abortOsmLoad()
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('static extract first', () => {
  it('loads every building from the static file and never calls Overpass', async () => {
    mockFetch((url) => (isStatic(url) ? new Response(STATIC_BODY) : new Response('x', { status: 500 })))
    const result = await loadOsmBuildings(VIEW)
    expect(result.data.features).toHaveLength(3)
    expect(result.info).toMatchObject({ source: 'static', loaded: 3, total: 3, truncated: false })
    expect(calls.map((c) => c.url)).toEqual([STATIC_BUILDINGS_URL])

    // Panning anywhere afterwards is a cache hit: no request at all.
    expect(centerInsideCache(100.7, 13.9)).toBe(true)
    const again = await loadOsmBuildings(FAR_VIEW)
    expect(again.cacheHit).toBe(true)
    expect(calls).toHaveLength(1)
  })

  it('applies the height rule and flags estimates', async () => {
    mockFetch(() => new Response(STATIC_BODY))
    const { data, info } = await loadOsmBuildings(VIEW)
    const [tagged, levels, bare] = data.features.map((f) => f.properties)
    expect(tagged).toMatchObject({ height: 24, estimated: false, heightSource: 'height' })
    expect(levels).toMatchObject({ height: 15, estimated: true, heightSource: 'levels' })
    expect(bare).toMatchObject({ height: 10, estimated: true, heightSource: 'default' })
    expect(info.estimated).toBe(2)
  })
})

describe('live fallback (only when the static file fails)', () => {
  const staticMissing = (url: string, fallback: () => Response | 'hang') =>
    isStatic(url) ? new Response('not found', { status: 404 }) : fallback()

  it('uses overpass-api.de only, once, with the short server timeout header', async () => {
    mockFetch((url) => staticMissing(url, () => new Response(LIVE_BODY)))
    const result = await loadOsmBuildings(VIEW)
    expect(result.info.source).toBe('live')
    expect(result.data.features).toHaveLength(1)
    const live = calls.filter((c) => !isStatic(c.url))
    expect(live).toHaveLength(1)
    expect(live[0].url).toBe('https://overpass-api.de/api/interpreter')
    expect(live[0].query.startsWith('[out:json][timeout:15];')).toBe(true)
    expect(calls.some((c) => /openstreetmap\.fr|mail\.ru|kumi/.test(c.url))).toBe(false)
  })

  it('does not retry after a 429 or a ban answer, and stays quiet until Retry', async () => {
    mockFetch((url) => staticMissing(url, () => new Response('slow down', { status: 429 })))
    await expect(loadOsmBuildings(VIEW)).rejects.toThrow(/429/)
    const liveCalls = () => calls.filter((c) => !isStatic(c.url)).length
    expect(liveCalls()).toBe(1)

    // Map moves right after the failure reuse it: no new Overpass request.
    await expect(loadOsmBuildings(FAR_VIEW)).rejects.toThrow()
    expect(liveCalls()).toBe(1)

    // A ban comes back as HTTP 200 with an error body and is treated as a failure too.
    clearOsmCache()
    mockFetch((url) => staticMissing(url, () => new Response(JSON.stringify({ error: 'permanently banned' }))))
    await expect(loadOsmBuildings(VIEW)).rejects.toThrow(/refused/)
  })

  it('caches by area, deduplicates identical requests and aborts a stale one', async () => {
    mockFetch((url, query) =>
      staticMissing(url, () => (query.includes('13.7045') ? 'hang' : new Response(LIVE_BODY))),
    )
    const first = loadOsmBuildings(VIEW)
    const firstOutcome = first.then(
      () => 'resolved',
      (err: unknown) => (err instanceof DOMException ? err.name : 'other'),
    )
    const dup = loadOsmBuildings(VIEW).catch(() => 'dup-aborted')
    await new Promise((r) => setTimeout(r, 10))
    const second = await loadOsmBuildings(FAR_VIEW)
    expect(second.info.source).toBe('live')
    expect(await firstOutcome).toBe('AbortError')
    await dup
    expect(calls.filter((c) => !isStatic(c.url) && c.query.includes('13.7045'))).toHaveLength(1)
  })
})

describe('geometry helpers', () => {
  it('keeps only the allowed tags', () => {
    const [feature] = overpassToBuildings(JSON.parse(LIVE_BODY))
    expect(feature.properties).toEqual({ building: 'yes', 'building:levels': '4' })

    const roads = overpassToRoads({
      elements: [
        {
          type: 'way',
          tags: { highway: 'residential', width: '6', lanes: '2', name: 'x', surface: 'asphalt' },
          geometry: [
            { lat: 13.7, lon: 100.6 },
            { lat: 13.701, lon: 100.601 },
          ],
        },
      ],
    })
    expect(roads[0].properties).toEqual({ highway: 'residential', width: '6', lanes: '2' })
  })

  it('height rule: height tag, else levels x 3 m, else 10 m (estimated)', () => {
    expect(buildingHeightM({ height: '30' })).toEqual({ value: 30, estimated: false, source: 'height' })
    expect(buildingHeightM({ 'building:levels': '7' })).toEqual({ value: 21, estimated: true, source: 'levels' })
    expect(buildingHeightM({})).toEqual({ value: 10, estimated: true, source: 'default' })
  })

  it('draws a building from its parts only', () => {
    const shell = withRenderProps({ type: 'Feature', properties: { building: 'yes' }, geometry: { type: 'Polygon', coordinates: [square(100.6, 13.7, 0.001)] } })
    const part = withRenderProps({ type: 'Feature', properties: { 'building:part': 'yes' }, geometry: { type: 'Polygon', coordinates: [square(100.6003, 13.7003)] } })
    expect(dropShellsWithParts([shell, part])).toEqual([part])
  })
})
