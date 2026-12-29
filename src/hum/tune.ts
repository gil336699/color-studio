// Hum a palette, the colour half: a tune becomes colours, and colours become a tune. Higher is lighter, as people match
// them across many studies (Marks 1974; Hubbard 1996; Ward, Huckstep & Tsakanikos 2006), and as Room's own Sound has it.
// Longer is more room and louder is more colourful: those two are this app's choice. No hue belongs to a note, so the hues
// are the ones already in the palette.
import { lightnessFor, valueOf, type Oklch } from '../engine'
import { stOf, type Note } from './listen'

/** Darkest and lightest a hum reaches, and how many semitones it takes to reach from one to the other. */
const DARK = 20, LIGHT = 92, SPAN = 6
/** Notes closer than this are the same note again. */
const SAME = 0.8

export interface Tune { readonly colors: Oklch[]; readonly shares: number[]; readonly notes: Note[] }

/** The same note hummed again gives its colour more room, so each height is there once, in the order it was first hummed. */
export function gather(notes: readonly Note[]): Note[] {
  const out: Note[] = []
  for (const n of notes) {
    let at = -1, d = SAME
    out.forEach((o, i) => { const x = Math.abs(o.st - n.st); if (x < d) { d = x; at = i } })
    const o = out[at]
    if (o) { const ms = o.ms + n.ms; out[at] = { st: (o.st * o.ms + n.st * n.ms) / ms, ms, loud: (o.loud * o.ms + n.loud * n.ms) / ms } } else out.push(n)
  }
  return out
}

/** The value of each height: the lowest note darkest, the highest lightest, and a small tune keeps small steps round the middle. */
export function valuesOf(st: readonly number[]): number[] {
  const lo = Math.min(...st), hi = Math.max(...st), wide = hi - lo, step = Math.min((LIGHT - DARK) / Math.max(wide, 1e-6), (LIGHT - DARK) / SPAN)
  return st.map((s) => (DARK + LIGHT) / 2 + (s - (lo + hi) / 2) * step)
}

/** The tune as a palette, in the hues of `from`: the darkest note takes the hue of its darkest colour, and so on up. */
export function tuneOf(notes: readonly Note[], from: readonly Oklch[], wall: (l: number, h: number) => number): Tune {
  const all = gather(notes)
  if (!all.length || !from.length) return { colors: [], shares: [], notes: [] }
  const values = valuesOf(all.map((n) => n.st)), order = values.map((_, i) => i).sort((a, b) => (values[a] ?? 0) - (values[b] ?? 0))
  const hues = [...from].sort((a, b) => valueOf(a) - valueOf(b)), loud = all.reduce((a, n) => a + n.loud, 0) / all.length || 1
  const colors: Oklch[] = []
  order.forEach((i, rank) => {
    const was = hues[order.length > 1 ? Math.round((rank / (order.length - 1)) * (hues.length - 1)) : hues.length >> 1] ?? { l: 0.5, c: 0, h: 0 }
    const h = Number.isFinite(was.h) ? was.h : 0, v = values[i] ?? 50
    const part = Math.min(1, was.c / Math.max(0.01, wall(was.l, h))), force = Math.min(1.6, Math.max(0.5, Math.sqrt((all[i]?.loud ?? loud) / loud)))
    // Chroma changes what lightness gives a value, and lightness how much chroma there is room for: twice round settles both.
    let l = lightnessFor({ l: v / 100, c: 0, h }, v), c = 0
    for (let k = 0; k < 2; k++) { c = Math.min(1, part * force) * wall(l, h); l = lightnessFor({ l, c, h }, v) }
    colors[i] = { l, c: Math.min(c, wall(l, h)), h }
  })
  const ms = all.reduce((a, n) => a + n.ms, 0), raw = all.map((n) => Math.max(0.03, n.ms / ms)), sum = raw.reduce((a, b) => a + b, 0)
  return { colors, shares: raw.map((v) => v / sum), notes: all }
}

/** A palette as a tune, to be heard: value over two octaves, room as time, chroma as loudness. */
export function tuneFrom(colors: readonly Oklch[], shares: readonly number[]): Note[] {
  return colors.map((c, i) => ({ st: stOf(130.8) + (valueOf(c) / 100) * 24, ms: Math.max(140, (shares[i] ?? 1 / colors.length) * 420 * colors.length), loud: 0.05 + Math.min(0.3, c.c) * 0.3 }))
}
