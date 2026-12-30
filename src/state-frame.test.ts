// The reducer's 0.3 frame actions: scenes that hand over whole palettes, locks that survive them, one undo step
// per drag, and a clean start.
import { describe, expect, it } from 'vitest'
import { GROUP_MS, initialState, keepLocked, reducer, type StudioState } from './state'
import type { Oklch } from './engine'

const A: Oklch[] = [{ l: 0.92, c: 0.03, h: 90 }, { l: 0.7, c: 0.1, h: 60 }, { l: 0.5, c: 0.12, h: 30 }, { l: 0.3, c: 0.05, h: 260 }]
const B: Oklch[] = [{ l: 0.88, c: 0.05, h: 200 }, { l: 0.66, c: 0.09, h: 220 }, { l: 0.48, c: 0.1, h: 240 }, { l: 0.28, c: 0.06, h: 280 }]
const SH = [0.4, 0.3, 0.2, 0.1]
const scene = (az: number) => ({ source: 'sky', knobs: { el: 4, az } })
const set = (s: StudioState, colors: Oklch[], at: number, extra: Record<string, unknown> = {}) =>
  reducer(s, { type: 'set-palette', colors, shares: SH, at, text: 'Sky', ...extra })

describe('scenes', () => {
  it('a drag (quiet emissions, then a closing one) is one undo step, and undo restores the scene', () => {
    let s = set(initialState(), A, 1, { scene: scene(0), close: true })
    const before = s.palette.colors.map((c) => c.hex)
    const pastBefore = s.past.length
    for (let i = 1; i <= 8; i++) s = set(s, i % 2 ? B : A, 2 + i * 0.01, { group: 'scene-sky', scene: scene(i) })
    s = set(s, B, 2.2, { group: 'scene-sky', scene: scene(9), close: true })
    expect(s.past.length).toBe(pastBefore + 1)
    expect(s.group).toBeNull()
    expect(s.palette.scene).toEqual(scene(9))
    s = reducer(s, { type: 'undo', at: 3 })
    expect(s.palette.colors.map((c) => c.hex)).toEqual(before)
    expect(s.palette.scene).toEqual(scene(0))
  })
  it('a closed step does not swallow the next drag', () => {
    let s = set(initialState(), A, 1, { close: true })
    s = set(s, B, 2, { group: 'scene-sky', close: true })
    const n = s.past.length
    s = set(s, A, 2.1, { group: 'scene-sky' })
    expect(s.past.length).toBe(n + 1)
  })
  it('a drag that pauses longer than the grouping time is still one undo step', () => {
    let s = set(initialState(), A, 1000, { close: true })
    const n = s.past.length
    s = set(s, B, 2000, { group: 'scene-sky-3', scene: scene(1) })
    s = set(s, A, 2000 + GROUP_MS * 4, { group: 'scene-sky-3', scene: scene(2) })
    s = set(s, B, 2000 + GROUP_MS * 9, { group: 'scene-sky-3', scene: scene(3), close: true })
    expect(s.past.length).toBe(n + 1)
  })
  it('a late quiet echo of the same colours does not reopen a closed drag', () => {
    let s = set(initialState(), A, 1, { close: true })
    s = set(s, B, 2, { group: 'scene-sky-4', close: true })
    s = set(s, B, 2.05, { group: 'scene-sky-4' })
    expect(s.group).toBeNull()
    const n = s.past.length
    s = set(s, A, 2.1, { group: 'scene-sky-4' })
    expect(s.past.length).toBe(n + 1)
  })
  it('the same colours again update the scene without a new undo step', () => {
    let s = set(initialState(), A, 1, { scene: scene(1), close: true })
    const n = s.past.length
    s = set(s, A, 2, { scene: scene(2), close: true })
    expect(s.past.length).toBe(n)
    expect(s.palette.scene).toEqual(scene(2))
  })
  it('a palette from a rule clears the scene; leaving scene out keeps it', () => {
    let s = set(initialState(), A, 1, { scene: scene(1), close: true })
    s = set(s, B, 2, { close: true })
    expect(s.palette.scene).toEqual(scene(1))
    s = set(s, A, 3, { scene: null, close: true })
    expect(s.palette.scene).toBeNull()
  })
})

describe('locks survive a new scene', () => {
  it('a locked colour replaces the nearest new colour and stays locked', () => {
    let s = set(initialState(), A, 1, { close: true })
    s = reducer(s, { type: 'lock', index: 2, at: 2 })
    const kept = s.palette.colors[2]!
    s = set(s, B, 3, { keepLocked: true, close: true })
    const at = s.palette.colors.findIndex((c) => c.hex === kept.hex)
    expect(at).toBeGreaterThanOrEqual(0)
    expect(s.palette.locked[at]).toBe(true)
    expect(s.palette.locked.filter(Boolean)).toHaveLength(1)
    expect(s.palette.colors).toHaveLength(4)
    expect(s.palette.colors[at]!.name).toBe(kept.name)
  })
  it('keepLocked swaps the closest colour, not the first', () => {
    const s = reducer(set(initialState(), A, 1, { close: true }), { type: 'lock', index: 3, at: 2 })
    const out = keepLocked(B, SH, s.palette)
    expect(out.fixed.findIndex((f) => f !== null)).toBe(3)
    expect(out.list[3]).toEqual(s.palette.colors[3]!.lch)
    expect(out.shares).toEqual(SH)
  })
  it('without keepLocked, a new palette replaces everything', () => {
    let s = reducer(set(initialState(), A, 1, { close: true }), { type: 'lock', index: 0, at: 2 })
    s = set(s, B, 3, { close: true })
    expect(s.palette.locked.some(Boolean)).toBe(false)
  })
})

describe('clear-history', () => {
  it('a first visit starts with nothing to undo', () => {
    let s = set(initialState(), A, 1, { close: true })
    s = set(s, B, 2, { close: true })
    s = reducer(s, { type: 'clear-history' })
    expect(s.past).toHaveLength(0)
    expect(s.future).toHaveLength(0)
    expect(s.log).toHaveLength(0)
    expect(s.palette.colors).toHaveLength(4)
  })
})

describe('step-scene: the scene changes under the same colours', () => {
  const animal = (n: number) => ({ source: 'picture', knobs: { animal: n } })
  const step = (s: StudioState, from: number, to: number, at: number) => reducer(s, { type: 'step-scene', before: animal(from), scene: animal(to), text: 'Speckles on', at })
  it('is its own undo step: colours stay, the scene goes back', () => {
    let s = set(initialState(), A, 1, { close: true })
    const colours = s.palette.colors, n = s.past.length
    s = step(step(s, 1, 2, 2), 2, 3, 3)
    expect(s.past.length).toBe(n + 2)
    expect(s.palette.colors).toBe(colours)
    s = reducer(s, { type: 'undo', at: 4 })
    expect(s.palette.scene).toEqual(animal(2))
    s = reducer(s, { type: 'undo', at: 5 })
    expect(s.palette.scene).toEqual(animal(1))
    expect(s.palette.colors.map((c) => c.hex)).toEqual(colours.map((c) => c.hex))
    s = reducer(reducer(s, { type: 'redo', at: 6 }), { type: 'redo', at: 7 })
    expect(s.palette.scene).toEqual(animal(3))
  })
  it('does not make a scene’s own palette yours', () => {
    const s = set(initialState(), A, 1, { scene: animal(1), close: true })
    expect(s.palette.fromScene).toBe(true)
    expect(step(s, 1, 2, 2).palette.fromScene).toBe(true)
  })
})

describe('the number of colours a person chose', () => {
  const three = [{ l: 0.9, c: 0.03, h: 80 }, { l: 0.6, c: 0.1, h: 40 }, { l: 0.3, c: 0.05, h: 260 }], four = [...three, { l: 0.5, c: 0.1, h: 150 }]
  const eq = (n: number) => Array.from({ length: n }, () => 1 / n)
  const set = (s: StudioState, colors: typeof three, more: object = {}) => reducer(s, { type: 'set-palette', colors, shares: eq(colors.length), at: 1, text: 'x', close: true, ...more })
  it('belongs to the palette: later changes keep it, Undo takes it back, Redo brings it again', () => {
    const a = set(initialState(), three)
    expect(a.palette.counted).toBe(false)
    const b = set(a, four, { counted: true })
    expect(set(b, three).palette.counted).toBe(true)
    const undone = reducer(b, { type: 'undo', at: 2 })
    expect(undone.palette.counted).toBe(false)
    expect(reducer(undone, { type: 'redo', at: 3 }).palette.counted).toBe(true)
  })
  it('is kept even when the colours were already that many (typing "4 colours")', () => {
    const a = set(initialState(), four)
    const b = set(a, four, { counted: true })
    expect(b.palette.counted).toBe(true)
    expect(b.past).toHaveLength(a.past.length)
  })
  it('can be given back without touching the colours or the undo history', () => {
    const b = set(initialState(), four, { counted: true })
    const c = reducer(b, { type: 'free-count' })
    expect(c.palette).toEqual({ ...b.palette, counted: false })
    expect(c.past).toBe(b.past)
  })
  it('does not turn a scene’s own colours into an edit', () => {
    const b = set(initialState(), four, { counted: true, scene: { source: 'sky', knobs: { el: 3 } } })
    expect(b.palette.fromScene).toBe(true)
    expect(reducer(b, { type: 'free-count' }).palette.fromScene).toBe(true)
  })
})

describe('kept variations stay on, and Undo takes them off', () => {
  const sky = (s: StudioState, colors: Oklch[], at: number) => set(s, colors, at, { scene: scene(at), close: true, keepLocked: true })
  it('a second one can stay on too, because only a variation has changed the scene’s colours', () => {
    let s = sky(initialState(), A, 1)
    s = set(s, B, 2, { chips: ['cooler'], close: true })
    expect(s.palette.fromScene).toBe(false)
    expect(s.palette.varied).toBe(true)
    s = set(s, A, 3, { chips: ['cooler', 'deeper'], close: true })
    s = sky(s, B, 4)
    expect(s.palette.chips).toEqual(['cooler', 'deeper'])
    expect(s.palette.fromScene).toBe(true)
  })
  it('an edited colour or share, or a rule, ends that', () => {
    const s = set(sky(initialState(), A, 1), B, 2, { chips: ['cooler'], close: true })
    expect(reducer(s, { type: 'set-color', index: 0, lch: { l: 0.5, c: 0.1, h: 30 }, at: 3, text: 'picked' }).palette.varied).toBe(false)
    expect(reducer(s, { type: 'shares', shares: [0.1, 0.2, 0.3, 0.4], ratio: null, at: 3, text: 'shares' }).palette.varied).toBe(false)
    expect(set(s, A, 3, { scene: null }).palette.varied).toBe(false)
    expect(reducer(s, { type: 'lock', index: 0, at: 3 }).palette.varied).toBe(true)
  })
  it('Undo takes the chip off with the colours, and Redo puts both back', () => {
    const s = set(sky(initialState(), A, 1), B, 2, { chips: ['cooler'], close: true })
    const back = reducer(s, { type: 'undo', at: 3 })
    expect(back.palette.chips ?? []).toEqual([])
    expect(back.palette.fromScene).toBe(true)
    expect(reducer(back, { type: 'redo', at: 4 }).palette.chips).toEqual(['cooler'])
  })
  it('a palette from the shelf or a file does not bring back a chip that was turned off', () => {
    const s = set(sky(initialState(), A, 1), B, 2, { chips: ['cooler'], close: true }), kept = s.palette
    const off = reducer(s, { type: 'drop-chip', id: 'cooler' })
    expect(reducer(off, { type: 'load', palette: kept, at: 3, text: 'From the shelf' }).palette.chips).toEqual([])
    expect(reducer(s, { type: 'load', palette: initialState().palette, at: 3, text: 'A file' }).palette.chips).toEqual(['cooler'])
  })
  it('× turns one off without an undo step, and keeps the colours', () => {
    const s = set(sky(initialState(), A, 1), B, 2, { chips: ['cooler', 'deeper'], close: true })
    const off = reducer(s, { type: 'drop-chip', id: 'cooler' })
    expect(off.palette.chips).toEqual(['deeper'])
    expect(off.palette.colors).toBe(s.palette.colors)
    expect(off.past.length).toBe(s.past.length)
  })
})
