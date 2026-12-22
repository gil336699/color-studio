// The seven colour models as exact maps between a colour (gamma-encoded sRGB) and a 3D place, both ways.
// Forward (posOf) builds the solids; inverse (rgbAt) turns any 3D point back into its colour, so a knife plane at
// any angle shows the exact colour of every pixel it cuts (in JS here and in GLSL in cells.ts, kept alike).
// Inverse colours are "extended": outside the solid they leave 0..1 but stay smooth, so outlines interpolate well.
import { rgbToLabD65, rgbToOklab, type Rgb } from '../../engine'
import { linOfOklab, linOfXyz } from './cells'

export type V3 = [number, number, number]
export type ModelId = 'rgb' | 'cmy' | 'hsv' | 'cone' | 'hsl' | 'lab' | 'oklab'
export const MODEL_INDEX: Record<ModelId, number> = { rgb: 0, cmy: 1, hsv: 2, cone: 3, hsl: 4, lab: 5, oklab: 6 }
const wrap = (h: number) => ((h % 360) + 360) % 360

export function hsvOf([r, g, b]: Rgb): V3 {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn
  let h = 0
  if (d > 1e-9) h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4
  return [wrap(h * 60), mx > 0 ? d / mx : 0, mx]
}
export function hslOf(rgb: Rgb): V3 {
  const [h] = hsvOf(rgb)
  const mx = Math.max(...rgb), mn = Math.min(...rgb), l = (mx + mn) / 2, d = mx - mn
  return [h, d < 1e-9 ? 0 : d / (1 - Math.abs(2 * l - 1)), l]
}
export function hsvToRgb(h: number, s: number, v: number): Rgb {
  const f = (n: number) => { const k = (n + h / 60) % 6; return v - v * s * Math.max(0, Math.min(k, 4 - k, 1)) }
  return [f(5), f(3), f(1)]
}
export function hslToRgb(h: number, s: number, l: number): Rgb {
  const a = s * Math.min(l, 1 - l)
  const f = (n: number) => { const k = (n + h / 30) % 12; return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)) }
  return [f(0), f(8), f(4)]
}
export const K = 2 / Math.sqrt(3)
export const polar = (deg: number, r: number, y: number): V3 => [Math.cos((deg * Math.PI) / 180) * r, y, Math.sin((deg * Math.PI) / 180) * r]

export function posOf(model: ModelId, rgb: Rgb): V3 {
  const [r, g, b] = rgb
  switch (model) {
    case 'rgb': return [((2 * r - g - b) / Math.sqrt(6)) * K, ((r + g + b) / Math.sqrt(3)) * K - 1, ((g - b) / Math.SQRT2) * K]
    case 'cmy': { const c = 1 - r, m = 1 - g, y = 1 - b; return [((2 * c - m - y) / Math.sqrt(6)) * K, ((c + m + y) / Math.sqrt(3)) * K - 1, ((m - y) / Math.SQRT2) * K] }
    case 'hsv': { const [h, s, v] = hsvOf(rgb); return polar(h, s * 0.95, v * 2 - 1) }
    case 'cone': { const [h, s, v] = hsvOf(rgb); return polar(h, s * v * 0.95, v * 2 - 1) }
    case 'hsl': { const [h, s, l] = hslOf(rgb); return polar(h, s * (1 - Math.abs(2 * l - 1)) * 0.95, l * 2 - 1) }
    case 'lab': { const [L, a, bb] = rgbToLabD65(rgb); return [a / 110, L / 50 - 1, bb / 110] }
    case 'oklab': { const [L, a, bb] = rgbToOklab(rgb); return [a * 3.3, L * 2 - 1, bb * 3.3] }
  }
}

const enc1 = (c: number) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055)
const encExt = (c: number) => (c < 0 ? -enc1(-c) : enc1(c))
function labToLin(L: number, a: number, b: number): V3 {
  const fy = (L + 16) / 116, fx = fy + a / 500, fz = fy - b / 200
  const inv = (t: number) => (t > 6 / 29 ? t * t * t : (t - 16 / 116) / 7.787)
  return linOfXyz([0.95047 * inv(fx), inv(fy), 1.08883 * inv(fz)])
}
/** The colour at a 3D place in a model (extended outside the solid). */
export function rgbAt(model: ModelId, [x, y, z]: V3): Rgb {
  if (model === 'rgb' || model === 'cmy') {
    const S = ((y + 1) * Math.sqrt(3)) / K, A = (x * Math.sqrt(6)) / K, C = (z * Math.SQRT2) / K
    const r = (S + A) / 3, g = (S - r + C) / 2, b = (S - r - C) / 2
    return model === 'rgb' ? [r, g, b] : [1 - r, 1 - g, 1 - b]
  }
  const h = wrap((Math.atan2(z, x) * 180) / Math.PI), rad = Math.hypot(x, z)
  // Round models: past the side wall the colour is pushed out of range (toward its nearer end) by the distance past it,
  // so the edge is clean even where every saturation is one colour (black at the bottom, white at HSL's top).
  const out = (c: Rgb, k: number): Rgb => { const e = 2 * Math.max(0, rad - k), lo = Math.min(...c), hi = Math.max(...c), d = lo <= 1 - hi ? -e : e; return [c[0] + d, c[1] + d, c[2] + d] }
  const sat = (k: number) => (k > 1e-5 ? Math.min(1, rad / k) : 0)
  if (model === 'hsv') { const v = (y + 1) / 2; return out(hsvToRgb(h, sat(0.95), v), 0.95) }
  if (model === 'cone') { const v = (y + 1) / 2, k = 0.95 * Math.max(0, v); return out(hsvToRgb(h, sat(k), v), k) }
  if (model === 'hsl') { const l = (y + 1) / 2, k = 0.95 * Math.max(0, 1 - Math.abs(2 * l - 1)); return out(hslToRgb(h, sat(k), l), k) }
  const lin = model === 'lab' ? labToLin((y + 1) * 50, x * 110, z * 110) : linOfOklab([(y + 1) / 2, x / 3.3, z / 3.3])
  return [encExt(lin[0]), encExt(lin[1]), encExt(lin[2])]
}
/** How far inside 0..1 a colour is (negative outside): the solid's edge is where this is zero. */
export const inside = (c: Rgb) => Math.min(c[0], c[1], c[2], 1 - c[0], 1 - c[1], 1 - c[2])

export const MODELS: { id: ModelId; label: string; title: string; text: string; labels: [string, V3][] }[] = [
  { id: 'rgb', label: 'RGB', title: 'RGB cube: three lights', text: 'How screens make colour. The cube stands on its black corner, so the greys run up the middle. Equal RGB steps are not equal steps of lightness: press S, or tap Reads in grey, to see it.',
    labels: [['White', [0, 1.14, 0]], ['Black', [0, -1.14, 0]], ['Red', polar(0, 1.08, -0.33)], ['Green', polar(120, 1.08, -0.33)], ['Blue', polar(240, 1.08, -0.33)]] },
  { id: 'cmy', label: 'CMY', title: 'CMY cube: inks take light away', text: 'The same cube upside down: no ink is white, all three inks make the dark top. Presses add black (K) because three inks make a dark brown, not black.',
    labels: [['No ink', [0, -1.14, 0]], ['All inks', [0, 1.14, 0]], ['Cyan', polar(180, 1.08, -0.33)], ['Magenta', polar(300, 1.08, -0.33)], ['Yellow', polar(60, 1.08, -0.33)]] },
  { id: 'hsv', label: 'HSV', title: 'HSV cylinder: easy to pick, wrong about light', text: 'Hue around, saturation out, value up. Its "value" is only the brightest of R, G and B, so yellow and blue share a value but not a lightness.',
    labels: [['Value ↑', [0, 1.16, 0]], ['Saturation →', polar(90, 1.12, 1.0)]] },
  { id: 'cone', label: 'HSV cone', title: 'HSV cone: the honest shape', text: 'Dark colours cannot be very colourful, so the cylinder narrows to black. Every picker square is a slice of this cone, stretched to fill a square.',
    labels: [['Value ↑', [0, 1.16, 0]], ['Black', [0, -1.14, 0]]] },
  { id: 'hsl', label: 'HSL', title: 'HSL double cone: CSS hsl()', text: 'Lightness 50 % holds every pure hue, so white and black are points. But hsl() yellow is far lighter than blue: HSL lightness is not what the eye sees.',
    labels: [['White', [0, 1.14, 0]], ['Black', [0, -1.14, 0]]] },
  { id: 'lab', label: 'CIELAB', title: 'CIELAB (1976): built on how people judge colour', text: 'Height is L*, a lightness scale fitted to how people judge greys, so each level is one grey in grayscale. Vivid colours can look much lighter than their level (see “looks like”). The solid leans: screens make a light vivid yellow but only a dark vivid blue.',
    labels: [['L* ↑', [0, 1.14, 0]], ['+a* rose', [1.1, 0, 0]], ['−a* teal', [-1.1, 0, 0]], ['+b* ochre', [0, 0, 1.1]], ['−b* blue', [0, 0, -1.1]]] },
  { id: 'oklab', label: 'OKLab', title: 'OKLab (2020): even hues', text: 'Like CIELAB, height is lightness, but hues stay truer as they lighten, so blends and steps look smoother. The a and b axes are directions to measure along, not the eye’s red–green and yellow–blue: +a is rose, −a teal. Color Studio works in OKLCH, its round form.',
    labels: [['L ↑', [0, 1.14, 0]], ['+a rose', [1.1, 0, 0]], ['−a teal', [-1.1, 0, 0]], ['+b ochre', [0, 0, 1.1]], ['−b blue', [0, 0, -1.1]]] },
]
