// The three checks a palette always shows (under the strip, and on every card of the shelf), and what passing means.
import { scorePalette, type HarmonyModel, type Reason, type Swatch } from '../engine'

export const CHECKS: readonly { readonly id: Reason['id']; readonly label: string; readonly short?: string }[] = [
  { id: 'value-steps', label: 'Reads in grey', short: 'In grey' },
  { id: 'red-green', label: 'Red–green safe', short: 'Red–green' },
  { id: 'contrast', label: 'Text contrast' },
]

/** A check passes unless weak; value steps pass only when good, since a middling step's sentence says the two colours merge in grey. */
export const passes = (id: Reason['id'], verdict: Reason['verdict'] | undefined): boolean => !verdict || (id === 'value-steps' ? verdict === 'good' || verdict === 'info' : verdict !== 'weak')

/** The checks in short, for a card: a name, whether it passes, and the contrast as a number. */
export function checkLine(colors: readonly Swatch[], harmony: HarmonyModel): { id: string; text: string; ok: boolean }[] {
  const reasons = scorePalette(colors, 'any', { harmony })
  return CHECKS.map(({ id, label, short }) => {
    const r = reasons.find((x) => x.id === id)
    return { id, text: id === 'contrast' && r ? `Text ${r.text}` : short ?? label, ok: passes(id, r?.verdict) }
  })
}
