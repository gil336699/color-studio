// Words for a job ("festival", "diagram", "app") and for colour theory ("complementary", "triad", "hue"), found anywhere
// in what a person types, and turned into a rule the studio has. Also the number and the colour word in the same line:
// "6 colours for a molecular diagram", "blue app". Pure, so it is tested.
import type { RuleId } from '../frame/rules'
import { hasWord } from './words'

export interface Idea {
  readonly rule: RuleId
  /** A line for this word, when the rule's own line would not answer it. */
  readonly line?: string
  /** A job opens Look inside → In use, where the colours are seen at work. */
  readonly job?: true
}
/** A word that is best answered by an experiment in Room. */
export interface RoomWord { readonly room: true; readonly line: string }

const APP = 'App or brand: quiet surfaces, one main colour, one loud accent and a colour for text. The accent stands out because it is the only loud one.'
const CHART = 'Chart: each colour is picked far from the others, also for red–green colour-blind eyes. Press + for one more series.'
const SAFE = 'Colour-blind safe: each colour is picked to stay apart for red–green colour-blind eyes too. Tap Red–green safe to see them that way.'
const VALUE = 'Value: how light or dark a colour is. Here is one hue in even steps from light to dark. Tap Reads in grey: you still see every step.'

// In order: the first list with a word in the text wins. An event comes before the thing made for it ("festival
// poster"), and a scale before a plain chart ("heat map").
const IDEAS: readonly (readonly [string, Idea | RoomWord])[] = [
  ['festival|party|parties|concert|gig|carnival|disco|club|nightclub|rave|circus|birthday|celebration', { rule: 'festival', job: true }],
  ['wedding|bridal|bride', { rule: 'wedding', job: true }],
  ['kid|child|children|nursery|kindergarten|toy|playground', { rule: 'kids', job: true }],
  ['colou?r[ -]?blind|colou?r[ -]?blindness|colou?r[ -]?blind[ -]safe|accessible|accessibility|deuteranopia|protanopia', { rule: 'diagram', line: SAFE, job: true }],
  ['heat ?map|density map|choropleth|sequential', { rule: 'heatmap', job: true }],
  ['diverging|two[ -]way|before and after|gain and loss|fold change|correlation', { rule: 'twoway', job: true }],
  ['diagram|infographic|flow ?chart|schematic|figure|molecule|molecular|protein|cell|cellular|membrane|enzyme|receptor|neuron|virus|dna|rna|gene|pathway|mechanism|anatomy|anatomical|medical|medicine|biology|scientific|organelle|mitochondria|mitochondrion', { rule: 'diagram', job: true }],
  ['chart|graph|plot|map|data|dataset|statistics|categories|categorical', { rule: 'data', line: CHART, job: true }],
  ['poster|flyer|flier|banner|billboard|album cover|book cover|magazine|cover|sign|signage|sticker|packaging|label', { rule: 'poster', job: true }],
  ['app|website|web ?site|web ?page|web|landing page|ui|ux|user interface|interface|dashboard|brand|branding|logo|identity|business card|presentation|slide|slides|company|startup|product', { rule: 'accent', line: APP, job: true }],
  // Colour ideas. "Split complementary" before "complementary".
  ['split[ -]complementary|split[ -]complement', { rule: 'split' }],
  ['complementary|complement|complements|opposite', { rule: 'complementary' }],
  ['triad|triadic', { rule: 'triad' }],
  ['tetrad|tetradic|square', { rule: 'square' }],
  ['analogous|neighbou?r', { rule: 'analogous' }],
  ['monochrome|monochromatic|tone[ -]on[ -]tone|one hue|single hue|tints and shades|shades and tints', { rule: 'value-series', line: 'One hue, from light to dark. Tints are lighter, shades are darker. The steps in value do all the work.' }],
  ['primary|primaries', { rule: 'primary' }],
  ['secondary|secondaries', { rule: 'secondary' }],
  ['chroma|saturation|intensity|colou?rfulness', { rule: 'chroma' }],
  ['hue|colou?r wheel|wheel', { rule: 'hue' }],
  ['value|tonal|greyscale|grayscale|lightness|light and dark|dark and light', { rule: 'value-series', line: VALUE }],
  ['golden angle|golden ratio', { rule: 'sunflower' }],
  ['afterimage|after[ -]image|illusion|simultaneous contrast', { room: true, line: 'Three small experiments with your own eyes: stare for the afterimage, put one colour on two grounds, or guess which is lighter.' }],
]

/** The first job or idea named anywhere in the text, or null. */
export function ideaFor(text: string): Idea | RoomWord | null {
  for (const [list, idea] of IDEAS) if (hasWord(text, list)) return idea
  // "Tone" alone is value. After another word it only means colours: "warm tones" is warm.
  return hasWord(text, 'tone') && !plainWord(text) ? { rule: 'value-series', line: VALUE } : null
}

const NUMBERS = ['two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve']
/** "6 colours", "six colors": the number, kept to what a palette holds, and the text without it. Null if no number of colours is named. */
export function countIn(text: string): { count: number; asked: number; rest: string } | null {
  const m = new RegExp(`\\b(\\d{1,3}|${NUMBERS.join('|')})[ -]?(?:colou?rs?|swatch(?:es)?)\\b`).exec(text)
  if (!m) return null
  const asked = /^\d/.test(m[1]!) ? Number(m[1]) : NUMBERS.indexOf(m[1]!) + 2
  const rest = tidy(`${text.slice(0, m.index)} ${text.slice(m.index + m[0].length)}`)
  return { count: Math.min(12, Math.max(2, asked)), asked, rest }
}
/** Takes the small words off both ends ("for a molecular diagram"). */
const tidy = (t: string) => t.replace(/\s+/g, ' ').trim().replace(/^(?:(?:for|with|in|of|from|and|a|an|the|my|some|palette)(?:\s+|$))+/, '').replace(/(?:(?:^|\s+)(?:for|with|in|of|from|and|palette|please))+$/, '').trim()

/** Hues (OKLCH degrees) for a plain colour word used with a job or an idea: "blue app", "pink festival". */
const HUES: readonly (readonly [string, number])[] = [
  ['pink|magenta', 355], ['red|crimson|scarlet', 27], ['orange|peach|coral', 52], ['yellow|gold|golden|lemon', 98], ['green|lime|olive', 145],
  ['teal|turquoise|cyan|aqua', 195], ['blue|navy|indigo', 260], ['purple|violet|lilac|lavender', 303],
]
export function hueIn(text: string): number | null {
  for (const [list, h] of HUES) if (hasWord(text, list)) return h
  return null
}

/** What a person adds around a word the scenes know: "autumn palette", "warm colours", "sunset tones". "Skin tones" stays
 *  whole: those are people's colours, and "skin" alone opens the animals. */
export const plainWord = (text: string): string => tidy(text.replace(/\b(?:colou?rs?|palettes?|schemes?|swatch(?:es)?|(?<!\bskin[ -])tones?)\b/g, ' '))
