// The path of animals for the living coat (Picture), and the pure maths around it. The animals are ordered by how much
// of the coat stays ground (the colour between the marks): a sea bunny's few dots leave about 78 %, a guineafowl's
// pale dots on a dark coat about 20 %. Gray–Scott spots cover about a third of a coat, mazes about half, "holes"
// (pale dots) more, so one slider is the animal, the chemistry and the colour recipe at once.
// Recipes and facts are from research note 27 (animal coats by reaction–diffusion), checked on this grid.
import { oklchToOklab, type Oklab, type Oklch } from '../engine'

/** One stop of the chemistry along the path. */
export interface Stop {
  readonly f: number
  readonly k: number
  /** Mark size, 0.4–1 of the plain Gray–Scott size (diffusion slowed, reactions sped up). */
  readonly scale: number
  /** Stripes: how much faster the second chemical spreads along the stripe direction than across it (0 = none).
   *  Only that chemical is stretched: stretching both gives a stretched maze, not stripes (note 27, §2.4). */
  readonly aniso: number
  /** Skin: relief, gloss, fur, fuzz (0–1 each). */
  readonly skin: readonly [number, number, number, number]
}

export interface Animal extends Stop {
  readonly id: string
  readonly name: string
  /** A short name for the chip under the walk. */
  readonly short: string
  readonly latin: string
  /** Ground, middle and mark (hex), from the lowest amount of the second chemical to the highest. */
  readonly colours: readonly [string, string, string]
  /** Each colour's natural share of the coat at this stop (measured on this grid with the cuts below). */
  readonly shares: readonly [number, number, number]
  /** The amounts of the second chemical where ground gives way to middle, and middle to mark (for measuring). */
  readonly cuts: readonly [number, number]
  /** What the pattern is called, for the whisper ("spots", "a maze"). */
  readonly pattern: string
  /** One sentence a seven-year-old can follow, and true. */
  readonly kid: string
  /** The grown-up version, with its source. */
  readonly adult: string
  /** Words that bring it up ("zebra", "stripes"). */
  readonly words: RegExp
}

export const PATH: readonly Animal[] = [
  {
    id: 'bunny', name: 'Sea bunny', short: 'Sea bunny', latin: 'Jorunna parva',
    f: 0.034, k: 0.063, scale: 0.6, aniso: 0, skin: [0.3, 0, 0, 1],
    colours: ['#f4efe0', '#eed58c', '#2b211b'], shares: [0.78, 0.07, 0.15], cuts: [0.25, 0.31], pattern: 'tiny dots',
    kid: 'It’s a sea slug, not a bunny. Its “fur” is tiny bumps, and some of the bumps are black.',
    adult: 'The “fur” is caryophyllidia: knobs about 0.25 mm long, each ringed by tiny spicules (Camacho-García and Gosliner 2008).',
    words: /^(sea ?bunny|bunny|sea ?slug|nudibranch|slug|jorunna)$/,
  },
  {
    id: 'azureus', name: 'Blue poison frog', short: 'Blue frog', latin: 'Dendrobates tinctorius “azureus”',
    f: 0.03, k: 0.062, scale: 0.85, aniso: 0, skin: [0.6, 1, 0, 0],
    colours: ['#5da9e6', '#1f5fae', '#0d141e'], shares: [0.68, 0.1, 0.22], cuts: [0.14, 0.215], pattern: 'spots',
    kid: 'This frog has no blue paint in its skin. Tiny shiny crystals bounce blue light back to you.',
    adult: 'In poison frogs, colour is set mostly by how thick the reflecting platelets in the skin are; blue shows where no yellow pigment lies on top (Bagnara 2007; Twomey 2020).',
    words: /^(blue ?frog|poison ?(dart )?frog|frog|dart ?frog|spots|spotty|spotted)$/,
  },
  {
    id: 'leopard', name: 'Leopard', short: 'Leopard', latin: 'Panthera pardus',
    f: 0.026, k: 0.061, scale: 1, aniso: 0, skin: [0.15, 0, 1, 0],
    colours: ['#d4a25f', '#1f1813', '#b0713a'], shares: [0.67, 0.18, 0.15], cuts: [0.115, 0.26], pattern: 'rosettes',
    kid: 'Even black leopards have spots! Night cameras that use invisible light can see them.',
    adult: 'A cub’s spots open into rings and then rosettes; a two-stage reaction–diffusion model gets this by changing a few rates as the cub grows (Liu, Liaw and Maini 2006). Here the rings are unbroken.',
    words: /^(leopard|leopards|rosettes?|jaguar|cheetah|big cat|cat)$/,
  },
  {
    id: 'boxfish', name: 'Yellow boxfish', short: 'Boxfish', latin: 'Ostracion cubicus',
    f: 0.034, k: 0.063, scale: 0.7, aniso: 0, skin: [0.4, 0.5, 0, 0],
    colours: ['#f2cb1d', '#5a4a12', '#141310'], shares: [0.65, 0.12, 0.23], cuts: [0.12, 0.21], pattern: 'dots',
    kid: 'A baby yellow boxfish is bright yellow with black dots. A big one turns bluish-brown.',
    adult: 'As the boxfish grows, its spots get smaller compared with its body: in the model, spots divide as the skin grows.',
    words: /^(box ?fish|yellow fish|fish|dots|dotty)$/,
  },
  {
    id: 'zebra', name: 'Zebra', short: 'Zebra', latin: 'Equus quagga',
    f: 0.029, k: 0.057, scale: 0.9, aniso: 1.5, skin: [0.15, 0, 1, 0],
    colours: ['#dcd7c9', '#6e6256', '#3b3029'], shares: [0.5, 0.08, 0.42], cuts: [0.18, 0.24], pattern: 'stripes',
    kid: 'Biting flies don’t like to land on zebra stripes. And zebra “black” is really a very dark brown.',
    adult: 'All zebras may start with stripes the same distance apart; Grévy’s zebra lays them down later, on a bigger embryo, so it ends up with more, thinner stripes (Bard 1977).',
    words: /^(zebra|zebras|stripes?|stripy|stripey|striped|tiger|tigers)$/,
  },
  {
    id: 'mappa', name: 'Map pufferfish', short: 'Map puffer', latin: 'Arothron mappa',
    f: 0.029, k: 0.057, scale: 0.55, aniso: 0, skin: [0.4, 0.4, 0, 0],
    colours: ['#ddd6b2', '#9c8f6f', '#2a2620'], shares: [0.49, 0.1, 0.41], cuts: [0.15, 0.215], pattern: 'a maze',
    kid: 'When a puffer with light spots and a puffer with dark spots have babies, the babies can get a maze.',
    adult: 'Genomes show two maze puffers are recent hybrids of a white-spotted and a black-spotted species, as the model predicted; the map puffer is older, with traces of past hybridization (Miyazawa 2010, 2020).',
    words: /^(puffer|pufferfish|puffer ?fish|map ?puffer|blowfish|maze|mazes|labyrinth)$/,
  },
  {
    id: 'leucomelas', name: 'Yellow-banded poison frog', short: 'Bee frog', latin: 'Dendrobates leucomelas',
    f: 0.022, k: 0.051, scale: 1, aniso: 2, skin: [0.6, 1, 0, 0],
    colours: ['#121110', '#3b2f10', '#f0c21e'], shares: [0.39, 0.06, 0.55], cuts: [0.115, 0.145], pattern: 'bands',
    kid: 'Yellow and black says “don’t eat me” to a hungry bird.',
    adult: 'In 68 captive frogs photographed for years, the yellow area shrank steadily with age, so a frog’s pattern is not fixed (Yuan 2022).',
    words: /^(yellow ?frog|banded ?frog|(bumble ?)?bee ?frog|bands?|banded|bee|bumblebee)$/,
  },
  {
    id: 'giraffe', name: 'Giraffe', short: 'Giraffe', latin: 'Giraffa reticulata',
    f: 0.03, k: 0.0615, scale: 1, aniso: 0, skin: [0.15, 0, 1, 0],
    colours: ['#ebe2cb', '#9a5a31', '#86492a'], shares: [0.24, 0.5, 0.26], cuts: [0.027, 0.185], pattern: 'a net',
    kid: 'Every giraffe has its own patch pattern, and keeps it all its life, like a name tag.',
    adult: 'In wild Masai giraffes, patch shape seems to pass from mother to calf, and calves with bigger, rounder patches survived their first months better (Lee 2018). Here the net is where spots almost meet.',
    words: /^(giraffe|giraffes|patch(es)?|net|nets|honeycomb)$/,
  },
  {
    id: 'meleagris', name: 'Guineafowl puffer', short: 'Guineafowl', latin: 'Arothron meleagris',
    f: 0.039, k: 0.058, scale: 0.6, aniso: 0, skin: [0.4, 0.5, 0, 0],
    colours: ['#f4f3ee', '#5d6064', '#1b1d20'], shares: [0.2, 0.1, 0.7], cuts: [0.195, 0.23], pattern: 'pale dots',
    kid: 'The opposite of a spotted fish: white dots on a dark coat.',
    adult: 'The “holes” pattern: the same chemistry at other rates, where the second chemical fills the coat and leaves pale holes.',
    words: /^(guinea ?fowl|guineafowl ?puffer|white dots|pale dots|holes)$/,
  },
]

export const N = PATH.length

/** The ground share each animal's coat leaves, along the path. Falls steadily. */
export const GROUND: readonly number[] = PATH.map((a) => a.shares[0])

/** The place on the path whose coat naturally leaves this much ground (so the chemistry fits the shares asked for). */
export function sForGround(g: number): number {
  if (g >= GROUND[0]!) return 0
  for (let i = 0; i < N - 1; i++) {
    const a = GROUND[i]!, b = GROUND[i + 1]!
    if (g <= a && g >= b) return i + (a - g) / Math.max(1e-9, a - b)
  }
  return N - 1
}

/** Each animal holds its own values for a stretch round its stop; only the middle of a gap blends (as in the shader). */
export function blendAt(sp: number): number {
  const x = Math.max(0, Math.min(1, (sp - Math.floor(sp) - 0.22) / 0.56))
  return x * x * (3 - 2 * x)
}

/**
 * Where to cut the second chemical so each colour covers exactly its share: the coat's amounts, sorted, cut at the
 * running totals of the shares. `v` is a sample of the coat. Cuts never fall below `floor` (a cut inside the flat
 * ground would turn noise into speckles) and always rise.
 */
export function cutsFor(v: ArrayLike<number>, shares: readonly number[], floor = 0.012, sorted = false): number[] {
  const n = v.length
  if (!n || shares.length < 2) return []
  const s = sorted ? v : Float32Array.from(v).sort()
  const tot = shares.reduce((a, b) => a + b, 0) || 1
  const out: number[] = []
  let acc = 0, prev = -Infinity
  for (let i = 0; i < shares.length - 1; i++) {
    acc += (shares[i] ?? 0) / tot
    const q = s[Math.min(n - 1, Math.max(0, Math.floor(acc * n)))]!
    const c = Math.max(q, floor, prev + 0.002)
    out.push(c)
    prev = c
  }
  return out
}

/** The share of a sample that falls in each band between cuts (lowest first). */
export function bandShares(v: ArrayLike<number>, cuts: readonly number[]): number[] {
  const c = new Array<number>(cuts.length + 1).fill(0)
  for (let i = 0; i < v.length; i++) {
    const x = v[i]!
    let b = 0
    while (b < cuts.length && x >= cuts[b]!) b++
    c[b]!++
  }
  return c.map((k) => k / Math.max(1, v.length))
}

const hex = (h: string) => h.toLowerCase()
/** The animal whose own palette this is (same colours in the same order), or -1. */
export function animalOf(colours: readonly string[]): number {
  return PATH.findIndex((a) => a.colours.length === colours.length && a.colours.every((c, i) => hex(c) === hex(colours[i] ?? '')))
}

/** The animal a typed word asks for, or -1. */
export function animalFor(word: string): number {
  const w = word.trim().toLowerCase().replace(/[!?.]+$/, '')
  return PATH.findIndex((a) => a.words.test(w))
}

/** Mean OKLab distance between two palettes of the same length (Infinity if the lengths differ). */
export function paletteDistance(a: readonly Oklch[], b: readonly Oklch[]): number {
  if (a.length !== b.length || !a.length) return Infinity
  let d = 0
  for (let i = 0; i < a.length; i++) {
    const p = oklchToOklab(a[i]!), q = oklchToOklab(b[i]!)
    d += Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2])
  }
  return d / a.length
}

/** OKLab of a hex colour. */
export function hexOklab(h: string): Oklab {
  const n = parseInt(h.slice(1), 16)
  const lin = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
  const r = lin(((n >> 16) & 255) / 255), g = lin(((n >> 8) & 255) / 255), b = lin((n & 255) / 255)
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s]
}

/** The palette between two neighbouring animals (colours blended in OKLab, shares blended), for a walk in progress. */
export function between(sp: number): { colours: Oklab[]; shares: number[] } {
  const s = Math.max(0, Math.min(N - 1, sp))
  const i = Math.floor(s), j = Math.min(i + 1, N - 1), f = blendAt(s)
  const A = PATH[i]!, B = PATH[j]!
  const colours = A.colours.map((c, k) => { const p = hexOklab(c), q = hexOklab(B.colours[k]!); return [p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f, p[2] + (q[2] - p[2]) * f] as Oklab })
  const shares = A.shares.map((x, k) => x + ((B.shares[k] ?? x) - x) * f)
  return { colours, shares }
}
