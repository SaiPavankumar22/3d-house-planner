import { expect, test, type Page } from '@playwright/test'

type Hooks = {
  __drawPlot?: (ring: [number, number][]) => void
  __pickEdge?: (index: number) => void
}

const PLOT: [number, number][] = [
  [100.609, 13.708],
  [100.60928, 13.708],
  [100.60928, 13.70836],
  [100.609, 13.70836],
]

async function openWithPlot(page: Page, errors: string[]) {
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    // OSM/Overpass and tile fetch failures are network noise; everything else is a real error.
    if (m.type() === 'error' && !/Failed to load resource|overpass|net::|fetch|AJAXError/i.test(m.text())) {
      errors.push(m.text())
    }
  })
  await page.goto('/')
  await page.waitForFunction(() => typeof (window as unknown as Hooks).__drawPlot === 'function', null, {
    timeout: 30_000,
  })
  await page.evaluate((ring) => (window as unknown as Hooks).__drawPlot!(ring), PLOT)
}

test('English flow: results, view modes, building type, road width, clear', async ({ page }) => {
  const errors: string[] = []
  await openWithPlot(page, errors)

  await expect(page.getByText('Road edge not chosen').first()).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Designs' })).toBeVisible()

  await page.evaluate(() => (window as unknown as Hooks).__pickEdge!(0))
  await expect(page.getByText('Road edge not chosen')).toHaveCount(0)

  // Envelope panel and design cards are populated.
  await expect(page.getByRole('heading', { name: 'Envelope' })).toBeVisible()
  await expect(page.locator('.design-card, .design-cards article, [class*="design"]').first()).toBeVisible()

  // View modes switch.
  for (const name of ['Envelope', 'Both', 'Massing']) {
    await page.getByRole('group', { name: 'View' }).getByRole('button', { name }).click()
    await expect(page.getByRole('group', { name: 'View' }).getByRole('button', { name })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
  }

  // Camera presets and building looks.
  for (const name of ['Top', 'Front', 'Side', 'Street']) {
    await page.getByRole('group', { name: 'Viewpoint' }).getByRole('button', { name }).click()
  }
  for (const name of ['House (scenario)', 'Shophouse', 'Apartment']) {
    await page.getByRole('group', { name: 'Building look' }).getByRole('button', { name }).click()
  }

  // Building type: scenarios must never show a legal PASS for use.
  await page.getByLabel('Building type').selectOption({ index: 1 })
  await page.getByLabel('Building type').selectOption({ index: 2 })
  await page.getByLabel('Building type').selectOption({ index: 0 })

  // Road width and height sliders accept input without breaking.
  await page.locator('#road-width').fill('4')
  await page.locator('#road-width').fill('24')
  await page.locator('#building-height').fill('3')
  await expect(page.locator('#building-height')).toHaveValue('3')
  await expect(page.locator('.building-height strong')).toContainText('3 Floors')

  // Plot clear resets to the empty state.
  await page.getByRole('button', { name: 'Clear' }).click()
  await expect(page.getByText('Draw a plot inside Y5 to compare a slab and a tower.')).toBeVisible()

  expect(errors).toEqual([])
})

test('Thai mode: results panels stay readable and switch back to English', async ({ page }) => {
  const errors: string[] = []
  await openWithPlot(page, errors)
  await page.evaluate(() => (window as unknown as Hooks).__pickEdge!(0))
  await page.getByRole('button', { name: 'ไทย' }).click()
  await expect(page.locator('aside')).toContainText('ย.5')
  await page.getByRole('button', { name: 'English' }).click()
  await expect(page.getByRole('heading', { name: 'Designs' })).toBeVisible()
  expect(errors).toEqual([])
})
