// Named variations that work on any palette (from a sky, a leaf, a photo or a generator). Each changes one idea and
// keeps the others, so its name is its lesson: "Warmer" turns hues and keeps every value, so the picture still reads
// the same in grey.
import { cMax, deltaEOK, oklchToOklab, valueOf, type Gamut, type Oklch } from '../engine'
import { oneFewer } from './count'
import type { Pal } from './types'

export type VarId = 'warmer' | 'cooler' | 'calmer' | 'bolder' | 'lighter' | 'deeper' | 'contrast' | 'fewer' | 'tint' | 'accent'
export const VAR: Record<VarId, { name: string; lesson: string }> = {
  warmer: { name: 'Warmer', lesson: 'Hues turned toward orange. Every value stayed, so it still reads the same in grey.' },
  cooler: { name: 'Cooler', lesson: 'Hues turned toward blue. Every value stayed, so it still reads the same in grey.' },
  calmer: { name: 'Calmer', lesson: 'Less chroma. Muted colour reads as calm, whatever the hue.' },
  bolder: { name: 'Bolder', lesson: 'More chroma, up to what the screen can show. Values stayed.' },
  lighter: { name: 'Lighter', lesson: 'Every value moved up: high key, like a misty morning.' },
  deeper: { name: 'Deeper', lesson: 'Every value moved down: low key, like a night scene.' },
  contrast: { name: 'More contrast', lesson: 'Values spread apart. A wider value range reads from further away.' },
  fewer: { name: 'Fewer colours', lesson: 'The two closest colours became one. Fewer, clearer steps often read better.' },
  tint: { name: 'One tint', lesson: 'Every colour leans a little toward the biggest one. Painters call this a "mother colour". In museum paintings, colours lean one way together slightly more often than chance.' },
  accent: { name: 'One accent', lesson: 'All quiet but the smallest colour. Small and loud, big and quiet.' },
}

/** What to say when a variation cannot change these colours any further: the lesson would claim something that did not happen. */
export function nothingLeft(id: VarId, pal: Pal, locked: readonly boolean[] = []): string {
  if (pal.colors.length > 0 && pal.colors.every((_, i) => locked[i])) return 'Every colour is locked, so nothing changed. Unlock one in its card.'
  if (id === 'fewer') return pal.colors.length > 2 ? 'The locked colours stay, so none can go.' : 'Two colours is the fewest a palette can have.'
  if (locked.some(Boolean)) return 'The unlocked colours cannot go further this way, and the locked ones stay.'
  if (pal.colors.every((c) => c.c < GREY) && (id === 'warmer' || id === 'cooler' || id === 'tint' || id === 'calmer')) return 'These are greys, so there is no hue to change.'
  switch (id) {
    case 'contrast': return valueRange(pal.colors) < SAME_VALUE ? 'These colours all have the same value, so there is nothing to spread. Look inside → Shape gives each its own.' : 'These values are as far apart as they go.'
    case 'bolder': return 'Already as vivid as these values allow.'
    case 'calmer': return 'There is hardly any chroma left to take away.'
    case 'lighter': return 'Already as light as they go.'
    case 'deeper': return 'Already as dark as they go.'
    case 'accent': return 'One colour already stands out as far as it can.'
    case 'tint': case 'warmer': case 'cooler': return 'These hues have already turned that way.'
  }
}
/** The same palette, colour by colour, within `by` in OKLab. */
export const sameLook = (a: readonly Oklch[], b: readonly Oklch[], by = 0.01): boolean => a.length === b.length && a.every((c, i) => deltaEOK(oklchToOklab(c), oklchToOklab(b[i]!)) < by)
/**
 * Whether a variation did what its name says. On screen, at its limit, it gives the same colours again. Fitting to a
 * press (`press`) shifts every colour by a hair each time, so there a difference nobody can see counts as none, and
 * Bolder counts only added chroma, More contrast only added range.
 */
export function didNothing(id: VarId, after: readonly Oklch[], before: readonly Oklch[], press = false): boolean {
  if (after.length !== before.length) return false
  if (!press) return sameLook(after, before, 0.0015)
  if (id === 'bolder') return after.every((c, i) => c.c - before[i]!.c < 0.005)
  if (id === 'contrast') return valueRange(after) - valueRange(before) < 0.5
  return sameLook(after, before)
}
/** Below this chroma a colour is a grey here. */
const GREY = 0.02
/** Values closer than this read as one. */
const SAME_VALUE = 2
const valueRange = (cs: readonly Oklch[]) => { const v = cs.map(valueOf); return Math.max(...v) - Math.min(...v) }

const norm = (h: number) => ((h % 360) + 360) % 360
const turn = (h: number, toward: number, by: number) => norm(h + ((((toward - h) % 360) + 540) % 360 - 180) * by)

/** A colour with this value (CIELAB L*), hue and chroma, chroma kept inside the screen's gamut. */
export function withValue(value: number, h: number, c: number, gamut: Gamut = 'srgb'): Oklch {
  let lo = 0, hi = 1
  let p: Oklch = { l: 0.5, c, h }
  for (let i = 0; i < 26; i++) {
    const l = (lo + hi) / 2
    p = { l, c: Math.min(c, cMax(l, h, gamut) * 0.98), h }
    if (valueOf(p) < value) lo = l; else hi = l
  }
  return p
}
/** `locked` matters only to Fewer colours: a locked colour is never the one that goes. */
export function vary(pal: Pal, id: VarId, gamut: Gamut = 'srgb', locked: readonly boolean[] = []): Pal {
  const cs = pal.colors, sh = pal.shares
  const keepValue = (p: Oklch, h: number, c: number) => withValue(valueOf(p), h, c, gamut)
  const withV = (v: number, h: number, c: number) => withValue(v, h, c, gamut)
  const map = (f: (p: Oklch, i: number) => Oklch): Pal => ({ colors: cs.map(f), shares: [...sh] })
  switch (id) {
    case 'warmer': return map((p) => keepValue(p, p.c < 0.02 ? p.h : turn(p.h, 55, 0.35), p.c))
    case 'cooler': return map((p) => keepValue(p, p.c < 0.02 ? p.h : turn(p.h, 245, 0.35), p.c))
    case 'calmer': return map((p) => keepValue(p, p.h, p.c * 0.55))
    case 'bolder': return map((p) => keepValue(p, p.h, Math.max(p.c * 1.6, 0.04)))
    case 'lighter': return map((p) => withV(valueOf(p) + (100 - valueOf(p)) * 0.38, p.h, p.c))
    case 'deeper': return map((p) => withV(valueOf(p) * 0.68, p.h, p.c))
    case 'contrast': {
      const v = cs.map(valueOf), mean = v.reduce((a, b) => a + b, 0) / v.length
      return map((p, i) => withV(Math.min(97, Math.max(6, mean + (v[i]! - mean) * 1.35)), p.h, p.c))
    }
    case 'fewer': return oneFewer(pal, locked)
    case 'tint': {
      const big = sh.indexOf(Math.max(...sh))
      const mh = cs[big]!.h
      return map((p, i) => (i === big || p.c < 0.015 ? p : keepValue(p, turn(p.h, mh, 0.3), p.c)))
    }
    case 'accent': {
      const small = sh.indexOf(Math.min(...sh))
      return map((p, i) => (i === small ? keepValue(p, p.h, Math.max(p.c * 1.8, 0.14)) : keepValue(p, p.h, p.c * 0.45)))
    }
  }
}

/** Six variations that each make a visible change to this palette. */
export function offer(pal: Pal): VarId[] {
  const cs = pal.colors
  if (!cs.length) return []
  const meanC = cs.reduce((a, p) => a + p.c, 0) / cs.length
  const v = cs.map(valueOf)
  const range = valueRange(pal.colors)
  const warm = cs.reduce((a, p, i) => a + Math.cos(((p.h - 55) * Math.PI) / 180) * p.c * (pal.shares[i] ?? 0), 0) > 0
  const meanV = v.reduce((a, b) => a + b, 0) / v.length
  const picks = [
    warm ? 'cooler' : 'warmer',
    meanC > 0.07 ? 'calmer' : 'bolder',
    range < 55 && range >= SAME_VALUE ? 'contrast' : meanV > 55 ? 'deeper' : 'lighter',
    'accent',
    'tint',
    cs.length > 3 ? 'fewer' : meanV > 55 ? 'deeper' : 'lighter',
  ].filter((x, i, a) => a.indexOf(x) === i) as VarId[]
  // Two picks can land on the same idea; top up from the rest so the row always holds six different ones.
  for (const id of ['lighter', 'deeper', 'contrast', 'calmer', 'bolder', 'fewer'] as const) {
    if (picks.length >= 6) break
    if (!picks.includes(id) && (id !== 'fewer' || cs.length > 2) && (id !== 'contrast' || range >= SAME_VALUE)) picks.push(id)
  }
  return picks
}
