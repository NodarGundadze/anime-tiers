import { titleOf, type Board, type Collection, type Preferences, type Tier } from '../ranking/model'
import { contrast } from '../ranking/contrast'
import { canvasBudget, renderPng } from './renderPng'

export type Options = {
  width: number
  mode: 'single' | 'parts'
  columns: number
  heading: boolean
  username: boolean
  empty: boolean
  titles: boolean
}
type Row = { tier: Tier; start: number; ids: number[]; height: number }
type Page = { height: number; rows: Row[] }

const width = 1280
export const maxColumns = 50

export function defaultColumns(prefs: Preferences) {
  return Math.floor((width - 72 - (prefs.label || 100) + prefs.gap) / ((prefs.poster || 68) + prefs.gap))
}

export function layout(board: Board, prefs: Preferences, options: Options) {
  const columns = Math.max(1, Math.min(maxColumns, Math.round(options.columns)))
  const label = prefs.label || 100
  const available = width - 72 - label
  // Keep spacing from swallowing the posters in dense layouts.
  const gap = Math.min(prefs.gap, Math.floor(available / columns / 4))
  const poster = (available - (columns - 1) * gap) / columns
  const cover = Math.round(poster * 1.46)
  const detail = poster < 50 ? poster / 50 : Math.max(1, Math.min(2, poster / 120))
  const tile = cover + (options.titles ? Math.ceil(32 * detail) : 0)
  const pages: Page[] = []
  const header = options.heading || options.username ? 86 : 24
  const maxHeight =
    options.mode === 'parts' ? Math.floor((canvasBudget / options.width) * (width / options.width)) : Infinity
  let page: Page = { height: header + 14, rows: [] }
  for (const tier of board.tiers) {
    if (!tier.ids.length && !options.empty) continue
    let start = 0
    do {
      const minimum = tier.height || prefs.height || 104
      const lines = Math.max(1, Math.ceil((tier.ids.length - start) / columns))
      const height = (n: number) =>
        tier.ids.length ? Math.max(minimum, n * (tile + gap) - gap + 24) : minimum
      // Keep whole tiers together when they fit on a fresh page.
      if (page.rows.length && page.height + height(lines) + 10 > maxHeight) {
        pages.push(page)
        page = { height: header + 14, rows: [] }
      }
      const fit = Math.floor((maxHeight - page.height - 34 + gap) / (tile + gap))
      // A single very wide poster can exceed a normal part's pixel budget.
      const count = Math.max(1, Math.min(fit, lines))
      const ids = tier.ids.slice(start, start + columns * count)
      page.rows.push({ tier, start, ids, height: height(count) })
      page.height += height(count) + 10
      start += ids.length
    } while (start < tier.ids.length)
  }
  if (page.rows.length) pages.push(page)
  // Keep unusually tall PNGs viewable without dropping any tiers or changing the column count.
  const pixelWidth =
    options.mode === 'single' && pages.length
      ? Math.max(1, Math.min(options.width, Math.floor((32767 * width) / pages[0].height)))
      : options.width
  return {
    pages,
    scale: pixelWidth / width,
    pixelWidth,
    poster,
    cover,
    tile,
    detail,
    label,
    gap,
    columns,
    width,
    header,
  }
}

type Ctx = CanvasRenderingContext2D
function box(ctx: Ctx, x: number, y: number, w: number, h: number, r: number, fill: string) {
  ctx.fillStyle = fill
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, r)
  ctx.fill()
}

function lines(ctx: Ctx, text: string, x: number, y: number, width: number, line: number, limit: number) {
  if (ctx.measureText(text).width <= width) return ctx.fillText(text, x, y)
  let part = ''
  const result: string[] = []
  for (const c of text) {
    if (ctx.measureText(part + c).width > width && part) {
      if (result.length === limit - 1) {
        while (part && ctx.measureText(part + '…').width > width) part = part.slice(0, -1)
        part += '…'
        break
      }
      // Use a word boundary when available. Long words and native titles can wrap mid-word.
      const space = c === ' ' ? -1 : part.lastIndexOf(' ')
      result.push((space > 0 ? part.slice(0, space) : part).trim())
      part = space > 0 ? part.slice(space + 1) : ''
    }
    if (part || c !== ' ') part += c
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

function drawPoster(
  ctx: Ctx,
  image: HTMLImageElement | undefined,
  title: string,
  w: number,
  h: number,
  number: number | undefined,
  caption: boolean,
  surface: string,
) {
  ctx.save()
  box(ctx, 0, 0, w, h, 4, '#30364f')
  ctx.clip()
  if (image) {
    const zoom = Math.max(w / image.width, h / image.height)
    const iw = image.width * zoom,
      ih = image.height * zoom
    ctx.drawImage(image, (w - iw) / 2, (h - ih) / 2, iw, ih)
  } else {
    ctx.fillStyle = 'white'
    ctx.font = '550 11px Inter, sans-serif'
    lines(ctx, title, w / 2, h / 2 + 8, w - 6, 13, Math.max(2, Math.floor((h - 23) / 13)))
  }
  if (number) {
    ctx.font = '700 11px Inter, sans-serif'
    const badge = Math.min(w - 6, Math.max(18, ctx.measureText(String(number)).width + 7))
    box(ctx, 3, 3, badge, 18, 4, '#090917df')
    ctx.fillStyle = 'white'
    ctx.fillText(String(number), 3 + badge / 2, 12, badge - 4)
  }
  ctx.restore()
  if (caption) {
    ctx.fillStyle = contrast(surface)
    ctx.font = '500 11px Inter, sans-serif'
    lines(ctx, title, w / 2, h + 17, w - 2, 13, 2)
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
  const { pages, pixelWidth, scale, poster, cover, tile, detail, label, gap, columns, header } = layout(
    board,
    prefs,
    options,
  )
  const page = pages[index]
  const ink = prefs.light ? '#181b30' : '#f8f8ff'
  const surface = prefs.background || (prefs.light ? '#ffffff' : '#171b2c')
  // Posters crossing a strip boundary are decoded once and counted after their last strip.
  const overlap = new Map<number, HTMLImageElement | undefined>()
  let missing = 0,
    done = 0
  await document.fonts.ready
  const blob = await renderPng(pixelWidth, Math.ceil(page.height * scale), signal, async (ctx, from, to) => {
    signal.throwIfAborted()
    ctx.resetTransform()
    ctx.fillStyle = prefs.light ? '#eef0f8' : '#0b0d17'
    ctx.fillRect(0, 0, pixelWidth, to - from)
    ctx.setTransform(scale, 0, 0, scale, 0, -from)
    ctx.imageSmoothingQuality = 'high'
    ctx.textBaseline = 'middle'
    ctx.textAlign = 'left'
    ctx.font = '700 30px Space, sans-serif'
    ctx.fillStyle = ink
    if (options.heading) ctx.fillText(board.name, 24, 44, width - 400)
    if (options.username) {
      ctx.textAlign = 'right'
      ctx.font = '550 17px Inter, sans-serif'
      ctx.fillText((profile.userId > 0 ? '@' : '') + profile.name, width - 24, 44, 320)
    }
    ctx.textAlign = 'center'
    const jobs: Array<() => Promise<void>> = []
    let y = header
    for (const { tier, start, ids, height } of page.rows) {
      const rowY = y
      y += height + 10
      if (rowY * scale >= to) break
      if ((rowY + height) * scale <= from) continue
      box(ctx, 24, rowY, width - 48, height, 12, surface)
      box(ctx, 24, rowY, label, height, 10, tier.color)
      ctx.fillStyle = contrast(tier.color)
      const fontSize = tier.name.length > 3 ? Math.min(18, label / 5.5) : Math.min(34, label / 2)
      ctx.font = '700 ' + fontSize + 'px Space, sans-serif'
      lines(
        ctx,
        tier.name,
        24 + label / 2,
        rowY + height / 2,
        label - 10,
        fontSize * 1.15,
        Math.floor((height - 8) / (fontSize * 1.15)),
      )
      const top = rowY + (height - Math.ceil(ids.length / columns) * (tile + gap) + gap) / 2
      const firstLine = Math.max(0, Math.floor((from / scale - top) / (tile + gap)))
      for (let i = firstLine * columns; i < ids.length; i++) {
        const x = 36 + label + (i % columns) * (poster + gap)
        const posterY = top + Math.floor(i / columns) * (tile + gap)
        if (posterY * scale >= to) break
        const bottom = (posterY + tile) * scale
        if (bottom <= from) continue
        const id = ids[i]
        const anime = profile.anime[id]
        jobs.push(async () => {
          let image = overlap.get(id)
          if (!overlap.has(id)) {
            const urls = poster * scale <= 230 ? [anime.cover, anime.artwork] : [anime.artwork, anime.cover]
            for (const url of new Set(urls)) {
              if (!url) continue
              signal.throwIfAborted()
              try {
                image = await load(url, signal)
                break
              } catch {
                signal.throwIfAborted()
              }
            }
          }
          signal.throwIfAborted()
          ctx.save()
          ctx.translate(x, posterY)
          ctx.scale(detail, detail)
          drawPoster(
            ctx,
            image,
            titleOf(anime, prefs.language),
            poster / detail,
            cover / detail,
            prefs.numbers ? start + i + 1 : undefined,
            options.titles,
            surface,
          )
          ctx.restore()
          if (bottom > to) overlap.set(id, image)
          else {
            overlap.delete(id)
            if (!image) missing++
            progress(++done)
          }
        })
      }
    }
    let next = 0
    async function worker() {
      while (next < jobs.length) {
        signal.throwIfAborted()
        await jobs[next++]()
      }
    }
    await Promise.all(Array.from({ length: 6 }, worker))
  })
  return { blob, missing }
}
