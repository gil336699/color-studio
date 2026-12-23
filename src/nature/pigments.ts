// Nature's paint box for invented animals: the pigments and structures animal coats are actually made of, and the ways
// real animals combine them. From research note 28 (measured palettes of 35 animals in Gil's reference pictures, and
// colours computed from published pigment absorption spectra on a white base):
//   eumelanin: black to dark brown;  pheomelanin: rust, red-brown and tan;
//   carotenoids (from food) and pteridines: yellow, orange and red;  crustacyanin: blue-violet;
//   structural colour: blue (no blue pigment), and green where blue lies under a yellow pigment;  white: scattering.
// How they are combined (the measured rules):
//   warning colours (defended animals): a near-black in 8 of 13, with about 28 % of the coat, and one vivid colour;
//     value spread about 72 L* (the widest);
//   warm ladders: every colour within 60° of hue, between red-brown and yellow, stepping down in value (giraffe, crabs);
//   blue with a warm partner: 9 of 24 animals with a strong blue also carry a strong yellow or orange, 100–170° away;
//   camouflage: low chroma (median 0.04), value spread about 53 L*.
import type { Rng } from '../../vendor/voronoi-studio/src/voronoi/random'
import { oklchToRgb, toHex } from '../engine'
import type { Family, Palette } from './genome'

type R = readonly [number, number]
interface Pigment { readonly name: string; readonly l: R; readonly c: R; readonly h: R }
const P = (name: string, l: R, c: R, h: R): Pigment => ({ name, l, c, h })
export const PIGMENTS = {
  black: P('eumelanin, dense', [0.16, 0.24], [0.01, 0.03], [50, 70]),
  brown: P('eumelanin', [0.3, 0.4], [0.04, 0.07], [55, 70]),
  rust: P('pheomelanin', [0.5, 0.66], [0.08, 0.13], [55, 72]),
  yellow: P('carotenoid yellow', [0.82, 0.9], [0.15, 0.18], [95, 105]),
  orange: P('carotenoid or pteridine orange', [0.7, 0.78], [0.15, 0.19], [55, 70]),
  red: P('red carotenoid or pteridine', [0.55, 0.66], [0.16, 0.2], [25, 40]),
  blue: P('structural blue', [0.45, 0.62], [0.12, 0.18], [240, 265]),
  violet: P('crustacyanin blue-violet', [0.46, 0.55], [0.15, 0.19], [262, 278]),
  green: P('blue under yellow', [0.62, 0.72], [0.13, 0.17], [140, 155]),
  white: P('white (scattering)', [0.93, 0.97], [0.005, 0.02], [85, 100]),
} as const
type Name = keyof typeof PIGMENTS
// Warning colours are one long-wave hue (yellow, orange, red) in most defended animals; blue and green poison frogs
// are among the exceptions.
const WARN: readonly [Name, number][] = [['yellow', 0.34], ['orange', 0.24], ['red', 0.24], ['blue', 0.12], ['green', 0.06]]
const weighted = (rng: Rng, xs: readonly [Name, number][]): Name => {
  let x = rng()
  for (const [n, p] of xs) { if ((x -= p) < 0) return n }
  return xs[0]![0]
}

const at = (rng: Rng, [a, b]: R) => a + (b - a) * rng()
const lch = (l: number, c: number, h: number) => toHex(oklchToRgb({ l, c, h }))
export function pigmentColour(rng: Rng, p: Pigment): string { return lch(at(rng, p.l), at(rng, p.c), at(rng, p.h)) }
const of = (rng: Rng, n: Name) => pigmentColour(rng, PIGMENTS[n])

export type Strategy = 'warning' | 'ladder' | 'blue-warm' | 'camouflage'

/** n colours (2 or 3), ground first, combined in one of the four ways seen in our 35 measured animals. */
export function paintBox(rng: Rng, n: number, strategy: Strategy): string[] {
  switch (strategy) {
    case 'warning': {
      // One vivid colour and a near-black; with three, a white or a second vivid colour as the ring between.
      const v = weighted(rng, WARN), dark = of(rng, 'black'), bright = of(rng, v)
      if (n < 3) return rng() < 0.6 ? [bright, dark] : [dark, bright]
      const mid = rng() < 0.5 ? of(rng, 'white') : of(rng, weighted(rng, WARN.filter(([x]) => x !== v)))
      return rng() < 0.6 ? [bright, mid, dark] : [dark, mid, bright]
    }
    case 'ladder': {
      // Three steps of one warm family, light to dark (a pale net, rust patches, dark hearts).
      const h = at(rng, [45, 85]), spread = at(rng, [10, 25])
      const light = lch(at(rng, [0.8, 0.9]), at(rng, [0.04, 0.1]), h + spread)
      const midC = lch(at(rng, [0.5, 0.62]), at(rng, [0.09, 0.13]), h)
      const dark = lch(at(rng, [0.24, 0.34]), at(rng, [0.04, 0.08]), h - spread)
      return n < 3 ? [light, rng() < 0.5 ? midC : dark] : [light, midC, dark]
    }
    case 'blue-warm': {
      // Measured: 141–170° apart in 7 of 9 animals, and the blue is the darker of the two in 8 of 9 (a deep blue, a bright warm).
      const deep = { ...PIGMENTS[rng() < 0.75 ? 'blue' : 'violet'], l: [0.38, 0.46] as R }
      const bright = { ...PIGMENTS[rng() < 0.6 ? 'yellow' : 'orange'] }
      const blue = pigmentColour(rng, deep), warm = pigmentColour(rng, { ...bright, l: [Math.max(0.72, bright.l[0]), bright.l[1]] })
      if (n < 3) return rng() < 0.5 ? [warm, blue] : [blue, warm]
      return rng() < 0.5 ? [warm, blue, of(rng, 'black')] : [of(rng, 'white'), warm, blue]
    }
    case 'camouflage': {
      // Greys, browns and olives, low chroma, a wide value step.
      const h = at(rng, [60, 110])
      const light = lch(at(rng, [0.72, 0.86]), at(rng, [0.01, 0.05]), h)
      const midC = lch(at(rng, [0.48, 0.6]), at(rng, [0.02, 0.05]), h + at(rng, [-15, 15]))
      const dark = lch(at(rng, [0.22, 0.34]), at(rng, [0.01, 0.04]), h)
      return n < 3 ? [light, dark] : [light, midC, dark]
    }
  }
}

/** How often each way turns up when the die is thrown (bold coats are the fun ones, but camouflage is real too). */
const ODDS: readonly [Strategy, number][] = [['warning', 0.35], ['ladder', 0.25], ['blue-warm', 0.22], ['camouflage', 0.18]]
export function pickStrategy(rng: Rng): Strategy {
  let x = rng()
  for (const [s, p] of ODDS) { if ((x -= p) < 0) return s }
  return 'warning'
}

/** The die's palette: a way of combining, then colours from the paint box. */
export const pigmentKit: Palette = (rng: Rng, n: number, family: Family) => {
  void family
  return paintBox(rng, n, pickStrategy(rng))
}
