import { describe, expect, it } from 'vitest'
import { cMax, makeSwatch, valueOf, type Oklch } from '../engine'
import { BOTTOM, colorAt, matchUp, paletteOf, tell, TOP } from './recall'

const wall = (l: number, h: number) => cMax(l, h)
const WAS: Oklch[] = [{ l: 0.94, c: 0.05, h: 90 }, { l: 0.75, c: 0.13, h: 60 }, { l: 0.55, c: 0.09, h: 250 }, { l: 0.25, c: 0.03, h: 110 }]
const SH = [0.1, 0.2, 0.3, 0.4]

describe('the place is the colour', () => {
  it('up is light, sideways turns the hue, and every place is a colour the screen can show', () => {
    for (const x of [0, 0.2, 0.5, 0.8, 1]) for (const y of [0, 0.3, 0.7, 1]) for (const vivid of [0, 0.5, 1]) {
      const c = colorAt({ x, y, vivid }, wall)
      expect(valueOf(c)).toBeCloseTo(TOP + (BOTTOM - TOP) * y, 0)
      expect(c.c).toBeLessThanOrEqual(cMax(c.l, c.h) + 1e-9)
      expect(makeSwatch(c, 'srgb').hex).toMatch(/^#[0-9a-f]{6}$/)
    }
    expect(colorAt({ x: 0.25, y: 0.5, vivid: 0.5 }, wall).h).toBeCloseTo(90)
    expect(colorAt({ x: 0.25, y: 0.5, vivid: 0 }, wall).c).toBe(0)
  })
  it('stays inside a press’s smaller range too', () => {
    const press = (l: number, h: number) => cMax(l, h) * 0.6
    const c = colorAt({ x: 0.1, y: 0.4, vivid: 1 }, press)
    expect(c.c).toBeLessThanOrEqual(press(c.l, c.h) + 1e-9)
  })
})

describe('pairing what came back with what was there', () => {
  it('finds each one, whatever the order, and knows what is gone and what is new', () => {
    const near = (c: Oklch): Oklch => ({ l: c.l + 0.03, c: c.c + 0.01, h: c.h + 6 })
    const back = [near(WAS[2]!), { l: 0.6, c: 0.25, h: 330 }, near(WAS[0]!)]
    expect(matchUp(WAS, back)).toEqual({ of: [2, null, 0, null], extra: [1] })
  })
  it('gives up a nearest pair when all of them together fit better that way', () => {
    const g = (l: number): Oklch => ({ l, c: 0, h: 0 })
    // 0.5 is nearest to 0.55, but then 0.62 would have to stand for 0.4.
    expect(matchUp([g(0.4), g(0.55)], [g(0.5), g(0.62)]).of).toEqual([0, 1])
  })
  it('does not take a dark blue for a dark brown, but takes an orange for a redder one', () => {
    expect(matchUp([{ l: 0.43, c: 0.05, h: 60 }], [{ l: 0.35, c: 0.06, h: 245 }]).extra).toEqual([0])
    expect(matchUp([{ l: 0.7, c: 0.17, h: 58 }], [{ l: 0.64, c: 0.19, h: 38 }]).of).toEqual([0])
  })
  it('works with nothing put back, and with twelve', () => {
    expect(matchUp(WAS, [])).toEqual({ of: [null, null, null, null], extra: [] })
    const twelve = Array.from({ length: 12 }, (_, i): Oklch => ({ l: 0.6, c: 0.1, h: i * 30 }))
    expect(matchUp(twelve, [...twelve].reverse()).of).toEqual(twelve.map((_, i) => 11 - i))
  })
})

describe('what stays', () => {
  it('keeps the old order and the rooms, which add up to 1', () => {
    const back = [WAS[3]!, WAS[1]!], p = paletteOf(back, SH, matchUp(WAS, back))
    expect(p.colors).toEqual([WAS[1], WAS[3]])
    expect(p.shares[0]).toBeCloseTo(1 / 3)
    expect(p.shares[1]).toBeCloseTo(2 / 3)
  })
  it('a locked colour stays as it is, and nothing put back is lost to it', () => {
    const back = [WAS[1]!, { l: 0.6, c: 0.2, h: 330 }], p = paletteOf(back, SH, matchUp(WAS, back), [null, null, WAS[2]!, null])
    expect(p.colors).toEqual([WAS[1], WAS[2], back[1]])
  })
  it('never calls a locked colour gone', () => {
    const back = WAS.slice(1)
    expect(tell(WAS, back, matchUp(WAS, back))).toMatch(/is gone/)
    expect(tell(WAS, back, matchUp(WAS, back), [true])).toBe('Three of four came back. Close to how they were.')
  })
  it('never calls it close when one went up and one down, or when the hues moved', () => {
    const g = (l: number, h = 60): Oklch => ({ l, c: 0.1, h }), said = (a: Oklch[], b: Oklch[]) => tell(a, b, matchUp(a, b))
    expect(said([g(0.72), g(0.4)], [g(0.82), g(0.3)])).toBe('Both came back. Not quite as they were.')
    expect(said([g(0.7), g(0.4)], [g(0.7, 85), g(0.4, 85)])).toBe('Both came back. In your memory their hues moved.')
  })
  it('says what memory did, from the numbers', () => {
    expect(tell(WAS, WAS, matchUp(WAS, WAS))).toBe('All four came back. Close to how they were.')
    const vivid = WAS.slice(1).map((c) => ({ ...c, c: c.c + 0.05 }))
    expect(tell(WAS, vivid, matchUp(WAS, vivid))).toMatch(/^Three of four came back\. \w[\w ]* is gone\. In your memory they are more vivid\.$/)
    expect(tell(WAS, [{ l: 0.6, c: 0.25, h: 330 }], matchUp(WAS, [{ l: 0.6, c: 0.25, h: 330 }]))).toBe('None of them came back. One is new.')
  })
})
