import { describe, expect, it } from 'vitest'
import { cMax, makeSwatch, valueOf, type Oklch } from '../../engine'
import {
  alreadyKept,
  arrival, C_PER_WHEEL, dragStep, ECHO, FADE_AT, hueOf, L_MAX, L_MIN, neighbour, readout, settle, standIn, step, walkText, wallNote,
  type CMax,
} from './walk'

const srgb: CMax = (l, h) => cMax(l, h, 'srgb')
/** A small wall, like a press: never more than 0.05 chroma. */
const press: CMax = (l, h) => Math.min(0.05, cMax(l, h, 'srgb'))
const terracotta: Oklch = { l: 0.6, c: 0.1, h: 40 }

describe('drag to colour', () => {
  it('sideways turns the hue, up makes it lighter', () => {
    expect(dragStep(100, 0)).toEqual({ dh: 32, dl: -0 })
    const up = dragStep(0, -100)
    expect(up.dh).toBe(0)
    expect(up.dl).toBeCloseTo(0.16, 10)
  })

  it('a step moves hue and lightness and keeps chroma when there is room', () => {
    const w = step(standIn(terracotta), 10, 0.05, 0, srgb)
    expect(w.here.h).toBeCloseTo(50, 10)
    expect(w.here.l).toBeCloseTo(0.65, 10)
    expect(w.here.c).toBeCloseTo(0.1, 10)
    expect(w.pushing).toBe(false)
  })

  it('the hue wraps round the circle', () => {
    expect(step(standIn({ l: 0.6, c: 0.05, h: 350 }), 20, 0, 0, srgb).here.h).toBeCloseTo(10, 10)
    expect(step(standIn({ l: 0.6, c: 0.05, h: 5 }), -10, 0, 0, srgb).here.h).toBeCloseTo(355, 10)
  })

  it('lightness stops at the ends', () => {
    expect(step(standIn(terracotta), 0, 5, 0, srgb).here.l).toBe(L_MAX)
    expect(step(standIn(terracotta), 0, -5, 0, srgb).here.l).toBe(L_MIN)
  })

  it('a grey keeps a hue to walk out of', () => {
    const w = standIn({ l: 0.5, c: 0, h: NaN }, 123)
    expect(w.here.h).toBe(123)
    const next = step(w, 4, 0, 0.05, srgb)
    expect(Number.isFinite(next.here.h)).toBe(true)
    expect(next.here.h).toBeCloseTo(127, 10)
    expect(next.here.c).toBeCloseTo(0.05, 10)
    expect(hueOf({ l: 0.5, c: 0, h: NaN }, -30)).toBe(330)
  })

  it('asking for less than nothing gives a grey, not a negative chroma', () => {
    const w = step(standIn({ l: 0.6, c: 0.02, h: 40 }), 0, 0, -1, srgb)
    expect(w.want).toBe(0)
    expect(w.here.c).toBe(0)
  })
})

describe('the wall', () => {
  it('stops chroma at the wall and bumps once', () => {
    const cap = srgb(0.6, 40)
    const first = step(standIn(terracotta), 0, 0, 1, srgb)
    expect(first.here.c).toBeCloseTo(cap, 10)
    expect(first.pushing).toBe(true)
    expect(first.bumped).toBe(true)
    const again = step(first, 0, 0, 200 * C_PER_WHEEL, srgb)
    expect(again.here.c).toBeCloseTo(cap, 10)
    expect(again.bumped).toBe(false)
  })

  it('a hair past the wall is not a push', () => {
    const cap = srgb(0.6, 40)
    const w = step({ here: terracotta, want: 0.1, pushing: false }, 0, 0, cap - 0.1 + 0.002, srgb)
    expect(w.here.c).toBeCloseTo(cap, 10)
    expect(w.pushing).toBe(false)
  })

  it('uses the wall it is given (the press in CMYK)', () => {
    const w = step(standIn({ l: 0.6, c: 0.04, h: 40 }), 0, 0, 1, press)
    expect(w.here.c).toBeCloseTo(0.05, 10)
    expect(w.pushing).toBe(true)
  })

  it('letting go settles back onto the wall', () => {
    const pushed = step(standIn(terracotta), 0, 0, 1, srgb)
    const s = settle(pushed, srgb)
    expect(s.want).toBeCloseTo(srgb(0.6, 40), 10)
    expect(s.pushing).toBe(false)
    expect(s.here).toBe(pushed.here)
    const calm = standIn(terracotta)
    expect(settle(calm, srgb)).toBe(calm)
  })

  it('walking sideways along the wall rides it, even where the wall moves out', () => {
    const atWall = settle(step(standIn(terracotta), 0, 0, 1, srgb), srgb)
    const moved = step(atWall, -70, 0, 0, srgb) // to hue 330, where the wall is farther out than at 40
    expect(srgb(0.6, 330)).toBeGreaterThan(srgb(0.6, 40) + 0.05)
    expect(moved.here.c).toBeCloseTo(srgb(0.6, 330), 10)
    const narrower = step(atWall, 30, 0, 0, srgb)
    expect(narrower.here.c).toBeCloseTo(srgb(0.6, 70), 10)
  })

  it('walking into a narrower part of the wall keeps you inside it', () => {
    // Blue is vivid at l 0.45; light blue has far less room.
    const w = step(standIn({ l: 0.45, c: srgb(0.45, 264) * 0.95, h: 264 }), 0, 0.45, 0, srgb)
    expect(w.here.c).toBeLessThanOrEqual(srgb(w.here.l, 264) + 1e-12)
  })
})

describe('neighbours at the edges', () => {
  it('never grow more vivid than you or the wall', () => {
    const vivid: Oklch = { l: 0.6, c: srgb(0.6, 40), h: 40 }
    const lighter = neighbour(vivid, 0, 0.12, srgb)
    expect(lighter.l).toBeCloseTo(0.72, 10)
    expect(lighter.c).toBeCloseTo(Math.min(vivid.c, srgb(0.72, 40)), 10)
    const turned = neighbour(terracotta, 28, 0, srgb)
    expect(turned.h).toBeCloseTo(68, 10)
    expect(turned.c).toBeCloseTo(0.1, 10)
    expect(neighbour(terracotta, 0, 1, srgb).l).toBe(0.99)
  })
})

describe('following the app', () => {
  it('another colour selected walks through its door', () => {
    expect(arrival(0, 2, terracotta, terracotta, false)).toBe('door')
  })
  it('its own echo changes nothing', () => {
    expect(arrival(1, 1, terracotta, { ...terracotta, l: terracotta.l + ECHO / 2 }, false)).toBe('none')
  })
  it('while the hand walks, the hand wins', () => {
    expect(arrival(1, 1, terracotta, { l: 0.2, c: 0, h: 0 }, true)).toBe('none')
  })
  it('a far change fades, a near one jumps', () => {
    expect(arrival(1, 1, terracotta, { ...terracotta, l: terracotta.l + FADE_AT * 2 }, false)).toBe('fade')
    expect(arrival(1, 1, terracotta, { ...terracotta, l: terracotta.l + 0.02 }, false)).toBe('jump')
  })
})

describe('words', () => {
  it('the undo step names the colour and its value', () => {
    expect(walkText(terracotta)).toMatch(new RegExp(`, value ${Math.round(valueOf(terracotta))}$`))
  })
  it('the wall note says screen or print', () => {
    const [lead, rest] = wallNote(terracotta, 'sRGB')
    expect(lead).toBe('The sRGB wall.')
    expect(rest).toContain('on this screen.')
    expect(rest).toContain('A P3 screen reaches further for most hues.')
    const [, p3] = wallNote(terracotta, 'Display P3')
    expect(p3).not.toContain('P3 screen reaches')
    const [printLead, print] = wallNote(terracotta, 'Coated paper (FOGRA51)')
    expect(printLead).toBe('The Coated paper (FOGRA51) wall.')
    expect(print).toContain('in print.')
  })
  it('the readout shows value, chroma and hue', () => {
    expect(readout({ l: 0.6, c: 0.1234, h: 361 })).toBe(`value ${Math.round(valueOf({ l: 0.6, c: 0.1234, h: 361 }))} · chroma 0.123 · hue 1°`)
  })
})

describe('keeping a copy', () => {
  const a: Oklch = { l: 0.72, c: 0.11, h: 60 }
  const b: Oklch = { l: 0.5, c: 0.1, h: 250 }
  const colors = [makeSwatch(a), makeSwatch(b)]
  it('a colour only in the slot you stand in can be kept once', () => {
    expect(alreadyKept(a, colors, 0, 'srgb')).toBe(false)
  })
  it('a colour already kept as another slot is not kept again', () => {
    const twins = [...colors, makeSwatch(a)]
    expect(alreadyKept(a, twins, 2, 'srgb')).toBe(true)
    expect(alreadyKept(b, colors, 0, 'srgb')).toBe(true)
  })
})
