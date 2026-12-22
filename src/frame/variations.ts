// Named variations that work on any palette (from a sky, a leaf, a photo or a generator). Each changes one idea and
// keeps the others, so its name is its lesson: "Warmer" turns hues and keeps every value, so the picture still reads
// the same in grey.
import { cMax, deltaEOK, oklchToOklab, valueOf, type Gamut, type Oklch } from '../engine'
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
export function vary(pal: Pal, id: VarId, gamut: Gamut = 'srgb'): Pal {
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
    case 'fewer': {
      if (cs.length <= 2) return pal
      let bi = 0, bj = 1, bd = Infinity
      for (let i = 0; i < cs.length; i++) for (let j = i + 1; j < cs.length; j++) { const d = deltaEOK(oklchToOklab(cs[i]!), oklchToOklab(cs[j]!)); if (d < bd) { bd = d; bi = i; bj = j } }
      const keep = (sh[bi] ?? 0) >= (sh[bj] ?? 0) ? bi : bj, drop = keep === bi ? bj : bi
      return { colors: cs.filter((_, k) => k !== drop), shares: sh.map((s, k) => (k === keep ? s + (sh[drop] ?? 0) : s)).filter((_, k) => k !== drop) }
    }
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
  const range = Math.max(...v) - Math.min(...v)
  const warm = cs.reduce((a, p, i) => a + Math.cos(((p.h - 55) * Math.PI) / 180) * p.c * (pal.shares[i] ?? 0), 0) > 0
  const meanV = v.reduce((a, b) => a + b, 0) / v.length
  const picks = [
    warm ? 'cooler' : 'warmer',
    meanC > 0.07 ? 'calmer' : 'bolder',
    range < 55 ? 'contrast' : meanV > 55 ? 'deeper' : 'lighter',
    'accent',
    'tint',
    cs.length > 3 ? 'fewer' : meanV > 55 ? 'deeper' : 'lighter',
  ].filter((x, i, a) => a.indexOf(x) === i) as VarId[]
  // Two picks can land on the same idea; top up from the rest so the row always holds six different ones.
  for (const id of ['lighter', 'deeper', 'contrast', 'calmer', 'bolder', 'fewer'] as const) {
    if (picks.length >= 6) break
    if (!picks.includes(id) && (id !== 'fewer' || cs.length > 2)) picks.push(id)
  }
  return picks
}
