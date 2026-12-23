import { describe, expect, it } from 'vitest'
import { clampToWall, initialState, makePalette, reducer, type StudioState } from './state'
import { rgbWall } from './lib/wall'
import { cMax, inGamut, valueOf } from './engine'

const at = 1
const start = (): StudioState => initialState()

describe('reducer', () => {
  it('is deterministic: the same seed gives the same palette', () => {
    const a = reducer(start(), { type: 'shuffle', seed: 42, at })
    const b = reducer(start(), { type: 'shuffle', seed: 42, at })
    expect(a.palette.colors.map((c) => c.hex)).toEqual(b.palette.colors.map((c) => c.hex))
  })
  it('shuffle keeps locked colours and changes the rest', () => {
    let s = reducer(start(), { type: 'lock', index: 2, at })
    const kept = s.palette.colors[2]!.hex
    const others = s.palette.colors.map((c) => c.hex)
    s = reducer(s, { type: 'shuffle', seed: 999, at })
    expect(s.palette.colors[2]!.hex).toBe(kept)
    expect(s.palette.colors.filter((c, i) => i !== 2 && c.hex !== others[i]).length).toBeGreaterThan(2)
    expect(s.log[0]!.text).toContain('1 locked')
  })
  it('a whole drag is one undo step, however many moves it has', () => {
    let s = start()
    const before = s.palette.colors[1]!.hex
    s = reducer(s, { type: 'begin' })
    for (let i = 1; i <= 10; i++) s = reducer(s, { type: 'move', index: 1, lch: { ...s.palette.colors[1]!.lch, l: 0.5 + i * 0.01 } })
    s = reducer(s, { type: 'end', at, text: 'dragged' })
    expect(s.palette.colors[1]!.hex).not.toBe(before)
    s = reducer(s, { type: 'undo', at })
    expect(s.palette.colors[1]!.hex).toBe(before)
    s = reducer(s, { type: 'redo', at })
    expect(s.palette.colors[1]!.hex).not.toBe(before)
  })
  it('a new change clears redo', () => {
    let s = reducer(start(), { type: 'shuffle', seed: 7, at })
    s = reducer(s, { type: 'undo', at })
    expect(s.future).toHaveLength(1)
    s = reducer(s, { type: 'shuffle', seed: 8, at })
    expect(s.future).toHaveLength(0)
  })
  it('switching P3 to sRGB pulls wide colours in to the sRGB wall, and says how many', () => {
    let s = reducer(start(), { type: 'gamut', gamut: 'p3', at })
    s = reducer(s, { type: 'set-color', index: 0, lch: { l: 0.65, c: 0.29, h: 145 }, at, text: 'set' })
    expect(inGamut(s.palette.colors[0]!.lch, 'srgb', 1e-4)).toBe(false)
    s = reducer(s, { type: 'gamut', gamut: 'srgb', at })
    expect(inGamut(s.palette.colors[0]!.lch, 'srgb', 1e-4)).toBe(true)
    expect(s.log[0]!.text).toMatch(/1 colour pulled in/)
  })
  it('fewer colours keep the selection on a colour that exists', () => {
    let s = reducer(start(), { type: 'select', index: 4 })
    s = reducer(s, { type: 'recipe', patch: { n: 3 }, at })
    expect(s.selected).toBe(2)
  })
  it('a print fit moves every unlocked colour inside the smaller gamut', () => {
    const squeeze = (p: { l: number; c: number; h: number }) => ({ ...p, c: Math.min(p.c, 0.03) })
    const p = makePalette({ rule: 'sunflower', seed: 3, n: 6 }, 'srgb', undefined, squeeze)
    for (const c of p.colors) expect(c.lch.c).toBeLessThanOrEqual(0.03 + 1e-3)
  })
})

describe('clampToWall', () => {
  const wall = rgbWall('srgb')
  it('stops chroma at the wall and says so', () => {
    const r = clampToWall({ l: 0.6, c: 0.5, h: 30 }, wall)
    expect(r.atWall).toBe(true)
    expect(r.lch.c).toBeCloseTo(cMax(0.6, 30, 'srgb'), 9)
  })
  it('leaves colours inside alone, and wraps hue', () => {
    const r = clampToWall({ l: 0.6, c: 0.05, h: 390 }, wall)
    expect(r.atWall).toBe(false)
    expect(r.lch.h).toBeCloseTo(30, 9)
    expect(r.lch.c).toBe(0.05)
  })
  it('a shuffle or setting that changes nothing adds no undo step', () => {
    let s = initialState(makePalette({ rule: 'value-series', seed: 1, n: 5, hue: 250 }, 'srgb'))
    s = reducer(s, { type: 'shuffle', seed: 99, at: 1 })
    expect(s.past.length).toBe(0)
    expect(s.log[0]?.text).toMatch(/nothing to change/)
    s = reducer(s, { type: 'recipe', patch: { n: 6 }, at: 2 })
    expect(s.past.length).toBe(1)
  })
  it('a lock is its own undo step', () => {
    let s = initialState()
    s = reducer(s, { type: 'shuffle', seed: 7, at: 1 })
    const shuffled = s.palette.colors.map((c) => c.hex)
    s = reducer(s, { type: 'lock', index: 0, at: 2 })
    s = reducer(s, { type: 'undo', at: 3 })
    expect(s.palette.locked[0]).toBe(false)
    expect(s.palette.colors.map((c) => c.hex)).toEqual(shuffled)
  })
  it('a value-series label follows its colour when the colour moves', () => {
    let s = initialState(makePalette({ rule: 'value-series', seed: 1, n: 5 }, 'srgb'))
    const c = s.palette.colors[1]!
    s = reducer(s, { type: 'set-color', index: 1, lch: { ...c.lch, l: 0.5 }, at: 1, text: 'swap' })
    expect(s.palette.colors[1]?.role).toBe(`Value ${Math.round(valueOf({ ...c.lch, l: 0.5 }))}`)
  })
})

describe('undo history', () => {
  it('undo after a gamut change brings back the gamut with the colours', () => {
    let s = reducer(start(), { type: 'gamut', gamut: 'p3', at })
    s = reducer(s, { type: 'set-color', index: 0, lch: { l: 0.65, c: 0.29, h: 145 }, at, text: 'P3 green' })
    const wide = s.palette.colors[0]!.lch.c
    expect(inGamut(s.palette.colors[0]!.lch, 'srgb', 1e-4)).toBe(false)
    s = reducer(s, { type: 'gamut', gamut: 'srgb', at })
    s = reducer(s, { type: 'undo', at })
    expect(s.gamut).toBe('p3')
    expect(s.palette.colors[0]!.lch.c).toBe(wide)
    s = reducer(s, { type: 'undo', at })
    s = reducer(s, { type: 'undo', at })
    expect(s.gamut).toBe('srgb')
  })
  it('opening a file in the other gamut is one undo step', () => {
    const s0 = start()
    const other = makePalette({ rule: 'sunflower', seed: 5, n: 4 }, 'p3')
    let s = reducer(s0, { type: 'load', palette: other, gamut: 'p3', at, text: 'Opened' })
    expect(s.gamut).toBe('p3')
    expect(s.past).toHaveLength(1)
    s = reducer(s, { type: 'undo', at })
    expect(s.gamut).toBe('srgb')
    expect(s.palette.colors.map((c) => c.hex)).toEqual(s0.palette.colors.map((c) => c.hex))
  })
  it('one slider drag is one undo step; a pause makes a new one', () => {
    let s = reducer(start(), { type: 'shuffle', seed: 3, at: 0 })
    const shuffled = s.palette.colors.map((c) => c.hex)
    for (let i = 0; i < 40; i++) s = reducer(s, { type: 'recipe', patch: { hue: i * 9 }, at: 10_000 + i * 30, group: 'hue' })
    expect(s.past).toHaveLength(2)
    expect(s.log.filter((l) => l.text.startsWith('Changed')).length).toBe(1)
    s = reducer(s, { type: 'undo', at: 20_000 })
    expect(s.palette.colors.map((c) => c.hex)).toEqual(shuffled)
    s = reducer(s, { type: 'redo', at: 20_001 })
    s = reducer(s, { type: 'recipe', patch: { hue: 100 }, at: 30_000, group: 'hue' })
    expect(s.past).toHaveLength(3)
  })
  it('typing a name is one undo step, apart from the step before it', () => {
    let s = reducer(start(), { type: 'shuffle', seed: 3, at: 0 })
    const shuffled = s.palette.colors.map((c) => c.hex)
    for (const [k, name] of ['D', 'Du', 'Dus', 'Dusk'].entries()) s = reducer(s, { type: 'rename', name, at: 5000 + k * 200 })
    expect(s.palette.name).toBe('Dusk')
    s = reducer(s, { type: 'undo', at: 9000 })
    expect(s.palette.name).toBe('')
    expect(s.palette.colors.map((c) => c.hex)).toEqual(shuffled)
  })
  it('a click on a colour with no drag adds no undo step or log line', () => {
    let s = start()
    for (let k = 0; k < 3; k++) { s = reducer(s, { type: 'begin' }); s = reducer(s, { type: 'end', at, text: 'moved' }) }
    expect(s.past).toHaveLength(0)
    expect(s.log).toHaveLength(0)
  })
  it('Undo in the middle of a run of nudges takes them back, and the next nudge is its own step', () => {
    let s = start()
    const before = s.palette.colors[1]!.hex
    s = reducer(s, { type: 'begin' })
    s = reducer(s, { type: 'move', index: 1, lch: { ...s.palette.colors[1]!.lch, l: 0.3 } })
    s = reducer(s, { type: 'undo', at })
    expect(s.palette.colors[1]!.hex).toBe(before)
    expect(s.future).toHaveLength(1)
    s = reducer(s, { type: 'move', index: 1, lch: { ...s.palette.colors[1]!.lch, l: 0.7 } })
    s = reducer(s, { type: 'end', at, text: 'nudged' })
    expect(s.past).toHaveLength(1)
    s = reducer(s, { type: 'undo', at })
    expect(s.palette.colors[1]!.hex).toBe(before)
  })
})

describe('cancel', () => {
  it('a drag called off puts the colour back with no undo step', () => {
    let s = start()
    const before = s.palette.colors.map((c) => c.hex)
    s = reducer(s, { type: 'begin' })
    s = reducer(s, { type: 'move', index: 2, lch: { ...s.palette.colors[2]!.lch, l: 0.2 } })
    s = reducer(s, { type: 'cancel' })
    expect(s.palette.colors.map((c) => c.hex)).toEqual(before)
    expect(s.past).toHaveLength(0)
    s = reducer(s, { type: 'end', at, text: 'late end' })
    expect(s.log).toHaveLength(0)
  })
})

describe('fromScene: is the strip still the scene’s own colours?', () => {
  const sky = { source: 'sky', knobs: { el: 4 } }
  const sceneCols = [{ l: 0.8, c: 0.05, h: 240 }, { l: 0.6, c: 0.1, h: 60 }, { l: 0.3, c: 0.04, h: 250 }]
  const fromSky = (s: StudioState) => reducer(s, { type: 'set-palette', colors: sceneCols, shares: [0.5, 0.3, 0.2], at, text: 'Sun 4° up', scene: sky, keepLocked: true })
  it('a scene’s hand-over is the scene’s own', () => {
    expect(fromSky(start()).palette.fromScene).toBe(true)
  })
  it('a lock, or fitting to the press, keeps it the scene’s own', () => {
    let s = reducer(fromSky(start()), { type: 'lock', index: 1, at })
    expect(s.palette.fromScene).toBe(true)
    // The next scene's colours with a colour locked: still a scene's hand-over (the bug in 0.4 said "your palette stays").
    s = reducer(s, { type: 'set-palette', colors: sceneCols.map((c) => ({ ...c, h: c.h + 20 })), shares: [0.4, 0.4, 0.2], at, text: 'Leaf', scene: { source: 'leaf', knobs: { season: 0.5 } }, keepLocked: true })
    expect(s.palette.fromScene).toBe(true)
    s = reducer(s, { type: 'set-palette', colors: s.palette.colors.map((c) => ({ ...c.lch, c: c.lch.c * 0.9 })), shares: null, at, text: 'Fitted', keepLocked: true, close: true, edit: false })
    expect(s.palette.fromScene).toBe(true)
  })
  it('a kept variation, an edited colour, new shares or a rule makes it yours', () => {
    const base = fromSky(start())
    const kept = reducer(base, { type: 'set-palette', colors: sceneCols.map((c) => ({ ...c, c: c.c * 0.5 })), shares: null, at, text: 'Calmer', keepLocked: true, close: true })
    expect(kept.palette.fromScene).toBe(false)
    const edited = reducer(base, { type: 'set-color', index: 0, lch: { l: 0.5, c: 0.1, h: 30 }, at, text: 'picked' })
    expect(edited.palette.fromScene).toBe(false)
    const shared = reducer(base, { type: 'shares', shares: [0.2, 0.3, 0.5], ratio: null, at, text: 'shares' })
    expect(shared.palette.fromScene).toBe(false)
    const ruled = reducer(base, { type: 'set-palette', colors: sceneCols.map((c) => ({ ...c, h: c.h + 90 })), shares: null, at, text: 'Natural', close: true, scene: null })
    expect(ruled.palette.fromScene).toBe(false)
  })
  it('a new scene with the same colours is its own undo step only when asked (a gene changed)', () => {
    const s0 = fromSky(start())
    const n = s0.past.length
    const gene = { source: 'picture', knobs: { animal: 2, inv: 1, base: 2, dice: 0, gl: 5 } }
    const again = reducer(s0, { type: 'set-palette', colors: sceneCols, shares: [0.5, 0.3, 0.2], at: at + 5000, text: 'Leopard', scene: gene, keepLocked: true, close: true })
    expect(again.past.length).toBe(n)
    expect(again.palette.scene).toEqual(gene)
    const stepped = reducer(s0, { type: 'set-palette', colors: sceneCols, shares: [0.5, 0.3, 0.2], at: at + 5000, text: 'Leopard', scene: gene, keepLocked: true, close: true, step: true })
    expect(stepped.past.length).toBe(n + 1)
    expect(reducer(stepped, { type: 'undo', at: at + 6000 }).palette.scene).toEqual(sky)
    // The same scene again, even with step: no new undo step.
    const twice = reducer(stepped, { type: 'set-palette', colors: sceneCols, shares: [0.5, 0.3, 0.2], at: at + 9000, text: 'Leopard', scene: gene, keepLocked: true, close: true, step: true })
    expect(twice.past.length).toBe(n + 1)
  })
  it('undo brings back the scene’s own palette, flag and all', () => {
    let s = fromSky(start())
    s = reducer(s, { type: 'set-color', index: 0, lch: { l: 0.5, c: 0.1, h: 30 }, at, text: 'picked' })
    expect(s.palette.fromScene).toBe(false)
    s = reducer(s, { type: 'undo', at })
    expect(s.palette.fromScene).toBe(true)
  })
})
