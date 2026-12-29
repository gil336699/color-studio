// Hum a palette, the listening half: which note a sound is, and where one note ends and the next begins. No microphone and
// no page here, so it is tested with made-up sounds.

/** What one short piece of sound is: its note in semitones above A1 (55 Hz) or null when it has none, and how loud it is (RMS). */
export interface Heard { readonly st: number | null; readonly loud: number }
/** One hummed note: its height in semitones, how long it was held, how loud it was. */
export interface Note { readonly st: number; readonly ms: number; readonly loud: number }

/** What it listens for: from a deep hum to a whistle. */
const LOW_HZ = 65, HIGH_HZ = 2600
/** How alike a sound must be to itself one wave later to count as a note (1 is a pure tone; speech hiss and rustle are far below). */
const CLEAR = 0.82
export const stOf = (hz: number) => 12 * Math.log2(hz / 55)
export const hzOf = (st: number) => 55 * 2 ** (st / 12)

/**
 * The note in a piece of sound, by the McLeod pitch method (McLeod & Wyvill 2005): slide the wave along itself and find the
 * first shift where it fits again. About 24,000 samples a second are plenty, at a quarter of the work.
 */
export function hear(buf: Float32Array, rate: number): Heard {
  const D = Math.max(1, Math.round(rate / 24_000)), n = Math.floor(buf.length / D), r = rate / D, x = new Float32Array(n)
  let mean = 0
  for (let i = 0; i < n; i++) { let s = 0; for (let k = 0; k < D; k++) s += buf[i * D + k] ?? 0; x[i] = s / D; mean += s / D }
  mean /= Math.max(1, n)
  let e = 0
  for (let i = 0; i < n; i++) { const v = (x[i] ?? 0) - mean; x[i] = v; e += v * v }
  const loud = Math.sqrt(e / Math.max(1, n))
  if (loud < 1e-5) return { st: null, loud }
  const last = Math.min(n >> 1, Math.ceil(r / LOW_HZ) + 1), fit = new Float32Array(last + 1)
  for (let t = 0; t <= last; t++) {
    let a = 0, m = 0
    for (let i = 0; i + t < n; i++) { const p = x[i] ?? 0, q = x[i + t] ?? 0; a += p * q; m += p * p + q * q }
    fit[t] = m > 0 ? (2 * a) / m : 0
  }
  // The peaks after the wave has first moved away from itself; the first one nearly as high as the best is the note.
  const peaks: number[] = []
  let t = 1
  while (t < last && (fit[t] ?? 0) > 0) t++
  for (; t < last; t++) if ((fit[t] ?? 0) > 0 && (fit[t] ?? 0) >= (fit[t - 1] ?? 0) && (fit[t] ?? 0) > (fit[t + 1] ?? 0)) peaks.push(t)
  const best = Math.max(0, ...peaks.map((p) => fit[p] ?? 0)), at = peaks.find((p) => (fit[p] ?? 0) >= best * 0.93)
  if (at === undefined || best < CLEAR) return { st: null, loud }
  const a = fit[at - 1] ?? 0, b = fit[at] ?? 0, c = fit[at + 1] ?? 0, d = a - 2 * b + c
  const hz = r / (at + (d ? (a - c) / (2 * d) : 0))
  return hz < LOW_HZ || hz > HIGH_HZ ? { st: null, loud } : { st: stOf(hz), loud }
}

/**
 * When a held sound has become the next note, in pieces of 35 ms: its last four agree with each other and are more than a
 * semitone and a bit away (a leap), or its last eight lie 0.7 of a semitone away on the whole (a small step, judged against at least seven before). A wobble in the
 * voice is neither: it never rests that long at one end, and over eight pieces its ups and downs cancel out.
 */
const LEAP = { pieces: 4, away: 1.2, agree: 0.6, before: 3 }, STEP = { pieces: 8, away: 0.7, agree: Infinity, before: 7 }
/** Looking back this far: a long note may slowly drift. */
const BACK = 20
/** A gap this long ends a note; anything shorter than SHORT_MS is a click or a slip, not a note. */
const GAP_MS = 140, SHORT_MS = 120, WAKE_MS = 200
/** The most notes it takes: the most colours a palette holds. */
export const MAX_NOTES = 12

/** However loud the room, a sound this loud is taken for the person: a quiet hum may be the first thing heard. */
const MOST = 0.012

interface Frame { readonly at: number; readonly st: number; readonly loud: number }
const median = (v: readonly number[]) => { const s = [...v].sort((a, b) => a - b); return s[s.length >> 1] ?? 0 }
const noteOf = (f: readonly Frame[], end: number): Note => ({ st: median(f.map((x) => x.st)), ms: end - (f[0]?.at ?? end), loud: f.reduce((a, x) => a + x.loud, 0) / Math.max(1, f.length) })

/** Turns a stream of sounds into notes. */
export class NoteTaker {
  readonly done: Note[] = []
  private run: Frame[] = []
  /** When the last note sounded, or null before the first. */
  lastSound: number | null = null
  /** The quietest it has been: the room's own noise. The first moment does not count: the microphone may still be waking. */
  private floor = Infinity
  private first: number | null = null

  /** One piece of sound, heard at `at` (ms). `sure` is a sound the person plays, not one that is listened for. */
  push(at: number, h: Heard, sure = false) {
    this.first ??= at
    if (at - this.first > WAKE_MS && h.loud > 1e-5) this.floor = Math.min(this.floor, h.loud)
    const on = h.st !== null && (sure || h.loud > Math.max(0.004, Math.min(MOST, this.floor * 2.5)))
    if (!on || h.st === null) {
      if (this.run.length && at - (this.lastSound ?? at) > GAP_MS) this.end(this.lastSound ?? at)
      return
    }
    const f: Frame = { at, st: h.st, loud: h.loud }
    this.lastSound = at
    this.run.push(f)
    for (const { pieces, away, agree, before } of [LEAP, STEP]) {
      const cut = this.run.length - pieces
      if (cut < before) continue
      const was = median(this.run.slice(Math.max(0, cut - BACK), cut).map((x) => x.st)), last = this.run.slice(cut), is = median(last.map((x) => x.st))
      const all = last.map((x) => x.st)
      if (Math.abs(is - was) <= away || Math.max(...all) - Math.min(...all) > agree) continue
      // Nearly all of them on the same side: a wobble spends half its time on the other.
      if (all.filter((x) => (x - was) * (is - was) > 0).length < pieces - 1) continue
      // The next note begins with the first piece that is nearer to it than to the note before.
      const from = cut + Math.max(0, last.findIndex((x) => Math.abs(x.st - is) < Math.abs(x.st - was))), next = this.run.slice(from)
      this.run = this.run.slice(0, from)
      this.end(next[0]?.at ?? at)
      this.run = next
      return
    }
  }
  /** The note being held ends here. */
  end(at: number) {
    if (this.run.length && this.done.length < MAX_NOTES) { const n = noteOf(this.run, at); if (n.ms >= SHORT_MS) this.done.push(n) }
    this.run = []
  }
  /** How long the note now held has sounded, in ms. */
  held(at: number): number { return this.run.length ? at - (this.run[0]?.at ?? at) : 0 }
  /** Every note so far, with the one being held. */
  notes(at: number): Note[] {
    const n = this.run.length && this.done.length < MAX_NOTES ? noteOf(this.run, Math.max(at, this.run[0]?.at ?? at)) : null
    return n && n.ms >= SHORT_MS ? [...this.done, n] : [...this.done]
  }
}
