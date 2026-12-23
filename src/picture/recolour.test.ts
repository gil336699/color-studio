import { describe, expect, it } from 'vitest'
import { fromLinear, linearToOklab, oklabToOklch, oklchToOklab, parseHex, rgbToOklab, rgbToOklch, toLinear, valueOf, type Oklch, type Rgb } from '../engine'
import { curveAt, drawSize, FINE, fitAt, lumOf, mainColoursOf, matchTo, recolourPixel, samplePixels, takeColours, targetsFor } from './recolour'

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
    const t = matchTo(m, m, own)
    for (const c of two) recolourPixel(c, t, false).forEach((v, i) => { expect(v).toBeCloseTo(toLinear(c)[i] ?? NaN, 6) })
  })
  it('leaves a picture given its own colours unchanged', () => {
    const m = matchTo(main, main, main.centres.map((c) => oklabToOklch(c)))
    for (const c of px) recolourPixel(c, m, false).forEach((v, i) => { expect(v).toBeCloseTo(toLinear(c)[i] ?? NaN, 9) })
  })
  it('turns the darkest colour into the palette’s darkest and the lightest into its lightest', () => {
    const t = targetsFor(main.centres, pal(...[...hexes].reverse()))
    const want = pal(...hexes).map((p) => valueOf(p))
    t.map((c) => valueOf(oklabToOklch(c))).forEach((v, i) => { expect(v).toBeCloseTo(want[i] ?? NaN, 6) })
    expect(targetsFor(main.centres.slice(0, 2), pal(...hexes)).map((c) => valueOf(oklabToOklch(c)))[1]).toBeCloseTo(want[3] ?? NaN, 6)
  })
  it('keeps every pixel’s value exactly with Keep light and dark, and changes its hue', () => {
    const t = matchTo(main, main, pal(...hexes))
    let moved = 0
    for (const c of px) {
      const lin = toLinear(c) as [number, number, number], out = recolourPixel(c, t, true)
      expect(Math.abs(lstar(out) - lstar(lin))).toBeLessThan(0.01)
      const a = linearToOklab(lin), b = linearToOklab(out)
      moved = Math.max(moved, Math.hypot(a[1] - b[1], a[2] - b[2]))
    }
    expect(moved).toBeGreaterThan(0.05)
  })
  it('never leaves the screen’s range', () => {
    for (const keep of [true, false]) for (const c of px) for (const v of recolourPixel(c, matchTo(main, main, pal('#000000', '#0000ff', '#ff00ff', '#ffff00')), keep)) {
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

/** RGBA pixels from a function of place. */
const image = (w: number, h: number, at: (x: number, y: number) => string | null): Uint8ClampedArray => {
  const d = new Uint8ClampedArray(w * h * 4), seen = new Map<string, Rgb>()
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const hex = at(x, y); if (!hex) continue
    const c = seen.get(hex) ?? rgb(hex); seen.set(hex, c)
    d.set([c[0] * 255, c[1] * 255, c[2] * 255, 255], 4 * (y * w + x))
  }
  return d
}
const hueOf = (lin: [number, number, number]): number => oklabToOklch(linearToOklab(lin)).h
const hueGap = (a: number, b: number): number => Math.abs(((a - b + 540) % 360) - 180)

describe('reading a picture', () => {
  it('finds thin ink as dark as it is, not blended into the paper', () => {
    // Two-pixel lines on a 1,200 px sheet: an averaged thumbnail would make them mid grey.
    const w = 1200, d = image(w, w, (x, y) => (y % 200 < 2 || x % 300 < 2 ? '#0a0a0a' : '#ffffff'))
    const px = samplePixels(d, w, w)
    expect(px.length).toBeGreaterThan(60_000) // enough of them that a small accent is not missed
    const ink = px.filter((p) => p[0] < 0.2).length / px.length
    expect(ink).toBeGreaterThan(0.008); expect(ink).toBeLessThan(0.025)
    expect(valueOf(oklabToOklch(mainColoursOf(px, 4).centres[0] ?? [1, 0, 0]))).toBeLessThan(5)
  })
  it('gives clear pixels no colour, and reads a small picture whole', () => {
    const d = image(20, 10, (x) => (x < 5 ? '#c1121f' : null))
    expect(samplePixels(d, 20, 10)).toHaveLength(50)
    expect(samplePixels(image(9, 9, () => null), 9, 9)).toHaveLength(0)
  })
  it('draws a vector large, whatever size the browser reports, and leaves other pictures at theirs', () => {
    expect(drawSize(200, 150, true)).toEqual({ w: 2000, h: 1500 })
    expect(drawSize(0, 0, true)).toEqual({ w: 2000, h: 1500 })
    expect(drawSize(6000, 400, true)).toEqual({ w: 2000, h: 133 })
    expect(drawSize(640, 480, false)).toEqual({ w: 640, h: 480 })
  })
})

describe('taking a picture’s colours', () => {
  it('leaves out the greys along the edges of a line drawing', () => {
    const px = [...Array.from({ length: 9800 }, () => '#ffffff'), ...Array.from({ length: 180 }, () => '#000000'), ...['#444444', '#808080', '#c0c0c0', '#666666'].flatMap((h) => [h, h, h, h, h])].map((h) => rgbToOklab(rgb(h)))
    const m = takeColours(px)
    expect(m.centres).toHaveLength(2)
    expect(m.shares[1]).toBeCloseTo(0.98, 2)
  })
  it('keeps six when there are six, with the room each takes', () => {
    const hexes6 = ['#1d3557', '#6b93b8', '#e8dcc0', '#c1121f', '#2a8741', '#f4c95d'], n = [30, 20, 25, 5, 12, 8]
    const m = takeColours(hexes6.flatMap((h, i) => Array.from({ length: (n[i] ?? 0) * 10 }, () => rgbToOklab(rgb(h)))))
    expect(m.centres).toHaveLength(6)
    expect([...m.shares].sort((a, b) => a - b).map((v) => Math.round(v * 100))).toEqual([5, 8, 12, 20, 25, 30])
  })
})

describe('matching with the finer colours', () => {
  const own = (k: number) => mainColoursOf(px.map((c) => rgbToOklab(c)), k)
  /** A colourful picture: a teal leaf and an orange pot of about the same value, on cream, with ink. */
  const art = ['#3f8f7f', '#c8683f', '#f6efe0', '#141414'].flatMap((h, i) => Array.from({ length: [200, 200, 800, 60][i] ?? 0 }, () => rgb(h)))
  const artLab = art.map((c) => rgbToOklab(c))
  const plan = (...h: string[]) => { const p = pal(...h); return matchTo(mainColoursOf(artLab, p.length), mainColoursOf(artLab, FINE), p) }

  it('shows no colour a two-colour palette lacks: a teal leaf and an orange pot both take one of its hues', () => {
    const m = plan('#1d3b8b', '#fdf6e3')
    // Neighbouring main colours mix a little by design (it keeps tones in order), so near, not exact.
    for (const c of ['#3f8f7f', '#c8683f']) {
      const out = linearToOklab(recolourPixel(rgb(c), m, false))
      const off = pal('#1d3b8b', '#fdf6e3').map(oklchToOklab).map((p) => Math.hypot(out[1] - p[1], out[2] - p[2]))
      expect(Math.min(...off)).toBeLessThan(0.035)
    }
  })
  it('turns black ink into the palette’s darkest, also as the only colour on a clear sheet', () => {
    const m = plan('#1d3b8b', '#e86a5c', '#f4c95d', '#fdf6e3')
    const ink = linearToOklab(recolourPixel(rgb('#141414'), m, false)), navy = rgbToOklab(rgb('#1d3b8b'))
    expect(Math.hypot(ink[0] - navy[0], ink[1] - navy[1], ink[2] - navy[2])).toBeLessThan(0.02)
    const four = pal('#1d3b8b', '#e86a5c', '#f4c95d', '#fdf6e3')
    expect(valueOf(oklabToOklch(targetsFor([rgbToOklab(rgb('#000000'))], four)[0] ?? [0, 0, 0]))).toBeCloseTo(valueOf(four[0] ?? { l: 0, c: 0, h: 0 }), 6)
    expect(valueOf(oklabToOklch(targetsFor([rgbToOklab(rgb('#ffffff'))], four)[0] ?? [0, 0, 0]))).toBeCloseTo(valueOf(four[3] ?? { l: 0, c: 0, h: 0 }), 6)
  })
  it('still gives back the picture unchanged when the palette is its own', () => {
    const o = own(4), m = matchTo(o, own(FINE), o.centres.map((c) => oklabToOklch(c)))
    for (const c of px) recolourPixel(c, m, false).forEach((v, i) => { expect(v).toBeCloseTo(toLinear(c)[i] ?? NaN, 5) })
  })
  it('puts each main colour at the value of the palette colour it is paired with', () => {
    const p = pal('#1d3b8b', '#e86a5c', '#f4c95d', '#fdf6e3'), o = own(4), m = matchTo(o, own(FINE), p)
    o.centres.forEach((c, i) => { expect(curveAt(valueOf(oklabToOklch(c)), m)).toBeCloseTo(valueOf(p[i] ?? { l: 0, c: 0, h: 0 }), 6) })
  })
  it('leaves a little shading when every palette colour has one value', () => {
    const m = matchTo(own(3), own(FINE), pal('#808080', '#808080', '#808080'))
    const dark = curveAt(m.from[0] ?? 0, m), light = curveAt(m.from[2] ?? 0, m)
    expect(light - dark).toBeGreaterThan(5); expect(light - dark).toBeLessThan(12)
    expect((dark + curveAt(m.from[1] ?? 0, m) + light) / 3).toBeCloseTo(valueOf(pal('#808080')[0] ?? { l: 0, c: 0, h: 0 }), 6)
  })
  it('eases from one main colour to the next: no hard edge, and no flat average of everything', () => {
    const two = mainColoursOf([...Array.from({ length: 50 }, () => rgbToOklab(rgb('#305080'))), ...Array.from({ length: 50 }, () => rgbToOklab(rgb('#d0b060')))], 2)
    const t = matchTo(two, two, pal('#7a1030', '#40c0a0'))
    const a = rgb('#305080'), b = rgb('#d0b060')
    const step = Array.from({ length: 41 }, (_, i) => recolourPixel(a.map((v, k) => v + ((b[k] ?? 0) - v) * (i / 40)) as unknown as Rgb, t, false)).map((c) => linearToOklab(c))
    const jump = Math.max(...step.slice(1).map((c, i) => Math.hypot(...([0, 1, 2] as const).map((k) => c[k] - (step[i]?.[k] ?? 0)))))
    expect(jump).toBeLessThan(0.06)
    // The ends are fully themselves.
    expect(hueGap(hueOf(recolourPixel(a, t, false)), rgbToOklch(rgb('#7a1030')).h)).toBeLessThan(12)
    expect(hueGap(hueOf(recolourPixel(b, t, false)), rgbToOklch(rgb('#40c0a0')).h)).toBeLessThan(12)
  })
  it('never swaps light and dark, even for a palette with little contrast', () => {
    // A ramp through a photo-like set of main colours, squeezed into a narrow palette and stretched into a wide one.
    const ramp = Array.from({ length: 101 }, (_, i): Rgb => [i / 100, i / 100, i / 100])
    const lab = ramp.map((c) => rgbToOklab(c))
    for (const p of [pal('#6a5f7a', '#7f7a90', '#9a93a8', '#b0a8b8'), pal('#0a0a14', '#a02040', '#f0c040', '#ffffff'), pal('#1d3b8b', '#fdf6e3'), pal('#0000ff', '#808080', '#ffff00')]) {
      const m = matchTo(mainColoursOf(lab, p.length), mainColoursOf(lab, FINE), p)
      const v = ramp.map((c) => lstar(recolourPixel(c, m, false)))
      v.slice(1).forEach((x, i) => { expect(x).toBeGreaterThan((v[i] ?? 0) - 1e-6) })
    }
  })
})
