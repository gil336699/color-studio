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
  /** 0–1: how much each plate's marks differ in size. */
  readonly vary: number
  /** 0–1: how much each plate's colours differ. */
  readonly tint: number
  /** The other end of a colour shift across the body (same count as the colours), or null. */
  readonly colours2: readonly string[] | null
  readonly shiftAngle: number
  /** 0–1: a finer copy of the pattern laid on top as speckles of the mark colour. */
  readonly fine: number
}
export const NO_GENES: Genes = { angle: null, plates: null, follow: 0, net: 0, vary: 0, tint: 0, colours2: null, shiftAngle: Math.PI / 2, fine: 0 }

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
  holes: { f: 0.039, k: 0.058, scale: [1.2, 1.6], aniso: [0, 0] },
  patches: { f: 0.04, k: 0.055, scale: [1, 1], aniso: [0, 0] },
  scutes: { f: 0.029, k: 0.057, scale: [0.6, 0.8], aniso: [1.4, 1.8] },
  speckled: { f: 0.034, k: 0.063, scale: [1.1, 1.4], aniso: [0, 0] },
}
export const FAMILIES = Object.keys(CHEM) as Family[]
/** Families that are plates by nature: without plates their chemistry would fill the coat. */
const PLATED: readonly Family[] = ['patches', 'scutes']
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
  }
}
/** Plates fit for a family: patches with a net between, shell plates with rings inside, stripes that follow rims. */
function platesFor(rng: Rng, family: Family): Pick<Genes, 'plates' | 'follow' | 'net' | 'vary' | 'tint'> {
  if (family === 'patches') return { plates: { size: range(rng, [13, 22]), relax: Math.round(range(rng, [1, 4])), spread: range(rng, [0.2, 0.8]) }, follow: 0, net: range(rng, [1.2, 2.4]), vary: range(rng, [0, 0.4]), tint: range(rng, [0, 0.15]) }
  if (family === 'scutes') return { plates: { size: range(rng, [22, 40]), relax: 3, spread: range(rng, [0, 0.4]) }, follow: 0.95, net: range(rng, [1.2, 1.8]), vary: range(rng, [0, 0.3]), tint: range(rng, [0, 0.15]) }
  return { plates: { size: range(rng, [40, 70]), relax: 3, spread: 0 }, follow: range(rng, [0.7, 1]), net: 0, vary: range(rng, [0, 0.3]), tint: range(rng, [0, 0.1]) }
}
const NO_PLATES = { plates: null, follow: 0, net: 0, vary: 0, tint: 0 } as const
/** Ground share: what each family leaves (spots mostly ground, holes mostly marks); middle layers are thin. */
function sharesFor(rng: Rng, family: Family, n: number): number[] {
  const ground = family === 'holes' ? range(rng, [0.25, 0.4]) : family === 'spots' || family === 'rings' || family === 'speckled' ? range(rng, [0.55, 0.7]) : range(rng, [0.4, 0.55])
  if (n < 3) return [ground, 1 - ground]
  const mid = (1 - ground) * range(rng, [0.2, 0.35])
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
export const GENES: readonly Gene[] = ['pattern', 'size', 'plates', 'colours', 'shift', 'speckles']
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
      return { ...g, ...chem, ...plates, shares: sharesFor(rng, family, n), fine: family === 'speckled' ? Math.max(g.fine, range(rng, [0.5, 0.9])) : g.fine }
    }
    case 'size': {
      if (g.plates && PLATED.includes(g.family)) {
        const size = g.family === 'patches' ? [13, 22] as const : [22, 40] as const
        return { ...g, plates: { ...g.plates, size: away(rng, size, g.plates.size) } }
      }
      const c = CHEM[g.family]
      return { ...g, scale: c.scale[1] - c.scale[0] < 0.1 ? g.scale : away(rng, c.scale, g.scale) }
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
function away(rng: Rng, [a, b]: readonly [number, number], from: number): number {
  for (let i = 0; i < 12; i++) { const v = a + (b - a) * rng(); if (Math.abs(v - from) >= (b - a) * 0.2) return v }
  return from - a > b - from ? a : b
}

/** Every gene's last change, as seeds (see setGene). Stored as numbers, so a scene and a link can carry it. */
export type Edits = Partial<Record<Gene, number>>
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
      const c = CHEM[g.family]
      const t = g.plates && PLATED.includes(g.family) ? (g.plates.size - 13) / 27 : (g.scale - c.scale[0]) / Math.max(0.1, c.scale[1] - c.scale[0])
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

/** What a gene does to this animal: on patches and shell plates, size is the size of the plates. */
export const geneWhy = (g: Genome, gene: Gene): string =>
  gene === 'size' && g.plates && PLATED.includes(g.family) ? 'Size: smaller plates make smaller patches.' : GENE_WHY[gene]

/** A plain colour word for a hex colour ("black", "cream", "orange"). */
export function colourWord(hex: string): string {
  const [l, a, b] = hexOklab(hex)
  const c = Math.hypot(a, b), h = ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360
  if (l < 0.3) return c > 0.06 && l > 0.2 ? (h < 75 || h > 330 ? 'dark red' : h < 200 ? 'dark green' : 'dark blue') : 'black'
  if (c < 0.035) return l > 0.88 ? 'white' : l > 0.6 ? 'pale grey' : 'grey'
  if (l > 0.88 && c < 0.07) return 'cream'
  if (h < 20 || h >= 345) return l > 0.75 ? 'pink' : 'red'
  if (h < 45) return l < 0.55 ? 'rust' : 'orange-red'
  if (h < 70) return l < 0.55 ? 'brown' : 'orange'
  if (h < 100) return l < 0.55 ? 'olive' : c > 0.1 ? 'yellow' : 'tan'
  if (h < 160) return 'green'
  if (h < 210) return 'teal'
  if (h < 270) return 'blue'
  if (h < 310) return 'purple'
  return 'pink'
}
/** A name for an invented animal from its coat: "black spots on gold". */
export function nameOf(g: Genome): string {
  const mark = colourWord(g.colours[g.colours.length - 1]!), ground = colourWord(g.colours[0]!)
  const what = familyWord(g.family)
  const name = mark === ground ? `${mark} ${what}` : `${mark} ${what} on ${ground}`
  return name.charAt(0).toUpperCase() + name.slice(1)
}
