import { expect, test, type Page } from '@playwright/test'

test('a cloud share retries the interrupted group and keeps loading later posters', async ({ page }) => {
  const ids = Array.from({ length: 101 }, (_, i) => i + 1)
  await page.route('https://tierstest.supabase.co/**', (route) => {
    expect(route.request().postDataJSON().op).toBe('view')
    return route.fulfill({
      json: {
        name: 'Favorite cast',
        kind: 'character',
        tiers: [{ name: 'A', color: '#ffad6f', ids }],
      },
    })
  })
  const starts: number[] = []
  await page.route('https://graphql.anilist.co/**', (route) => {
    const group: number[] = route.request().postDataJSON().variables.ids
    starts.push(group[0])
    if (starts.length === 2) return route.fulfill({ status: 503 })
    const characters = group
      .filter((id) => id !== 4)
      .map((id) => ({
        id,
        name: { full: 'Person ' + id },
        image: { large: './mark.svg' },
      }))
    return route.fulfill({ json: { data: { Page: { characters } } } })
  })
  await page.goto('/#share=sample')
  const cards = page.locator('.shared-poster')
  await expect(page.getByRole('alert')).toContainText('Could not finish loading')
  await expect(cards.first()).toContainText('Person 1')
  await page.getByRole('button', { name: 'Retry' }).click()
  await expect(cards.last()).toContainText('101. Person 101')
  await expect(cards.nth(50)).toContainText('51. Person 51')
  await expect(cards.nth(3)).toHaveAttribute('href', 'https://anilist.co/character/4')
  await expect(page.getByRole('alert')).toHaveCount(0)
  expect(starts).toEqual([1, 51, 51, 101])
})

test('standalone imports stay local even when a profile has sync enabled', async ({ page }) => {
  const cloudOps: string[] = []
  await page.addInitScript(() =>
    sessionStorage.setItem(
      'tiers-session-v1',
      JSON.stringify({
        id: 7,
        name: 'tester',
        ticket: 'test-session',
        revision: 1,
      }),
    ),
  )
  await page.route('https://tierstest.supabase.co/**', (route) => {
    cloudOps.push(route.request().postDataJSON().op)
    return route.abort()
  })
  await page.route('https://graphql.anilist.co/**', (route) =>
    route.fulfill({
      json: {
        data: {
          Page: {
            media: [{ id: 7, idMal: 8, title: { romaji: 'Local title' } }],
            pageInfo: { hasNextPage: false },
          },
        },
      },
    }),
  )
  await page.goto('/')
  await page.getByRole('button', { name: 'Import File' }).click()
  await page.getByLabel('MyAnimeList file').setInputFiles({
    name: 'sample.xml',
    mimeType: 'application/xml',
    buffer: Buffer.from(
      '<myanimelist><anime><series_animedb_id>8</series_animedb_id><my_score>9</my_score></anime></myanimelist>',
    ),
  })
  await page.getByRole('button', { name: 'Choose lists' }).click()
  await page.getByRole('button', { name: 'Start ranking' }).click()
  await page.locator('.card-body').first().click()
  await page.locator('.choices button').first().click()
  await page.getByText('Saved locally').waitFor()
  await page.reload()
  await expect(page.locator('.cover-button')).toHaveCount(1)
  await expect(page.getByRole('button', { name: 'Cloud sync' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Share tier list' }).click()
  await expect(page.getByRole('button', { name: 'Create portable link' })).toBeVisible()
  await expect(page.getByText(/revocable/)).toHaveCount(0)
  await page.evaluate(() => window.dispatchEvent(new Event('online')))
  expect(cloudOps).toEqual([])
})

test('local import stays available until sign-in is configured', async ({ page, baseURL }) => {
  let enabled = false
  await page.route('https://tierstest.supabase.co/**', (route) => {
    expect(route.request().postDataJSON().op).toBe('config')
    return enabled
      ? route.fulfill({ json: { clientId: '123', redirect: baseURL + '/' } })
      : route.fulfill({ status: 503 })
  })
  const offline = page.waitForResponse(
    (r) => r.url().startsWith('https://tierstest.supabase.co/') && r.status() === 503,
  )
  await page.goto('/')
  await offline
  await expect(page.getByLabel('AniList username')).toBeEditable()
  const login = page.getByRole('button', { name: 'Sign in with AniList' })
  await expect(login).toHaveCount(0)
  enabled = true
  await page.reload()
  await expect(login).toBeVisible()
})

test('two independent browsers sync, detect conflicting edits, restore and handle sign-out', async ({
  browser,
  baseURL,
}) => {
  const first = await browser.newPage({ baseURL })
  const second = await browser.newPage({ baseURL })
  let remote: { revision: number; library?: unknown } = { revision: 0 }
  let writes = 0
  const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
  async function signIn(page: Page) {
    await page.route('https://graphql.anilist.co/**', (route) =>
      route.fulfill({
        json: {
          data: {
            MediaListCollection: {
              user: { id: 7, name: 'tester' },
              hasNextChunk: false,
              lists: [
                {
                  status: 'CURRENT',
                  entries: [1, 2, 3].map((mediaId) => ({
                    mediaId,
                    media: { title: { romaji: 'Title ' + mediaId } },
                  })),
                },
              ],
            },
          },
        },
      }),
    )
    await page.route('https://anilist.co/api/v2/oauth/authorize**', async (route) => {
      const params = new URL(route.request().url()).searchParams
      await route.fulfill({
        status: 302,
        headers: { location: baseURL + '/?code=approved&state=' + params.get('state') },
      })
    })
    await page.route('https://tierstest.supabase.co/**', async (route) => {
      const { op, payload } = route.request().postDataJSON()
      if (op === 'config') return route.fulfill({ json: { clientId: '123', redirect: baseURL + '/' } })
      if (op === 'login') return route.fulfill({ json: { id: 7, name: 'tester', ticket: 'test-session' } })
      expect(route.request().headers()['x-session']).toBe('test-session')
      if (op === 'write') {
        if (payload.revision !== remote.revision) return route.fulfill({ status: 409 })
        remote = { library: payload.library, revision: remote.revision + 1 }
        writes++
      }
      return route.fulfill({ json: remote })
    })
    await page.goto('/')
    await page.getByLabel('AniList username').fill('tester')
    await button(page, 'Import collection').click()
    await button(page, 'Start ranking').click()
    await button(page, 'Cloud sync').click()
    await button(page, 'Sign in with AniList').click()
    await expect(page.getByText('Signed in as tester')).toBeVisible()
    await button(page, 'Enable sync').click()
  }
  await signIn(first)
  await expect(button(first, 'Sync now')).toBeEnabled()
  await button(first, 'Close').click()
  await first.locator('.card-body').first().click()
  await first.locator('dialog .choices button').first().click()
  await expect.poll(() => writes, { timeout: 9000 }).toBe(2)
  expect(JSON.stringify(remote)).not.toContain('Title 1')
  await signIn(second)
  await button(second, 'Replace local library with cloud copy').click()
  await expect(second.locator('.poster')).toHaveCount(1)
  await button(second, 'Close').click()
  await second.locator('.card-body').first().click()
  await second.locator('dialog .choices button').first().click()
  await expect.poll(() => writes, { timeout: 9000 }).toBe(3)
  await first.locator('.card-body').first().click()
  await first.locator('dialog .choices button').last().click()
  await expect(button(first, 'Keep both and pause sync')).toBeVisible({ timeout: 9000 })
  expect(writes).toBe(3)
  remote = { ...remote, revision: remote.revision + 1 }
  await button(first, 'Replace local library with cloud copy').click()
  await expect(first.getByRole('alert')).toContainText('changed again')
  await expect(first.locator('.tier-row').last().locator('.poster')).toHaveCount(1)
  expect(writes).toBe(3)
  await button(first, 'Replace local library with cloud copy').click()
  await expect(first.locator('.tier-row').first().locator('.poster')).toHaveCount(2)
  await button(first, 'Sign out and keep local lists').click()
  await expect(button(first, 'Sign in with AniList')).toBeVisible()
  await first.close()
  await second.close()
})

test('an unmatched OAuth callback stays rejected and shows the error', async ({ page }) => {
  let requests = 0
  await page.route('https://tierstest.supabase.co/**', (route) => {
    requests++
    return route.abort()
  })
  await page.goto('/?code=unrequested&state=bad')
  await expect(page.getByRole('alert')).toContainText('Sign in again')
  expect(new URL(page.url()).search).toBe('')
  expect(requests).toBe(0)
})
