import { describe, expect, it } from 'vitest'
import { initialState, MAX_COLORS, reducer, sharesOf, viewFrom, type StudioState } from './state'

const T = 1_000_000
const run = (s: StudioState, ...actions: Parameters<typeof reducer>[1][]) => actions.reduce(reducer, s)
const sum = (a: readonly number[]) => a.reduce((x, y) => x + y, 0)

describe('views', () => {
  it('opens 0.1’s 3D, Top and Side views, and anything unknown, in Explore', () => {
    expect(viewFrom('3d')).toBe('explore')
    expect(viewFrom('top')).toBe('explore')
    expect(viewFrom('side')).toBe('explore')
    expect(viewFrom('nonsense')).toBe('explore')
    expect(viewFrom('garden')).toBe('garden')
    expect(viewFrom('bench')).toBe('bench')
    expect(initialState().view).toBe('explore')
  })
})

describe('composition shares', () => {
  it('start equal, one per colour', () => {
    const s = initialState()
    expect(sharesOf(s.palette)).toEqual(s.palette.colors.map(() => 1 / s.palette.colors.length))
  })

  it('a preset sets the shares and is kept through a shuffle', () => {
    let s = initialState()
    s = run(s, { type: 'shares', shares: [6, 1, 1, 1, 1], ratio: '603010', at: T, text: '60 30 10' })
    expect(s.palette.ratio).toBe('603010')
    expect(sum(sharesOf(s.palette))).toBeCloseTo(1, 9)
    s = run(s, { type: 'shuffle', seed: 99, at: T + 5000 })
    // The preset is applied again to the new colours: one share is 0.6, and the ratio is still the preset.
    expect(s.palette.ratio).toBe('603010')
    expect(Math.max(...sharesOf(s.palette))).toBeCloseTo(0.6, 6)
  })

  it('one border drag is one undo step, and Undo brings the old shares back', () => {
    let s = initialState()
    const before = sharesOf(s.palette)
    s = run(s,
      { type: 'shares', shares: [0.3, 0.1, 0.2, 0.2, 0.2], ratio: null, at: T, text: 'a', group: 'border-0' },
      { type: 'shares', shares: [0.35, 0.05, 0.2, 0.2, 0.2], ratio: null, at: T + 100, text: 'b', group: 'border-0' },
      { type: 'shares', shares: [0.4, 0.04, 0.2, 0.2, 0.16], ratio: null, at: T + 200, text: 'c', group: 'border-0' })
    expect(s.past.length).toBe(1)
    expect(sharesOf(s.palette)[0]).toBeCloseTo(0.4, 6)
    s = run(s, { type: 'undo', at: T + 300 })
    expect(sharesOf(s.palette)).toEqual(before)
  })

  it('shares of the wrong length are dropped back to equal', () => {
    const s = run(initialState(), { type: 'shares', shares: [1, 2], ratio: null, at: T, text: 'bad' })
    expect(s.palette.shares).toBeNull()
  })
})

describe('keep, set and remove', () => {
  it('keep adds the colour locked, the recipe count follows, and custom shares make room', () => {
    let s = run(initialState(), { type: 'shares', shares: [0.4, 0.15, 0.15, 0.15, 0.15], ratio: null, at: T, text: 'x' })
    s = run(s, { type: 'keep', lch: { l: 0.6, c: 0.1, h: 30 }, at: T + 5000, text: 'Kept' })
    expect(s.palette.colors.length).toBe(6)
    expect(s.palette.locked[5]).toBe(true)
    expect(s.palette.recipe.n).toBe(6)
    expect(s.selected).toBe(5)
    const sh = sharesOf(s.palette)
    expect(sh[5]).toBeCloseTo(1 / 6, 6)
    expect(sh[0]).toBeCloseTo(0.4 * 5 / 6, 6)
    // A shuffle keeps the kept colour, because it is locked.
    const kept = s.palette.colors[5]?.hex
    s = run(s, { type: 'shuffle', seed: 7, at: T + 9000 })
    expect(s.palette.colors.length).toBe(6)
    expect(s.palette.colors[5]?.hex).toBe(kept)
  })

  it('keep stops at the most a palette holds', () => {
    let s = initialState()
    for (let i = 0; i < 20; i++) s = run(s, { type: 'keep', lch: { l: 0.3 + i * 0.03, c: 0.05, h: i * 17 }, at: T + i * 5000, text: 'Kept' })
    expect(s.palette.colors.length).toBe(MAX_COLORS)
  })

  it('a palette longer than the dock holds keeps matching shares, rescaled', () => {
    const many = Array.from({ length: 20 }, (_, i) => ({ l: 0.3 + i * 0.02, c: 0.08, h: i * 18 }))
    const shares = many.map((_, i) => i + 1)
    const s = run(initialState(), { type: 'set-palette', colors: many, shares, at: T, text: 'Garden split' })
    expect(s.palette.colors.length).toBe(MAX_COLORS)
    const got = sharesOf(s.palette)
    expect(got.length).toBe(MAX_COLORS)
    expect(sum(got)).toBeCloseTo(1, 9)
    expect(got[11]! / got[0]!).toBeCloseTo(12, 9)
  })

  it('a mode can hand over a whole palette with its shares, and a drag of it is one undo step', () => {
    let s = initialState()
    const three = [{ l: 0.9, c: 0.03, h: 90 }, { l: 0.6, c: 0.12, h: 40 }, { l: 0.3, c: 0.06, h: 250 }]
    s = run(s,
      { type: 'set-palette', colors: three, shares: [0.5, 0.3, 0.2], at: T, text: 'Wheel', group: 'wheel' },
      { type: 'set-palette', colors: three.map((c) => ({ ...c, h: c.h + 10 })), shares: [0.5, 0.3, 0.2], at: T + 100, text: 'Wheel', group: 'wheel' })
    expect(s.palette.colors.length).toBe(3)
    expect(s.palette.locked).toEqual([false, false, false])
    expect(s.palette.recipe.n).toBe(3)
    expect(sharesOf(s.palette)).toEqual([0.5, 0.3, 0.2].map((x) => expect.closeTo(x, 9) as number))
    expect(s.past.length).toBe(1)
  })

  it('remove takes a colour out and renormalises the shares, but never below two colours', () => {
    let s = run(initialState(), { type: 'shares', shares: [0.4, 0.3, 0.1, 0.1, 0.1], ratio: null, at: T, text: 'x' })
    s = run(s, { type: 'remove', index: 1, at: T + 5000 })
    expect(s.palette.colors.length).toBe(4)
    expect(sharesOf(s.palette)[0]).toBeCloseTo(0.4 / 0.7, 6)
    // What is stored (and saved, and shared) adds up to 1 too, not only what is read back.
    expect(sum(s.palette.shares ?? [])).toBeCloseTo(1, 9)
    expect(s.palette.recipe.n).toBe(4)
    s = run(s, { type: 'remove', index: 0, at: T + 6000 }, { type: 'remove', index: 0, at: T + 7000 }, { type: 'remove', index: 0, at: T + 8000 })
    expect(s.palette.colors.length).toBe(2)
  })
})

describe('the recipe never claims colours it did not make', () => {
  it('counts hand changes, and a shuffle or recipe change starts again from the rule', () => {
    let s = initialState()
    expect(s.palette.changes ?? 0).toBe(0)
    s = run(s, { type: 'set-color', index: 0, lch: { l: 0.5, c: 0.1, h: 200 }, at: T, text: 'set' })
    expect(s.palette.changes).toBe(1)
    s = run(s, { type: 'keep', lch: { l: 0.6, c: 0.1, h: 40 }, at: T + 10_000, text: 'kept' })
    expect(s.palette.changes).toBe(2)
    s = run(s, { type: 'set-palette', colors: [{ l: 0.3, c: 0.05, h: 10 }, { l: 0.8, c: 0.05, h: 90 }], shares: null, at: T + 20_000, text: 'garden' })
    expect(s.palette.changes).toBe(3)
    s = run(s, { type: 'shuffle', seed: 77, at: T + 30_000 })
    expect(s.palette.changes ?? 0).toBe(0)
    s = run(s, { type: 'set-color', index: 0, lch: { l: 0.5, c: 0.1, h: 200 }, at: T + 40_000, text: 'set' })
    s = run(s, { type: 'recipe', patch: { n: 4 }, at: T + 50_000 })
    expect(s.palette.changes ?? 0).toBe(0)
  })
  it('a moved chord voice keeps its part but takes the note name of its new hue', () => {
    let s = run(initialState(), { type: 'recipe', patch: { rule: 'chord', chord: 'major', circle: 'fifths', n: 3, inversion: 0 }, at: T })
    const root = s.palette.colors.find((c) => c.role?.startsWith('Root'))
    expect(root?.role).toMatch(/^Root · [A-G][♯♭]?$/)
    const i = s.palette.colors.indexOf(root!)
    // C sits at hue 29; one 30° step round the circle of fifths is G, four steps is E (C, G, D, A, E).
    s = run(s, { type: 'set-color', index: i, lch: { ...root!.lch, h: 29 }, at: T + 10_000, text: 'moved' })
    expect(s.palette.colors[i]?.role).toBe('Root · C')
    s = run(s, { type: 'set-color', index: i, lch: { ...root!.lch, h: 59 }, at: T + 20_000, text: 'moved' })
    expect(s.palette.colors[i]?.role).toBe('Root · G')
    s = run(s, { type: 'set-color', index: i, lch: { ...root!.lch, h: 149 }, at: T + 30_000, text: 'moved' })
    expect(s.palette.colors[i]?.role).toBe('Root · E')
  })
})

describe('developer review fixes', () => {
  it('a no-change edit then a real one in the same control: Undo takes back only the real one', () => {
    let s = run(initialState(), { type: 'recipe', patch: { rule: 'mood' }, at: T, text: 'Rule: Mood flow' })
    const mood = s.palette.colors.map((c) => c.hex)
    const path = s.palette.recipe.path
    s = run(s,
      { type: 'recipe', patch: { path: path ?? [[-1.5, -1.9, -0.7], [0, 0, 0.8], [1.2, 1.4, 1]] }, at: T + 5000, group: 'path', text: 'same' },
      { type: 'recipe', patch: { path: [[-1.5, -1.9, -0.7], [0, 0, 0.8], [0.4, 1.4, 1]] }, at: T + 5100, group: 'path', text: 'moved' },
      { type: 'undo', at: T + 9000 })
    expect(s.palette.recipe.rule).toBe('mood')
    expect(s.palette.colors.map((c) => c.hex)).toEqual(mood)
  })
  it('a mode that hands over the same number of colours without shares keeps the user’s shares', () => {
    let s = run(initialState(), { type: 'shares', shares: [0.5, 0.2, 0.1, 0.1, 0.1], ratio: null, at: T, text: 'shares' })
    const five = s.palette.colors.map((c) => ({ ...c.lch, l: 0.6 }))
    s = run(s, { type: 'set-palette', colors: five, shares: null, at: T + 5000, text: 'Level' })
    expect(sharesOf(s.palette)).toEqual([0.5, 0.2, 0.1, 0.1, 0.1].map((x) => expect.closeTo(x, 9) as number))
  })
  it('handing over the same palette again adds no undo step and no change', () => {
    const two = [{ l: 0.3, c: 0.05, h: 10 }, { l: 0.8, c: 0.05, h: 90 }]
    let s = run(initialState(), { type: 'set-palette', colors: two, shares: null, at: T, text: 'wheel' })
    const steps = s.past.length, changes = s.palette.changes
    s = run(s, { type: 'set-palette', colors: two, shares: null, at: T + 5000, text: 'wheel' })
    expect(s.past.length).toBe(steps)
    expect(s.palette.changes).toBe(changes)
  })
  it('a grouped drag of a handed-over palette counts as one change', () => {
    let s = initialState()
    for (let k = 0; k < 10; k++) s = run(s, { type: 'set-palette', colors: [{ l: 0.3, c: 0.05, h: 10 + k }, { l: 0.8, c: 0.05, h: 90 }], shares: null, at: T + k * 50, group: 'wheel', text: 'wheel' })
    expect(s.palette.changes).toBe(1)
  })
  it('a kept colour survives a shuffle under Accent set, and a smaller Colours count', () => {
    let s = run(initialState(), { type: 'recipe', patch: { rule: 'accent' }, at: T })
    s = run(s, { type: 'keep', lch: { l: 0.55, c: 0.15, h: 140 }, at: T + 5000, text: 'kept' })
    const kept = s.palette.colors[5]?.hex
    s = run(s, { type: 'shuffle', seed: 9, at: T + 10_000 })
    expect(s.palette.colors.map((c) => c.hex)).toContain(kept)
    let v = run(initialState(), { type: 'keep', lch: { l: 0.55, c: 0.15, h: 140 }, at: T, text: 'kept' })
    const k2 = v.palette.colors[5]?.hex
    v = run(v, { type: 'recipe', patch: { n: 4 }, at: T + 5000 })
    expect(v.palette.colors.map((c) => c.hex)).toContain(k2)
  })
  it('a value nudge on a chord voice keeps its note name', () => {
    let s = run(initialState(), { type: 'recipe', patch: { rule: 'chord', chord: 'power', circle: 'chromatic', n: 2, inversion: 0, hue: 14 }, at: T })
    for (const [i, c] of s.palette.colors.entries()) {
      s = run(s, { type: 'set-color', index: i, lch: { ...c.lch, l: Math.min(0.95, c.lch.l + 0.01) }, at: T + 5000 + i * 5000, text: 'lighter' })
      expect(s.palette.colors[i]?.role).toBe(c.role)
    }
  })
  it('a palette needs two colours', () => {
    const s = run(initialState(), { type: 'set-palette', colors: [{ l: 0.5, c: 0.1, h: 20 }], shares: null, at: T, text: 'photo' })
    expect(s.palette.colors.length).toBe(5)
  })
})

describe('Mood flow’s pad', () => {
  const path = (w: number) => [[w, -1, 0], [1, 1, 0]] as const
  const flow = (s: ReturnType<typeof initialState>, l: number, at: number, group?: string) => reducer(s, { type: 'set-palette', colors: [{ l, c: 0.1, h: 20 }, { l: 0.3, c: 0.1, h: 200 }], shares: null, at, text: 'Mood flow', scene: null, mood: path(l), ...(group ? { group } : { close: true }) })
  it('makes one undo step of a drag, however long it pauses, and undoes the path with the colours', () => {
    let s = flow(initialState(), 0.9, 0)
    const before = s.palette, steps = s.past.length
    for (let i = 1; i <= 150; i++) s = flow(s, 0.9 - i * 0.002, i * 2000, 'drag-1')
    expect(s.past.length).toBe(steps + 1)
    expect(s.palette.mood).toEqual(path(0.9 - 150 * 0.002))
    s = reducer(s, { type: 'undo', at: 999_999 })
    expect(s.palette.colors).toEqual(before.colors)
    expect(s.palette.mood).toEqual(path(0.9))
  })
  it('keeps the path through a variation, and through one kept after an undo', () => {
    let s = flow(initialState(), 0.9, 0)
    s = flow(s, 0.5, 10, 'drag-1')
    s = reducer(s, { type: 'undo', at: 20 })
    s = reducer(s, { type: 'set-palette', colors: [{ l: 0.6, c: 0.02, h: 20 }, { l: 0.2, c: 0.02, h: 200 }], shares: null, at: 30, text: 'Calmer' })
    expect(s.palette.mood).toEqual(path(0.9))
  })
  it('gives the next drag a step of its own', () => {
    let s = flow(initialState(), 0.9, 0)
    s = flow(s, 0.8, 10, 'drag-1'); s = flow(s, 0.7, 20, 'drag-2')
    expect(s.past.length).toBe(3)
  })
})
