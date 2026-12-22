// Value and "looks like" side by side. Value (CIELAB L*) is the grey a black-and-white photo or print gives a colour;
// "looks like" is how light it looks in colour (the Helmholtz–Kohlrausch effect, Fairchild & Pirrotta 1991). A painter
// needs both, so wherever a value is shown, the look comes with it once the two differ enough to matter.
import { looksLikeIsRough, looksLikeOf, valueOf, type Oklch } from '../engine'

/** How far apart value and look must be before the look is worth showing (the Bench uses the same threshold). */
export const LOOKS_GAP = 5

export function valueAndLooks(p: Oklch): { value: number; looks: number | null; rough: boolean } {
  const value = Math.round(valueOf(p))
  const looks = Math.round(looksLikeOf(p))
  return { value, looks: Math.abs(looks - value) >= LOOKS_GAP ? looks : null, rough: looksLikeIsRough(p) }
}

/** "value 58", or "value 32, looks about 77" when a vivid colour looks lighter than its value. */
export function valueText(p: Oklch): string {
  const v = valueAndLooks(p)
  return v.looks === null ? `value ${v.value}` : `value ${v.value}, looks ${v.rough ? 'about ' : ''}${v.looks}`
}
