// Limit the size of a single drawing surface, including on browsers with tight canvas limits.
export const canvasBudget = 15_000_000

type Draw = (ctx: CanvasRenderingContext2D, top: number, bottom: number) => Promise<void>

export async function renderPng(width: number, height: number, signal: AbortSignal, draw: Draw) {
  const canvas = document.createElement('canvas')
  const large = width * height > canvasBudget
  canvas.width = width
  canvas.height = large ? Math.floor(3_000_000 / width) : height
  try {
    const ctx = canvas.getContext('2d', { alpha: false, willReadFrequently: large })
    if (!ctx) throw Error('Unable to create image.')
    if (large) return await encodeStrips(ctx, height, signal, draw)
    await draw(ctx, 0, height)
    signal.throwIfAborted()
    return await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((b) => (b ? resolve(b) : reject(Error('Unable to encode PNG.')))),
    )
  } finally {
    canvas.width = canvas.height = 0
  }
}

const crcTable = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let i = 0; i < 8; i++) n = n & 1 ? (n >>> 1) ^ 0xedb88320 : n >>> 1
  return n
})

function chunk(type: string, data = new Uint8Array(0)) {
  const bytes = new Uint8Array(data.length + 12)
  const view = new DataView(bytes.buffer)
  view.setUint32(0, data.length)
  bytes.set(new TextEncoder().encode(type), 4)
  bytes.set(data, 8)
  let crc = 0xffffffff
  for (let i = 4; i < bytes.length - 4; i++) crc = crcTable[(crc ^ bytes[i]) & 255] ^ (crc >>> 8)
  view.setUint32(bytes.length - 4, ~crc)
  return bytes
}

// PNG Sub filter. The board is opaque, so keep only RGB and store changes from the previous pixel.
function scanlines({ data, width, height }: ImageData) {
  const bytes = new Uint8Array(height * (width * 3 + 1))
  let src = 0,
    dest = 0
  for (let y = 0; y < height; y++) {
    bytes[dest++] = 1
    let r = 0,
      g = 0,
      b = 0
    for (let x = 0; x < width; x++, src += 4) {
      bytes[dest++] = data[src] - r
      bytes[dest++] = data[src + 1] - g
      bytes[dest++] = data[src + 2] - b
      r = data[src]
      g = data[src + 1]
      b = data[src + 2]
    }
  }
  return bytes
}

// All strips share a single deflate stream. Only one strip and the compressed output
// need to be in memory, even when the final image is much taller than the canvas.
async function encodeStrips(ctx: CanvasRenderingContext2D, height: number, signal: AbortSignal, draw: Draw) {
  const { width, height: step } = ctx.canvas
  const header = new Uint8Array(13)
  const view = new DataView(header.buffer)
  view.setUint32(0, width)
  view.setUint32(4, height)
  header.set([8, 2], 8)
  const parts: BlobPart[] = [new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', header)]
  let top = 0
  const raw = new ReadableStream<Uint8Array<ArrayBuffer>>({
    async pull(controller) {
      signal.throwIfAborted()
      const bottom = Math.min(top + step, height)
      await draw(ctx, top, bottom)
      signal.throwIfAborted()
      controller.enqueue(scanlines(ctx.getImageData(0, 0, width, bottom - top)))
      top = bottom
      if (top === height) controller.close()
    },
  })
  const reader = raw.pipeThrough(new CompressionStream('deflate')).getReader()
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    parts.push(chunk('IDAT', value))
  }
  parts.push(chunk('IEND'))
  return new Blob(parts, { type: 'image/png' })
}
