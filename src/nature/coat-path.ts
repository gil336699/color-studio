// The path of animals for the living coat (Picture), and the pure maths around it. The animals are ordered by how much
// of the coat stays ground (the colour between the marks): a sea bunny's few dots leave about 78 %, a guineafowl's
// pale dots on a dark coat about 20 %. Gray–Scott spots cover about a third of a coat, mazes about half, "holes"
// (pale dots) more, so one slider is the animal, the chemistry and the colour recipe at once.
// Recipes and facts are from research notes 27 and 28 (animal coats by reaction–diffusion; nature's pattern genome),
// checked on this grid. Colours of the note-28 animals start from reference photos (uncalibrated);
// most were adjusted by eye.
import { oklchToOklab, type Oklab, type Oklch } from '../engine'
import type { Family, Genes } from './genome'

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
  /** The pattern family, for the genes row and the dice (genome.ts). */
  readonly family: Family
  /** What this animal adds to the plain chemistry: plates, a set stripe direction, a colour shift, speckles. */
  readonly genes?: Partial<Genes>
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
    id: 'bunny', family: 'spots', name: 'Sea bunny', short: 'Sea bunny', latin: 'Jorunna parva',
    f: 0.034, k: 0.063, scale: 0.6, aniso: 0, skin: [0.3, 0, 0, 1],
    colours: ['#f4efe0', '#eed58c', '#2b211b'], shares: [0.78, 0.07, 0.15], cuts: [0.25, 0.31], pattern: 'tiny dots',
    kid: 'It’s a sea slug, not a bunny. Its “fur” is tiny bumps, and some of the bumps are black.',
    adult: 'The “fur” is caryophyllidia: knobs about 0.25 mm long, each ringed by tiny spicules (Camacho-García and Gosliner 2008).',
    words: /^(sea ?bunny|bunny|sea ?slug|nudibranch|slug|jorunna)$/,
  },
  {
    id: 'azureus', family: 'spots', name: 'Blue poison frog', short: 'Blue frog', latin: 'Dendrobates tinctorius “azureus”',
    f: 0.03, k: 0.062, scale: 1.15, aniso: 0, skin: [0.6, 1, 0, 0],
    genes: { vary: 1 },
    colours: ['#5da9e6', '#1f5fae', '#0d141e'], shares: [0.68, 0.1, 0.22], cuts: [0.152, 0.234], pattern: 'spots',
    kid: 'This frog has no blue paint in its skin. Tiny shiny crystals bounce blue light back to you.',
    adult: 'In poison frogs, colour is set mostly by how thick the reflecting platelets in the skin are; blue shows where no yellow pigment lies on top (Bagnara 2007; Twomey 2020).',
    words: /^(blue ?frog|poison ?(dart )?frog|frog|dart ?frog|spots|spotty|spotted)$/,
  },
  {
    id: 'leopard', family: 'rings', name: 'Leopard', short: 'Leopard', latin: 'Panthera pardus',
    f: 0.026, k: 0.061, scale: 1.3, aniso: 0, skin: [0.15, 0, 1, 0],
    genes: { vary: 0.5, breaks: 1 },
    colours: ['#d4a25f', '#1f1813', '#b0713a'], shares: [0.67, 0.18, 0.15], cuts: [0.12, 0.256], pattern: 'rosettes',
    kid: 'Even black leopards have spots! Night cameras that use invisible light can see them.',
    adult: 'A cub’s spots open into rings and then rosettes; a two-stage reaction–diffusion model gets this by changing a few rates as the cub grows (Liu, Liaw and Maini 2006). Here some rings are broken open as they are drawn, a shortcut.',
    words: /^(leopard|leopards|rosettes?|jaguar|cheetah|big cat|cat)$/,
  },
  {
    id: 'boxfish', family: 'spots', name: 'Yellow boxfish', short: 'Boxfish', latin: 'Ostracion cubicus',
    f: 0.034, k: 0.063, scale: 0.95, aniso: 0, skin: [0.4, 0.5, 0, 0],
    genes: { vary: 0.4 },
    colours: ['#f2cb1d', '#5a4a12', '#141310'], shares: [0.65, 0.12, 0.23], cuts: [0.133, 0.223], pattern: 'dots',
    kid: 'A baby yellow boxfish is bright yellow with black dots. A big one turns bluish-brown.',
    adult: 'As the boxfish grows, its spots get smaller compared with its body: in the model, spots divide as the skin grows.',
    words: /^(box ?fish|yellow fish|fish|dots|dotty)$/,
  },
  {
    id: 'bug', family: 'rings', name: 'Hibiscus harlequin bug', short: 'Jewel bug', latin: 'Tectocoris diophthalmus',
    f: 0.03, k: 0.062, scale: 1.7, aniso: 0, skin: [0.4, 0.7, 0, 0],
    genes: { vary: 1 },
    colours: ['#e8902e', '#2a9d9a', '#0f4f5c'], shares: [0.62, 0.18, 0.2], cuts: [0.13, 0.261], pattern: 'shiny patches',
    kid: 'Its shiny blue-green is not paint. Thin layers in its shell bounce the colour back, like a soap bubble.',
    adult: 'Jewel bugs’ shiny patches are stacks of thin layers in the cuticle; this bug’s orange is a pigment, erythropterin (Fabricant 2013). In the real bug the patches vary from huge to none, and how they are placed is not known; here they grow.',
    words: /^(jewel ?bugs?|harlequin ?bugs?|shield ?bugs?|stink ?bugs?|bugs?)$/,
  },
  {
    id: 'crab', family: 'rings', name: 'Gaudy clown crab', short: 'Clown crab', latin: 'Platypodiella spectabilis',
    f: 0.03, k: 0.062, scale: 1.6, aniso: 0, skin: [0.4, 0.4, 0, 0],
    genes: { vary: 0.8 },
    colours: ['#e3ac5d', '#421e11', '#9f5b2a'], shares: [0.6, 0.1, 0.3], cuts: [0.125, 0.191], pattern: 'outlined blobs',
    kid: 'A crab’s orange comes from the same kind of colouring as a carrot’s, and the crab gets it from its food.',
    adult: 'Crab and lobster colours come mostly from carotenoids such as astaxanthin, often bound to proteins that change their colour (in lobster, Cianci 2002). How this crab’s outlines form is not known; here they are the same chemistry, cut at another level.',
    words: /^(crabs?|clown ?crabs?|gaudy ?clown ?crab|outlines?|outlined)$/,
  },
  {
    id: 'zebra', family: 'stripes', name: 'Zebra', short: 'Zebra', latin: 'Equus quagga',
    f: 0.029, k: 0.057, scale: 0.9, aniso: 1.5, skin: [0.15, 0, 1, 0],
    colours: ['#dcd7c9', '#6e6256', '#3b3029'], shares: [0.5, 0.08, 0.42], cuts: [0.18, 0.24], pattern: 'stripes',
    kid: 'Biting flies don’t like to land on zebra stripes. And zebra “black” is really a very dark brown.',
    adult: 'All zebras may start with stripes the same distance apart; Grévy’s zebra lays them down later, on a bigger embryo, so it ends up with more, thinner stripes (Bard 1977).',
    words: /^(zebra|zebras|stripes?|stripy|stripey|striped|tiger|tigers)$/,
  },
  {
    id: 'mappa', family: 'maze', name: 'Map pufferfish', short: 'Map puffer', latin: 'Arothron mappa',
    f: 0.029, k: 0.057, scale: 0.55, aniso: 0, skin: [0.4, 0.4, 0, 0],
    colours: ['#ddd6b2', '#9c8f6f', '#2a2620'], shares: [0.49, 0.1, 0.41], cuts: [0.15, 0.215], pattern: 'a maze',
    kid: 'When a puffer with light spots and a puffer with dark spots have babies, the babies can get a maze.',
    adult: 'Genomes show two maze puffers are recent hybrids of a white-spotted and a black-spotted species, as the model predicted; the map puffer is older, with traces of past hybridization (Miyazawa 2010, 2020).',
    words: /^(puffer|pufferfish|puffer ?fish|map ?puffer|blowfish|maze|mazes|labyrinth)$/,
  },
  {
    id: 'mandarin', family: 'maze', name: 'Mandarinfish', short: 'Mandarin', latin: 'Synchiropus splendidus',
    f: 0.029, k: 0.057, scale: 0.7, aniso: 0, skin: [0.4, 0.8, 0, 0],
    colours: ['#1f5fc8', '#14204a', '#ef8a22'], shares: [0.47, 0.13, 0.4], cuts: [0.143, 0.208], pattern: 'swirls',
    kid: 'Most blue fish use tiny shiny crystals. This little fish has real blue colour inside its skin cells.',
    adult: 'The mandarinfish and a close relative are the only backboned animals known to have blue pigment cells, called cyanophores; the pigment itself is still unknown (Goda and Fujii 1995; Bagnara 2007). How its swirls form is not known.',
    words: /^(mandarin ?fish|mandarinfish|mandarin|dragonets?|mandarin ?dragonet|swirls?|swirly)$/,
  },
  {
    id: 'turtle', family: 'scutes', name: 'Red-eared slider', short: 'Turtle', latin: 'Trachemys scripta elegans',
    f: 0.029, k: 0.057, scale: 1.5, aniso: 1.6, skin: [0.4, 0.6, 0, 0],
    genes: { plates: { size: 80, relax: 3, spread: 0 }, follow: 0.95, net: 1.6, tint: 0.12 },
    colours: ['#7c8038', '#363913', '#bbbc5c'], shares: [0.45, 0.25, 0.3], cuts: [0.14, 0.318], pattern: 'shell lines',
    kid: 'A turtle’s shell is covered in plates. In the egg, each plate starts as a tiny thick spot, and they grow until they meet.',
    adult: 'A reaction–diffusion model fits how the scutes form: their centres space out, then spread until they meet at seams (Moustakas-Verho 2014). That looks much like a Voronoi diagram, which is how we draw it. What draws the yellow lines is not known.',
    words: /^(turtles?|sliders?|red.?eared ?slider|tortoises?|shells?|scutes?)$/,
  },
  {
    id: 'chromodorid', family: 'maze', name: 'Chromodorid sea slug', short: 'Sea slug', latin: 'Chromodorididae',
    f: 0.029, k: 0.057, scale: 0.95, aniso: 0.6, skin: [0.4, 0.8, 0, 0],
    colours: ['#ebe8d8', '#de822b', '#183049'], shares: [0.43, 0.17, 0.4], cuts: [0.141, 0.239], pattern: 'wavy lines',
    kid: 'Its blue is not paint: tiny crystal plates in its skin bounce blue light. Some sea slugs take orange colour from their food.',
    adult: 'In the chromodorids studied so far, the blue is structural, from guanine plates (Humphrey 2026). In the first one raised in a lab, colour appeared about 36 days after hatching (Hayashi and Nakano 2024).',
    words: /^(chromodorids?|chromodoris|blue ?sea ?slugs?|nudibranchs)$/,
  },
  {
    id: 'beetle', family: 'bands', name: 'Leaf beetle', short: 'Beetle', latin: 'Chrysomelidae',
    f: 0.022, k: 0.051, scale: 1.7, aniso: 2, skin: [0.3, 1, 0, 0],
    genes: { angle: 0 },
    colours: ['#2bb35a', '#9f3315', '#e3361a'], shares: [0.41, 0.14, 0.45], cuts: [0.125, 0.205], pattern: 'broad stripes',
    kid: 'Its shine is not paint. Thin layers in its shell bounce back green light, like a soap bubble.',
    adult: 'Leaf beetles’ metallic colours come from a stack of thin layers that forms as the shell hardens (Onelli 2017). How their stripes form is not known; here stretched chemistry draws them.',
    words: /^(beetles?|leaf ?beetles?|(broad|contour) ?stripes?)$/,
  },
  {
    id: 'leucomelas', family: 'bands', name: 'Yellow-banded poison frog', short: 'Bee frog', latin: 'Dendrobates leucomelas',
    f: 0.022, k: 0.051, scale: 1.8, aniso: 2, skin: [0.6, 1, 0, 0],
    genes: { vary: 0.8 },
    colours: ['#121110', '#3b2f10', '#f0c21e'], shares: [0.39, 0.06, 0.55], cuts: [0.115, 0.145], pattern: 'bands',
    kid: 'Yellow and black says “don’t eat me” to a hungry bird.',
    adult: 'In 68 captive frogs photographed for years, the yellow area shrank steadily with age, so a frog’s pattern is not fixed (Yuan 2022).',
    words: /^(yellow ?frog|banded ?frog|(bumble ?)?bee ?frog|bands?|banded|bee|bumblebee)$/,
  },
  {
    id: 'leafhopper', family: 'bands', name: 'Red-banded leafhopper', short: 'Leafhopper', latin: 'Graphocephala coccinea',
    f: 0.022, k: 0.051, scale: 1.3, aniso: 2, skin: [0.4, 0.8, 0, 0],
    genes: { angle: Math.PI / 2, colours2: ['#efd76a', '#c76a1f', '#e9892c'], shiftAngle: -Math.PI / 2 },
    colours: ['#8fc3da', '#a3261b', '#e84d38'], shares: [0.37, 0.13, 0.5], cuts: [0.098, 0.167], pattern: 'stripes',
    kid: 'Red-banded leafhoppers all wear stripes in about the same places, like a uniform. Some are blue and red, some green and red.',
    adult: 'The stripes sit in about the same places on every one, which points to a fixed body plan rather than reaction–diffusion, but nobody has tested it. Whether its blue is a pigment or a structure is not known. Here stretched chemistry draws them.',
    words: /^(leafhoppers?|leaf ?hoppers?|red.?banded ?leafhopper|candy ?stripes?)$/,
  },
  {
    id: 'mackerel', family: 'stripes', name: 'Atlantic mackerel', short: 'Mackerel', latin: 'Scomber scombrus',
    f: 0.029, k: 0.057, scale: 0.9, aniso: 1.2, skin: [0.4, 0.9, 0, 0],
    genes: { angle: Math.PI / 2 + 0.2, colours2: ['#dfe5e3', '#9aa8a5', '#5c6966'], shiftAngle: Math.PI / 2 },
    colours: ['#6fa59a', '#2f4d47', '#141c1b'], shares: [0.36, 0.14, 0.5], cuts: [0.099, 0.175], pattern: 'wavy bars',
    kid: 'A mackerel is dark on top and silver underneath. From above, its dark back is hard to see against the deep water.',
    adult: 'Countershading: the dark, barred back matches deep water seen from above. The silver sides act as mirrors; a pale belly helps less, because light from above is too bright to match (Johnsen and Sosik 2003). The silver is guanine crystals, a structural colour (Denton 1970).',
    words: /^(mackerels?|silver ?fish|wavy ?bars?|bars)$/,
  },
  {
    id: 'discus', family: 'stripes', name: 'Discus', short: 'Discus', latin: 'Symphysodon',
    f: 0.029, k: 0.057, scale: 1.15, aniso: 0.9, skin: [0.4, 0.8, 0, 0],
    genes: { angle: 0.12, vary: 0.7 },
    colours: ['#57b9c2', '#c7837f', '#b0283a'], shares: [0.35, 0.15, 0.5], cuts: [0.108, 0.184], pattern: 'wavy lines',
    kid: 'Discus parents feed their babies with a special slime that their own skin makes.',
    adult: 'Both discus parents make a skin mucus that their young feed on for weeks, a little like milk (Buckley 2010). Turquoise and red discus are aquarium strains bred from wild fish.',
    words: /^(discus|discus ?fish|cichlids?|wavy ?lines?)$/,
  },
  {
    id: 'moray', family: 'patches', name: 'Honeycomb moray', short: 'Moray', latin: 'Gymnothorax favagineus',
    f: 0.04, k: 0.055, scale: 1, aniso: 0, skin: [0.4, 0.7, 0, 0],
    genes: { plates: { size: 14.6, relax: 3, spread: 0.3 }, net: 1.4 },
    colours: ['#eceee2', '#4a4a3c', '#0d0c0a'], shares: [0.32, 0.1, 0.58], cuts: [0.030, 0.087], pattern: 'a honeycomb',
    kid: 'It looks like a giraffe that went for a swim: dark blotches in a pale net.',
    adult: 'The giraffe’s rule again: dark plates with pale gaps between them. Nobody has tested what makes the real eel’s net. Eels in murky water tend to be blacker (FishBase).',
    words: /^(morays?|moray ?eels?|eels?|honeycomb ?moray|honeycomb)$/,
  },
  {
    id: 'giraffe', family: 'patches', name: 'Giraffe', short: 'Giraffe', latin: 'Giraffa reticulata',
    f: 0.04, k: 0.055, scale: 1, aniso: 0, skin: [0.15, 0, 1, 0],
    genes: { plates: { size: 21, relax: 2, spread: 0.7 }, net: 2.2, tint: 0.12 },
    colours: ['#f1cc9b', '#cc8f56', '#8f4919'], shares: [0.29, 0.13, 0.58], cuts: [0.015, 0.128], pattern: 'patches',
    kid: 'Every giraffe has its own patch pattern, and keeps it all its life, like a name tag.',
    adult: 'In wild Masai giraffes, patch shape seems to pass from mother to calf, and calves with bigger, less stretched patches survived their first months better (Lee 2018). In one giraffe, each dark patch matched the area fed by one artery (Taylor 2023). What lays out the patches is not known; here each grows on a plate, and the net is the gap between plates.',
    words: /^(giraffe|giraffes|patch(es)?|net|nets)$/,
  },
  {
    id: 'trigger', family: 'holes', name: 'Clown triggerfish', short: 'Triggerfish', latin: 'Balistoides conspicillum',
    f: 0.042, k: 0.059, scale: 1.5, aniso: 0, skin: [0.4, 0.5, 0, 0],
    genes: { colours2: ['#e3c24a', '#3a2f24', '#0b0909'], shiftAngle: -Math.PI / 2 },
    colours: ['#f1f0ea', '#3c3a36', '#0b0909'], shares: [0.24, 0.08, 0.68], cuts: [0.202, 0.227], pattern: 'big pale spots',
    kid: 'Big white spots on its belly, small black ones on its yellow back: one fish, two patterns.',
    adult: 'Belly and back carry different patterns, so something along the body must change the recipe. A 2026 review uses this fish as its example, but nobody has tested it (Weller 2026). Here only the colour shifts; the real back has black spots on yellow.',
    words: /^(trigger ?fish|triggerfish|clown ?triggerfish|big ?spots)$/,
  },
  {
    id: 'meleagris', family: 'holes', name: 'Guineafowl puffer', short: 'Guineafowl', latin: 'Arothron meleagris',
    f: 0.042, k: 0.059, scale: 0.6, aniso: 0, skin: [0.4, 0.5, 0, 0],
    colours: ['#f4f3ee', '#5d6064', '#1b1d20'], shares: [0.2, 0.1, 0.7], cuts: [0.138, 0.196], pattern: 'pale dots',
    kid: 'The opposite of a spotted fish: white dots on a dark coat.',
    adult: 'The “holes” pattern: the same chemistry at other rates, where the second chemical fills the coat and leaves pale holes.',
    words: /^(guinea ?fowl|guineafowl ?puffer|white dots|pale dots|holes)$/,
  },
]

export const N = PATH.length

/**
 * Each animal's permanent number in saved palettes and links: its place in this list. Add new animals at the END and
 * never reorder: the walk's own order can change, but a saved zebra must stay a zebra. The first nine are 0.5's walk.
 */
const NUMBERS: readonly string[] = [
  'bunny', 'azureus', 'leopard', 'boxfish', 'zebra', 'mappa', 'leucomelas', 'giraffe', 'meleagris',
  'bug', 'crab', 'mandarin', 'turtle', 'chromodorid', 'beetle', 'leafhopper', 'mackerel', 'discus', 'moray', 'trigger',
]
/** The number to save for the animal at this place on the walk. */
export const savedNumber = (k: number): number => NUMBERS.indexOf(PATH[k]?.id ?? '')
/** The place on the walk of a saved animal, or -1 (a number this version does not know). */
export const placeOf = (saved: number): number => PATH.findIndex((a) => a.id === NUMBERS[Math.round(saved)])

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
  const w = word.trim().toLowerCase().replace(/[!?.]+$/, '').replace(/[’']/g, '').replace(/^(an?|the|my) (?=\S)/, '')
  const plain = (t: string) => t.toLowerCase().replace(/[’']/g, '')
  const named = PATH.findIndex((a) => plain(a.name) === w || plain(a.short) === w)
  if (named >= 0) return named
  const at = PATH.findIndex((a) => a.words.test(w))
  // "Leopard print", "giraffe pattern", "zebra skin": the animal is what was asked for.
  const bare = w.replace(/ (prints?|patterns?|skins?|coats?|fur)$/, '')
  return at >= 0 || bare === w ? at : animalFor(bare)
}

/**
 * The even coat a pair of rates settles into when the second chemical has filled it (Gray-Scott's upper steady state),
 * or the plain coat [1, 0] when those rates have none.
 */
export function filledState(f: number, k: number): [number, number] {
  const d = 1 - (4 * (f + k) ** 2) / f
  if (d < 0) return [1, 0]
  const v = (f * (1 + Math.sqrt(d))) / (2 * (f + k))
  return [(f + k) / v, v]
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

/**
 * The shares to cut the coat at when speckles lie on top, so that each colour still covers its own share of what you
 * see. Speckles are a finer copy of the marks laid over the coat with strength `fine`: marks cut to share m cover
 * m + (1 - m)·m·fine, and every other colour keeps 1 - m·fine of its area. This solves that backwards.
 */
export function underSpeckles(shares: readonly number[], fine: number): number[] {
  const n = shares.length
  if (n < 2 || fine <= 0) return [...shares]
  const mark = shares[n - 1]!, b = 1 + fine
  const m = (b - Math.sqrt(b * b - 4 * fine * mark)) / (2 * fine)
  return shares.map((s, i) => (i === n - 1 ? m : s / (1 - m * fine)))
}

/** Colours an animal wore in an earlier version, so an old palette or link still finds its animal. */
export const OLD_COLOURS: Readonly<Record<string, readonly string[]>> = { giraffe: ['#ebe2cb', '#9a5a31', '#86492a'] }
