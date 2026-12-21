// What the CMYK mode shows for a palette: each colour's inks for the chosen press profile, how it would print, and
// whether it fits the press gamut. Filled in from the engine's CMYK model.
import { fit, toHex, type Hex, type PrintModel, type Swatch } from '../engine'

export interface PrintColor {
  readonly cmyk: readonly [number, number, number, number]
  /** The printed colour, as near as a screen can show it. */
  readonly printedHex: Hex
  /** True when the press can print it within one ΔE2000 unit. */
  readonly fits: boolean
  /** ΔE2000 between the colour and its print. */
  readonly shift: number
}

export interface PrintCheck {
  readonly profile: string
  readonly colors: readonly PrintColor[]
}

// Separations are cached per model and per swatch. A drag makes a new swatch for the one colour it moves and keeps the
// others as they are, so only that one is separated again: about 12 times less work per move with 12 colours.
const cache = new WeakMap<PrintModel, WeakMap<Swatch, PrintColor>>()

/** One colour's inks and print under a press model, worked out once per swatch. */
export function printColor(model: PrintModel, sw: Swatch): PrintColor {
  let byModel = cache.get(model)
  if (!byModel) { byModel = new WeakMap(); cache.set(model, byModel) }
  const hit = byModel.get(sw)
  if (hit) return hit
  const x = model.separate(sw.lch)
  const out: PrintColor = { cmyk: x.cmyk, printedHex: toHex(fit(x.printed, 'srgb')), fits: x.fits, shift: x.shift }
  byModel.set(sw, out)
  return out
}
