import { describe, expect, it } from 'vitest'
import { cMax, oklchToOklab, rgbToOklch, valueOf, fitted } from '../engine'
import { hear, hzOf, MAX_NOTES, NoteTaker, stOf, type Note } from './listen'
import { gather, tuneFrom, tuneOf, valuesOf } from './tune'

const RATE = 48_000
let seed = 7
const noise = () => { seed = (seed * 16807) % 2147483647; return (seed / 2147483647) * 2 - 1 }
/** A voice: a weak base note under strong overtones, a wobble, and some breath. */
function voice(parts: readonly { hz: number; ms: number; loud?: number }[], breath = 0.003): Float32Array {
  const out: number[] = []
  let p = 0
  for (const { hz, ms, loud = 0.08 } of parts) for (let i = 0; i < (ms / 1000) * RATE; i++) {
    const t = i / RATE, edge = Math.min(1, t / 0.03, (ms / 1000 - t) / 0.03)
    p += (2 * Math.PI * hz * (1 + 0.012 * Math.sin(2 * Math.PI * 5.5 * t))) / RATE
    out.push(hz ? edge * loud * (0.35 * Math.sin(p) + 0.8 * Math.sin(2 * p + 1) + 0.45 * Math.sin(3 * p + 2)) + noise() * breath : noise() * breath)
  }
  return Float32Array.from(out)
}
/** Listens to a sound as the page does: 4,096 samples every 35 ms. */
function listen(x: Float32Array): Note[] {
  const t = new NoteTaker(), hop = Math.round(RATE * 0.035)
  let at = 0
  for (let i = 0; i + 4096 <= x.length; i += hop, at += 35) t.push(at, hear(x.subarray(i, i + 4096), RATE))
  t.end(t.lastSound ?? at)
  return t.done
}
const rest = { hz: 0, ms: 350 }

describe('hearing a note', () => {
  it('finds the note of deep and high voices, also when the overtones are louder', () => {
    for (const hz of [70, 98, 131, 196, 262, 392, 523, 784, 1000]) {
      const h = hear(voice([{ hz, ms: 200 }]).subarray(2000, 6096), RATE)
      expect(h.st, `${hz} Hz`).not.toBeNull()
      expect(Math.abs(h.st! - stOf(hz)), `${hz} Hz`).toBeLessThan(0.5)
    }
  })
  it('hears a whistle', () => {
    for (const hz of [1200, 1700, 2300]) { const x = Float32Array.from({ length: 4096 }, (_, i) => 0.05 * Math.sin((2 * Math.PI * hz * i) / RATE)); expect(Math.abs((hear(x, RATE).st ?? 0) - stOf(hz)), `${hz} Hz`).toBeLessThan(0.5) }
  })
  it('does not fall an octave on a high note with strong overtones', () => {
    for (const rate of [44_100, 48_000]) for (const hz of [880, 1050]) { const w = (2 * Math.PI * hz) / rate, x = Float32Array.from({ length: 4096 }, (_, i) => 0.05 * (0.35 * Math.sin(w * i) + 0.8 * Math.sin(2 * w * i) + 0.45 * Math.sin(3 * w * i))); expect(Math.abs((hear(x, rate).st ?? 0) - stOf(hz)), `${hz} at ${rate}`).toBeLessThan(0.5) }
  })
  it('hears no note in silence, breath or rustle', () => {
    expect(hear(new Float32Array(4096), RATE).st).toBeNull()
    for (let i = 0; i < 20; i++) expect(hear(Float32Array.from({ length: 4096 }, () => noise() * 0.1), RATE).st).toBeNull()
  })
  it('works at the sample rates phones use too', () => {
    const x = Float32Array.from({ length: 4096 }, (_, i) => 0.1 * Math.sin((2 * Math.PI * 220 * i) / 16_000))
    expect(Math.abs((hear(x, 16_000).st ?? 0) - stOf(220))).toBeLessThan(0.3)
  })
})

describe('taking notes', () => {
  it('takes a hummed tune apart into its notes, with their heights and lengths', () => {
    const n = listen(voice([rest, { hz: 196, ms: 500 }, { hz: 220, ms: 500 }, { hz: 262, ms: 1000 }, rest, { hz: 165, ms: 600 }, rest]))
    expect(n.length).toBe(4)
    ;[196, 220, 262, 165].forEach((hz, i) => expect(Math.abs(n[i]!.st - stOf(hz))).toBeLessThan(0.5))
    expect(n[2]!.ms).toBeGreaterThan(n[0]!.ms * 1.5)
  })
  it('keeps one long wobbling note as one note', () => {
    expect(listen(voice([rest, { hz: 180, ms: 3000 }, rest])).length).toBe(1)
  })
  it('hears a note again after a breath as a second note, and a click as none', () => {
    expect(listen(voice([rest, { hz: 200, ms: 500 }, rest, { hz: 200, ms: 500 }, rest])).length).toBe(2)
    expect(listen(voice([rest, { hz: 900, ms: 40 }, rest])).length).toBe(0)
  })
  it('is not fooled by a steady noise in the room', () => {
    const t = new NoteTaker()
    for (let at = 0; at < 8000; at += 35) t.push(at, { st: stOf(120), loud: 0.006 })
    expect(t.notes(8000).length).toBe(0)
  })
  it('nor when the microphone wakes with a moment of nothing', () => {
    for (const loud of [0.006, 0.011]) {
      const t = new NoteTaker()
      for (let at = 0; at < 8000; at += 35) t.push(at, at < 120 ? { st: null, loud: 0 } : { st: stOf(120), loud })
      expect(t.notes(8000).length, String(loud)).toBe(0)
    }
  })
  it('hears a quiet hum that starts at once', () => {
    const t = new NoteTaker()
    for (let at = 0; at < 2500; at += 35) t.push(at, { st: 20 + 3 * Math.floor(at / 500), loud: 0.015 })
    expect(t.notes(2500).length).toBe(5)
  })
  it('takes no wobble for a new note, slow or fast, up to a semitone each way', () => {
    for (const hz of [4, 5, 6, 7]) for (const wide of [0.5, 1]) for (const start of [0, 1.6, 3.1]) {
      const t = new NoteTaker()
      for (let at = 0; at < 4000; at += 35) t.push(at, { st: 24 + wide * Math.sin((2 * Math.PI * hz * at) / 1000 + start), loud: 0.08 })
      expect(t.notes(4000).length, `${hz} Hz, ${wide}`).toBe(1)
    }
  })
  it('hears a step of one semitone', () => {
    expect(listen(voice([rest, { hz: 220, ms: 500 }, { hz: 233.1, ms: 500 }, rest])).length).toBe(2)
  })
  it('stops at as many notes as a palette holds colours', () => {
    const t = new NoteTaker()
    for (let i = 0; i < 30; i++) { for (let k = 0; k < 6; k++) t.push(i * 500 + k * 35, { st: 20 + (i % 9), loud: 0.1 }, true); t.end(i * 500 + 210) }
    expect(t.done.length).toBe(MAX_NOTES)
  })
})

describe('a tune as a palette', () => {
  const N = (st: number, ms = 500, loud = 0.08): Note => ({ st, ms, loud })
  const sky = ['#fef1c3', '#b9a679', '#48575e', '#262508'].map((h) => rgbToOklch([1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255) as [number, number, number]))
  it('makes high notes light and low notes dark, in the order they were hummed', () => {
    const t = tuneOf([N(20), N(27), N(24), N(32)], sky, cMax)
    const v = t.colors.map(valueOf)
    expect(v[0]).toBeCloseTo(20, 0); expect(v[3]).toBeCloseTo(92, 0)
    expect(v[1]!).toBeGreaterThan(v[2]!); expect(v[2]!).toBeGreaterThan(v[0]!)
  })
  it('gives each colour the room its note took, and a note that comes back more', () => {
    const t = tuneOf([N(20, 500), N(26, 500), N(20.3, 500)], sky, cMax)
    expect(t.colors.length).toBe(2)
    expect(t.shares[0]).toBeCloseTo(2 / 3, 2)
    expect(t.shares.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 9)
  })
  it('makes a louder note more colourful', () => {
    const c = (loud: number) => { const t = tuneOf([N(20), N(26, 500, loud), N(32)], sky, cMax); const q = t.colors[1]!; return q.c / cMax(q.l, q.h) }
    expect(c(0.2)).toBeGreaterThan(c(0.02) * 1.5)
  })
  it('keeps a small tune’s steps small', () => {
    const v = valuesOf([20, 21])
    expect(Math.abs(v[1]! - v[0]!)).toBeCloseTo(12, 5)
    expect(valuesOf([20])).toEqual([56])
  })
  it('always gives colours the screen can show, each hue from the palette, for any tune', () => {
    for (let k = 0; k < 300; k++) {
      const m = 1 + Math.floor((noise() + 1) * 5.9), t = tuneOf(Array.from({ length: m }, () => N(8 + (noise() + 1) * 20, 120 + (noise() + 1) * 2000, 0.005 + (noise() + 1) * 0.1)), sky, cMax)
      expect(t.colors.length).toBe(t.shares.length)
      for (const c of t.colors) { expect([c.l, c.c, c.h].every(Number.isFinite)).toBe(true); expect(sky.some((s) => Math.abs(s.h - c.h) < 1e-6)).toBe(true); const f = oklchToOklab(fitted(c, 'srgb').lch), o = oklchToOklab(c); expect(Math.hypot(f[0] - o[0], f[1] - o[1], f[2] - o[2])).toBeLessThan(0.004) }
    }
  })
  it('survives a grey palette', () => {
    const t = tuneOf([N(20), N(26)], [{ l: 0.5, c: 0, h: NaN }, { l: 0.8, c: 0, h: NaN }], cMax)
    expect(t.colors.every((c) => c.c === 0 && Number.isFinite(c.l))).toBe(true)
  })
  it('plays a palette so that humming it back gives the same order and room', () => {
    const shares = [0.1, 0.2, 0.3, 0.4], back = tuneOf(tuneFrom(sky, shares), sky, cMax), rank = (v: number[]) => v.map((x) => v.filter((y) => y < x).length)
    expect(rank(back.colors.map(valueOf))).toEqual(rank(sky.map(valueOf)))
    back.shares.forEach((s, i) => expect(s).toBeCloseTo(shares[i]!, 1))
    expect(gather(tuneFrom(sky, shares)).length).toBe(4)
    expect(hzOf(stOf(220))).toBeCloseTo(220, 9)
  })
})
