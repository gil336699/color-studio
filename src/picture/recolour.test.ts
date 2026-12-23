import { describe, expect, it } from 'vitest'
import { fromLinear, linearToOklab, oklabToOklch, parseHex, rgbToOklab, rgbToOklch, toLinear, valueOf, type Oklch, type Rgb } from '../engine'
import { fitAt, lumOf, mainColoursOf, recolourPixel, targetsFor } from './recolour'

const rgb = (h: string): Rgb => { const c = parseHex(h); if (!c) throw new Error(h); return c }
const pal = (...h: string[]): Oklch[] => h.map((x) => rgbToOklch(rgb(x)))
/** A made-up picture: big flat areas with grain, and a small red accent. */
const picture = (): Rgb[] => {
  const out: Rgb[] = []
  const put = (h: string, n: number) => { const c = rgb(h); for (let i = 0; i < n; i++) { const g = (((i * 7919) % 13) - 6) / 400; out.push([c[0] + g, c[1] + g, c[2] + g].map((v) => Math.min(1, Math.max(0, v))) as unknown as Rgb) } }
  put('#1d3557', 900); put('#e8dcc0', 1400); put('#6b93b8', 700); put('#c1121f', 40)
  return out
}
const px = picture()
const main = mainColoursOf(px.map((c) => rgbToOklab(c)), 4)
const hexes = ['#2b0f54', '#ab1f65', '#ff4f69', '#fff7f8']
const lstar = (lin: [number, number, number]): number => valueOf(oklabToOklch(linearToOklab(lin)))

describe('the main colours of a picture', () => {
  it('finds the big areas and the small accent, dark to light', () => {
    expect(main.centres).toHaveLength(4)
    const v = main.centres.map((c) => valueOf(oklabToOklch(c)))
    expect(v).toEqual([...v].sort((a, b) => a - b))
    const red = rgbToOklab(rgb('#c1121f'))
    expect(Math.min(...main.centres.map((c) => Math.hypot(c[0] - red[0], c[1] - red[1], c[2] - red[2])))).toBeLessThan(0.02)
    expect(main.shares.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 9)
  })
  it('gives a flat picture one colour, not k copies of it', () => {
    expect(mainColoursOf(Array.from({ length: 50 }, () => rgbToOklab(rgb('#808080'))), 5).centres).toHaveLength(1)
    expect(mainColoursOf([], 5).centres).toHaveLength(0)
  })
})

describe('recolouring', () => {
  it('leaves a picture unchanged when the palette is its own main colours, in any order', () => {
    // A vivid blue and a grey rank one way by value and the other way by OKLab lightness.
    const two = [...Array.from({ length: 60 }, () => rgb('#1f3dff')), ...Array.from({ length: 60 }, () => rgb('#606060')), ...Array.from({ length: 60 }, () => rgb('#f4f1ea'))]
    const m = mainColoursOf(two.map((c) => rgbToOklab(c)), 3)
    const own = [...m.centres].reverse().map((c) => oklabToOklch(c))
    const t = targetsFor(m.centres, own)
    for (const c of two) recolourPixel(c, m, t, false).forEach((v, i) => { expect(v).toBeCloseTo(toLinear(c)[i] ?? NaN, 6) })
  })
  it('leaves a picture given its own colours unchanged', () => {
    for (const c of px) recolourPixel(c, main, main.centres, false).forEach((v, i) => { expect(v).toBeCloseTo(toLinear(c)[i] ?? NaN, 9) })
  })
  it('turns the darkest colour into the palette’s darkest and the lightest into its lightest', () => {
    const t = targetsFor(main.centres, pal(...[...hexes].reverse()))
    const want = pal(...hexes).map((p) => valueOf(p))
    t.map((c) => valueOf(oklabToOklch(c))).forEach((v, i) => { expect(v).toBeCloseTo(want[i] ?? NaN, 6) })
    expect(targetsFor(main.centres.slice(0, 2), pal(...hexes)).map((c) => valueOf(oklabToOklch(c)))[1]).toBeCloseTo(want[3] ?? NaN, 6)
  })
  it('keeps every pixel’s value exactly with Keep light and dark, and changes its hue', () => {
    const t = targetsFor(main.centres, pal(...hexes))
    let moved = 0
    for (const c of px) {
      const lin = toLinear(c) as [number, number, number], out = recolourPixel(c, main, t, true)
      expect(Math.abs(lstar(out) - lstar(lin))).toBeLessThan(0.01)
      const a = linearToOklab(lin), b = linearToOklab(out)
      moved = Math.max(moved, Math.hypot(a[1] - b[1], a[2] - b[2]))
    }
    expect(moved).toBeGreaterThan(0.05)
  })
  it('never leaves the screen’s range', () => {
    for (const keep of [true, false]) for (const c of px) for (const v of recolourPixel(c, main, targetsFor(main.centres, pal('#000000', '#0000ff', '#ff00ff', '#ffff00')), keep)) {
      expect(v).toBeGreaterThanOrEqual(-1e-9); expect(v).toBeLessThanOrEqual(1 + 1e-9)
    }
  })
  it('fades a colour the screen cannot show toward the grey of its own luminance', () => {
    const c: [number, number, number] = [1.4, 0.2, -0.1], y = lumOf(c), f = fitAt(c, y)
    expect(lumOf(f)).toBeCloseTo(y, 9)
    expect(Math.max(...f)).toBeLessThanOrEqual(1 + 1e-9)
    expect(Math.min(...f)).toBeGreaterThanOrEqual(-1e-9)
    expect(fromLinear(f)[0]).toBeCloseTo(1, 6)
  })
})
