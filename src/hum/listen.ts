// Hum a palette, the listening half: which note a sound is, and where one note ends and the next begins. No microphone and
// no page here, so it is tested with made-up sounds.

/** What one short piece of sound is: its note in semitones above A1 (55 Hz) or null when it has none, and how loud it is (RMS). */
export interface Heard { readonly st: number | null; readonly loud: number }
/** One hummed note: its height in semitones, how long it was held, how loud it was. */
export interface Note { readonly st: number; readonly ms: number; readonly loud: number }

/** The voices it listens for: from a deep hum to a high whistle-like one. */
const LOW_HZ = 65, HIGH_HZ = 1100
/** How alike a sound must be to itself one wave later to count as a note (1 is a pure tone; speech hiss and rustle are far below). */
const CLEAR = 0.82
export const stOf = (hz: number) => 12 * Math.log2(hz / 55)
export const hzOf = (st: number) => 55 * 2 ** (st / 12)

/**
 * The note in a piece of sound, by the McLeod pitch method (McLeod & Wyvill 2005): slide the wave along itself and find the
 * first shift where it fits again. A quarter of the sample rate is plenty for a hum, and sixteen times less work.
 */
export function hear(buf: Float32Array, rate: number): Heard {
  const D = 4, n = Math.floor(buf.length / D), r = rate / D, x = new Float32Array(n)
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

/** Further than this from the note so far, for this long, is the next note; a wobble in the voice is neither. */
const AWAY = 1.2, AWAY_MS = 90
/** A gap this long ends a note; anything shorter than SHORT_MS is a click or a slip, not a note. */
const GAP_MS = 140, SHORT_MS = 120
/** The most notes it takes: the most colours a palette holds. */
export const MAX_NOTES = 12

interface Frame { readonly at: number; readonly st: number; readonly loud: number }
const median = (v: readonly number[]) => { const s = [...v].sort((a, b) => a - b); return s[s.length >> 1] ?? 0 }
const noteOf = (f: readonly Frame[], end: number): Note => ({ st: median(f.map((x) => x.st)), ms: end - (f[0]?.at ?? end), loud: f.reduce((a, x) => a + x.loud, 0) / Math.max(1, f.length) })

/** Turns a stream of sounds into notes. */
export class NoteTaker {
  readonly done: Note[] = []
  private run: Frame[] = []
  private away: Frame[] = []
  private centre = 0
  /** When the last note sounded, or null before the first. */
  lastSound: number | null = null
  /** The quietest it has been: the room's own noise. */
  private floor = Infinity

  /** One piece of sound, heard at `at` (ms). `sure` is a sound the person plays, not one that is listened for. */
  push(at: number, h: Heard, sure = false) {
    this.floor = Math.min(this.floor, h.loud)
    const on = h.st !== null && (sure || h.loud > Math.max(0.004, Math.min(0.025, this.floor * 2.5)))
    if (!on || h.st === null) {
      if (this.run.length && at - (this.lastSound ?? at) > GAP_MS) this.end(this.lastSound ?? at)
      return
    }
    const f: Frame = { at, st: h.st, loud: h.loud }
    this.lastSound = at
    if (!this.run.length) { this.run = [f]; this.away = []; this.centre = f.st; return }
    if (Math.abs(f.st - this.centre) <= AWAY) { this.run.push(f); this.away = []; this.centre += (f.st - this.centre) * 0.2; return }
    this.away.push(f)
    if (at - (this.away[0]?.at ?? at) < AWAY_MS) return
    const next = this.away
    this.end(next[0]?.at ?? at)
    this.run = next; this.centre = f.st
  }
  /** The note being held ends here. */
  end(at: number) {
    if (this.run.length && this.done.length < MAX_NOTES) { const n = noteOf(this.run, at); if (n.ms >= SHORT_MS) this.done.push(n) }
    this.run = []; this.away = []
  }
  /** Every note so far, with the one being held. */
  notes(at: number): Note[] {
    const n = this.run.length && this.done.length < MAX_NOTES ? noteOf(this.run, Math.max(at, this.run[0]?.at ?? at)) : null
    return n && n.ms >= SHORT_MS ? [...this.done, n] : [...this.done]
  }
}
