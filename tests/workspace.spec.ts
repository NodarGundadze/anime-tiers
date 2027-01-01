import { expect, test, type Locator, type Page } from '@playwright/test'

const entry = (id: number) => ({
  mediaId: id,
  score: 9.2,
  media: {
    title: { romaji: 'Anime ' + id, english: 'English ' + id },
    episodes: 12,
    description: 'Synopsis &amp; details<br><script>blocked()</script>',
    startDate: { year: 2024 },
  },
})

async function mock(page: Page, count = 40) {
  let version = 0
  await page.route('https://graphql.anilist.co/', (route) => {
    const { variables } = route.request().postDataJSON()
    if (variables.name === 'private')
      return route.fulfill({ status: 404, json: { errors: [{ status: 404 }] } })
    if (variables.name === 'limited')
      return route.fulfill({
        status: 429,
        headers: { 'Retry-After': '1', 'Access-Control-Expose-Headers': 'Retry-After' },
        json: { errors: [{ status: 429 }] },
      })
    if (variables.chunk === 1) version++
    const other = variables.name === 'other' || variables.id === 8
    const missing = version > 1
    if (version === 3) return route.fulfill({ status: 503, body: 'unavailable' })
    const list = Array.from({ length: count }, (_, i) => entry(i + (missing ? 2 : 1)))
    return route.fulfill({
      json: {
        data: {
          MediaListCollection: {
            user: {
              id: other ? 8 : 7,
              name: other ? 'other' : 'tester',
              mediaListOptions: { scoreFormat: 'POINT_10_DECIMAL' },
            },
            hasNextChunk: variables.chunk === 1,
            lists:
              variables.chunk === 1
                ? [
                    { name: 'Watching', status: 'CURRENT', entries: list.slice(0, 10) },
                    { name: 'Custom', isCustomList: true, entries: [entry(2), entry(count + 5)] },
                  ]
                : [{ name: 'Watching', status: 'CURRENT', entries: list.slice(10) }],
          },
        },
      },
    })
  })
}

async function start(page: Page, count = 40) {
  await mock(page, count)
  await page.goto('/')
  await page.getByLabel('AniList username').fill('tester')
  await page.getByText('Import collection').click()
  await page.getByText('Start ranking').click()
  await expect(page.locator('.card-body').first()).toBeVisible()
}

async function drag(page: Page, from: Locator, to: Locator, x = 0.5, y = 0.5, cancel = false) {
  await from.scrollIntoViewIfNeeded()
  const start = (await from.boundingBox())!
  const target = (await to.boundingBox())!
  await page.mouse.move(start.x + start.width / 2, start.y + start.height / 2)
  await page.mouse.down()
  await page.mouse.move(target.x + x * target.width, target.y + y * target.height, { steps: 12 })
  if (cancel) await page.keyboard.press('Escape')
  await page.mouse.up()
}

async function chooseTier(page: Page, name = 'S') {
  await page.locator('.card-body').first().click()
  await page.getByRole('dialog').getByRole('button', { name, exact: true }).click()
}

function posters(page: Page, key = 'S') {
  return page.locator('[data-row="' + key + '"] .cover-button')
}
const names = (items: Locator) =>
  items.evaluateAll((nodes) => nodes.map((el) => el.getAttribute('aria-label')))

test('import, overlap, filters, skip and restore, details, refresh and restart', async ({ page }) => {
  await start(page)
  await expect(page.locator('.tabs')).toContainText('Unranked 40')
  await page.getByText('Lists', { exact: false }).first().click()
  await page.getByText('Deselect all').click()
  await expect(page.getByText('Apply lists')).toBeDisabled()
  await page.getByText('Select all', { exact: true }).click()
  await expect(page.getByText(/41 unique/)).toBeVisible()
  await page.getByText('Apply lists').click()
  await page.getByRole('button', { name: 'Skip', exact: true }).first().click()
  await page.getByText('Skipped 1').click()
  await page.getByText('Restore', { exact: true }).click()
  await page.getByText('Unranked 41').click()
  await page.locator('.card-body').first().click()
  await expect(page.locator('.synopsis')).toContainText('Synopsis & details')
  await expect(page.locator('.info-dialog .score')).toHaveText('9.2/10')
  await page.locator('.choices button').first().click()
  await expect(posters(page)).toHaveAttribute('aria-label', 'Anime 1')
  await page.getByLabel('Refresh collection').click()
  await expect(page.getByText(/Collection refreshed/)).toBeVisible()
  await expect(page.locator('.removed')).toHaveCount(1)
  await page.getByLabel('Refresh collection').click()
  await expect(page.getByText(/could not return/)).toBeVisible()
  await expect(page.getByText('Saved locally')).toBeVisible()
  await page.reload()
  await expect(posters(page)).toHaveAttribute('aria-label', 'Anime 1')
  await posters(page).click()
  await page.getByText('Return to collection').click()
  await expect(posters(page)).toHaveCount(0)
})

test('pointer ranking, insertion, cancellation, row dragging and returning', async ({ page }) => {
  await start(page)
  const first = page.locator('.card-body').first()
  const top = page.locator('[data-row="S"] .poster-area')
  await drag(page, first, top)
  await expect(posters(page)).toHaveCount(1)
  await drag(page, first, top)
  await expect(posters(page)).toHaveCount(2)
  await drag(page, first, posters(page).first(), 0.1)
  await expect.poll(() => names(posters(page))).toEqual(['Anime 3', 'Anime 1', 'Anime 2'])
  await drag(page, posters(page).first(), posters(page).last(), 0.9)
  await expect.poll(() => names(posters(page))).toEqual(['Anime 1', 'Anime 2', 'Anime 3'])
  await drag(page, posters(page).last(), page.locator('[data-row="A"]'), 0.6, 0.5, true)
  await expect(posters(page)).toHaveCount(3)
  await drag(page, posters(page).last(), page.locator('[data-row="A"]'))
  await expect(posters(page, 'A')).toHaveCount(1)
  await drag(page, posters(page, 'A'), page.locator('.cards-scroll'))
  await expect(posters(page, 'A')).toHaveCount(0)
  await drag(page, page.getByLabel('Reorder tier F'), page.locator('[data-row="S"]'), 0.5, 0.2)
  await expect(page.locator('[data-row]').first()).toHaveAttribute('data-row', 'F')
})

test('number editing, wrapped rows and position persistence', async ({ page }) => {
  await start(page)
  for (let i = 0; i < 10; i++) await chooseTier(page)
  async function position(index: number, next: string, key = 'Enter') {
    await page.locator('.number').nth(index).click()
    await page.locator('input.number').fill(next)
    await page.keyboard.press(key)
  }
  await position(4, '1')
  await expect(posters(page).first()).toHaveAttribute('aria-label', 'Anime 5')
  await position(0, '15')
  await expect(posters(page).last()).toHaveAttribute('aria-label', 'Anime 5')
  await position(9, '1', 'Escape')
  await position(9, 'xx')
  await expect(posters(page).last()).toHaveAttribute('aria-label', 'Anime 5')
  await position(9, '-3', 'Tab')
  await expect(posters(page).first()).toHaveAttribute('aria-label', 'Anime 5')
  for (let i = 0; i < 9; i++) await chooseTier(page)
  await drag(page, posters(page).first(), posters(page).nth(15), 0.9)
  await expect(posters(page).nth(15)).toHaveAttribute('aria-label', 'Anime 5')
  await drag(page, posters(page).nth(15), page.locator('[data-row="A"]'))
  await expect(posters(page, 'A')).toHaveAttribute('aria-label', 'Anime 5')
  await expect(page.getByText('Saved locally')).toBeVisible()
  const order = await names(posters(page))
  await page.reload()
  await expect(posters(page)).toHaveCount(18)
  expect(await names(posters(page))).toEqual(order)
})

test('ranking uses explicit actions and ignores the removed shortcuts', async ({ page }) => {
  await start(page)
  await page.getByLabel('How it works').click()
  await expect(page.getByRole('dialog')).not.toContainText('Use the keyboard')
  await page.getByText('Got it').click()

  const card = page.locator('.card-body').first()
  await card.hover()
  await page.keyboard.press('2')
  await card.focus()
  await page.keyboard.press('1')
  await page.keyboard.press('Space')
  await page.keyboard.press('ArrowDown')
  await expect(page.locator('.dragging')).toHaveCount(0)
  await expect(page.locator('.poster')).toHaveCount(0)

  await card.click()
  await expect(page.getByRole('dialog')).not.toContainText('Space to choose')
  await page.keyboard.press('3')
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.locator('.choices button').first().click()
  await expect(posters(page)).toHaveCount(1)
  await posters(page).press('2')
  await expect(posters(page)).toHaveCount(1)
  await expect(posters(page, 'A')).toHaveCount(0)
})

test('divider, settings, add/edit/move, delete, clear, reset and restore', async ({ page }) => {
  await start(page)
  const divider = page.getByRole('separator')
  await drag(page, divider, page.locator('.panels'), 0.42)
  await expect(divider).toHaveAttribute('aria-valuenow', '42')
  await chooseTier(page)
  await page.getByLabel('Settings').click()
  await page.getByLabel('Show position numbers').uncheck()
  await page.getByRole('slider').press('ArrowRight')
  await page.getByText('Done').click()
  await expect(page.getByText('Saved locally')).toBeVisible()
  await page.reload()
  await expect(divider).toHaveAttribute('aria-valuenow', '43')
  await expect(page.locator('.number')).toHaveCount(0)
  await page.getByText('Add tier').click()
  await page.getByLabel('Tier name').fill('New')
  await page.locator('dialog').getByText('Add tier').last().click()
  await page.getByLabel('Edit tier New').click()
  await page.getByLabel('Tier name').fill('Best')
  await page.getByLabel('Move up').click()
  await page.getByLabel('Use color #ff7d88').click()
  await page.getByText('Save changes').click()
  await expect(page.locator('.tier-label').nth(5)).toHaveText('Best')
  await page.getByLabel('Edit tier Best').click()
  await page.getByText('Delete tier').click()
  await page.getByText('Delete tier', { exact: true }).click()
  await expect(page.locator('.tier-label')).toHaveCount(6)
  await page.getByLabel('Edit tier S', { exact: true }).click()
  await page.getByText('Clear tier').click()
  await page.getByText('Clear tier', { exact: true }).click()
  await expect(posters(page)).toHaveCount(0)
  await chooseTier(page, 'A')
  await page.getByLabel('Reset rankings').click()
  await page.getByRole('button', { name: 'Cancel', exact: true }).click()
  await expect(posters(page, 'A')).toHaveCount(1)
  await page.getByLabel('Reset rankings').click()
  await page.locator('dialog').getByText('Reset rankings', { exact: true }).click()
  await expect(posters(page, 'A')).toHaveCount(0)
})

test('large collections only mount nearby cards', async ({ page }) => {
  await start(page, 5100)
  await expect(page.getByText('Unranked 5,100')).toBeVisible()
  const cards = page.locator('.cards-scroll')
  await cards.evaluate((el) => {
    el.scrollTop = el.scrollHeight
  })
  await expect(page.locator('.card-body').last()).toHaveAttribute('aria-label', 'Anime 5100')
  expect(await page.locator('.card-body').count()).toBeLessThan(20)
  await expect(page.locator('.tier-scroll')).toHaveJSProperty('scrollTop', 0)
})

test('private profiles and rate limits show recoverable errors', async ({ page }) => {
  await mock(page)
  await page.goto('/')
  await page.locator('#username').fill('private')
  await page.getByText('Import collection').click()
  await expect(page.getByRole('alert')).toContainText('private')
  await page.locator('#username').fill('limited')
  await page.getByText('Import collection').click()
  await expect(page.getByRole('alert')).toContainText('try again in 1s')
})

test('edge scrolling while dragging a card', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  await start(page)
  for (let i = 0; i < 32; i++) await chooseTier(page)
  await expect(posters(page)).toHaveCount(32)
  const box = (await page.locator('.card-body').first().boundingBox())!
  await page.mouse.move(box.x + 50, box.y + 55)
  await page.mouse.down()
  await page.mouse.move(800, 705, { steps: 10 })
  await expect.poll(() => page.locator('.tier-scroll').evaluate((el) => el.scrollTop)).toBeGreaterThan(100)
  await page.mouse.move(800, 660, { steps: 6 })
  await page.mouse.up()
  await expect(page.locator('.poster')).toHaveCount(33)
})

test('profile switching keeps separate local rankings and reuses a fresh cache', async ({ page }) => {
  await start(page)
  await chooseTier(page)
  for (const name of ['other', 'tester']) {
    await page.locator('.account').click()
    await page.getByLabel('AniList username').fill(name)
    await page.getByText('Import collection').click()
    await page.getByRole('button', { name: 'Start ranking', exact: true }).click()
    await expect(page.locator('.account')).toContainText(name)
    await expect(posters(page)).toHaveCount(name === 'other' ? 0 : 1)
  }
})
