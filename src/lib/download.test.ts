import { describe, expect, it } from 'vitest'
import { fileStem, withDpi, shortName } from './download'

// A real 1 × 1 PNG (signature, IHDR, IDAT, IEND), as canvas toBlob makes them: no pHYs chunk.
const PNG_1x1 = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='), (c) => c.charCodeAt(0))

function chunks(png: Uint8Array): { type: string; data: Uint8Array }[] {
  const out: { type: string; data: Uint8Array }[] = []
  const v = new DataView(png.buffer, png.byteOffset)
  for (let i = 8; i < png.length;) {
    const len = v.getUint32(i)
    out.push({ type: String.fromCharCode(...png.subarray(i + 4, i + 8)), data: png.subarray(i + 8, i + 8 + len) })
    i += 12 + len
  }
  return out
}

describe('PNG resolution', () => {
  it('writes 300 dpi as a pHYs chunk right after IHDR, with a valid CRC', () => {
    const out = withDpi(PNG_1x1, 300)
    const list = chunks(out)
    expect(list.map((c) => c.type)).toEqual(['IHDR', 'pHYs', 'IDAT', 'IEND'])
    const d = new DataView(list[1]!.data.buffer, list[1]!.data.byteOffset)
    expect(d.getUint32(0)).toBe(11811) // 300 / 0.0254 pixels per metre
    expect(d.getUint32(4)).toBe(11811)
    expect(list[1]!.data[8]).toBe(1)
    // The CRC of a known pHYs chunk at 11811 ppm (as written by libpng).
    const at = 8 + 25
    expect(new DataView(out.buffer).getUint32(at + 4 + 4 + 9)).toBe(0x78a53f76)
  })
  it('leaves a file that is not a PNG alone', () => {
    const junk = new Uint8Array([1, 2, 3])
    expect(withDpi(junk, 300)).toBe(junk)
  })
})

describe('file names', () => {
  it('keep to letters, numbers and dashes', () => {
    expect(fileStem('Dusk & dawn!')).toBe('color-studio-dusk-dawn')
    expect(fileStem('***')).toBe('color-studio-palette')
  })
})

describe('shortName', () => {
  it('leaves short names alone, and keeps the ending of long ones', () => {
    expect(shortName('leaf.jpg')).toBe('leaf.jpg')
    const s = shortName(`${'x'.repeat(180)}-2026.jpeg`)
    expect(s.length).toBeLessThanOrEqual(34)
    expect(s.endsWith('-2026.jpeg')).toBe(true)
  })
})
