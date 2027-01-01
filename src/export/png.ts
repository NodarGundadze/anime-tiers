import { titleOf, type Board, type Collection, type Preferences, type Tier } from '../ranking/model'
import { contrast } from '../ranking/contrast'

export type Options = { width: number; heading: boolean; username: boolean; empty: boolean; titles: boolean }
type Row = { tier: Tier; start: number; ids: number[]; height: number }
type Page = { height: number; rows: Row[] }

export function layout(board: Board, prefs: Preferences, options: Options) {
  const width = 1280
  const scale = options.width / width
  // Leave headroom for browsers with a 16-megapixel canvas limit.
  const maxHeight = Math.floor(15000000 / options.width / scale)
  const poster = prefs.poster || 68
  const cover = Math.round(poster * 1.46)
  const tile = cover + (options.titles ? 32 : 0)
  const label = prefs.label || 100
  const gap = prefs.gap
  const columns = Math.floor((width - 72 - label + gap) / (poster + gap))
  const pages: Page[] = []
  const header = options.heading || options.username ? 86 : 24
  let page: Page = { height: header + 14, rows: [] }
  for (const tier of board.tiers) {
    if (!tier.ids.length && !options.empty) continue
    let start = 0
    do {
      const minimum = tier.height || prefs.height || 104
      const lines = Math.max(1, Math.ceil((tier.ids.length - start) / columns))
      const height = (n: number) => Math.max(minimum, n * (tile + gap) - gap + 24)
      // Keep whole tiers together when they fit on a fresh page.
      if (page.rows.length && page.height + height(lines) + 10 > maxHeight) {
        pages.push(page)
        page = { height: header + 14, rows: [] }
      }
      const fit = Math.floor((maxHeight - page.height - 34 + gap) / (tile + gap))
      const count = Math.min(fit, lines)
      const ids = tier.ids.slice(start, start + columns * count)
      page.rows.push({ tier, start, ids, height: height(count) })
      page.height += height(count) + 10
      start += ids.length
    } while (start < tier.ids.length)
  }
  if (page.rows.length) pages.push(page)
  return { pages, scale, poster, cover, tile, label, gap, columns, width, header }
}

type Ctx = CanvasRenderingContext2D
function box(ctx: Ctx, x: number, y: number, w: number, h: number, r: number, fill: string) {
  ctx.fillStyle = fill
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, r)
  ctx.fill()
}

function lines(ctx: Ctx, text: string, x: number, y: number, width: number, line: number, limit: number) {
  let part = ''
  const result: string[] = []
  for (const c of text) {
    if (ctx.measureText(part + c).width > width && part) {
      if (result.length === limit - 1) {
        while (part && ctx.measureText(part + '…').width > width) part = part.slice(0, -1)
        part += '…'
        break
      }
      result.push(part.trim())
      part = ''
    }
    part += c
  }
  result.push(part.trim())
  result.forEach((s, i) => ctx.fillText(s, x, y + (i - (result.length - 1) / 2) * line, width))
}

async function load(url: string, signal: AbortSignal) {
  const response = await fetch(url, {
    credentials: 'omit',
    signal: AbortSignal.any([signal, AbortSignal.timeout(12000)]),
  })
  if (!response.ok) throw Error()
  const src = URL.createObjectURL(await response.blob())
  try {
    const img = new Image()
    img.src = src
    await img.decode()
    return img
  } finally {
    URL.revokeObjectURL(src)
  }
}

export async function renderPage(
  board: Board,
  profile: Collection,
  prefs: Preferences,
  options: Options,
  index: number,
  signal: AbortSignal,
  progress: (n: number) => void,
) {
  const { pages, scale, poster, cover, tile, label, gap, columns, width, header } = layout(
    board,
    prefs,
    options,
  )
  const page = pages[index]
  const canvas = document.createElement('canvas')
  canvas.width = options.width
  canvas.height = Math.ceil(page.height * scale)
  const ctx = canvas.getContext('2d')
  if (!ctx) throw Error('Unable to create image.')
  const ink = prefs.light ? '#181b30' : '#f8f8ff'
  const surface = prefs.background || (prefs.light ? '#ffffff' : '#171b2c')
  ctx.scale(scale, scale)
  ctx.fillStyle = prefs.light ? '#eef0f8' : '#0b0d17'
  ctx.fillRect(0, 0, width, page.height + 1)
  ctx.imageSmoothingQuality = 'high'
  await document.fonts.ready
  ctx.textBaseline = 'middle'
  ctx.font = '700 30px Space, sans-serif'
  ctx.fillStyle = ink
  if (options.heading) ctx.fillText(board.name, 24, 44, width - 400)
  if (options.username) {
    ctx.textAlign = 'right'
    ctx.font = '550 17px Inter, sans-serif'
    ctx.fillText('@' + profile.name, width - 24, 44, 320)
  }
  ctx.textAlign = 'center'
  const jobs: Array<() => Promise<void>> = []
  let y = header,
    missing = 0,
    done = 0
  for (const { tier, start, ids, height } of page.rows) {
    box(ctx, 24, y, width - 48, height, 12, surface)
    box(ctx, 24, y, label, height, 10, tier.color)
    ctx.fillStyle = contrast(tier.color)
    const fontSize = tier.name.length > 3 ? Math.min(18, label / 5.5) : Math.min(34, label / 2)
    ctx.font = '700 ' + fontSize + 'px Space, sans-serif'
    lines(
      ctx,
      tier.name,
      24 + label / 2,
      y + height / 2,
      label - 10,
      fontSize * 1.15,
      Math.floor((height - 8) / (fontSize * 1.15)),
    )
    const top = y + (height - Math.ceil(ids.length / columns) * (tile + gap) + gap) / 2
    ids.forEach((id, i) => {
      const x = 36 + label + (i % columns) * (poster + gap)
      const y = top + Math.floor(i / columns) * (tile + gap)
      const anime = profile.anime[id]
      const title = titleOf(anime, prefs.language)
      jobs.push(async () => {
        let image: HTMLImageElement | undefined
        for (const url of new Set([anime.artwork, anime.cover])) {
          if (!url) continue
          signal.throwIfAborted()
          try {
            image = await load(url, signal)
            break
          } catch {
            signal.throwIfAborted()
          }
        }
        ctx.save()
        box(ctx, x, y, poster, cover, 4, '#30364f')
        ctx.clip()
        if (image) {
          const zoom = Math.max(poster / image.width, cover / image.height)
          const w = image.width * zoom,
            h = image.height * zoom
          ctx.drawImage(image, x + (poster - w) / 2, y + (cover - h) / 2, w, h)
        } else {
          missing++
          ctx.fillStyle = 'white'
          ctx.font = '550 11px Inter, sans-serif'
          lines(
            ctx,
            title,
            x + poster / 2,
            y + cover / 2 + 8,
            poster - 6,
            13,
            Math.max(2, Math.floor((cover - 23) / 13)),
          )
        }
        if (prefs.numbers) {
          const n = String(start + i + 1)
          ctx.font = '700 11px Inter, sans-serif'
          const w = Math.max(18, ctx.measureText(n).width + 7)
          box(ctx, x + 3, y + 3, w, 18, 4, '#090917df')
          ctx.fillStyle = 'white'
          ctx.fillText(n, x + 3 + w / 2, y + 12)
        }
        ctx.restore()
        if (options.titles) {
          ctx.fillStyle = contrast(surface)
          ctx.font = '500 11px Inter, sans-serif'
          lines(ctx, title, x + poster / 2, y + cover + 17, poster - 2, 13, 2)
        }
        progress(++done)
      })
    })
    y += height + 10
  }
  let next = 0
  async function worker() {
    while (next < jobs.length) {
      signal.throwIfAborted()
      await jobs[next++]()
    }
  }
  try {
    await Promise.all(Array.from({ length: 6 }, worker))
    signal.throwIfAborted()
    const blob = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((b) => (b ? resolve(b) : reject(Error('Unable to encode PNG.')))),
    )
    return { blob, missing }
  } finally {
    canvas.width = canvas.height = 0
  }
}
