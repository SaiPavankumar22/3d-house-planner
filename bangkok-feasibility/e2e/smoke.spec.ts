import { expect, test } from '@playwright/test'

type Hooks = {
  __drawPlot?: (ring: [number, number][]) => void
  __pickEdge?: (index: number) => void
}

// ~30 m x 40 m plot near the centre of the Y5 study area (public/data/lup-zone.geojson).
const PLOT: [number, number][] = [
  [100.609, 13.708],
  [100.60928, 13.708],
  [100.60928, 13.70836],
  [100.609, 13.70836],
]

test('loads, computes after a road edge is picked, and toggles Thai', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))

  await page.goto('/')
  await expect(page.getByRole('button', { name: 'English' })).toBeVisible()

  // Map style comes from the network; the test hooks appear once the map is ready.
  await page.waitForFunction(() => typeof (window as unknown as Hooks).__drawPlot === 'function', null, {
    timeout: 30_000,
  })

  await page.evaluate((ring) => (window as unknown as Hooks).__drawPlot!(ring), PLOT)

  // No front-dependent results until a road edge is chosen.
  await expect(page.getByText('Road edge not chosen', { exact: false }).first()).toBeVisible()

  await page.evaluate(() => (window as unknown as Hooks).__pickEdge!(0))
  await expect(page.getByText('Road edge not chosen', { exact: false })).toHaveCount(0)

  // Thai toggle switches labels and keeps the app alive.
  await page.getByRole('button', { name: 'ไทย' }).click()
  await expect(page.getByRole('button', { name: 'ไทย' })).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('body')).toContainText('ม.')

  // Give the lazily loaded three.js layer time to mount, then keep a picture for debugging.
  await page.waitForTimeout(2500)
  await page.screenshot({ path: 'test-results/smoke-th.png' })

  expect(errors).toEqual([])
})
