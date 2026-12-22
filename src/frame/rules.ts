// The rules Space can use on the Picture page. "Natural" is the 0.3 generator (light first, natural order, the most
// vivid colour smallest, museum shares); the others are 0.2's recipes from the engine, so nothing 0.2 could make is lost. Every
// rule gives the same thing a source gives: colours with shares.
import { DEFAULT_PATH, generate, RULE_NAMES, ruleNote, type Gamut, type Oklch, type Recipe, type Rule, type Station } from '../engine'
import { grow, museumShares, randomGenome } from './generator'

export type RuleId = 'natural' | Rule

export interface RuleInfo { readonly id: RuleId; readonly name: string; readonly tip: string }

export const RULES: readonly RuleInfo[] = [
  { id: 'natural', name: 'Natural', tip: 'Light first (a wide value range in clear steps), then hues in natural order (yellows light, blues dark): what museum paintings and Wada’s combinations share. The most vivid colour gets the smallest area, as in museum paintings.' },
  { id: 'value-plan', name: RULE_NAMES['value-plan'], tip: 'Even value steps from light to dark, with two or three hue families.' },
  { id: 'harmony', name: RULE_NAMES.harmony, tip: 'Classic wheel schemes (analogous, complementary, triad) with a clear light–dark step.' },
  { id: 'chord', name: RULE_NAMES.chord, tip: 'Hues placed like the notes of a musical chord round the wheel. An analogy, not a law.' },
  { id: 'sunflower', name: RULE_NAMES.sunflower, tip: 'Each hue 137.5° on from the last, the golden angle a sunflower uses for its seeds.' },
  { id: 'value-series', name: RULE_NAMES['value-series'], tip: 'One hue in even value steps, lights leaning warm and shadows cool: a painter’s value study.' },
  { id: 'accent', name: RULE_NAMES.accent, tip: 'A designer’s set: background, surface, text, a main colour and one accent.' },
  { id: 'data', name: RULE_NAMES.data, tip: 'Colours for charts that stay apart, also for colour-blind readers.' },
  { id: 'mood', name: RULE_NAMES.mood, tip: 'Drag a path across warm–cool and light–heavy; the colours follow how people label colours (Ou et al. 2018).' },
]

export interface Made { readonly colors: Oklch[]; readonly shares: number[]; readonly text: string }

/** A palette from a rule and a seed. `n` is the colour count for 0.2's rules (the natural rule picks its own). */
export function makeByRule(rule: RuleId, seed: number, gamut: Gamut, n = 5, path: readonly Station[] = DEFAULT_PATH): Made {
  if (rule === 'natural') {
    const p = grow(randomGenome(seed), gamut)
    return { colors: p.colors.map((s) => s.lch), shares: [...p.shares], text: p.rule }
  }
  const recipe: Recipe = { rule, seed, n: rule === 'accent' ? 5 : n, ...(rule === 'mood' ? { path } : {}) }
  const colors = generate(recipe, gamut, []).map((s) => s.lch)
  return { colors, shares: museumShares(colors), text: ruleNote(recipe).sentence }
}
