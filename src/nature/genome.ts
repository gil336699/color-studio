// A generated animal: one small set of rules (a genome) that grows a coat. Many patterns in our reference
// pictures can be drawn with a few knobs on one chemistry (reaction–diffusion), sometimes laid over plates (a Voronoi
// diagram). How the animals make them is mostly not known. The knobs:
//   the chemistry's place on Pearson's map (spots, stripes, maze, holes, filled patches), the mark size, a stretch and
//   its direction, plates (scutes, patches, wing cases) with a net between them or stripes that follow their rims,
//   colour layers along each mark (rings and outlines), a colour shift across the body, and finer speckles on top.
// randomGenome() draws one from these rules with a seed, so the same seed always gives the same animal; setGene()
// changes one gene and keeps the rest, so a child can see what each rule does.
import { createRng, type Rng } from '../../vendor/voronoi-studio/src/voronoi/random'
import { hexOklab, type Stop } from './coat-path'

export type Family = 'spots' | 'rings' | 'stripes' | 'maze' | 'bands' | 'holes' | 'patches' | 'scutes' | 'speckled'

/** What an animal adds to the plain chemistry: plates, a set stripe direction, a colour shift, speckles. */
export interface Genes {
  /** Stripe direction in radians, or null for the gently curving field. */
  readonly angle: number | null
  /** Plates by their mean width in grid cells, so a bigger screen gets more plates of the same size, not bigger ones. */
  readonly plates: { readonly size: number; readonly relax: number; readonly spread: number } | null
  /** 0–1: how far stripes turn to run along the nearest plate edge. */
  readonly follow: number
  /** Width in cells of a net of ground between the plates. */
  readonly net: number
  /** 0–1: how much marks differ in size, from plate to plate or from place to place. */
  readonly vary: number
  /** 0–1: how broken the ring round each mark is. */
  readonly breaks: number
  /** 0–1: how much each plate's colours differ. */
  readonly tint: number
  /** The other end of a colour shift across the body (same count as the colours), or null. */
  readonly colours2: readonly string[] | null
  readonly shiftAngle: number
  /** 0–1: a finer copy of the pattern laid on top as speckles of the mark colour. */
  readonly fine: number
}
export const NO_GENES: Genes = { angle: null, plates: null, follow: 0, net: 0, vary: 0, breaks: 0, tint: 0, colours2: null, shiftAngle: Math.PI / 2, fine: 0 }

export interface Genome extends Genes, Stop {
  readonly family: Family
  /** Colours from the ground (least of the second chemical) to the heart of a mark, and their shares. */
  readonly colours: readonly string[]
  readonly shares: readonly number[]
}

/** Something with a family, a chemistry stop, colours and (perhaps) genes: an animal on the walk. */
export interface GenomeSource extends Stop {
  readonly family: Family
  readonly colours: readonly string[]
  readonly shares: readonly number[]
  readonly genes?: Partial<Genes>
}
export function genomeOf(a: GenomeSource): Genome {
  return { ...NO_GENES, ...a.genes, family: a.family, f: a.f, k: a.k, scale: a.scale, aniso: a.aniso, skin: a.skin, colours: [...a.colours], shares: [...a.shares] }
}

/** Chemistry that grows each family on our grid from a scatter of seeds (checked in the genome lab). */
const CHEM: Record<Family, { f: number; k: number; scale: [number, number]; aniso: [number, number] }> = {
  spots: { f: 0.034, k: 0.063, scale: [0.7, 1.5], aniso: [0, 0] },
  rings: { f: 0.03, k: 0.062, scale: [1, 1.4], aniso: [0, 0] },
  stripes: { f: 0.029, k: 0.057, scale: [0.6, 1.1], aniso: [0.8, 1.6] },
  maze: { f: 0.029, k: 0.057, scale: [0.55, 1], aniso: [0, 0.25] },
  bands: { f: 0.022, k: 0.051, scale: [0.9, 1.4], aniso: [0.9, 1.5] },
  // Pearson's own rates for pale dots (0.039, 0.058) lie on the edge where a coat fills in or dies out; these don't.
  holes: { f: 0.042, k: 0.059, scale: [0.8, 1.6], aniso: [0, 0] },
  patches: { f: 0.04, k: 0.055, scale: [1, 1], aniso: [0, 0] },
  scutes: { f: 0.029, k: 0.057, scale: [0.6, 0.8], aniso: [1.4, 1.8] },
  speckled: { f: 0.034, k: 0.063, scale: [1, 1.5], aniso: [0, 0] },
}
export const FAMILIES = Object.keys(CHEM) as Family[]
/** Families that are plates by nature: without plates their chemistry would fill the coat. */
const PLATED: readonly Family[] = ['patches', 'scutes']
/** Families whose marks differ in size from place to place. */
const UNEVEN: readonly Family[] = ['spots', 'rings', 'speckled']
const STRIPY: readonly Family[] = ['stripes', 'bands', 'maze']

/** How many plates of the genome's size fill a w × h grid. */
export function plateCount(g: Genes, w: number, h: number): number {
  return g.plates ? Math.max(2, Math.round((w * h) / (g.plates.size * g.plates.size))) : 0
}

/** The genome as one stop for the coat's path. */
export function toStop(g: Genome): Stop {
  return { f: g.f, k: g.k, scale: g.scale, aniso: g.aniso, skin: g.skin }
}

/**
 * Animal coats read from a distance: the ground and the heart of a mark differ strongly in lightness, and neighbouring
 * layers can be told apart. Draws again (at most 24 times) until a palette does both; keeps the best one otherwise.
 */
export const MIN_VALUE_STEP = 0.25
export const MIN_LAYER_STEP = 0.1
/**
 * The other end of a colour shift. It runs from light to dark the same way as the first end: if one end were dark marks
 * on light and the other light marks on dark, the two would cancel half way and the pattern would fade out there.
 */
function shifted(colours: readonly string[], draw: () => string[]): string[] {
  const cols = readable(draw)
  const rise = (c: readonly string[]) => hexOklab(c[c.length - 1]!)[0] - hexOklab(c[0]!)[0]
  return rise(cols) * rise(colours) < 0 ? cols.reverse() : cols
}
function readable(draw: () => string[]): string[] {
  let best: string[] = [], bestScore = -1
  for (let i = 0; i < 24; i++) {
    const cols = draw()
    const s = paletteScore(cols)
    if (s >= 1) return cols
    if (s > bestScore) { best = cols; bestScore = s }
  }
  return best
}
/** 1 or more when a palette reads as a coat (see readable); below 1 says how close it came. */
export function paletteScore(cols: readonly string[]): number {
  const lab = cols.map(hexOklab)
  const value = Math.abs(lab[0]![0] - lab[lab.length - 1]![0]) / MIN_VALUE_STEP
  let layer = Infinity
  for (let i = 1; i < lab.length; i++) {
    const a = lab[i - 1]!, b = lab[i]!
    layer = Math.min(layer, Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) / MIN_LAYER_STEP)
  }
  return Math.min(value, layer)
}

export type Palette = (rng: Rng, n: number, family: Family) => string[]
const pick = <T>(rng: Rng, xs: readonly T[]): T => xs[Math.floor(rng() * xs.length)]!
const range = (rng: Rng, [a, b]: readonly [number, number]) => a + (b - a) * rng()

function chemFor(rng: Rng, family: Family) {
  const c = CHEM[family]
  return {
    family, f: c.f, k: c.k, scale: range(rng, c.scale), aniso: range(rng, c.aniso),
    angle: (family === 'stripes' || family === 'bands') && rng() < 0.5 ? range(rng, [0, Math.PI]) : null,
    // Real spots are rarely all one size, and real rings are often broken. Pale dots need an even chemistry to stay open.
    vary: UNEVEN.includes(family) ? range(rng, [0.2, 1]) : family === 'bands' ? range(rng, [0, 0.7]) : 0,
    breaks: family === 'rings' && rng() < 0.4 ? range(rng, [0.7, 1]) : 0,
  }
}
/** Plates fit for a family: patches with a net between, shell plates with rings inside, stripes that follow rims. */
function platesFor(rng: Rng, family: Family): Pick<Genes, 'plates' | 'follow' | 'net' | 'vary' | 'tint'> {
  if (family === 'patches') return { plates: { size: range(rng, [13, 22]), relax: Math.round(range(rng, [1, 4])), spread: range(rng, [0.2, 0.8]) }, follow: 0, net: range(rng, [1.2, 2.4]), vary: range(rng, [0, 0.4]), tint: range(rng, [0, 0.15]) }
  if (family === 'scutes') return { plates: { size: range(rng, [22, 40]), relax: 3, spread: range(rng, [0, 0.4]) }, follow: 0.95, net: range(rng, [1.2, 1.8]), vary: range(rng, [0, 0.3]), tint: range(rng, [0, 0.15]) }
  return { plates: { size: range(rng, [40, 70]), relax: 3, spread: 0 }, follow: range(rng, [0.7, 1]), net: 0, vary: range(rng, [0, 0.3]), tint: range(rng, [0, 0.1]) }
}
const NO_PLATES = { plates: null, follow: 0, net: 0, tint: 0 } as const
/** Ground share: what each family leaves (spots mostly ground, holes mostly marks); middle layers are thin. */
function sharesFor(rng: Rng, family: Family, n: number): number[] {
  const ground = family === 'holes' ? range(rng, [0.25, 0.4]) : family === 'spots' || family === 'rings' || family === 'speckled' ? range(rng, [0.55, 0.7]) : range(rng, [0.4, 0.55])
  if (n < 3) return [ground, 1 - ground]
  // On pale dots the marks fill the coat and lie flat, so a wide middle colour would smear across them: keep it to the
  // dots' rims. A ring needs enough of the middle colour to be seen as a ring.
  const mid = (1 - ground) * range(rng, family === 'holes' ? [0.06, 0.1] : family === 'rings' ? [0.32, 0.45] : [0.2, 0.35])
  return [ground, mid, 1 - ground - mid]
}

/**
 * A random animal from the rules, for a seed. The colours come from `palette(rng, n, family)`, which returns n colours
 * from the ground to the heart of a mark (Color Studio passes its pigment kit; a test can pass anything).
 */
export function randomGenome(seed: number, palette: Palette): Genome {
  const rng = createRng(seed)
  const chem = chemFor(rng, pick(rng, FAMILIES))
  const family = chem.family
  const plated = PLATED.includes(family) || (family === 'stripes' && rng() < 0.3)
  const n = family === 'rings' || family === 'scutes' || rng() < 0.4 ? 3 : 2
  const colours = readable(() => palette(rng, n, family))
  const shares = sharesFor(rng, family, n)
  const shift = rng() < 0.25
  return {
    ...chem, ...(plated ? platesFor(rng, family) : NO_PLATES),
    colours, shares, colours2: shift ? shifted(colours, () => palette(rng, n, family)) : null, shiftAngle: range(rng, [0, Math.PI * 2]),
    fine: family === 'speckled' ? range(rng, [0.5, 0.9]) : 0,
    skin: [0.4, range(rng, [0.2, 0.9]), 0, 0],
  }
}

// ---- Genes one at a time.
export type Gene = 'pattern' | 'size' | 'plates' | 'colours' | 'shift' | 'speckles'
/** The genes in the order they are applied (and shown). */
export const GENES: readonly Gene[] = ['pattern', 'plates', 'size', 'colours', 'shift', 'speckles']
const TOGGLES: readonly Gene[] = ['plates', 'shift', 'speckles']
export const isToggle = (gene: Gene) => TOGGLES.includes(gene)
export function geneOn(g: Genome, gene: Gene): boolean {
  return gene === 'plates' ? !!g.plates : gene === 'shift' ? !!g.colours2 : gene === 'speckles' ? g.fine > 0 : true
}

/**
 * The genome with one gene changed and the rest kept. `value` is a seed: for a toggle gene, above 0 turns it on (drawn
 * with that seed) and below 0 turns it off; for the others it re-draws that gene with the seed. 0 changes nothing.
 */
export function setGene(g: Genome, gene: Gene, value: number, palette: Palette): Genome {
  if (!value) return g
  const rng = createRng(Math.abs(value))
  const n = g.colours.length
  switch (gene) {
    case 'pattern': {
      const family = pick(rng, FAMILIES.filter((f) => f !== g.family))
      const chem = chemFor(rng, family)
      // Plates stay on if they were (re-fitted to the new family); plate families always have them.
      const plates = PLATED.includes(family) || g.plates ? platesFor(rng, family) : NO_PLATES
      // Small marks stay small and big ones big: only the pattern changes.
      return atSize({ ...g, ...chem, ...plates, shares: sharesFor(rng, family, n), fine: family === 'speckled' ? Math.max(g.fine, range(rng, [0.5, 0.9])) : g.fine }, sizeT(g))
    }
    case 'size': {
      const v = away(rng, sizeRange(g), sizeOf(g))
      return byPlates(g) ? { ...g, plates: { ...g.plates!, size: v } } : { ...g, scale: v }
    }
    case 'plates': {
      if (value < 0) {
        if (!g.plates) return g
        // Without plates, patches fall back to blotches and shell plates to a maze.
        if (g.family === 'patches') return { ...g, ...NO_PLATES, ...chemFor(rng, 'spots') }
        if (g.family === 'scutes') return { ...g, ...NO_PLATES, ...chemFor(rng, 'maze') }
        return { ...g, ...NO_PLATES }
      }
      if (g.plates) return g
      // Stripes follow the plates' rims; spots grow one patch per plate, with a net between.
      if (STRIPY.includes(g.family)) return { ...g, ...platesFor(rng, g.family) }
      return { ...g, ...chemFor(rng, 'patches'), ...platesFor(rng, 'patches') }
    }
    case 'colours': {
      const colours = readable(() => palette(rng, n, g.family))
      return { ...g, colours, colours2: g.colours2 ? shifted(colours, () => palette(rng, n, g.family)) : null }
    }
    case 'shift':
      if (value < 0) return { ...g, colours2: null }
      return g.colours2 ? g : { ...g, colours2: shifted(g.colours, () => palette(rng, n, g.family)), shiftAngle: range(rng, [0, Math.PI * 2]) }
    case 'speckles':
      if (value < 0) return { ...g, fine: 0, family: g.family === 'speckled' ? 'spots' : g.family }
      return g.fine > 0 ? g : { ...g, fine: range(rng, [0.5, 0.9]) }
  }
}
/** A value in [a, b] at least a fifth of the range away from `from`, so a re-draw always shows. */
/** Where a coat's marks (or its plates) can lie between small and big for its family. */
const PLATE_SIZE = { patches: [13, 22], scutes: [22, 40] } as const
const byPlates = (g: Genome) => !!g.plates && PLATED.includes(g.family)
const sizeRange = (g: Genome): readonly [number, number] => (byPlates(g) ? PLATE_SIZE[g.family as 'patches' | 'scutes'] : CHEM[g.family].scale)
const sizeOf = (g: Genome) => (byPlates(g) ? g.plates!.size : g.scale)
/** The size between the smallest (0) and the biggest (1) its family comes in. */
export function sizeT(g: Genome): number {
  const [a, b] = sizeRange(g)
  return b - a < 0.05 ? 0.5 : Math.max(0, Math.min(1, (sizeOf(g) - a) / (b - a)))
}
/** The same coat at size t (0 to 1) of its family. */
function atSize(g: Genome, t: number): Genome {
  const [a, b] = sizeRange(g), v = a + (b - a) * t
  return byPlates(g) ? { ...g, plates: { ...g.plates!, size: v } } : { ...g, scale: v }
}
function away(rng: Rng, [a, b]: readonly [number, number], from: number): number {
  for (let i = 0; i < 12; i++) { const v = a + (b - a) * rng(); if (Math.abs(v - from) >= (b - a) * 0.2) return v }
  return from - a > b - from ? a : b
}

/** Every gene's last change, as seeds (see setGene). Stored as numbers, so a saved scene can carry it. */
export type Edits = Partial<Record<Gene, number>>
/** Whether a gene looks different between two genomes: another pattern, or marks at least an eighth larger or smaller. */
export function looksDifferent(a: Genome, b: Genome, gene: Gene): boolean {
  const ratio = (x: number, y: number) => Math.max(x, y) / Math.max(1e-6, Math.min(x, y))
  if (gene === 'pattern') return a.family !== b.family
  if (gene === 'size') return a.plates && PLATED.includes(a.family) ? !b.plates || ratio(a.plates.size, b.plates.size) >= 1.12 : ratio(a.scale, b.scale) >= 1.12
  return true
}
/**
 * One tap on a gene: the edits with a new seed for it. Edits are always applied to the animal it started as, so a seed
 * can land on what is already on screen; this draws again until the tap shows. A toggle gene that is on turns off.
 */
export function tapEdit(start: Genome, edits: Edits, gene: Gene, palette: Palette, draw: () => number): Edits {
  const now = applyEdits(start, edits, palette)
  if (isToggle(gene) && geneOn(now, gene)) return { ...edits, [gene]: -draw() }
  let best: Edits = { ...edits, [gene]: draw() }
  for (let i = 0; i < 40 && !looksDifferent(now, applyEdits(start, best, palette), gene); i++) best = { ...edits, [gene]: draw() }
  return best
}
export function applyEdits(base: Genome, edits: Edits, palette: Palette): Genome {
  return GENES.reduce((g, gene) => setGene(g, gene, edits[gene] ?? 0, palette), base)
}

// ---- Words.
const FAMILY_WORD: Record<Family, [string, string]> = {
  spots: ['Spots', 'spots'], rings: ['Rings', 'ringed spots'], stripes: ['Stripes', 'stripes'], maze: ['Maze', 'maze'],
  bands: ['Bands', 'bands'], holes: ['Pale dots', 'pale dots'], patches: ['Patches', 'patches'], scutes: ['Shell plates', 'shell plates'],
  speckled: ['Blotches', 'speckled blotches'],
}
export const familyWord = (f: Family) => FAMILY_WORD[f][1]

/** The words on a gene's chip (a toggle gene shows its name; the chip shows whether it is on). */
export function geneLabel(g: Genome, gene: Gene): string {
  switch (gene) {
    case 'pattern': return FAMILY_WORD[g.family][0]
    case 'size': {
      const t = sizeT(g)
      return t < 0.34 ? 'Small' : t < 0.67 ? 'Medium' : 'Big'
    }
    case 'plates': return 'Plates'
    case 'colours': return `${g.colours.length} colours`
    case 'shift': return 'Shift'
    case 'speckles': return 'Speckles'
  }
}

/** What each gene does, in words a child can follow (shown when you change it). */
export const GENE_WHY: Record<Gene, string> = {
  pattern: 'Pattern: in our model, the same two chemicals, at other speeds, make spots, stripes, a maze or pale dots.',
  size: 'Size: when the chemicals spread more slowly, the marks come out smaller.',
  plates: 'Plates: some skins grow in plates first, like a turtle’s shell, and the pattern grows inside each one.',
  colours: 'Colours: from nature’s paint box: dark melanin, yellow and red pigments, and blue, mostly from tiny structures.',
  shift: 'Colour shift: the same pattern, with its colours changing across the body.',
  speckles: 'Speckles: a second, finer pattern on top of the first.',
}

/** What a gene does to this animal, and, given the animal before the change, which way it went. */
export function geneWhy(g: Genome, gene: Gene, before?: Genome): string {
  if (gene === 'size') {
    const plates = byPlates(g), bigger = !before || byPlates(before) !== plates ? null : sizeOf(g) > sizeOf(before)
    if (plates) return bigger === false ? 'Size: smaller plates make smaller patches.' : 'Size: bigger plates make bigger patches.'
    return bigger ? 'Size: when the chemicals spread faster, the marks come out bigger.' : GENE_WHY.size
  }
  if (gene === 'pattern' && before && before.family !== g.family) return `Pattern: ${familyWord(before.family)} became ${familyWord(g.family)}.${GENE_WHY.pattern.slice('Pattern:'.length).replace(' in our model', ' In our model')}`
  return GENE_WHY[gene]
}
/** What a gene tap is called in the history ("Undid: Speckles"). */
export function geneStep(g: Genome, gene: Gene): string {
  const word = gene === 'shift' ? 'Colour shift' : `${gene[0]!.toUpperCase()}${gene.slice(1)}`
  return isToggle(gene) ? `${word} ${geneOn(g, gene) ? 'on' : 'off'}` : `${word} changed`
}
/** A walk animal with changed genes keeps its name: "Zebra with ringed spots", or "Zebra, remixed" when it kept its pattern. */
export const remixName = (animal: string, was: Family, now: Family) => (was === now ? `${animal}, remixed` : `${animal} with ${now === 'maze' ? 'a maze' : familyWord(now)}`)

/** A plain colour word for a hex colour ("black", "cream", "orange"). */
export function colourWord(hex: string): string {
  const [l, a, b] = hexOklab(hex)
  const c = Math.hypot(a, b), h = ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360
  // Dark orange is brown, from the same hue (45) as in the lighter rules below.
  if (l < 0.3) return c > 0.06 && l > 0.2 ? (h < 45 || h > 330 ? 'dark red' : h < 85 ? 'dark brown' : h < 200 ? 'dark green' : 'dark blue') : 'black'
  if (c < 0.035) return l > 0.88 ? 'white' : l > 0.6 ? 'pale grey' : 'grey'
  if (l > 0.88 && c < 0.07) return 'cream'
  // Skin, sand and straw: the hues of orange and yellow with little chroma are never called orange, yellow or green.
  if (h >= 45 && h < 112 && c < (h < 70 ? 0.085 : 0.12)) return l > 0.86 ? 'cream' : l > 0.6 ? (h >= 95 ? 'khaki' : 'tan') : h < 85 ? 'brown' : 'olive'
  if (h < 20 || h >= 345) return l > 0.75 ? 'pink' : 'red'
  if (h < 45) return l < 0.55 ? 'rust' : 'orange-red'
  if (h < 70) return l < 0.6 ? 'brown' : 'orange'
  if (h < 112) return l < 0.6 ? 'olive' : 'yellow'
  if (h < 160) return 'green'
  if (h < 210) return 'teal'
  if (h < 270) return 'blue'
  if (h < 310) return 'purple'
  return 'pink'
}
/** A name for an invented animal from its coat: "black spots on gold". `colours`: the ones it wears now, if not its own. */
export function nameOf(g: Genome, colours: readonly string[] = g.colours): string {
  const first = colours[0]!, last = colours[colours.length - 1]!
  // On a coat of pale dots the marks have filled the skin: what is left of the ground is the dots.
  const dots = g.family === 'holes'
  const markHex = dots ? first : last, groundHex = dots ? last : first
  const mark = colourWord(markHex), ground = colourWord(groundHex)
  const what = dots ? 'dots' : familyWord(g.family)
  // The same word for both: say which is the lighter one.
  const shade = /^(pale|dark) /.test(mark) ? '' : hexOklab(markHex)[0] > hexOklab(groundHex)[0] ? 'pale ' : 'dark '
  const name = mark === ground ? `${shade}${mark} ${what} on ${ground}` : `${mark} ${what} on ${ground}`
  return name.charAt(0).toUpperCase() + name.slice(1)
}
