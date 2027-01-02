import { test, expect, type Page } from '@playwright/test'
import { gzipSync } from 'node:zlib'
import { readFile } from 'node:fs/promises'

const btn = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
async function pick(page: Page, label: string, name: string) {
  await btn(page, label).click()
  await page.getByRole('menuitemradio', { name, exact: true }).click()
}
const media = (id: number) => ({ id, title: { romaji: 'Title ' + id }, genres: ['Action'], episodes: 12 })
const character = (id: number) => ({ id, name: { full: 'Character ' + id }, favourites: id })
async function enter(page: Page) {
  await page.goto('/')
  await page.getByLabel('AniList username').fill('tester')
  await btn(page, 'Import collection').click()
  await btn(page, 'Start ranking').click()
  await page.locator('.card-body').first().waitFor()
}
const api = 'https://graphql.anilist.co/**'

test('cancel during a rate limit and reopen duplicate charts independently', async ({ page }) => {
  let count = 0
  await page.route(api, (r) => {
    if (count++ === 0)
      return r.fulfill({
        status: 429,
        headers: { 'Retry-After': '1', 'Access-Control-Expose-Headers': 'Retry-After' },
        json: { errors: [{ status: 429 }] },
      })
    return r.fulfill({
      json: {
        data: { Page: { media: [{ ...media(1), averageScore: 91 }], pageInfo: { hasNextPage: false } } },
      },
    })
  })
  await page.goto('/')
  await btn(page, 'Top Lists').click()
  await btn(page, 'Load top 100').click()
  await expect(page.getByRole('status')).toContainText('Retrying')
  await btn(page, 'Cancel').click()
  await expect(btn(page, 'Load top 100')).toBeEnabled()
  await btn(page, 'Load top 100').click()
  await expect(page.locator('.score').first()).toHaveText('91%')
  await rank(page)
  await page.locator('.account').click()
  await btn(page, 'Top Lists').click()
  await btn(page, 'Load top 100').click()
  await expect(page.locator('.board-name')).toContainText('(2)')
  await expect(page.locator('.cover-button')).toHaveCount(0)
  await page.locator('.account').click()
  await page.locator('.saved-sources').getByText('Top 1 Anime · Highest rated', { exact: true }).click()
  await expect(page.locator('.cover-button')).toHaveCount(1)
  expect(count).toBe(3)
})
const profile = {
  data: {
    MediaListCollection: {
      hasNextChunk: false,
      user: { id: 7, name: 'tester' },
      lists: [{ status: 'CURRENT', entries: [1, 2, 3].map((id) => ({ mediaId: id, media: media(id) })) }],
    },
  },
}
async function rank(page: Page) {
  await page.locator('.card-body').first().click()
  await page.locator('.info-dialog .choices button').first().click()
  await page.getByText('Saved locally').waitFor()
}

test('top lists keep filters and ranks through refresh, restart and switching profiles', async ({ page }) => {
  const requests: Record<string, unknown>[] = []
  let refresh = false
  await page.route(api, (route) => {
    const { query, variables: v } = route.request().postDataJSON()
    if (query.includes('ImportMedia')) return route.fulfill({ json: profile })
    requests.push(v)
    const ids = refresh ? [18, 14, 15, 16] : v.page === 1 ? [20, 10] : [10, 15, 30]
    return route.fulfill({
      json: {
        data: { Page: { media: ids.map(media), pageInfo: { hasNextPage: !refresh && v.page === 1 } } },
      },
    })
  })
  await enter(page)
  await rank(page)
  await page.locator('.account').click()
  await btn(page, 'Top Lists').click()
  await pick(page, 'Ranked by', 'Most popular')
  await page.getByLabel('List size').click()
  await page.keyboard.type('3')
  await expect(page.getByLabel('List size')).toHaveValue('3')
  await page.locator('summary').click()
  await pick(page, 'Genre', 'Action')
  await pick(page, 'Format', 'TV series')
  await page.getByLabel('From year').fill('1997')
  await page.getByLabel('To year').fill('2008')
  await btn(page, 'Load top 3').click()
  const cards = page.locator('.card-body')
  await expect(cards.first()).toHaveAttribute('aria-label', 'Title 20')
  await expect(cards).toHaveCount(3)
  await expect(cards.last()).toContainText('#3')
  expect(requests).toHaveLength(2)
  expect(requests[0]).toMatchObject({
    genre: 'Action',
    format: 'TV',
    from: 19970000,
    to: 20090000,
    sort: ['POPULARITY_DESC', 'ID'],
  })
  await rank(page)
  await page.reload()
  await expect(page.locator('.cover-button')).toHaveAttribute('aria-label', 'Title 20')
  expect(requests).toHaveLength(2)
  refresh = true
  await btn(page, 'Refresh collection').click()
  await expect(cards.first()).toHaveAttribute('aria-label', 'Title 18')
  await expect(page.locator('.cover-button')).toHaveAttribute('aria-label', 'Title 20')
  expect(requests[2]).toEqual(requests[0])
  await page.locator('.account').click()
  await page.locator('.saved-sources button').filter({ hasText: 'tester' }).click()
  await expect(page.locator('.cover-button')).toHaveAttribute('aria-label', 'Title 1')
  await page.locator('.account').click()
  await page.locator('.saved-sources button').filter({ hasText: 'Top 3' }).click()
  await expect(page.locator('.cover-button')).toHaveAttribute('aria-label', 'Title 20')
})

test('standalone character and manga lists need no profile, handle fewer results and support backups', async ({
  page,
}) => {
  const queries: string[] = []
  await page.route(api, (r) => {
    const { query } = r.request().postDataJSON()
    queries.push(query)
    const items = query.includes('TopCharacters')
      ? { characters: [character(1), character(2)] }
      : { media: [media(12)] }
    return r.fulfill({ json: { data: { Page: { ...items, pageInfo: { hasNextPage: false } } } } })
  })
  await page.goto('/')
  await btn(page, 'Top Lists').click()
  await pick(page, 'Category', 'Characters')
  await btn(page, 'Load top 100').click()
  await expect(page.locator('.board-name')).toHaveText('Top 2 Characters')
  await expect(page.locator('.card-body').first()).toContainText('Character 1')
  await rank(page)
  await btn(page, 'Share tier list').click()
  await btn(page, 'Create portable link').click()
  await expect(page.getByLabel('Share link')).toHaveValue(/#view=/)
  await btn(page, 'Close').click()
  await btn(page, 'Export').click()
  await btn(page, 'JSON backup').click()
  const file = page.waitForEvent('download')
  await btn(page, 'Download JSON').click()
  const buffer = await readFile(await (await file).path())
  await page
    .locator('input[type=file]')
    .setInputFiles({ name: 'backup.json', mimeType: 'application/json', buffer })
  await expect(page.locator('.board-name')).toContainText('(2)')
  await expect(page.locator('.cover-button')).toHaveCount(1)
  await page.locator('.account').click()
  await btn(page, 'Top Lists').click()
  await pick(page, 'Category', 'Manga')
  await btn(page, '25').click()
  await btn(page, 'Load top 25').click()
  await expect(page.locator('.card-body').first()).toContainText('12 ch')
  await page.reload()
  await expect(page.locator('.board-name')).toContainText('Top 1 Manga')
  expect(queries).toHaveLength(2)
  expect(queries[0]).toContain('FAVOURITES_DESC')
})

test('MAL XML stays local and unresolved titles can be matched by ID after a reload', async ({ page }) => {
  const sent: unknown[] = []
  await page.route(api, (r) => {
    const { variables } = r.request().postDataJSON()
    sent.push(variables)
    const items = variables.ids[0] === 42 ? [media(42)] : [{ ...media(17), idMal: 3 }]
    return r.fulfill({ json: { data: { Page: { media: items } } } })
  })
  await page.goto('/')
  await btn(page, 'Import File').click()
  const input = page.getByLabel('MyAnimeList file')
  await input.setInputFiles({
    name: 'bad.xml',
    mimeType: 'application/xml',
    buffer: Buffer.from('<html>oops</html>'),
  })
  await expect(page.getByRole('alert')).toBeVisible()
  expect(sent).toHaveLength(0)
  const xml =
    '<myanimelist><myinfo><user_name>private</user_name></myinfo><anime><series_animedb_id>3</series_animedb_id><series_title><![CDATA[My Series]]></series_title><my_status>Completed</my_status><my_score>8</my_score><my_watched_episodes>9</my_watched_episodes><my_comments>private</my_comments></anime><anime><series_animedb_id>9</series_animedb_id><series_title>Other title</series_title><my_status>Watching</my_status></anime></myanimelist>'
  await input.setInputFiles({ name: 'my.xml', mimeType: 'application/xml', buffer: Buffer.from(xml) })
  await expect(page.getByText('Other title')).toBeVisible()
  await btn(page, 'Choose lists').click()
  await expect(page.getByText('Completed', { exact: true })).toBeVisible()
  await btn(page, 'Start ranking').click()
  await page.locator('.card-body').first().click()
  await expect(page.locator('.info-dialog')).toContainText('8/10')
  await expect(page.locator('.info-dialog')).toContainText('9 episodes')
  await btn(page, 'Close').click()
  await page.reload()
  await btn(page, '1 unmatched').click()
  await btn(page, 'Match').click()
  await page.getByLabel('AniList anime ID or URL').fill('https://anilist.co/anime/42/Something')
  await btn(page, 'Check title').click()
  await btn(page, 'Confirm match').click()
  await expect(page.locator('.card-body')).toHaveCount(2)
  await expect(page.getByText('Saved locally')).toBeVisible()
  await page.reload()
  await expect(page.locator('.card-body').last()).toHaveAttribute('aria-label', 'Title 42')
  expect(sent).toEqual([
    { type: 'ANIME', ids: [3, 9] },
    { type: 'ANIME', ids: [42] },
  ])
})

test('gzipped manga export supports file drop and manual matching before import', async ({ page }) => {
  const xml =
    '<myanimelist><manga><manga_mangadb_id>250</manga_mangadb_id><manga_title>My book</manga_title><my_status>Reading</my_status><my_read_volumes>3</my_read_volumes><my_read_chapters>22</my_read_chapters><my_score>7</my_score></manga></myanimelist>'
  await page.route(api, (r) => {
    const { variables } = r.request().postDataJSON()
    expect(variables.type).toBe('MANGA')
    return r.fulfill({ json: { data: { Page: { media: variables.ids[0] === 250 ? [] : [media(41)] } } } })
  })
  await page.goto('/')
  await btn(page, 'Import File').click()
  const dataTransfer = await page.evaluateHandle(
    (bytes) => {
      const data = new DataTransfer()
      data.items.add(new File([new Uint8Array(bytes)], 'manga.xml.gz', { type: 'application/gzip' }))
      return data
    },
    [...gzipSync(xml)],
  )
  await page.locator('.drop-file').dispatchEvent('drop', { dataTransfer })
  await btn(page, 'Match').click()
  await page.getByLabel('AniList manga ID or URL').fill('41')
  await btn(page, 'Check title').click()
  await btn(page, 'Confirm match').click()
  await btn(page, 'Choose lists').click()
  await btn(page, 'Start ranking').click()
  await page.locator('.card-body').first().click()
  await expect(page.locator('.info-dialog')).toContainText('22 chapters')
  await expect(page.locator('.info-dialog')).toContainText('3 volumes')
  await expect(page.locator('.info-dialog')).toContainText('7/10')
})

test('multiple anime load every cast page, deduplicate and keep each source', async ({ page }) => {
  const seen: number[][] = []
  await page.route(api, (r) => {
    const { query, variables: v } = r.request().postDataJSON()
    if (query.includes('ImportMedia')) return r.fulfill({ json: profile })
    expect(query).not.toContain('role:MAIN')
    seen.push([v.id, v.page])
    const ids = v.page === 1 ? [2, 1] : [2, 5 + v.id]
    return r.fulfill({
      json: {
        data: {
          Media: {
            characters: {
              edges: ids.map((id) => ({ role: 'SUPPORTING', node: character(id) })),
              pageInfo: { hasNextPage: v.page === 1 },
            },
          },
        },
      },
    })
  })
  await enter(page)
  await btn(page, 'Tier library').click()
  await btn(page, 'New tier list').click()
  await page.getByLabel('List name').fill('All cast')
  await btn(page, 'Characters').click()
  await btn(page, 'Create list').click()
  await btn(page, 'Add characters').click()
  await page.getByLabel('Main characters only').uncheck()
  await btn(page, 'Select multiple').click()
  await page.getByLabel('Title 1', { exact: true }).check()
  await page.getByLabel('Title 2', { exact: true }).check()
  await btn(page, 'Load all').click()
  await btn(page, 'Add selected (4)').click()
  expect(seen).toEqual([
    [1, 1],
    [1, 2],
    [2, 1],
    [2, 2],
  ])
  await expect(page.locator('.pill')).toHaveText('4')
  await page.getByText('Lists', { exact: false }).first().click()
  await page.locator('label.option').filter({ hasText: 'Title 1' }).click()
  await btn(page, 'Apply lists').click()
  await expect(page.locator('.pill')).toHaveText('4')
  await expect(page.locator('.tabs')).toContainText('Unranked 3')
})

test('load all favorites can stop and resume without losing selections', async ({ page }) => {
  await page.route(api, (r) => {
    const { query, variables: v } = r.request().postDataJSON()
    if (query.includes('ImportMedia')) return r.fulfill({ json: profile })
    return r.fulfill({
      json: {
        data: {
          User: {
            favourites: { characters: { nodes: [character(v.page)], pageInfo: { hasNextPage: v.page < 3 } } },
          },
        },
      },
    })
  })
  await enter(page)
  await btn(page, 'Tier library').click()
  await btn(page, 'New tier list').click()
  await page.getByLabel('List name').fill('Favorites')
  await btn(page, 'Characters').click()
  await btn(page, 'Create list').click()
  await btn(page, 'Add characters').click()
  await btn(page, 'Favorites').click()
  await btn(page, 'Load favorites').click()
  await btn(page, 'Deselect all').click()
  await btn(page, 'Load all').click()
  await btn(page, 'Cancel').click()
  await expect(page.getByText('Stopped loading.', { exact: false })).toBeVisible()
  await btn(page, 'Load all').click()
  await btn(page, 'Add selected (2)').click()
  await expect(page.locator('.pill')).toHaveText('2')
})
