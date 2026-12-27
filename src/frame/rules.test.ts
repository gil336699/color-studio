// Jobs and colour ideas do what their lines say.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { deltaEOK, makeSwatch, oklchToOklab, parseHex, printModel, rgbToOklch, scorePalette, simulate, fitted, rgbToOklab, valueOf, type Oklch, type Swatch } from '../engine'
import { initialState, reducer } from '../state'
import { toCount } from './count'
import type { Pal } from './types'
import { makeByRule, RULE_GROUPS, RULES, type RuleId } from './rules'

const SEEDS = Array.from({ length: 25 }, (_, i) => i * 7 + 1)
const turn = (a: number, b: number) => Math.abs((((a - b) % 360) + 540) % 360 - 180)
const values = (cs: readonly Oklch[]) => cs.map(valueOf)
const pink = makeSwatch(rgbToOklch(parseHex('#FF4D6D')!))
const make = (id: RuleId, seed: number, hue?: number) => makeByRule(id, seed, 'srgb', hue === undefined ? {} : { hue })

describe('colour ideas', () => {
  it('schemes hold only the hues they name', () => {
    const angles: Partial<Record<RuleId, readonly number[]>> = { complementary: [0, 180], split: [0, 150, 210], triad: [0, 120, 240], square: [0, 90, 180, 270], analogous: [0, 30, -30, 60, -60] }
    for (const [id, offs] of Object.entries(angles) as [RuleId, number[]][]) for (const s of SEEDS) {
      const cs = make(id, s, 40).colors
      for (const c of cs) expect(Math.min(...offs.map((o) => turn(c.h, 40 + o))), `${id} ${s}`).toBeLessThan(9)
      // Two hues at least: a scheme of one hue would not show the idea.
      expect(Math.max(...cs.map((c) => turn(c.h, cs[0]!.h))), `${id} ${s}`).toBeGreaterThan(25)
    }
  })
  it('Hue changes only the hue and Chroma only the chroma, so both turn into one grey', () => {
    for (const s of SEEDS) {
      const h = make('hue', s).colors, c = make('chroma', s).colors
      for (const v of [values(h), values(c)]) expect(Math.max(...v) - Math.min(...v)).toBeLessThan(0.1)
      expect(Math.max(...h.map((x) => x.c)) - Math.min(...h.map((x) => x.c))).toBeLessThan(0.002)
      expect(Math.max(...c.map((x) => turn(x.h, c[c.length - 1]!.h)))).toBeLessThan(0.01)
      expect(c[0]!.c).toBeLessThan(0.001)
      expect(c[c.length - 1]!.c).toBeGreaterThan(0.12)
    }
  })
  it('primaries come as paint, then light, then ink, and each line names its own set', () => {
    const hexes = (seed: number) => make('primary', seed).colors.map((c) => makeSwatch(c).hex)
    expect(make('primary', 0).text).toMatch(/red, yellow and blue/)
    expect(make('primary', 1).text).toMatch(/red, green and blue/)
    expect(make('primary', 2).text).toMatch(/cyan, magenta and yellow/)
    // Light's secondaries are ink's primaries: the hues agree.
    make('secondary', 1).colors.forEach((c, i) => expect(turn(c.h, make('primary', 2).colors[i]!.h), `${i}`).toBeLessThan(30))
    expect(new Set([hexes(0), hexes(1), hexes(2)].map(String)).size).toBe(3)
  })
  it('gives new palettes on the same hue, so New keeps working with a locked colour', () => {
    // The primaries are three fixed sets, and Mood flow is set by its path, not by the seed.
    for (const id of RULES.map((x) => x.id).filter((x) => x !== 'primary' && x !== 'secondary' && x !== 'mood')) {
      const seen = new Set(SEEDS.map((s) => makeByRule(id, s, 'srgb', { locked: [pink] }).colors.map((c) => makeSwatch(c).hex).join()))
      expect(seen.size, id).toBeGreaterThan(20)
    }
  })
})

describe('a locked colour leads', () => {
  it('schemes are built on its hue, even when a word names another', () => {
    for (const s of SEEDS) for (const c of makeByRule('complementary', s, 'srgb', { locked: [pink], hue: 140 }).colors) expect(Math.min(turn(c.h, pink.lch.h), turn(c.h, pink.lch.h + 180))).toBeLessThan(9)
  })
  it('is the main colour of an accent set', () => {
    for (const s of SEEDS) expect(makeByRule('accent', s, 'srgb', { locked: [pink] }).colors[2]).toEqual(pink.lch)
  })
  it('comes first in a chart or a diagram, and the rest pass the red–green check with it', () => {
    // As the app does it: made by the rule, then handed to the reducer, which keeps the locked colours.
    for (const hex of ['#C8553D', '#E4572E', '#2E8B57', '#808080']) for (const id of ['diagram', 'data'] as const) for (const count of [null, 4, 9]) for (const s of SEEDS) {
      const mine = makeSwatch(rgbToOklch(parseHex(hex)!))
      const s0 = { ...initialState(), palette: { ...initialState().palette, colors: [pink, mine], locked: [false, true] } }
      const m = makeByRule(id, s, 'srgb', { locked: [mine], count, now: 6 })
      const p = reducer(s0, { type: 'set-palette', colors: m.colors, shares: m.shares, at: 1, text: id, keepLocked: true, close: true }).palette
      expect(p.colors.length).toBe(count ?? 6)
      expect(p.locked).toEqual(p.colors.map((_, i) => i === 0))
      expect(p.colors[0]!.hex).toBe(mine.hex)
      expect(scorePalette(p.colors).find((r) => r.id === 'red-green')!.verdict, `${hex} ${id} ${count} seed ${s}: ${p.colors.map((c) => c.hex).join(' ')}`).not.toBe('weak')
      expect(m.clash).toBeUndefined()
    }
  })
  it('two locked colours that look alike to colour-blind eyes are named, and nothing else is', () => {
    const [brick, fern, blue] = ['#C8553D', '#41952C', '#336699'].map((h, i) => makeSwatch(rgbToOklch(parseHex(h)!), 'srgb', ['Brick', 'Fern', 'Blue'][i])) as [Swatch, Swatch, Swatch]
    for (const id of ['diagram', 'data'] as const) {
      expect(makeByRule(id, 5, 'srgb', { locked: [blue, brick, fern] }).clash).toMatch(/^Brick and Fern are locked, and red–green colour-blind eyes may not tell them apart\./)
      expect(makeByRule(id, 5, 'srgb', { locked: [blue, brick] }).clash).toBeUndefined()
    }
    // Only the rules that promise it say so.
    expect(makeByRule('triad', 5, 'srgb', { locked: [brick, fern] }).clash).toBeUndefined()
  })
  it('more locked colours than the job starts with all stay', () => {
    const many = makeByRule('data', 2, 'srgb', { count: 8 }).colors.map((c) => makeSwatch(c))
    expect(makeByRule('diagram', 5, 'srgb', { locked: many }).colors).toEqual(many.map((c) => c.lch))
  })
  it('a grey has no hue to lead with', () => {
    const grey = makeSwatch({ l: 0.5, c: 0, h: NaN })
    expect(makeByRule('triad', 3, 'srgb', { locked: [grey] })).toEqual(makeByRule('triad', 3, 'srgb'))
  })
})

describe('chart and diagram colours for print', () => {
  const press = printModel(readFileSync(new URL('../../public/print-data/FOGRA51.txt', import.meta.url), 'latin1'), { name: 'FOGRA51', tacPercent: 300, maxKPercent: 96 })
  const redGreen = (cs: readonly Swatch[]) => scorePalette(cs).find((r) => r.id === 'red-green')!
  /** What the app does in print: hand the palette to the reducer, which fits every colour to the press. */
  const handOver = (m: Pal, locked: readonly Swatch[]) => reducer({ ...initialState(), palette: { ...initialState().palette, colors: [pink, ...locked], locked: [false, ...locked.map(() => true)] } }, { type: 'set-palette', colors: m.colors, shares: m.shares, at: 1, text: '', keepLocked: true, close: true, fit: (p) => press.fit(p) }).palette.colors
  it('pass the red–green check after the press has had its say, with and without a locked colour', () => {
    const brick = makeSwatch(rgbToOklch(parseHex('#C8553D')!))
    for (const locked of [[], [brick]]) for (const count of [null, 8, 12]) for (const s of SEEDS.slice(0, 6)) {
      expect(redGreen(handOver(makeByRule('diagram', s, 'srgb', { locked, count, wall: press.cMax }), locked)).verdict, `${locked.length} locked, ${count}, seed ${s}`).not.toBe('weak')
    }
  })
  it('one colour more does too, each time, up to twelve', () => {
    let p: Pal = makeByRule('diagram', 3, 'srgb', { wall: press.cMax })
    while (p.colors.length < 12) {
      const cs = handOver(toCount(p, p.colors.length + 1, 'srgb', [], 'apart', press.cMax), [])
      expect(redGreen(cs).verdict, `${cs.length} colours`).not.toBe('weak')
      p = { colors: cs.map((c) => c.lch), shares: cs.map(() => 1 / cs.length) }
    }
  })
})

describe('jobs', () => {
  it('Festival has a dark, a light and loud hues between', () => {
    for (const s of SEEDS) {
      const m = make('festival', s), v = values(m.colors)
      expect(Math.min(...v)).toBeLessThan(20)
      expect(Math.max(...v)).toBeGreaterThan(92)
      const loud = m.colors.filter((c) => c.c > 0.12)
      expect(loud.length).toBeGreaterThanOrEqual(3)
      // Spread out: no two loud hues closer than 40°.
      m.colors.slice(1, 4).forEach((a, i, all) => all.slice(i + 1).forEach((b) => expect(turn(a.h, b.h), `seed ${s}`).toBeGreaterThan(40)))
    }
  })
  it('For children has no dark colour', () => { for (const s of SEEDS) expect(Math.min(...values(make('kids', s).colors))).toBeGreaterThan(55) })
  it('Heat map only gets darker', () => { for (const s of SEEDS) values(make('heatmap', s).colors).reduce((a, b) => { expect(b).toBeLessThan(a); return b }) })
  it('Two-way scale is lightest in the middle', () => { for (const s of SEEDS) { const v = values(make('twoway', s).colors); expect(v.indexOf(Math.max(...v))).toBe(3) } })
  it('Diagram colours stay apart for red–green colour-blind eyes', () => {
    for (const s of SEEDS) {
      const labs = make('diagram', s).colors.map((c) => { const { rgb } = fitted(c, 'srgb'); return [rgb, simulate(rgb, 'deutan'), simulate(rgb, 'protan')].map((x) => rgbToOklab(x)) })
      labs.forEach((a, i) => labs.slice(i + 1).forEach((b) => a.forEach((lab, k) => expect(deltaEOK(lab, b[k]!)).toBeGreaterThan(0.08))))
    }
  })
  it('Wedding stays light and quiet: most of the room is light', () => {
    for (const s of SEEDS) { const m = make('wedding', s); expect(m.colors.reduce((a, c, i) => a + valueOf(c) * m.shares[i]!, 0)).toBeGreaterThan(65); expect(Math.max(...m.colors.map((c) => c.c))).toBeLessThan(0.13) }
  })
})

describe('the picker', () => {
  it('names every rule once, in three groups', () => {
    expect(new Set(RULES.map((r) => r.id)).size).toBe(RULES.length)
    expect(new Set(RULES.map((r) => r.name)).size).toBe(RULES.length)
    for (const g of RULE_GROUPS) expect(RULES.some((r) => r.group === g.id)).toBe(true)
    for (const r of RULES) expect(makeByRule(r.id, 0, 'srgb').text.length, r.id).toBeGreaterThan(20)
  })
  it('Harmony goes through the wheel schemes its tip names', () => {
    const said = new Set(SEEDS.map((s) => make('harmony', s).text.split(' ')[0]))
    expect(said.size).toBe(5)
  })
  it('oklab distance is what the tests above think it is', () => { expect(deltaEOK(oklchToOklab({ l: 1, c: 0, h: 0 }), oklchToOklab({ l: 0, c: 0, h: 0 }))).toBeCloseTo(1, 3) })
})
