// Pixel painting for the flat views, and the colour a swatch is shown in. Pure functions on ImageData, so they can be
// tested without a browser. Colours outside the palette's gamut are left transparent: the empty space is the wall.
import { fit, oklabToLinear, oklabToXyz, simulate, toHex, toLinear, fromLinear, oklchToOklab, parseHex, valueGray, type Gamut, type Oklab, type Rgb, type Swatch, type Vision } from '../engine'

export interface Look { vision: Vision; squint: boolean }

/** True when this browser can draw Display P3 on this screen. */
export const screenP3 = (): boolean => typeof window !== 'undefined' && !!window.matchMedia?.('(color-gamut: p3)').matches

const clip = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v)

/**
 * An OKLab colour as encoded RGB for a canvas in `space`, after the look (colour-blind simulation or squint grey).
 * Simulations are defined on sRGB, so with a look on the result is always sRGB.
 */
export function displayRgb(lab: Oklab, space: Gamut, look: Look): Rgb {
  // The grey with the colour's luminance, so its CIELAB L*: what a black-and-white photo shows.
  if (look.squint) { const y = clip(oklabToXyz(lab)[1]); return fromLinear([y, y, y]) }
  if (look.vision !== 'normal') {
    const lin = oklabToLinear(lab, 'srgb')
    return simulate(fromLinear([clip(lin[0]), clip(lin[1]), clip(lin[2])]), look.vision)
  }
  const lin = oklabToLinear(lab, space)
  return fromLinear([clip(lin[0]), clip(lin[1]), clip(lin[2])])
}

/** Is an OKLab colour inside a gamut (by a hair of tolerance)? */
export function inside(lab: Oklab, gamut: Gamut): boolean {
  const l = oklabToLinear(lab, gamut)
  return l[0] >= -1e-6 && l[0] <= 1 + 1e-6 && l[1] >= -1e-6 && l[1] <= 1 + 1e-6 && l[2] >= -1e-6 && l[2] <= 1 + 1e-6
}

function put(img: ImageData, i: number, rgb: Rgb) {
  img.data[i] = Math.round(rgb[0] * 255)
  img.data[i + 1] = Math.round(rgb[1] * 255)
  img.data[i + 2] = Math.round(rgb[2] * 255)
  img.data[i + 3] = 255
}

/** The top view: the disc of every colour at lightness `l`, a and b from −maxC to maxC, b up. */
export function paintWheel(img: ImageData, l: number, isIn: (lab: Oklab) => boolean, space: Gamut, look: Look, maxC: number): number {
  const { width: w, height: h } = img
  const r = Math.min(w, h) / 2
  let filled = 0
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const a = ((x + 0.5 - w / 2) / r) * maxC, b = (-(y + 0.5 - h / 2) / r) * maxC
    const i = (y * w + x) * 4
    const lab: Oklab = [l, a, b]
    if (a * a + b * b <= maxC * maxC && isIn(lab)) { put(img, i, displayRgb(lab, space, look)); filled++ } else img.data[i + 3] = 0
  }
  return filled
}

/** The side view: every colour of one hue, chroma 0 to maxC left to right, lightness 1 to 0 top to bottom. */
export function paintSlice(img: ImageData, hue: number, isIn: (lab: Oklab) => boolean, space: Gamut, look: Look, maxC: number): number {
  const { width: w, height: h } = img
  const ca = Math.cos((hue * Math.PI) / 180), sa = Math.sin((hue * Math.PI) / 180)
  let filled = 0
  for (let y = 0; y < h; y++) {
    const l = 1 - (y + 0.5) / h
    for (let x = 0; x < w; x++) {
      const c = ((x + 0.5) / w) * maxC
      const lab: Oklab = [l, c * ca, c * sa]
      const i = (y * w + x) * 4
      if (isIn(lab)) { put(img, i, displayRgb(lab, space, look)); filled++ } else img.data[i + 3] = 0
    }
  }
  return filled
}

/** The CSS colour a swatch is shown in: exact Display P3 when it needs it and the screen has it, else hex. */
export function cssOf(sw: Swatch, look: Look, gamut: Gamut): string {
  if (look.squint || look.vision !== 'normal') {
    const rgb = parseHex(sw.hex) ?? [0, 0, 0]
    return toHex(look.squint ? valueGray(rgb) : simulate(rgb, look.vision))
  }
  if (gamut === 'p3' && screenP3()) {
    const p = fit(sw.lch, 'p3')
    if (toHex(fit(sw.lch, 'srgb')) !== toHex(p) || !inside(oklchToOklab(sw.lch), 'srgb')) return `color(display-p3 ${p.map((v) => v.toFixed(4)).join(' ')})`
  }
  return sw.hex
}

/** Encoded sRGB of a swatch after the look, for canvas fills. */
export function rgbOf(sw: Swatch, look: Look): Rgb {
  const rgb = parseHex(sw.hex) ?? [0, 0, 0]
  if (look.squint) return valueGray(rgb)
  return look.vision === 'normal' ? rgb : simulate(rgb, look.vision)
}

/** Linear-light luminance-free helper for drawing dark or light marks over a colour. */
export const isLight = (rgb: Rgb): boolean => { const l = toLinear(rgb); return 0.2126 * l[0] + 0.7152 * l[1] + 0.0722 * l[2] > 0.25 }
