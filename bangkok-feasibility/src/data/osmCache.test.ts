import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { abortOsmLoad, centerInsideCache, clearOsmCache, loadOsmBuildings, type ViewBBox } from './osmCache'

const OK_BODY = JSON.stringify({
  elements: [
    {
      type: 'way',
      tags: { building: 'yes', 'building:levels': '4' },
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

function respond(url: string, query: string, signal: AbortSignal | undefined, handler: Handler) {
  return new Promise<Response>((resolve, reject) => {
    const result = handler(url, query)
    const onAbort = () => reject(new DOMException('Aborted', 'AbortError'))
    if (signal?.aborted) return onAbort()
    signal?.addEventListener('abort', onAbort)
    if (result !== 'hang') resolve(result)
  })
}

function mockFetch(handler: Handler) {
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init: RequestInit) => {
      const query = (init.body as URLSearchParams).get('data') ?? ''
      calls.push({ url, query })
      return respond(url, query, init.signal as AbortSignal | undefined, handler)
    }),
  )
}

beforeEach(() => {
  calls = []
  clearOsmCache()
  abortOsmLoad()
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('Overpass loading', () => {
  it('never calls overpass.openstreetmap.fr and sends the short server timeout header', async () => {
    mockFetch(() => new Response(OK_BODY))
    await loadOsmBuildings(VIEW)
    expect(calls.length).toBeGreaterThan(0)
    for (const call of calls) {
      expect(call.url).not.toContain('openstreetmap.fr')
      expect(call.query.startsWith('[out:json][timeout:15];')).toBe(true)
    }
  })

  it('falls back to the second mirror when the first is rate limited', async () => {
    mockFetch((url) =>
      url.includes('overpass-api.de') ? new Response('slow down', { status: 429 }) : new Response(OK_BODY),
    )
    const result = await loadOsmBuildings(VIEW)
    expect(result.data.features).toHaveLength(1)
    expect(calls.map((c) => new URL(c.url).host)).toEqual(['overpass-api.de', 'overpass.kumi.systems'])
  })

  it('deduplicates identical requests and answers repeats from the cache', async () => {
    mockFetch(() => new Response(OK_BODY))
    const [a, b] = await Promise.all([loadOsmBuildings(VIEW), loadOsmBuildings(VIEW)])
    expect(a.data).toBe(b.data)
    expect(calls).toHaveLength(1)

    const again = await loadOsmBuildings({ ...VIEW, west: VIEW.west + 0.0005, east: VIEW.east + 0.0005 })
    expect(again.cacheHit).toBe(true)
    expect(calls).toHaveLength(1)
    expect(centerInsideCache(100.609, 13.708)).toBe(true)
  })

  it('aborts the previous request when a different area is requested', async () => {
    // Only the first area hangs (its query contains the padded south edge 13.7045).
    mockFetch((_url, query) => (query.includes('13.7045') ? 'hang' : new Response(OK_BODY)))
    const first = loadOsmBuildings(VIEW)
    const firstResult = first.then(
      () => 'resolved',
      (err: unknown) => (err instanceof DOMException ? err.name : 'other'),
    )
    // Let the first request start before the viewport changes.
    await Promise.resolve()
    const second = await loadOsmBuildings(FAR_VIEW)
    expect(second.data.features).toHaveLength(1)
    expect(await firstResult).toBe('AbortError')
  })

  it('does not hammer the servers again right after every mirror failed', async () => {
    mockFetch(() => new Response('bad gateway', { status: 502 }))
    await expect(loadOsmBuildings(VIEW)).rejects.toThrow(/All OSM mirrors failed/)
    const made = calls.length
    await expect(loadOsmBuildings(VIEW)).rejects.toThrow()
    expect(calls).toHaveLength(made)

    // The Retry button clears the failure and allows a fresh attempt.
    clearOsmCache()
    mockFetch(() => new Response(OK_BODY))
    await expect(loadOsmBuildings(VIEW)).resolves.toBeDefined()
  })
})
