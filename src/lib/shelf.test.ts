import { describe, expect, it } from 'vitest'
import { makeSwatch, renamed, type Oklch } from '../engine'
import { makeByRule } from '../frame/rules'
import { initialState, reducer, sharesOf, type Palette } from '../state'
import { addKept, colourLabel, dropKept, findKept, freeLabel, isShelf, MAX_KEPT, mergeShelf, putBack, readShelf, renameKept, samePalette, SHELF_SCHEMA, writeShelf, type Kept } from './shelf'

const pal = (lchs: readonly Oklch[], more: Partial<Palette> = {}, gamut: 'srgb' | 'p3' = 'srgb'): Palette => {
  const colors = renamed(lchs.map((c) => makeSwatch(c, gamut)))
  return { colors, locked: colors.map(() => false), recipe: { rule: 'value-plan', seed: 5, n: colors.length }, name: '', shares: null, ratio: null, ...more }
}
const rulePal = (seed: number, more: Partial<Palette> = {}): Palette => { const m = makeByRule('festival', seed, 'srgb'); return pal(m.colors, { shares: m.shares, ...more }) }
const kept = (id: string, palette: Palette, more: Partial<Kept> = {}): Kept => ({ id, at: 1000, label: `P ${id}`, palette, gamut: 'srgb', rule: 'festival', ...more })
const back = (list: readonly Kept[]) => readShelf(writeShelf(list))

describe('a kept palette', () => {
  it('comes back the same: colours, room, locks, scene, number, name and rule', () => {
    const scene = { source: 'sky', knobs: { el: 6.25, az: 4, mie: 0.016 } }
    const a = kept('a', rulePal(1, { locked: [false, true, false, false, false], scene, fromScene: true, counted: true, name: 'Low Tide' }), { label: 'Low Tide', at: 1234 })
    const [b] = back([a]).list
    expect(b).toMatchObject({ id: 'a', at: 1234, label: 'Low Tide', rule: 'festival', gamut: 'srgb' })
    expect(b!.palette).toMatchObject({ name: 'Low Tide', locked: a.palette.locked, scene, fromScene: true, counted: true })
    expect(b!.palette.colors.map((c) => c.hex)).toEqual(a.palette.colors.map((c) => c.hex))
    sharesOf(b!.palette).forEach((v, i) => expect(v).toBeCloseTo(sharesOf(a.palette)[i]!, 3))
    expect(samePalette(a.palette, b!.palette)).toBe(true)
  })
  it('keeps Display P3 colours that sRGB cannot show', () => {
    const p = pal([{ l: 0.7, c: 0.32, h: 145 }, { l: 0.3, c: 0.05, h: 260 }], {}, 'p3')
    const [b] = back([kept('p', p, { gamut: 'p3' })]).list
    expect(b!.gamut).toBe('p3')
    expect(b!.palette.colors[0]!.lch.c).toBeCloseTo(p.colors[0]!.lch.c, 3)
    expect(samePalette(p, b!.palette)).toBe(true)
  })
  it('stays recognised after many saves', () => {
    for (let s = 0; s < 40; s++) { const p = rulePal(s); let k = [kept('x', p)]; for (let i = 0; i < 5; i++) k = back(k).list; expect(samePalette(p, k[0]!.palette), `seed ${s}`).toBe(true) }
  })
  it('comes back as a scene’s own palette if it was one, and as yours if it was not', () => {
    const scene = { source: 'leaf', knobs: { season: 0.68 } }
    for (const fromScene of [true, false]) {
      const [k] = back([kept('a', rulePal(4, { scene, fromScene }))]).list
      expect(reducer(initialState(rulePal(8, { scene, fromScene: true })), { type: 'load', palette: k!.palette, at: 1, text: 'x' }).palette.fromScene).toBe(fromScene)
    }
  })
  it('loads as one step that Undo takes back', () => {
    const k = kept('a', rulePal(3))
    const s0 = initialState(), s1 = reducer(s0, { type: 'load', palette: k.palette, gamut: k.gamut, at: 1, text: 'x' })
    expect(samePalette(s1.palette, k.palette)).toBe(true)
    expect(reducer(s1, { type: 'undo', at: 2 }).palette).toBe(s0.palette)
  })
})

describe('the same palette', () => {
  it('is told by its colours and their room, not by its name or locks', () => {
    const p = rulePal(1)
    expect(samePalette(p, { ...p, name: 'Other', locked: p.locked.map(() => true) } as Palette)).toBe(true)
    expect(samePalette(p, rulePal(2))).toBe(false)
    expect(samePalette(p, { ...p, colors: p.colors.slice(1), shares: null })).toBe(false)
    expect(samePalette(p, { ...p, shares: [0.2, 0.2, 0.2, 0.2, 0.2] })).toBe(false)
    expect(findKept([kept('a', rulePal(2)), kept('b', p)], p)?.id).toBe('b')
  })
  it('two shades of one hex in P3 are two palettes', () => {
    const a = pal([{ l: 0.7, c: 0.3, h: 145 }, { l: 0.3, c: 0.05, h: 260 }], {}, 'p3')
    const b = { ...a, colors: a.colors.map((c, i) => (i ? c : { ...c, lch: { ...c.lch, c: c.lch.c - 0.02 } })) }
    expect(samePalette(a, b)).toBe(false)
  })
})

describe('the shelf', () => {
  it('puts the newest first and gives each its own name', () => {
    let l: readonly Kept[] = []
    for (const s of [1, 2, 3]) l = addKept(l, kept(`k${s}`, rulePal(s), { label: 'Festival' })).list
    expect(l.map((k) => k.label)).toEqual(['Festival 3', 'Festival 2', 'Festival'])
    expect(freeLabel(l, 'festival')).toBe('festival 4')
    expect(freeLabel(l, '  ')).toBe('Untitled palette')
  })
  it('refuses one too many instead of dropping the oldest', () => {
    const full = Array.from({ length: MAX_KEPT }, (_, i) => kept(`k${i}`, rulePal(i)))
    const r = addKept(full, kept('new', rulePal(999)))
    expect(r.list).toBe(full)
    expect(r.error).toMatch(/60/)
  })
  it('puts a removed one back in its place, once', () => {
    const l = ['a', 'b', 'c'].map((id, i) => kept(id, rulePal(i)))
    const cut = dropKept(l, 'b')
    expect(cut.map((k) => k.id)).toEqual(['a', 'c'])
    expect(putBack(cut, l[1]!, 1)).toEqual(l)
    expect(putBack(l, l[1]!, 0)).toBe(l)
  })
  it('a new name is the palette’s name too, so exports carry it; an empty one changes nothing', () => {
    const l = [kept('a', rulePal(1))]
    expect(renameKept(l, 'a', '  Low Tide ')[0]).toMatchObject({ label: 'Low Tide', palette: { name: 'Low Tide' } })
    expect(renameKept(l, 'a', '   ')).toBe(l)
  })
  it('names a palette by its two strongest colours', () => {
    const p = pal([{ l: 0.95, c: 0.01, h: 90 }, { l: 0.65, c: 0.2, h: 30 }, { l: 0.6, c: 0.12, h: 200 }])
    expect(colourLabel(p)).toBe(`${p.colors[1]!.name} and ${p.colors[2]!.name.toLowerCase()}`)
  })
})

describe('reading a shelf', () => {
  it('leaves out a damaged palette and opens the others', () => {
    const j = JSON.parse(writeShelf([kept('a', rulePal(1)), kept('b', rulePal(2)), kept('c', rulePal(3))])) as { palettes: { palette: { colors: unknown } }[] }
    j.palettes[1]!.palette.colors = 'oops'
    const r = readShelf(JSON.stringify({ ...j, palettes: [...j.palettes, null, 7, {}] }))
    expect(r.list.map((k) => k.id)).toEqual(['a', 'c'])
    expect(r.bad).toBe(4)
  })
  it('takes nothing from other text', () => {
    for (const t of [null, '', 'hello', '{', '[]', '{"schema":"color-studio/palette"}', `{"schema":"${SHELF_SCHEMA}"}`]) expect(readShelf(t)).toEqual({ list: [], bad: 0 })
    expect(isShelf('{"schema":"color-studio/palette"}')).toBe(false)
    expect(isShelf(writeShelf([]))).toBe(true)
  })
  it('repairs what it can: no name, an unknown rule, a broken scene, the same id twice', () => {
    const j = JSON.parse(writeShelf([kept('a', rulePal(1)), kept('a', rulePal(2))])) as { palettes: Record<string, unknown>[] }
    Object.assign(j.palettes[0]!, { label: '', rule: 'from-the-future', scene: { source: 'sky', knobs: { el: 'high' } }, fromScene: true })
    const { list } = readShelf(JSON.stringify(j))
    expect(list[0]).toMatchObject({ rule: 'natural', palette: { scene: null, fromScene: false } })
    expect(list[0]!.label).toMatch(/ and /)
    expect(new Set(list.map((k) => k.id)).size).toBe(2)
  })
})

describe('a shelf from a file', () => {
  it('joins the one here: new ones added in order, same ones skipped, nothing replaced', () => {
    const here = [kept('a', rulePal(1), { label: 'Festival' })]
    const file = [kept('x', rulePal(2), { label: 'Festival' }), kept('y', rulePal(1)), kept('a', rulePal(3))]
    const m = mergeShelf(here, back(file).list)
    expect(m).toMatchObject({ added: 2, same: 1, full: 0 })
    expect(m.list).toHaveLength(3)
    expect(m.list[2]).toBe(here[0])
    expect(m.list[0]!.label).toBe('Festival 2')
    expect(new Set(m.list.map((k) => k.id)).size).toBe(3)
    expect(mergeShelf(m.list, back(file).list).added).toBe(0)
  })
  it('stops at a full shelf and says how many did not fit', () => {
    const here = Array.from({ length: MAX_KEPT - 1 }, (_, i) => kept(`k${i}`, rulePal(i)))
    expect(mergeShelf(here, [kept('x', rulePal(900)), kept('y', rulePal(901))])).toMatchObject({ added: 1, full: 1 })
  })
})
