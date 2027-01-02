import { readFile } from 'node:fs/promises'
import { expect, test, type Locator, type Page } from '@playwright/test'

const entry = (id: number) => ({
  mediaId: id,
  score: id === 3 ? 9.9 : 9.2,
  media: {
    title: { romaji: 'Anime ' + id, english: 'English ' + id, native: '作品' + id },
    popularity: id * 10,
    trailer: id === 1 ? { site: 'youtube', id: 'example' } : null,
    episodes: 12,
    description: 'Synopsis &amp; details<br><script>blocked()</script>',
    startDate: { year: 2024, month: id === 7 ? 12 : 1, day: 3 },
  },
})

async function mock(page: Page, count = 40) {
  let version = 0
  await page.route('https://graphql.anilist.co/', (route) => {
    const { variables, query } = route.request().postDataJSON()
    const characters = [1, 2].map((id) => ({
      id,
      name: { full: 'Person ' + id },
      description: 'Hidden biography',
    }))
    if (query.includes('query Cast'))
      return route.fulfill({
        json: {
          data: { Media: { characters: { edges: characters.map((node) => ({ node, role: 'MAIN' })) } } },
        },
      })
    if (query.includes('query Characters')) return route.fulfill({ json: { data: { Page: { characters } } } })
    if (query.includes('type: MANGA'))
      return route.fulfill({
        json: {
          data: {
            MediaListCollection: {
              user: { id: 7, name: 'tester' },
              hasNextChunk: false,
              lists: [
                {
                  status: 'CURRENT',
                  entries: [{ mediaId: 1, media: { title: { romaji: 'Book 1' }, episodes: 12 } }],
                },
              ],
            },
          },
        },
      })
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

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })

test('Phase 2 history, reset, named lists, refresh and restart', async ({ page }) => {
  await start(page)
  await chooseTier(page)
  await button(page, 'Undo').click()
  await expect(posters(page)).toHaveCount(0)
  await button(page, 'Redo').click()
  await expect(posters(page)).toHaveCount(1)
  await button(page, 'Reset rankings').click()
  await page.locator('dialog .danger').click()
  await button(page, 'Undo').click()
  await expect(posters(page)).toHaveCount(1)
  const list = page.locator('.board-name')
  await list.click()
  await button(page, 'Duplicate').click()
  await page.getByLabel('List name').fill('Favorites')
  await button(page, 'Duplicate').click()
  await expect(list).toHaveText('Favorites')
  await expect(posters(page)).toHaveCount(1)
  await expect(button(page, 'Undo')).toBeDisabled()
  await chooseTier(page, 'A')
  await list.click()
  await button(page, 'New tier list').click()
  await page.getByLabel('List name').fill('Fresh')
  await button(page, 'Create list').click()
  await expect(page.locator('.poster')).toHaveCount(0)
  await button(page, 'Refresh collection').click()
  await expect(page.locator('.toast')).toContainText('Collection refreshed')
  await list.click()
  await page.locator('.library').getByText('Favorites').click()
  await expect(page.locator('.poster')).toHaveCount(2)
  await expect(page.locator('.removed')).toHaveCount(1)
  await list.click()
  await page.locator('.library').getByText('My tier list').click()
  await expect(page.locator('.poster')).toHaveCount(1)
  await list.click()
  await button(page, 'Rename').click()
  await page.getByLabel('List name').fill('Original')
  await button(page, 'Rename').click()
  await expect(page.getByText('Saved locally')).toBeVisible()
  await page.reload()
  await expect(list).toHaveText('Original')
  await expect(posters(page)).toHaveCount(1)
  await list.click()
  await button(page, 'Delete').click()
  await button(page, 'Delete list').click()
  await expect(list).toHaveText('Favorites')
  await expect(page.locator('.poster')).toHaveCount(2)
})

test('Phase 2 language, search, ordering, shuffle, focus ranking and trailer', async ({ page }) => {
  await page.route('https://www.youtube-nocookie.com/**', (r) => r.fulfill({ body: 'trailer' }))
  await start(page)
  const card = page.locator('.card-body').first()
  const search = page.getByLabel('Search anime')
  const sort = page.getByLabel('Sort anime')
  await button(page, 'Watch trailer').click()
  await expect(page.locator('iframe')).toHaveAttribute('src', /embed\/example/)
  await button(page, 'Close').click()
  await search.fill('english 22')
  await expect(card).toHaveAttribute('aria-label', 'Anime 22')
  await search.fill('作品33')
  await expect(card).toHaveAttribute('aria-label', 'Anime 33')
  await search.fill('')
  for (const [by, id] of [
    ['rating', 3],
    ['date', 7],
    ['popularity', 40],
    ['title', 1],
  ] as const) {
    await sort.selectOption(by)
    await expect(card).toHaveAttribute('aria-label', 'Anime ' + id)
  }
  await button(page, 'Reverse sort').click()
  await expect(card).toHaveAttribute('aria-label', 'Anime 40')
  await button(page, 'Shuffle remaining anime').click()
  await expect(sort).toHaveValue('shuffle')
  const first = await card.getAttribute('aria-label')
  await button(page, 'Focus mode').click()
  await expect(page.locator('.focus-card h3')).toHaveText(first!)
  await page.locator('.focus-card .choices button').first().click()
  await expect(posters(page)).toHaveAttribute('aria-label', first!)
  await expect(page.locator('.focus-card h3')).not.toHaveText(first!)
  await button(page, 'Undo').click()
  await expect(page.locator('.focus-card h3')).toHaveText(first!)
  await button(page, 'Skip').click()
  await expect(page.getByText('Skipped 1')).toBeVisible()
  await button(page, 'Exit focus mode').click()
  await button(page, 'Settings').click()
  await button(page, 'Content').click()
  await page.getByLabel('Preferred title').selectOption('english')
  await page.getByLabel('Show personal scores').uncheck()
  await button(page, 'Done').click()
  await expect(card).toHaveAttribute('aria-label', /^English /)
  await expect(page.locator('.score')).toHaveCount(0)
})

test('Phase 2 export PNG, restore downloaded JSON as a new list and reject invalid input', async ({
  page,
}) => {
  await start(page)
  await chooseTier(page)
  await button(page, 'Skip').first().click()
  await button(page, 'Export').click()
  const png = page.waitForEvent('download')
  await button(page, 'Download PNG').click()
  const bytes = await readFile(await (await png).path())
  expect(bytes.subarray(1, 4).toString()).toBe('PNG')
  expect(bytes.readUInt32BE(16)).toBe(2560)
  expect(bytes.readUInt32BE(20)).toBeGreaterThan(1400)
  await button(page, 'JSON backup').click()
  const json = page.waitForEvent('download')
  await button(page, 'Download JSON').click()
  const buffer = await readFile(await (await json).path())
  expect(JSON.parse(buffer.toString()).tiers[0].ids).toEqual([1])
  await button(page, 'Close').click()
  await chooseTier(page, 'A')
  await page.locator('.board-name').click()
  const file = page.locator('input[type=file]')
  await file.setInputFiles({ name: 'error.json', mimeType: 'application/json', buffer: Buffer.from('oops') })
  await expect(page.getByRole('alert')).toContainText('valid JSON')
  await file.setInputFiles({ name: 'copy.json', mimeType: 'application/json', buffer })
  await expect(page.locator('.board-name')).toHaveText('My tier list (2)')
  await expect(page.locator('.poster')).toHaveCount(1)
  await expect(page.getByText('Skipped 1')).toBeVisible()
  await page.locator('.board-name').click()
  await page.locator('.library').getByText('My tier list', { exact: true }).click()
  await expect(page.locator('.poster')).toHaveCount(2)
})

test('Phase 2 appearance, swapped resizing, compact cards, collapse and fullscreen', async ({ page }) => {
  await start(page)
  await button(page, 'Settings').click()
  for (const name of ['Swap panels', 'Show titles below posters', 'Compact cards'])
    await page.getByLabel(name).check()
  await button(page, 'Appearance').click()
  await page.getByLabel('Light theme').check()
  await page.getByLabel('Poster width').press('End')
  await page.getByLabel('Poster spacing').press('Home')
  await page.getByLabel('Tier background').fill('#254871')
  await button(page, 'Done').click()
  const split = page.getByRole('separator')
  await drag(page, split, page.locator('.panels'), 0.6)
  await expect(split).toHaveAttribute('aria-valuenow', '40')
  await drag(page, page.locator('.card-body').first(), page.locator('[data-row="S"]'))
  await expect(page.locator('.poster-caption')).toHaveText('Anime 1')
  await expect(page.locator('.poster')).toHaveCSS('width', '140px')
  await button(page, 'Hide collection').click({ delay: 100 })
  await expect(page.locator('.collection')).toBeHidden()
  await expect(page.getByText('Saved locally')).toBeVisible()
  await page.reload()
  await button(page, 'Show collection').click()
  await expect(page.locator('.compact .card-body').first()).toBeVisible()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
  await expect(page.locator('.tier-row').first()).toHaveCSS('background-color', 'rgb(37, 72, 113)')
  await expect(split).toHaveAttribute('aria-valuenow', '40')
  await button(page, 'Fullscreen tier list').click()
  await expect(page.locator('.collection')).toBeHidden()
  await button(page, 'Exit fullscreen').click()
  await expect(page.locator('.collection')).toBeVisible()
})
test('Phase 2 opens an existing Phase 1 browser save and adds metadata on refresh', async ({ page }) => {
  await start(page)
  await chooseTier(page)
  await expect(page.getByText('Saved locally')).toBeVisible()
  await page.evaluate(
    () =>
      new Promise<void>((resolve, reject) => {
        const open = indexedDB.open('anime-tiers')
        open.onerror = () => reject(open.error)
        open.onsuccess = () => {
          const db = open.result
          const tx = db.transaction(['boards', 'profiles', 'settings'], 'readwrite')
          const boards = tx.objectStore('boards')
          const old = boards.get(7)
          old.onsuccess = () => {
            const { userId, tiers, revision, included } = old.result
            boards.put({ userId, tiers, revision, included, skipped: [3] })
          }
          const profiles = tx.objectStore('profiles')
          const profile = profiles.get(7)
          profile.onsuccess = () => {
            for (const item of Object.values(profile.result.anime) as Record<string, unknown>[]) {
              for (const key of ['native', 'trailer', 'popularity', 'rating', 'date', 'artwork'])
                delete item[key]
            }
            profiles.put(profile.result)
          }
          tx.objectStore('settings').put(
            { active: 7, prefs: { width: 41, numbers: false, scores: true } },
            'workspace',
          )
          tx.oncomplete = () => {
            db.close()
            resolve()
          }
          tx.onabort = () => reject(tx.error)
        }
      }),
  )
  await page.reload()
  await expect(page.locator('.board-name')).toHaveText('My tier list')
  await expect(page.getByRole('separator')).toHaveAttribute('aria-valuenow', '41')
  await expect(posters(page)).toHaveAttribute('aria-label', 'Anime 1')
  await expect(page.locator('.number')).toHaveCount(0)
  await expect(page.getByText('Skipped 1')).toBeVisible()
  const refresh = page.getByText('Refresh for popularity', { exact: false })
  await refresh.click()
  await expect(refresh).toHaveCount(0)
  await expect(page.locator('.toast')).toContainText('Collection refreshed')
  await page.getByLabel('Sort anime').selectOption('popularity')
  await expect(page.locator('.card-body').first()).toHaveAttribute('aria-label', 'Anime 41')
  await expect(page.getByText('Saved locally')).toBeVisible()
  await page.reload()
  await expect(posters(page)).toHaveAttribute('aria-label', 'Anime 1')
  await expect(page.locator('.removed')).toHaveCount(1)
  await expect(page.getByLabel('Sort anime')).toHaveValue('popularity')
})
test('Phase 3 independent manga, character and anime rankings, cast deduplication and statistics', async ({
  page,
}) => {
  await start(page)
  await chooseTier(page)
  async function create(kind: string) {
    await button(page, 'Tier library').click()
    await button(page, 'New tier list').click()
    await page.getByLabel('List name').fill('My ' + kind)
    await button(page, kind).click()
    await page.getByLabel('Tier template').selectOption({ label: 'My tier list' })
    await button(page, 'Create list').click()
  }
  await create('Manga')
  await expect(page.locator('.card-body').first()).toContainText('Book 1')
  await expect(page.locator('.card-body').first()).toContainText('12 ch')
  await chooseTier(page, 'B')
  await create('Characters')
  await button(page, 'Add characters').click()
  await button(page, 'Load cast').click()
  await button(page, 'Add selected (2)').click()
  await button(page, 'Choose characters').click()
  await page.getByLabel('Anime title').selectOption('2')
  await button(page, 'Load cast').click()
  await button(page, 'Add selected (2)').click()
  await expect(page.locator('.tabs')).toContainText('Unranked 2')
  await expect(page.locator('.card-body').first()).not.toContainText('Hidden biography')
  await chooseTier(page, 'A')
  await button(page, 'Ranking statistics').click()
  await expect(page.getByRole('dialog')).toContainText('1 of 2 ranked')
  await button(page, 'Close').click()
  await expect(page.getByText('Saved locally')).toBeVisible()
  await page.reload()
  await expect(posters(page, 'A')).toHaveAttribute('aria-label', 'Person 1')
  await button(page, 'Tier library').click()
  await page.locator('.library').getByText('My Manga').click()
  await expect(posters(page, 'B')).toHaveAttribute('aria-label', 'Book 1')
  await button(page, 'Tier library').click()
  await page.locator('.library').getByText('My tier list').click()
  await expect(posters(page)).toHaveAttribute('aria-label', 'Anime 1')
})

test('Phase 3 opens an immutable snapshot and compares against a local list without changing it', async ({
  page,
}) => {
  await start(page)
  await chooseTier(page)
  await button(page, 'Share tier list').click()
  await button(page, 'Create portable link').click()
  const url = await page.getByLabel('Share link').inputValue()
  expect(url).toContain('#view=')
  await button(page, 'Close').click()
  await posters(page).click()
  await page.locator('dialog .choices button').nth(1).click()
  await expect(page.getByText('Saved locally')).toBeVisible()
  await page.route('https://graphql.anilist.co/**', (r) =>
    r.fulfill({
      json: {
        data: { Page: { media: [{ id: 1, title: { romaji: 'Anime 1' }, coverImage: { large: '' } }] } },
      },
    }),
  )
  await page.goto(url)
  await expect(page.locator('.shared-poster')).toContainText('Anime 1')
  await page.locator('.shared-title select').selectOption('0')
  await expect(page.locator('.compare-row').last()).toContainText('S #1')
  await expect(page.locator('.compare-row').last()).toContainText('A #1')
  await page.getByText('My workspace').click()
  await expect(posters(page, 'A')).toHaveCount(1)
})
