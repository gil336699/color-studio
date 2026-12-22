// One check for every way a palette comes in (a file, a paste, a shared link), so all three keep the same limits and
// say the same thing: at least two colours, at most MAX_COLORS (the first ones are kept).
import type { PaletteDoc } from '../engine'
import { MAX_COLORS } from '../state'

export type Fitted = { ok: true; doc: PaletteDoc; cut: number } | { ok: false; error: string }

/** `cut` is the number of colours the source had when some were left out, else 0. */
export function fitDoc(doc: PaletteDoc, from: string): Fitted {
  const n = doc.colors.length
  if (n < 2) return { ok: false, error: `${from} has ${n === 1 ? 'only one colour' : 'no colours'}; a palette needs at least two. Nothing was changed.` }
  if (n <= MAX_COLORS) return { ok: true, doc, cut: 0 }
  return { ok: true, doc: { ...doc, colors: doc.colors.slice(0, MAX_COLORS) }, cut: n }
}

/** The words after "Opened …: n colours" when some were left out. */
export const cutNote = (cut: number) => (cut ? ` (the first ${MAX_COLORS} of ${cut}; a palette holds ${MAX_COLORS})` : '')
