import { chromium, expect, test } from '@playwright/test'

test('public AniList import, refresh and browser restart', async ({ baseURL }, testInfo) => {
  const name = process.env.ANILIST_TEST_USER
  test.skip(!name, 'Set ANILIST_TEST_USER to exercise the public API')
  test.setTimeout(120000)
  const directory = testInfo.outputPath('browser')
  const launch = () =>
    chromium.launchPersistentContext(directory, {
      viewport: { width: 1440, height: 900 },
      baseURL,
    })
  const context = await launch()
  let first = ''
  try {
    const page = await context.newPage()
    await page.goto('/')
    await page.getByLabel('AniList username').fill(name!)
    await page.getByText('Import collection').click()
    const dialog = page.getByRole('dialog')
    await expect(dialog).toBeVisible({ timeout: 60000 })
    console.log(await dialog.innerText())
    const start = dialog.getByRole('button', { name: 'Start ranking' })
    await start.click()
    const card = page.locator('.card-body').first()
    await expect(card).toBeVisible()
    first = (await card.getAttribute('aria-label'))!
    await expect
      .poll(() => card.locator('img').evaluate((e: HTMLImageElement) => e.naturalWidth))
      .toBeGreaterThan(0)
    await card.dragTo(page.locator('[data-row="S"] .poster-area'))
    const poster = page.locator('.cover-button')
    await expect(poster).toHaveAttribute('aria-label', first)
    // dnd-kit suppresses clicks for 50ms after pointer-up. Let that guard expire.
    await page.getByLabel('Refresh collection').click({ delay: 100 })
    await expect(page.locator('.toast')).toBeVisible({ timeout: 65000 })
    await expect(page.locator('.toast')).toContainText('Collection refreshed')
    await expect(page.getByText('Saved locally')).toBeVisible()
    await expect(poster).toHaveAttribute('aria-label', first)
    await page.getByRole('separator').press('ArrowRight')
    await expect(page.getByText('Saved locally')).toBeVisible()
  } finally {
    await context.close()
  }

  const reopened = await launch()
  try {
    const page = await reopened.newPage()
    await page.route('https://graphql.anilist.co/**', (route) => route.abort())
    await page.goto('/')
    await expect(page.locator('.cover-button')).toHaveAttribute('aria-label', first)
    await expect(page.getByRole('separator')).toHaveAttribute('aria-valuenow', '34')
  } finally {
    await reopened.close()
  }
})
