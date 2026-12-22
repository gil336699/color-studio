import { describe, expect, it } from 'vitest'
import { cMax, looksLikeOf, valueOf, type Oklch } from '../../engine'
import {
  AFTER_GREY, afterimageSource, afterimageText, albersColors, albersText, ghostOf, greyAt, hkColor, hkDrag, hkResult, hkStartGrey,
  hkText, hkWheel,
} from './science'
import type { CMax } from './walk'

const srgb: CMax = (l, h) => cMax(l, h, 'srgb')
const press: CMax = (l, h) => Math.min(0.05, cMax(l, h, 'srgb'))
const red: Oklch = { l: 0.63, c: 0.25, h: 29 }

describe('afterimage', () => {
  it('stares at your colour when it is vivid enough', () => {
    expect(afterimageSource(red, srgb)).toEqual(red)
  })
  it('stares at a vivid colour of your hue when yours is calm', () => {
    const s = afterimageSource({ l: 0.3, c: 0.04, h: 150 }, srgb)
    expect(s.l).toBe(0.65)
    expect(s.h).toBe(150)
    expect(s.c).toBeCloseTo(srgb(0.65, 150) * 0.9, 10)
  })
  it("red's ghost is cyan-like (tired L cones), not the painter's green; blue's is warm", () => {
    const r = ghostOf(red)
    expect(r.h).toBeGreaterThan(185)
    expect(r.h).toBeLessThan(225)
    const b = ghostOf({ l: 0.45, c: 0.25, h: 266 })
    expect(b.h).toBeGreaterThan(60)
    expect(b.h).toBeLessThan(110)
    // It comes from the cones, not a fixed turn: a pale source gives a weak, near-grey ghost.
    expect(ghostOf({ l: 0.8, c: 0.01, h: 30 }).c).toBeLessThan(0.02)
  })
  it('says the cones got tired and cites Witzel 2025', () => {
    const t = afterimageText(red)
    expect(t).toContain('cones that took in the colour got tired')
    expect(t).toContain("Red's ghost is cyan-like, not the painter's green (Witzel 2025).")
  })
  it('rests the eyes on a light grey', () => {
    expect(AFTER_GREY.c).toBe(0)
    expect(valueOf(AFTER_GREY)).toBeGreaterThan(75)
  })
})

describe('one chip, two rooms', () => {
  const base: Oklch = { l: 0.4, c: 0.2, h: 40 }
  it('one calm mid chip on a light ground and a dark ground', () => {
    const { chip, left, right } = albersColors(base, srgb)
    expect(chip.l).toBe(0.5)
    expect(chip.c).toBe(0.09)
    expect(chip.h).toBe(40)
    expect(valueOf(left)).toBeGreaterThan(valueOf(chip) + 20)
    expect(valueOf(right)).toBeLessThan(valueOf(chip) - 15)
  })
  it("turns the grounds' hues away from the chip, one each way", () => {
    const { left, right } = albersColors(base, srgb)
    expect(left.h).toBeCloseTo(140, 10)
    expect(right.h).toBeCloseTo(300, 10)
  })
  it('keeps every colour inside the wall', () => {
    const { chip, left, right } = albersColors({ l: 0.6, c: 0.2, h: 200 }, press)
    for (const p of [chip, left, right]) expect(p.c).toBeLessThanOrEqual(press(p.l, p.h) + 1e-12)
    expect(chip.c).toBeCloseTo(0.05, 10)
  })
  it('keeps a light chip mid', () => {
    expect(albersColors({ l: 0.95, c: 0.02, h: 90 }, srgb).chip.l).toBe(0.7)
  })
  it('credits Albers', () => {
    expect(albersText('Yes.')).toMatch(/^Yes\. They are the same colour/)
    expect(albersText('Yes.')).toContain('<i>Interaction of Color</i>, 1963')
  })
})

describe('which is lighter?', () => {
  it('matches against your hue at a mid lightness, as vivid as the wall allows', () => {
    const c = hkColor({ l: 0.9, c: 0.02, h: 264 }, srgb)
    expect(c.l).toBe(0.7)
    expect(c.h).toBe(264)
    expect(c.c).toBeCloseTo(srgb(0.7, 264), 10)
    expect(hkColor({ l: 0.2, c: 0, h: 10 }, press).l).toBe(0.45)
    expect(hkColor({ l: 0.5, c: 0, h: 10 }, press).c).toBeCloseTo(0.05, 10)
  })
  it('starts the grey somewhere in the middle', () => {
    expect(hkStartGrey(0)).toBeCloseTo(0.35, 10)
    expect(hkStartGrey(1)).toBeCloseTo(0.75, 10)
    expect(hkStartGrey(7)).toBeCloseTo(0.75, 10)
  })
  it('dragging up or scrolling up makes the grey lighter, within limits', () => {
    expect(hkDrag(0.5, -100)).toBeCloseTo(0.65, 10)
    expect(hkDrag(0.5, 1000)).toBe(0.05)
    expect(hkWheel(0.5, -100)).toBeCloseTo(0.56, 10)
    expect(hkWheel(0.5, -10000)).toBe(0.98)
  })
  it('reports the match, the measured value and the predicted look', () => {
    const blue = hkColor({ l: 0.5, c: 0.1, h: 264 }, srgb)
    const r = hkResult(0.6, blue)
    expect(r.matched).toBe(Math.round(valueOf(greyAt(0.6))))
    expect(r.measured).toBe(Math.round(valueOf(blue)))
    expect(r.predicted).toBe(Math.round(looksLikeOf(blue)))
    // The Helmholtz–Kohlrausch effect: a vivid blue looks lighter than its value.
    expect(r.predicted).toBeGreaterThan(r.measured)
    expect(hkText(r)).toContain(`<b>${r.measured}</b>`)
    expect(hkText({ ...r, rough: true })).toContain('(a rough estimate for a colour this vivid)')
    expect(hkText({ ...r, rough: false })).not.toContain('rough estimate')
  })
})
