// How the room shows a colour under the app's look: exact, as the grey of its value (squint), or as a colour-blind
// viewer may see it (See as). Pure, so it can be tested.
import { contrastRatio, fit, fromLinear, luminanceOf, rgbToOklch, simulate, toHex, type Gamut, type Oklch, type Rgb, type Vision } from '../../engine'

export interface Look { readonly squint: boolean; readonly vision: Vision }

const clip = (v: number) => Math.min(1, Math.max(0, v))

/**
 * Encoded RGB for `gamut` (the screen's: sRGB or Display P3). Squint gives the grey with the colour's luminance, so its
 * value (CIELAB L*) is the colour's. Simulations are defined on sRGB, so with one on the result is sRGB.
 */
export function shownRgb(p: Oklch, look: Look, gamut: Gamut): Rgb {
  if (look.squint) { const y = clip(luminanceOf(p)); return fromLinear([y, y, y]) }
  if (look.vision !== 'normal') return simulate(fit(p, 'srgb'), look.vision)
  return fit(p, gamut)
}

/** The CSS colour: exact Display P3 when the screen has it and no look is on, else hex. */
export function shownCss(p: Oklch, look: Look, gamut: Gamut): string {
  const rgb = shownRgb(p, look, gamut)
  if (gamut === 'p3' && !look.squint && look.vision === 'normal') return `color(display-p3 ${rgb.map((v) => v.toFixed(4)).join(' ')})`
  return toHex(rgb)
}

export const INK_DARK = 'rgba(0,0,0,.82)'
export const INK_LIGHT = 'rgba(255,255,255,.92)'

/** Text and marks drawn over a shown colour: dark over light colours (value above 60), light over dark ones. */
export function inkOn(rgb: Rgb, gamut: Gamut): string {
  // Whichever ink reads better, measured as WCAG contrast of the ink as drawn (black at .82 or white at .92 over the
  // colour, mixed as the browser mixes them). A value cut-off put white on mid colours such as terracotta (3.1 : 1).
  const s = gamut === 'srgb' ? rgb : fit(rgbToOklch(rgb, gamut), 'srgb')
  const dark = s.map((v) => v * 0.18) as unknown as Rgb
  const light = s.map((v) => 0.92 + 0.08 * v) as unknown as Rgb
  return contrastRatio(s, dark) >= contrastRatio(s, light) ? INK_DARK : INK_LIGHT
}

/** The ink for a colour as the room shows it. */
export function shownInk(p: Oklch, look: Look, gamut: Gamut): string {
  const g: Gamut = look.squint || look.vision !== 'normal' ? 'srgb' : gamut
  return inkOn(shownRgb(p, look, gamut), g)
}
