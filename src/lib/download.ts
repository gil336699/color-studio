// Saving files. Names keep to letters, numbers and dashes so they sync safely everywhere (OneDrive, Dropbox, Windows).

/** "Dusk & dawn!" → "color-studio-dusk-dawn". */
export function fileStem(name: string): string {
  const s = name.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48)
  return s ? `color-studio-${s}` : 'color-studio-palette'
}

/** A file's name, short enough to say in a line: "a-very-long-photo-name…2026.jpg". */
export function shortName(name: string, max = 34): string {
  return name.length <= max ? name : `${name.slice(0, max - 11)}…${name.slice(-10)}`
}

export function download(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  return c >>> 0
})
function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff
  for (const b of bytes) c = (CRC_TABLE[(c ^ b) & 0xff] as number) ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

/**
 * Write the resolution into a PNG (a pHYs chunk right after IHDR), so Photoshop and InDesign open it at its real size.
 * Canvas toBlob writes none, and apps then assume 72 dpi: a 300 dpi card would open about 4 times too big.
 */
export function withDpi(png: Uint8Array, dpi: number): Uint8Array {
  const ihdrEnd = 8 + 4 + 4 + 13 + 4
  if (png.length < ihdrEnd || String.fromCharCode(...png.subarray(12, 16)) !== 'IHDR') return png
  const ppm = Math.round(dpi / 0.0254)
  const chunk = new Uint8Array(4 + 4 + 9 + 4)
  const v = new DataView(chunk.buffer)
  v.setUint32(0, 9)
  chunk.set([0x70, 0x48, 0x59, 0x73], 4) // "pHYs"
  v.setUint32(8, ppm)
  v.setUint32(12, ppm)
  chunk[16] = 1 // unit: metre
  v.setUint32(17, crc32(chunk.subarray(4, 17)))
  const out = new Uint8Array(png.length + chunk.length)
  out.set(png.subarray(0, ihdrEnd), 0)
  out.set(chunk, ihdrEnd)
  out.set(png.subarray(ihdrEnd), ihdrEnd + chunk.length)
  return out
}

/** Render an SVG drawn in mm to a PNG at `dpi`, with the dpi written into the file. */
export async function svgToPng(svg: string, dpi: number): Promise<Blob> {
  const m = /width="([\d.]+)mm" height="([\d.]+)mm"/.exec(svg)
  const wmm = Number(m?.[1] ?? 100), hmm = Number(m?.[2] ?? 60)
  const px = dpi / 25.4
  const img = new Image()
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }))
  try {
    await new Promise<void>((ok, bad) => { img.onload = () => ok(); img.onerror = () => bad(new Error('The card could not be drawn.')); img.src = url })
    const c = document.createElement('canvas')
    c.width = Math.round(wmm * px)
    c.height = Math.round(hmm * px)
    const ctx = c.getContext('2d')
    if (!ctx) throw new Error('No canvas.')
    ctx.drawImage(img, 0, 0, c.width, c.height)
    const blob = await new Promise<Blob>((ok, bad) => c.toBlob((b) => (b ? ok(b) : bad(new Error('PNG failed.'))), 'image/png'))
    const bytes = withDpi(new Uint8Array(await blob.arrayBuffer()), dpi)
    return new Blob([bytes.buffer as ArrayBuffer], { type: 'image/png' })
  } finally { URL.revokeObjectURL(url) }
}
