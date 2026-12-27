import { describe, expect, it } from 'vitest'
import { NO_CURVES, parsePalette, parseShare, shareHash, toDoc, valueOf, type Curves } from '../engine'
import { initialState, reducer, sharesOf, type StudioState } from '../state'
import { curvesFromHash, curvesFromText, curvesOut, giveCurves, withCurves } from './curves-doc'
import { paletteFromDoc } from './palette-doc'
import { readShelf, writeShelf } from './shelf'

const even: Curves = { ...NO_CURVES, value: { ...NO_CURVES.value, law: 'even' } }
const same: Curves = { ...NO_CURVES, value: { ...NO_CURVES.value, law: 'same', from: 55, to: 55 } }
const hexes = (s: StudioState) => s.palette.colors.map((c) => c.hex)
let t = 0
const curves = (s: StudioState, set: Curves, group?: string) => reducer(s, { type: 'curves', set, at: (t += 5000), text: 'curve', ...(group ? { group } : {}) })
const start = initialState()

describe('curves on the palette', () => {
  it('Same value, then Even, then off: the order and the colours come back (Level used to lose them)', () => {
    const a = curves(start, same), b = curves(a, even), c = curves(b, NO_CURVES)
    const v = a.palette.colors.map((x) => valueOf(x.lch)); expect(Math.max(...v) - Math.min(...v)).toBeLessThan(1)
    const rank = (s: StudioState) => s.palette.colors.map((x, i) => [valueOf(x.lch), i] as const).sort((p, q) => q[0] - p[0]).map((x) => x[1])
    expect(rank(b)).toEqual(rank(start))
    expect(c.palette.colors).toEqual(start.palette.colors); expect(c.palette.curves).toBeNull(); expect(sharesOf(c.palette)).toEqual(sharesOf(start.palette))
  })
  it('is one undo step each, a slider run is one step, and Undo and Redo bring the curve along', () => {
    let s = curves(start, even)
    for (const amt of [0.9, 0.8, 0.7]) s = reducer(s, { type: 'curves', set: { ...even, value: { ...even.value, amt } }, at: (t += 100), text: 'x', group: 'amt' })
    expect(s.past.length).toBe(2)
    const u = reducer(s, { type: 'undo', at: t }); expect(u.palette.curves?.set).toEqual(even); expect(hexes(u)).toEqual(hexes(curves(start, even)))
    expect(reducer(u, { type: 'redo', at: t }).palette.curves?.set.value.amt).toBe(0.7)
  })
  it('a change by hand is a new start; a lock is not, and holds the colour as it is', () => {
    const s = curves(start, even), c0 = s.palette.colors[0]!
    expect(reducer(s, { type: 'set-color', index: 1, lch: { l: 0.5, c: 0.05, h: 20 }, at: t, text: 'x' }).palette.curves).toBeNull()
    expect(reducer(s, { type: 'shares', shares: [5, 1, 1, 1, 1], ratio: null, at: t, text: 'x' }).palette.curves).toBeNull()
    const k = reducer(s, { type: 'lock', index: 0, at: t }); expect(k.palette.curves).toBeTruthy()
    for (const set of [same, NO_CURVES]) expect(curves(k, set).palette.colors[0]!.hex).toBe(c0.hex)
  })
})
describe('curves travel with the palette', () => {
  const set: Curves = { ...even, hue: { ...NO_CURVES.hue, law: 'scheme', scheme: 'triad', wheel: 'painter' }, share: { ...NO_CURVES.share, law: 'exp', k: 1.618 } }
  const s = curves(start, set), p = s.palette, doc = () => toDoc(p.colors, { name: 'x', recipe: p.recipe, locked: p.locked, shares: sharesOf(p) })
  const back = (q: typeof p) => { const z = curves({ ...start, palette: q }, NO_CURVES); return z.palette.colors.map((c) => c.hex) }
  it('in a link, a file and the shelf, down to the starting colours', () => {
    const hash = withCurves(shareHash(doc()), p), text = JSON.stringify({ ...doc(), curves: curvesOut(p) })
    const l = giveCurves(paletteFromDoc(parseShare(hash)!, 1), curvesFromHash(hash), 'srgb')
    const parsed = parsePalette(text); if (!parsed.ok) throw new Error(parsed.error)
    const f = giveCurves(paletteFromDoc(parsed.doc, 1), curvesFromText(text), 'srgb')
    const k = readShelf(writeShelf([{ id: 'a', at: 1, gamut: 'srgb', palette: p, label: 'x', rule: 'natural' }])).list[0]!.palette
    for (const q of [l, f, k]) { expect(q.curves?.set.hue.scheme).toBe('triad'); expect(q.colors.map((c) => c.hex)).toEqual(p.colors.map((c) => c.hex)); expect(back(q)).toEqual(hexes(start)) }
    expect(hash.length).toBeLessThan(1900)
  })
  it('keeps curves made inside a press’s wall, which a screen would not make', () => {
    const w = reducer(start, { type: 'curves', set, at: (t += 5000), text: 'x', wall: () => 0.04 }).palette
    expect(w.colors.map((c) => c.hex)).not.toEqual(p.colors.map((c) => c.hex))
    const q = giveCurves({ ...w, curves: null }, curvesOut(w), 'srgb')
    expect(q.curves?.set.hue.scheme).toBe('triad'); expect(back(q)).toEqual(hexes(start))
  })
  it('old files open as before; a file whose colours were edited, or damaged curves, keep the colours only', () => {
    expect(curvesOut(start.palette)).toBeUndefined(); expect(withCurves('p=1', start.palette)).toBe('p=1')
    expect(curvesFromText('not json')).toBeNull(); expect(curvesFromHash('p=aabbcc-112233')).toBeNull(); expect(curvesFromHash('cv=%7Bbad')).toBeNull()
    const edited = { ...p, colors: p.colors.map((c, i) => (i ? c : { ...c, hex: '#00ff00' as const })) }
    expect(giveCurves({ ...edited, curves: null }, curvesOut(p), 'srgb').curves).toBeNull()
    for (const bad of [{ base: [], set: {} }, { ...curvesOut(p), base: 'x' }, { ...curvesOut(p), shares: [NaN] }, { ...curvesOut(p), set: { value: { law: 'x' } } }]) expect(giveCurves({ ...p, curves: null }, bad, 'srgb').curves).toBeNull()
  })
})
