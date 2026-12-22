// Spectral colour: light as an amount at each wavelength, turned into the colour a person sees with the CIE 1931
// standard observer. Everything natural here (sky, flame, leaf) is computed this way, so the colours come from physics,
// not from a hand-picked table.
import { mul, xyzToOklab, oklabToOklch, SPACES, type Oklab, type Oklch } from '../engine'

/** Wavelengths in nm, 380 to 780 in 10 nm steps (41 samples): enough for smooth natural spectra, and the red tail matters for low-temperature glows. */
export const LAMBDA: readonly number[] = Array.from({ length: 41 }, (_, i) => 380 + i * 10)
export const DL = 10

const lobe = (l: number, mu: number, s1: number, s2: number) => { const t = (l - mu) / (l < mu ? s1 : s2); return Math.exp(-0.5 * t * t) }
/**
 * CIE 1931 2° colour-matching functions, from Wyman, Sloan and Shirley's multi-lobe fit (JCGT 2013, Table 1). The fit
 * is within 1.5 % of peak of the tabulated functions (RMS 0.2-0.5 %), but falls short past about 680 nm, so glows below
 * about 1,500 K come out a little less red (xy off by 0.006-0.015). Free of table licensing.
 */
export function cmf(l: number): [number, number, number] {
  return [
    1.056 * lobe(l, 599.8, 37.9, 31.0) + 0.362 * lobe(l, 442.0, 16.0, 26.7) - 0.065 * lobe(l, 501.1, 20.4, 26.2),
    0.821 * lobe(l, 568.8, 46.9, 40.5) + 0.286 * lobe(l, 530.9, 16.3, 31.1),
    1.217 * lobe(l, 437.0, 11.8, 36.0) + 0.681 * lobe(l, 459.0, 26.0, 13.8),
  ]
}
export const CMF: readonly (readonly [number, number, number])[] = LAMBDA.map(cmf)

/** A spectrum to CIE XYZ (unnormalised: sum of S × cmf × Δλ). */
export function toXyz(s: readonly number[]): [number, number, number] {
  let x = 0, y = 0, z = 0
  for (let i = 0; i < LAMBDA.length; i++) { const c = CMF[i]!, v = s[i] ?? 0; x += v * c[0]; y += v * c[1]; z += v * c[2] }
  return [x * DL, y * DL, z * DL]
}

/** Planck's law: spectral radiance of a black body at temperature T (kelvin), at wavelength l (nm), in W·sr⁻¹·m⁻³ ×1e-12. */
export function planck(l: number, T: number): number {
  const m = l * 1e-9
  const c1 = 1.191042972e-16, c2 = 1.4387769e-2 // 2hc², hc/k
  return (c1 / (m ** 5 * (Math.exp(c2 / (m * T)) - 1))) * 1e-12
}
export const blackbody = (T: number): number[] => LAMBDA.map((l) => planck(l, T))

/** Bradford chromatic adaptation from one white to another (both XYZ), the same transform ICC profiles use. */
const BRAD = [[0.8951, 0.2664, -0.1614], [-0.7502, 1.7135, 0.0367], [0.0389, -0.0685, 1.0296]] as const
const BRAD_INV = [[0.9869929, -0.1470543, 0.1599627], [0.4323053, 0.5183603, 0.0492912], [-0.0085287, 0.0400428, 0.9684867]] as const
const m3 = (m: readonly (readonly number[])[], v: readonly number[]): [number, number, number] =>
  [m[0]![0]! * v[0]! + m[0]![1]! * v[1]! + m[0]![2]! * v[2]!, m[1]![0]! * v[0]! + m[1]![1]! * v[1]! + m[1]![2]! * v[2]!, m[2]![0]! * v[0]! + m[2]![1]! * v[1]! + m[2]![2]! * v[2]!]
export function adapt(xyz: readonly number[], from: readonly number[], to: readonly number[]): [number, number, number] {
  const a = m3(BRAD, xyz), f = m3(BRAD, from), t = m3(BRAD, to)
  return m3(BRAD_INV, [a[0] * (t[0] / f[0]), a[1] * (t[1] / f[1]), a[2] * (t[2] / f[2])])
}
export const D65: readonly [number, number, number] = [0.95047, 1, 1.08883]

/** Daylight for surface colours: a 6500 K glow, whose white is then adapted exactly to D65 (so white paper stays white). */
const DAY = blackbody(6504)
const DAY_W = toXyz(DAY)
/** XYZ (D65, Y of white = 1) of a surface with reflectance R(λ) under daylight, seen by an eye adapted to that light. */
export function surfaceXyz(R: readonly number[], light: readonly number[] = DAY): [number, number, number] {
  const w = light === DAY ? DAY_W : toXyz(light)
  const s = toXyz(LAMBDA.map((_, i) => (R[i] ?? 0) * (light[i] ?? 0)))
  return adapt([s[0] / w[1], s[1] / w[1], s[2] / w[1]], [w[0] / w[1], 1, w[2] / w[1]], D65)
}

export const xyzToOklch = (xyz: readonly number[]): Oklch => oklabToOklch(xyzToOklab([xyz[0]!, xyz[1]!, xyz[2]!]))
export const xyzToLab = (xyz: readonly number[]): Oklab => xyzToOklab([xyz[0]!, xyz[1]!, xyz[2]!])
/** Linear display RGB (sRGB or P3 primaries) from XYZ. */
export const xyzToLinear = (xyz: readonly number[], gamut: 'srgb' | 'p3' = 'srgb') => mul(SPACES[gamut].fromXyz, [xyz[0]!, xyz[1]!, xyz[2]!])

/** Chromaticity (x, y) of a black body: where a glowing thing of that temperature sits on the colour map. */
export function blackbodyXy(T: number): [number, number] {
  const [X, Y, Z] = toXyz(blackbody(T)); const s = X + Y + Z
  return [X / s, Y / s]
}

/** Khronos PBR Neutral tone mapping (2024; adapted from github.com/KhronosGroup/ToneMapping, Apache 2.0): keeps hues and base colours true, soft-clips only the highlights. */
export function pbrNeutral(c: [number, number, number]): [number, number, number] {
  const startCompression = 0.8 - 0.04, desaturation = 0.15
  const x = Math.min(c[0], c[1], c[2])
  const offset = x < 0.08 ? x - 6.25 * x * x : 0.04
  let r = c[0] - offset, g = c[1] - offset, b = c[2] - offset
  const peak = Math.max(r, g, b)
  if (peak < startCompression) return [r, g, b]
  const d = 1 - startCompression
  const newPeak = 1 - (d * d) / (peak + d - startCompression)
  r *= newPeak / peak; g *= newPeak / peak; b *= newPeak / peak
  const f = 1 - 1 / (desaturation * (peak - newPeak) + 1)
  return [r + (newPeak - r) * f, g + (newPeak - g) * f, b + (newPeak - b) * f]
}

/** GLSL twin of pbrNeutral. */
export const PBR_NEUTRAL_GLSL = `
vec3 pbrNeutral(vec3 color) {
  const float startCompression = 0.8 - 0.04;
  const float desaturation = 0.15;
  float x = min(color.r, min(color.g, color.b));
  float offset = x < 0.08 ? x - 6.25 * x * x : 0.04;
  color -= offset;
  float peak = max(color.r, max(color.g, color.b));
  if (peak < startCompression) return color;
  const float d = 1. - startCompression;
  float newPeak = 1. - d * d / (peak + d - startCompression);
  color *= newPeak / peak;
  float g = 1. - 1. / (desaturation * (peak - newPeak) + 1.);
  return mix(color, newPeak * vec3(1, 1, 1), g);
}`
