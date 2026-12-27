// The rules Space can use on the Picture page. "Natural" is the 0.3 generator (light first, natural order, the most
// vivid colour smallest, museum shares); the others are 0.2's recipes from the engine, so nothing 0.2 could make is lost. Every
// rule gives the same thing a source gives: colours with shares.
// Jobs ("Festival", "Diagram") and colour ideas ("Triad", "Hue") are recipes with a name people type: the same engine,
// with the settings that job or idea needs, and a line that says what it does.
import { at, cusp, DEFAULT_PATH, generate, GOLDEN_ANGLE, RULE_NAMES, ruleNote, scorePalette, valueOf, type ChromaWall, type Gamut, type HarmonyScheme, type Oklch, type Recipe, type Rule, type Station, type Swatch } from '../engine'
import { toCount } from './count'
import { grow, museumShares, randomGenome, rng } from './generator'

export type JobId = 'festival' | 'poster' | 'kids' | 'wedding' | 'diagram' | 'heatmap' | 'twoway'
export type IdeaId = 'analogous' | 'complementary' | 'split' | 'triad' | 'square' | 'hue' | 'chroma' | 'primary' | 'secondary'
export type RuleId = 'natural' | Rule | JobId | IdeaId

export interface RuleInfo { readonly id: RuleId; readonly name: string; readonly tip: string; readonly group: 'rule' | 'job' | 'idea' }

const SCHEMES: readonly HarmonyScheme[] = ['analogous', 'complementary', 'split', 'triad', 'square']

/** A job or an idea: the engine's recipe with some settings, how many colours it starts with, and the line it says. */
interface Preset {
  /** The recipe, or a function that builds the colours itself (a lesson that changes one thing only). */
  readonly recipe?: Omit<Recipe, 'seed' | 'n' | 'hue'>
  readonly build?: (seed: number, n: number, hue: number, gamut: Gamut) => Oklch[]
  /** Shares made for this recipe; without it, museum shares (or equal ones). */
  readonly room?: (colors: readonly Oklch[]) => number[]
  readonly n: number
  /** Equal shares: a scale or a lesson, where no colour leads. */
  readonly even?: boolean
  readonly line: string
}

/** Hues in OKLCH degrees at (or near) each one's most colourful value. */
const vivid = (h: number, value: number, gamut: Gamut) => at(value, h, 0.95, gamut)
/** The three sets a person can mean by "primary": the painter's tradition, light (screens) and ink (print). */
const PRIMARY = [
  { name: 'paint', hues: [[27, 48], [96, 85], [262, 42]] },
  { name: 'light', hues: [[29, 53], [142, 87], [264, 33]] },
  { name: 'ink', hues: [[205, 76], [355, 52], [106, 90]] },
] as const
const SECONDARY = [
  { name: 'paint', hues: [[55, 68], [145, 52], [304, 36]] },
  { name: 'light', hues: [[195, 91], [328, 60], [110, 97]] },
  { name: 'ink', hues: [[29, 50], [148, 56], [276, 32]] },
] as const
const setOf = (sets: typeof PRIMARY | typeof SECONDARY) => (seed: number, _n: number, _hue: number, gamut: Gamut) =>
  sets[seed % 3]!.hues.map(([h, v]) => vivid(h, v, gamut))

const PRESETS: Record<JobId | IdeaId, Preset> = {
  festival: { build: festivalSet, room: festivalRoom, n: 5, line: 'Festival: loud hues from all round the wheel, with a dark one and a light one to hold them. The hues are steps of the golden angle (137.5°), so they spread out instead of bunching up. The dark and the light one are there for the ground and the type.' },
  poster: { recipe: { rule: 'harmony', scheme: 'complementary', light: 95, dark: 16, strength: 0.9 }, n: 4, line: 'Poster: few colours and a big step from light to dark, so it reads from far away. The two hues are opposites on the wheel, so each stands out from the other.' },
  kids: { build: (seed, n, hue, gamut) => loud(seed, n, hue, gamut, 62, 88, 0.8), n: 5, even: true, line: 'For children: bright, clear colours, none of them dark. The hues come from all round the wheel.' },
  wedding: { recipe: { rule: 'harmony', scheme: 'analogous', light: 97, dark: 44, strength: 0.42 }, n: 5, line: 'Wedding: light, quiet colours, neighbours on the wheel. Low chroma keeps them calm, and one darker colour is there for the words.' },
  diagram: { recipe: { rule: 'data', data: 'categorical' }, n: 6, even: true, line: 'Diagram: each part gets a colour far from the others, also for red–green colour-blind eyes. Press + for one more part. A black or a white label reads on every one of them.' },
  heatmap: { recipe: { rule: 'data', data: 'sequential' }, n: 7, even: true, line: 'Heat map: one ramp from light to dark, so more is always darker. The order still reads in grey.' },
  twoway: { recipe: { rule: 'data', data: 'diverging' }, n: 7, even: true, line: 'Two-way scale: two hues that meet at a light middle, for less and more, or before and after. In grey the two ends look alike, so the hues tell them apart.' },
  analogous: { recipe: { rule: 'harmony', scheme: 'analogous' }, n: 5, room: hueRoom, line: 'Analogous: neighbours on the colour wheel. Close hues look calm together, so the steps from light to dark do the work.' },
  complementary: { recipe: { rule: 'harmony', scheme: 'complementary', strength: 0.8 }, n: 5, room: hueRoom, line: 'Complementary: two hues from opposite sides of the wheel. Side by side, each makes the other look stronger. Wheels differ: here red sits across from teal, on a painter’s wheel across from green.' },
  split: { recipe: { rule: 'harmony', scheme: 'split', strength: 0.75 }, n: 5, room: hueRoom, line: 'Split complementary: one hue, and the two that sit beside its opposite. Almost as lively as true opposites, a little softer.' },
  triad: { recipe: { rule: 'harmony', scheme: 'triad', strength: 0.75 }, n: 5, room: hueRoom, line: 'Triad: three hues evenly spaced round the wheel, 120° apart. Let one lead and keep the other two small.' },
  square: { recipe: { rule: 'harmony', scheme: 'square', strength: 0.75 }, n: 5, room: hueRoom, line: 'Square: four hues evenly spaced round the wheel, 90° apart. Many hues are easier to hold together when one of them leads.' },
  hue: { build: hueLesson, n: 6, even: true, line: 'Hue: what we call red, yellow, green or blue. Only the hue changes here. Value and chroma stay the same, so in grey they all look alike: tap Reads in grey.' },
  chroma: { build: chromaLesson, n: 6, even: true, line: 'Chroma: how strong a colour is, from grey to vivid. Only the chroma changes here. Hue and value stay the same, so in grey they all look alike: tap Reads in grey.' },
  primary: { build: setOf(PRIMARY), n: 3, even: true, line: '' },
  secondary: { build: setOf(SECONDARY), n: 3, even: true, line: '' },
}
const SET_LINE: Record<'primary' | 'secondary', readonly string[]> = {
  primary: [
    'A painter’s primary colours: red, yellow and blue. It is the old set taught at school. Press New for the primaries of light and of ink.',
    'The primary colours of light: red, green and blue. A screen mixes all its colours from these three. Press New for the primaries of ink and of paint.',
    'The primary colours of ink: cyan, magenta and yellow. A printer mixes with these, plus black. Press New for the primaries of paint and of light.',
  ],
  secondary: [
    'A painter’s secondary colours: orange, green and purple. Each is mixed from two of red, yellow and blue. Press New for light and ink.',
    'The secondary colours of light: cyan, magenta and yellow. Each is two of a screen’s lights together. Press New for ink and paint.',
    'The secondary colours of ink: red, green and blue. Each is two inks on top of each other. Press New for paint and light.',
  ],
}

/**
 * Loud hues a golden angle apart, each at the value where it is most colourful (yellow light, blue dark), kept inside a
 * value range. The first is the hue asked for; the seed picks where the others start on the golden-angle walk and which
 * way it turns (at most three steps on: the fifth and the eighth come back near the first), so New gives other partners to the same colour.
 */
function loud(seed: number, n: number, hue: number, gamut: Gamut, low: number, high: number, strength: number): Oklch[] {
  const r = rng(seed ^ 0x2f6e2b1), start = Math.floor(r() * 3), dir = r() < 0.5 ? -1 : 1, lean = (r() - 0.5) * 16
  return Array.from({ length: n }, (_, i) => {
    const h = i === 0 ? hue : (((hue + dir * (start + i) * GOLDEN_ANGLE + lean) % 360) + 360) % 360, k = cusp(h, gamut)
    return at(Math.min(high, Math.max(low, valueOf({ l: k.l, c: k.c, h }))), h, strength, gamut)
  })
}
/** A dark ground, loud hues, and a pale one for type. Two or three colours keep the loud ones and the dark. */
function festivalSet(seed: number, n: number, hue: number, gamut: Gamut): Oklch[] {
  const r = rng(seed ^ 0x6c8e9cf5)
  const dark = at(12 + r() * 7, hue + 120 + r() * 120, 0.6, gamut), light = at(95, hue + r() * 360, 0.45, gamut)
  if (n < 4) return [dark, ...loud(seed, n - 1, hue, gamut, 48, 86, 0.95)]
  return [dark, ...loud(seed, n - 2, hue, gamut, 48, 86, 0.95), light]
}

/** A wheel idea is about its hues, so they get most of the room and the near-greys at both ends the least. */
function hueRoom(colors: readonly Oklch[]): number[] {
  const top = Math.max(1e-6, ...colors.map((c) => c.c)), w = colors.map((c) => 0.35 + c.c / top), sum = w.reduce((a, b) => a + b, 0)
  return w.map((v) => v / sum)
}
function festivalRoom(colors: readonly Oklch[]): number[] {
  const n = colors.length
  const middle = n < 4 ? n - 1 : n - 2, light = n < 4 ? 0 : 0.12, dark = 0.36
  const fall = Array.from({ length: middle }, (_, i) => 0.72 ** i), sum = fall.reduce((a, b) => a + b, 0)
  return [dark, ...fall.map((v) => (v / sum) * (1 - dark - light)), ...(light ? [light] : [])]
}

/** Only the hue changes: one value, and a chroma every one of these hues can hold. */
function hueLesson(seed: number, n: number, hue: number, gamut: Gamut): Oklch[] {
  const value = 60 + rng(seed ^ 0x1b873593)() * 16
  const hues = Array.from({ length: n }, (_, i) => hue + (360 * i) / n)
  const c = Math.min(...hues.map((h) => at(value, h, 1, gamut).c)) * 0.98
  return hues.map((h) => at(value, h, 1, gamut, undefined, c))
}
/** Only the chroma changes: one hue at one value, near where that hue is most colourful, from grey to all it can hold. */
function chromaLesson(seed: number, n: number, hue: number, gamut: Gamut): Oklch[] {
  let value = 60, best = 0
  for (let v = 40; v <= 82; v += 2) { const c = at(v, hue, 1, gamut).c; if (c > best) { best = c; value = v } }
  value += (rng(seed ^ 0x1b873593)() - 0.5) * 14
  best = at(value, hue, 1, gamut).c
  return Array.from({ length: n }, (_, i) => at(value, hue, 1, gamut, undefined, (best * 0.98 * i) / Math.max(1, n - 1)))
}

const rule = (id: Rule, tip: string): RuleInfo => ({ id, name: RULE_NAMES[id], tip, group: 'rule' })
export const RULES: readonly RuleInfo[] = [
  { id: 'natural', group: 'rule', name: 'Natural', tip: 'Light first (a wide value range in clear steps), then hues in natural order (yellows light, blues dark): what museum paintings and Wada’s combinations share. The most vivid colour gets the smallest area, as in museum paintings.' },
  rule('value-plan', 'Even value steps from light to dark, with two or three hue families.'),
  rule('harmony', 'Classic wheel schemes (analogous, complementary, split, triad, square) with a clear light–dark step.'),
  rule('chord', 'Hues placed like the notes of a musical chord round the wheel. An analogy, not a law.'),
  rule('sunflower', 'Each hue 137.5° on from the last, the golden angle a sunflower uses for its seeds.'),
  rule('value-series', 'One hue in even value steps, lights leaning warm and shadows cool: a painter’s value study.'),
  rule('accent', 'A designer’s set: background, surface, text, a main colour and one accent.'),
  rule('data', 'Colours for charts that stay apart, also for colour-blind readers.'),
  rule('mood', 'Drag a path across warm–cool and light–heavy; the colours follow how people label colours (Ou et al. 2018).'),
  { id: 'festival', group: 'job', name: 'Festival', tip: 'Loud hues from all round the wheel, with a light and a dark.' },
  { id: 'poster', group: 'job', name: 'Poster', tip: 'Two opposite hues and a big step from light to dark.' },
  { id: 'kids', group: 'job', name: 'For children', tip: 'Bright, clear colours, none of them dark.' },
  { id: 'wedding', group: 'job', name: 'Wedding', tip: 'Light, quiet colours that sit close on the wheel.' },
  { id: 'diagram', group: 'job', name: 'Diagram', tip: 'Each part in a colour far from the others, also for colour-blind readers.' },
  { id: 'heatmap', group: 'job', name: 'Heat map', tip: 'One ramp from light to dark: more is darker.' },
  { id: 'twoway', group: 'job', name: 'Two-way scale', tip: 'Two hues that meet at a light middle: less and more, before and after.' },
  { id: 'analogous', group: 'idea', name: 'Analogous', tip: 'Neighbours on the colour wheel.' },
  { id: 'complementary', group: 'idea', name: 'Complementary', tip: 'Two hues from opposite sides of the wheel.' },
  { id: 'split', group: 'idea', name: 'Split complementary', tip: 'One hue, and the two beside its opposite.' },
  { id: 'triad', group: 'idea', name: 'Triad', tip: 'Three hues, 120° apart.' },
  { id: 'square', group: 'idea', name: 'Square', tip: 'Four hues, 90° apart.' },
  { id: 'hue', group: 'idea', name: 'Hue', tip: 'Only the hue changes: same value, same chroma.' },
  { id: 'chroma', group: 'idea', name: 'Chroma', tip: 'Only the chroma changes, from grey to vivid.' },
  { id: 'primary', group: 'idea', name: 'Primary colours', tip: 'The painter’s set, light’s set and ink’s set, one after the other.' },
  { id: 'secondary', group: 'idea', name: 'Secondary colours', tip: 'Each mixed from two primaries: of paint, of light and of ink.' },
]
/** The picker's groups, in order. */
export const RULE_GROUPS: readonly { readonly id: RuleInfo['group']; readonly name: string }[] = [
  { id: 'rule', name: 'Rules' }, { id: 'job', name: 'For a job' }, { id: 'idea', name: 'Colour ideas' },
]

/** Rules whose colours must stay far apart: each is picked far from the rest (the locked ones too), and so is one more. */
export const keepsApart = (id: RuleId): boolean => id === 'data' || id === 'diagram'

export interface Made {
  readonly colors: Oklch[]
  readonly shares: number[]
  readonly text: string
  /** Said instead of any other line: the locked colours break what the rule promises. */
  readonly clash?: string
}

/** Two locked colours that fail the red–green check: the others can keep away from both, but only the person can change these two. */
function clashOf(held: readonly Swatch[]): string | undefined {
  const rg = scorePalette(held).find((r) => r.id === 'red-green'), [a, b] = rg?.pair?.map((i) => held[i]?.name) ?? []
  return rg?.verdict === 'weak' && a && b ? `${a} and ${b} are locked, and red–green colour-blind eyes may not tell them apart. The other colours keep away from both. Unlock one of the two, or make it lighter or darker.` : undefined
}

export interface MakeOptions {
  /** How many colours, when the person chose; without it a job or idea starts with its own number. */
  readonly count?: number | null
  /** The palette's number now: what 0.2's rules follow when nobody chose. */
  readonly now?: number
  readonly path?: readonly Station[]
  /** The hue to build on ("blue app", or the colour on screen). A locked colour's hue comes first. */
  readonly hue?: number
  /**
   * The person's locked colours: the schemes are built on the most vivid one, and it becomes an accent set's main colour.
   * Chart and diagram colours start with all of them, and the rest are picked far from them.
   */
  readonly locked?: readonly Swatch[]
  /** For print: the most chroma the press can make. Chart and diagram colours are picked inside it, so they stay apart on paper. */
  readonly wall?: ChromaWall
}

/** The most vivid of these, if it has a hue at all. */
export const leadColour = <T extends { readonly lch: Oklch }>(list: readonly T[]): T | null =>
  list.reduce<T | null>((b, c) => (c.lch.c > (b?.lch.c ?? 0.03) && Number.isFinite(c.lch.h) ? c : b), null)

/** A palette from a rule and a seed. The same options always give the same palette. */
export function makeByRule(id: RuleId, seed: number, gamut: Gamut, o: MakeOptions = {}): Made {
  const count = o.count ?? undefined
  if (id === 'natural') {
    const p = grow(randomGenome(seed, count), gamut)
    return { colors: p.colors.map((s) => s.lch), shares: [...p.shares], text: p.rule }
  }
  const lead = leadColour(o.locked ?? [])
  const hue = lead?.lch.h ?? o.hue
  const r = rng(seed ^ 0x51ed270b)
  const preset = id in PRESETS ? PRESETS[id as JobId | IdeaId] : null
  if (preset?.build) {
    const colors = preset.build(seed, count ?? preset.n, hue ?? r() * 360, gamut)
    const text = id === 'primary' || id === 'secondary' ? SET_LINE[id][seed % 3]! : preset.line
    return finish(colors, preset.even ? 'even' : preset.room ?? 'museum', text)
  }
  const base: Omit<Recipe, 'seed' | 'n'> = preset?.recipe ?? { rule: id as Rule, ...(id === 'harmony' ? { scheme: SCHEMES[Math.floor(r() * SCHEMES.length)]! } : {}) }
  // Only these are built on one hue; the others keep turning, and the locked colour takes its place among them.
  const onHue = base.rule === 'harmony' || base.rule === 'value-series' || base.rule === 'accent' || !!preset
  const held = keepsApart(id) ? o.locked ?? [] : []
  const n = base.rule === 'accent' ? 5 : Math.max(held.length, count ?? preset?.n ?? o.now ?? 5)
  const recipe: Recipe = { ...base, seed, n, ...(onHue && hue !== undefined ? { hue, ...wobble(base, r) } : {}), ...(base.rule === 'mood' ? { path: o.path ?? DEFAULT_PATH } : {}) }
  const text = preset?.line ?? ruleNote(recipe).sentence
  const main = base.rule === 'accent' && lead ? [null, null, lead] : held
  const made = finish(generate(recipe, gamut, main, o.wall).map((s) => s.lch), preset?.even || id === 'data' ? 'even' : preset?.room ?? 'museum', text)
  const clash = clashOf(held)
  return clash ? { ...made, clash } : made

  function finish(colors: Oklch[], room: 'even' | 'museum' | ((colors: readonly Oklch[]) => number[]), line: string): Made {
    const shares = room === 'even' ? colors.map(() => 1 / colors.length) : room === 'museum' ? museumShares(colors) : room(colors)
    const p = count ? toCount({ colors, shares }, count, gamut, [], keepsApart(id) ? 'apart' : 'between') : { colors, shares }
    return { colors: [...p.colors], shares: [...p.shares], text: line }
  }
}

/** On a fixed hue the seed no longer turns the wheel, so it moves the range and the strength a little: Space still gives new palettes. */
function wobble(base: Omit<Recipe, 'seed' | 'n'>, r: () => number): Partial<Recipe> {
  if (base.rule === 'accent') return { strength: 0.7 + r() * 0.3 }
  if (base.rule !== 'harmony' && base.rule !== 'value-series') return {}
  const light = base.light ?? 92, dark = base.dark ?? 25, strength = base.strength ?? 0.65
  return { light: Math.min(97, light + (r() - 0.6) * 10), dark: Math.max(12, dark + (r() - 0.4) * 16), strength: Math.min(1, Math.max(0.2, strength + (r() - 0.5) * 0.3)) }
}
