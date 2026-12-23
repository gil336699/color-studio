// Which colour does which job on the small interface card in In use: background, surface, text, main button, accent.
// Named roles win; without them, value and chroma decide. Text sits on the surface, so the surface must let it be read.
import { contrastRatio, parseHex, valueOf, type Swatch } from '../engine'

export interface UiRoles { bg: Swatch; surface: Swatch; text: Swatch; main: Swatch; accent: Swatch; /** The text's contrast on the surface it sits on. */ ratio: number }

/** WCAG 2's floor for body text. */
export const AA = 4.5

const rgb = (s: Swatch) => parseHex(s.hex) ?? [0, 0, 0]

export function uiRoles(colors: readonly Swatch[]): UiRoles | null {
  const light = [...colors].sort((a, b) => valueOf(b.lch) - valueOf(a.lch))
  const role = (r: string) => colors.find((s) => s.role === r)
  const bg = role('Background') ?? light[0], text = role('Text') ?? light[light.length - 1]
  if (!bg || !text) return null
  const reads = (s: Swatch) => contrastRatio(rgb(text), rgb(s))
  // The next lightest colour, unless the text can't be read on it: then the card stays on the background's colour.
  const next = light.find((s) => s !== bg && s !== text)
  const surface = role('Surface') ?? (next && reads(next) >= AA ? next : bg)
  const loud = colors.filter((s) => s !== bg && s !== text && s !== surface).sort((a, b) => b.lch.c - a.lch.c)
  const main = role('Main') ?? loud[0] ?? text, accent = role('Accent') ?? loud.find((s) => s !== main) ?? main
  return { bg, surface, text, main, accent, ratio: reads(surface) }
}
