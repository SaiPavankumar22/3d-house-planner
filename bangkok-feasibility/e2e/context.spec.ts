import { expect, test } from '@playwright/test'

const ATTRIBUTION = 'Buildings and roads © OpenStreetMap contributors (ODbL)'

test(
  'buildings come from the static extract: no Overpass traffic, no console errors',
  async ({ page }) => {
  const overpass: string[] = []
  const errors: string[] = []
  page.on('request', (r) => {
    if (/overpass|mail\.ru/.test(r.url())) overpass.push(r.url())
  })
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  page.on('pageerror', (e) => errors.push(e.message))

  await page.goto('/')
  const hint = page.locator('.map-hint.context')
  // The first MapLibre style request can be slow on a cold CI/browser session.
  await expect(hint).toContainText(ATTRIBUTION, { timeout: 60_000 })
  await expect(hint).toContainText('estimated heights (levels × 3 m, otherwise 10 m)')
  // Every building in the extract is loaded, not only the nearest 500.
  await expect(hint).not.toContainText('nearest')

  // Pan around: still no requests.
  for (let i = 0; i < 4; i++) {
    await page.mouse.move(600, 450)
    await page.mouse.down()
    await page.mouse.move(520 - i * 20, 430)
    await page.mouse.up()
  }
  await page.waitForTimeout(1500)

  expect(overpass).toEqual([])
    expect(errors).toEqual([])
  },
  { timeout: 90_000 },
)

test('falls back to one live Overpass request only when the static file is missing', async ({ page }) => {
  const live: string[] = []
  await page.route('**/data/osm-onnut-buildings.geojson', (route) => route.fulfill({ status: 404, body: 'gone' }))
  await page.route('https://overpass-api.de/**', (route) => {
    live.push(route.request().url())
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      headers: { 'access-control-allow-origin': '*' },
      body: JSON.stringify({
        elements: [
          {
            type: 'way',
            tags: { building: 'yes', 'building:levels': '3' },
            geometry: [
              { lat: 13.7081, lon: 100.6091 },
              { lat: 13.7081, lon: 100.6093 },
              { lat: 13.7083, lon: 100.6093 },
              { lat: 13.7083, lon: 100.6091 },
            ],
          },
        ],
      }),
    })
  })

  await page.goto('/')
  await expect(page.locator('.map-hint.context')).toContainText(ATTRIBUTION, { timeout: 30_000 })
  await page.mouse.move(600, 450)
  await page.mouse.down()
  await page.mouse.move(560, 440)
  await page.mouse.up()
  await page.waitForTimeout(1500)
  expect(live).toHaveLength(1)
})
