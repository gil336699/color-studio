// What a coat pattern looks like as it shrinks, from marks you can see down to the spacing inside a feather.
//  · bigger than about 0.4 mm: you see the marks from arm's length (a 20/20 eye resolves about 2′ per light-dark
//    pair: 0.35 mm at arm's length, 0.15 mm at reading distance);
//  · smaller than about 0.1 mm: your eye can't separate them, so their colours mix (like the dots in a pointillist painting);
//  · below about 1.5 µm the pattern stands for a sponge of keratin and air, as inside a feather barb. Too coarse for
//    light to "feel" its spacing, it scatters every colour: white, like a swan or snow;
//  · at about 150–300 nm the spacing picks one colour: reflection is strongest near λ ≈ 2 · n · d (n ≈ 1.25 for about
//    40 % keratin, 60 % air, as Dufresne et al. fitted). That is how a jay's feather is blue with no blue pigment (Prum; Dufresne et al. 2009). The
//    pattern is the same picture, not the same mechanism: feathers form by phase separation (note 27, §5.4).
import { LAMBDA, surfaceXyz, xyzToLinear } from './spectral'

export const N_AVG = 1.25
/** The wavelength (nm) a sponge with spacing d (nm) reflects most. */
export const peakNm = (dNm: number) => 2 * N_AVG * dNm

/** Linear sRGB of a keratin–air sponge with spacing d (nm), in daylight. */
export function structural(dNm: number): [number, number, number] {
  const lp = peakNm(dNm)
  const t = Math.min(1, Math.max(0, (520 - dNm) / 200)) // 0 = too coarse (white), 1 = one strong peak
  const g = (l: number, mu: number) => Math.exp(-0.5 * ((l - mu) / (0.075 * mu)) ** 2)
  const R = LAMBDA.map((l) => (1 - t) * 0.82 + t * (0.05 + 0.55 * g(l, lp) + 0.14 * g(l, lp / 2)))
  const lin = xyzToLinear(surfaceXyz(R), 'srgb')
  return [Math.max(0, lin[0]), Math.max(0, lin[1]), Math.max(0, lin[2])]
}

/** A plain colour word for a reflection peak. */
export function peakWord(lp: number): string {
  if (lp < 380) return 'ultraviolet (birds see it, we don’t)'
  if (lp < 440) return 'violet'
  if (lp < 495) return 'blue'
  if (lp < 520) return 'turquoise'
  if (lp < 565) return 'green'
  if (lp < 590) return 'yellow'
  if (lp < 625) return 'orange'
  if (lp < 780) return 'red'
  return 'infrared (no colour we can see)'
}

/** The spacing (nm) for a place on the Size scale (0 = as grown, about 4 mm; 1 = 120 nm). Each stage gets its own stretch. */
// Most of the scale goes where something changes on screen: the marks you can see (0 to 0.3, up to five copies),
// the blur as they mix in the eye (to 0.42), then a short run through the sizes where nothing new shows, then the
// colours a feather's spacing makes (0.68 to 0.95 is the rainbow, red to violet) and ultraviolet at the end.
const KEYS: readonly (readonly [number, number])[] = [[0, 4e6], [0.3, 8e5], [0.42, 8e4], [0.5, 1500], [0.6, 600], [0.68, 320], [0.95, 150], [1, 120]]
export function spacingAt(u: number): number {
  const x = Math.max(0, Math.min(1, u))
  for (let i = 0; i < KEYS.length - 1; i++) {
    const [u0, d0] = KEYS[i]!, [u1, d1] = KEYS[i + 1]!
    if (x <= u1) return d0 * (d1 / d0) ** ((x - u0) / (u1 - u0))
  }
  return 120
}

/** The marks' spacing as grown, about 4 mm. */
export const GROWN_NM = 4e6

const EYE_START = 4e5, EYE_END = 8e4
const smooth = (x: number) => { const c = Math.max(0, Math.min(1, x)); return c * c * (3 - 2 * c) }
/** How far the marks have mixed in the eye (0–1), and how far pigment has given way to a keratin sponge (0–1). */
export function mixes(dNm: number): { eye: number; feather: number } {
  // Marks start to blur from arm's length near 0.4 mm and are fully mixed near 0.08 mm (log scale between).
  return { eye: smooth(Math.log(EYE_START / dNm) / Math.log(EYE_START / EYE_END)), feather: smooth((1500 - dNm) / 1000) }
}

/** What the Size scale shows at this spacing, in words. */
export function sizeWords(dNm: number): string {
  const { eye } = mixes(dNm)
  const um = dNm / 1000, mm = dNm / 1e6
  const lp = peakNm(dNm)
  const apart = `Marks ${mm >= 1 ? `${mm.toFixed(1)} mm` : `${(mm * 1000).toFixed(0)} µm`} apart`
  if (dNm >= EYE_START) return `${apart}.`
  if (dNm > 1e5) return eye < 0.5 ? `${apart}: from arm’s length they start to blur, so the colours begin to mix.` : `${apart}: too small to see from arm’s length, so the colours mix in your eye, like the dots in a painting.`
  if (dNm > 1500) return `Marks ${um.toFixed(0)} µm apart: far too small to see, so the colours mix in your eye.`
  if (dNm > 520) return `${dNm.toFixed(0)} nm apart: a sponge of keratin and air, as in a feather. Too coarse to pick one colour, it scatters them all: white.`
  // Its main reflection is past red here; the faint second one, at half the wavelength, is what shows.
  if (lp >= 780) return `${dNm.toFixed(0)} nm apart: the sponge reflects mostly infrared, which we can’t see, and a faint ${peakWord(lp / 2)}.`
  return `${dNm.toFixed(0)} nm apart: light reflects most at about 2 × 1.25 × ${dNm.toFixed(0)} ≈ ${lp.toFixed(0)} nm, ${peakWord(lp)}${lp >= 440 && lp < 495 ? ', the blue of a jay’s feather' : ''}.`
}
