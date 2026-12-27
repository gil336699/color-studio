import { describe, expect, it } from 'vitest'
import { FAMILIES, GENES, applyEdits, colourWord, geneLabel, geneOn, geneStep, geneWhy, isToggle, looksDifferent, nameOf, paletteScore, plateCount, randomGenome, remixName, setGene, sizeT, tapEdit, toStop, MIN_VALUE_STEP } from './genome'
import { hexOklab } from './coat-path'

// A plain test palette: n greys from dark to light, or (when `flat`) n near-identical greys, so the readable rule
// has to keep drawing.
const greys = (rng: () => number, n: number) => Array.from({ length: n }, (_, i) => {
  const v = Math.round(30 + (i / Math.max(1, n - 1)) * 190 + rng() * 10)
  return '#' + [v, v, v].map((c) => c.toString(16).padStart(2, '0')).join('')
})

describe('randomGenome', () => {
  it('gives the same animal for the same seed', () => {
    expect(randomGenome(7, greys)).toEqual(randomGenome(7, greys))
    expect(randomGenome(7, greys)).not.toEqual(randomGenome(8, greys))
  })
  it('reaches every family over many seeds', () => {
    const seen = new Set<string>()
    for (let s = 1; s <= 300; s++) seen.add(randomGenome(s, greys).family)
    expect([...seen].sort()).toEqual([...FAMILIES].sort())
  })
  it('keeps shares that add to 1 and one colour per share', () => {
    for (let s = 1; s <= 100; s++) {
      const g = randomGenome(s, greys)
      expect(g.colours.length).toBe(g.shares.length)
      expect(g.shares.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 9)
      expect(Math.min(...g.shares)).toBeGreaterThan(0)
    }
  })
  it('draws again until ground and marks differ in value', () => {
    // The palette function gives a flat palette 4 times in 5, so most first draws fail the rule.
    let calls = 0
    const fussy = (rng: () => number, n: number) => (++calls % 5 ? Array(n).fill('#808080') : greys(rng, n))
    for (let s = 1; s <= 40; s++) {
      const g = randomGenome(s, fussy)
      const lab = g.colours.map(hexOklab)
      expect(Math.abs(lab[0]![0] - lab[lab.length - 1]![0])).toBeGreaterThanOrEqual(MIN_VALUE_STEP)
    }
  })
  it('keeps its light-to-dark step all the way across a colour shift', () => {
    // Greys that run either way, so the two ends of a shift can be drawn against each other.
    const either = (rng: () => number, n: number) => { const c = greys(rng, n); return rng() < 0.5 ? c : c.reverse() }
    const step = (a: string, b: string) => hexOklab(b)[0] - hexOklab(a)[0]
    let shifts = 0
    for (let s = 1; s <= 400; s++) {
      for (const g of [randomGenome(s, either), setGene(randomGenome(s, either), 'shift', s, either), setGene(randomGenome(s, either), 'colours', s, either)]) {
        if (!g.colours2) continue
        shifts++
        const k = g.colours.length - 1
        const half = (step(g.colours[0]!, g.colours[k]!) + step(g.colours2[0]!, g.colours2[k]!)) / 2
        expect(Math.abs(half), `seed ${s}`).toBeGreaterThanOrEqual(MIN_VALUE_STEP)
      }
    }
    expect(shifts).toBeGreaterThan(300)
  })
  it('uses chemistry that grows its family (stripes stretch, spots do not)', () => {
    for (let s = 1; s <= 200; s++) {
      const g = randomGenome(s, greys)
      if (g.family === 'spots' || g.family === 'holes' || g.family === 'patches') expect(g.aniso).toBe(0)
      if (g.family === 'stripes' || g.family === 'bands') expect(g.aniso).toBeGreaterThan(0.5)
      if (g.family === 'patches' || g.family === 'scutes') expect(g.plates).not.toBeNull()
      expect(toStop(g)).toMatchObject({ f: g.f, k: g.k, scale: g.scale })
    }
  })
})

describe('paletteScore', () => {
  it('passes a strong light-to-dark palette and fails a flat one', () => {
    expect(paletteScore(['#f4f1ea', '#141414'])).toBeGreaterThanOrEqual(1)
    expect(paletteScore(['#808080', '#858585'])).toBeLessThan(1)
    // Strong value step, but two layers nearly the same: fails on the layer rule.
    expect(paletteScore(['#f4f1ea', '#202020', '#222222'])).toBeLessThan(1)
  })
})

describe('plateCount', () => {
  it('keeps plate size, not plate count, as the grid grows', () => {
    const g = { ...randomGenome(1, greys), plates: { size: 20, relax: 2, spread: 0 } }
    expect(plateCount(g, 100, 100)).toBe(25)
    expect(plateCount(g, 200, 200)).toBe(100)
    expect(plateCount({ ...g, plates: null }, 100, 100)).toBe(0)
  })
})

describe('setGene', () => {
  const base = () => randomGenome(11, greys)
  it('changes the pattern and keeps the colours', () => {
    const g = base()
    const h = setGene(g, 'pattern', 5, greys)
    expect(h.family).not.toBe(g.family)
    expect(h.colours).toEqual(g.colours)
    expect(h.shares.length).toBe(g.colours.length)
  })
  it('turns plates on and off; patches without plates fall back to blotches', () => {
    const g = setGene({ ...base(), family: 'spots' as const, plates: null }, 'plates', 9, greys)
    expect(g.plates).not.toBeNull()
    expect(g.family).toBe('patches')
    expect(g.net).toBeGreaterThan(0)
    const off = setGene(g, 'plates', -9, greys)
    expect(off.plates).toBeNull()
    expect(off.net).toBe(0)
    expect(off.family).toBe('spots')
  })
  it('gives stripes plates to follow instead of a net', () => {
    const g = setGene({ ...base(), family: 'stripes' as const, plates: null, net: 0, follow: 0 }, 'plates', 4, greys)
    expect(g.family).toBe('stripes')
    expect(g.follow).toBeGreaterThan(0.5)
    expect(g.net).toBe(0)
  })
  it('keeps small marks small and big marks big when the pattern changes', () => {
    for (let seed = 1; seed <= 60; seed++) for (const t of [0, 1]) {
      const g = { ...randomGenome(seed, greys), family: 'spots' as const, plates: null, scale: t ? 1.5 : 0.7 }
      const h = setGene(g, 'pattern', seed * 7 + 1, greys)
      expect(h.family).not.toBe('spots')
      expect(sizeT(h), `${seed} ${h.family}`).toBeCloseTo(t, 6)
      expect(geneLabel(h, 'size')).toBe(t ? 'Big' : 'Small')
    }
  })
  it('re-draws the size far enough to see', () => {
    const g = { ...base(), family: 'spots' as const, scale: 1, plates: null }
    const h = setGene(g, 'size', 3, greys)
    expect(Math.abs(h.scale - g.scale)).toBeGreaterThanOrEqual((1.5 - 0.7) * 0.2 - 1e-9)
  })
  it('toggles the colour shift and the speckles', () => {
    const g = { ...base(), colours2: null, fine: 0 }
    const s = setGene(g, 'shift', 7, greys)
    expect(s.colours2?.length).toBe(g.colours.length)
    expect(setGene(s, 'shift', -7, greys).colours2).toBeNull()
    const k = setGene(g, 'speckles', 2, greys)
    expect(k.fine).toBeGreaterThan(0)
    expect(setGene(k, 'speckles', -2, greys).fine).toBe(0)
  })
  it('changes only the colours with the colours gene', () => {
    const g = base()
    const h = setGene(g, 'colours', 8, greys)
    expect({ ...h, colours: g.colours, colours2: g.colours2 }).toEqual(g)
  })
  it('applies edits in gene order, the same way every time', () => {
    const edits = { pattern: 3, plates: 4, colours: 5 }
    expect(applyEdits(base(), edits, greys)).toEqual(applyEdits(base(), edits, greys))
    expect(applyEdits(base(), {}, greys)).toEqual(base())
  })
})

describe('one tap on a gene', () => {
  it('always shows: another pattern, a size you can see, a toggle that flips, over many animals and taps', () => {
    let n = 1
    const draw = () => (n = (n * 48271) % 2147483647)
    for (let seed = 1; seed <= 40; seed++) {
      const start = randomGenome(seed, greys)
      let edits = {}
      for (let i = 0; i < 12; i++) {
        const gene = GENES[(seed + i) % GENES.length]!
        const before = applyEdits(start, edits, greys)
        edits = tapEdit(start, edits, gene, greys, draw)
        const after = applyEdits(start, edits, greys)
        if (isToggle(gene)) expect(geneOn(after, gene), `${seed} ${gene}`).toBe(!geneOn(before, gene))
        else expect(looksDifferent(before, after, gene), `${seed} ${i} ${gene} ${before.family}`).toBe(true)
      }
    }
  })
  it('tells a size apart by the plates on a coat of plates, by the marks on any other', () => {
    const g = randomGenome(1, greys)
    const patches = (size: number, scale = 1) => ({ ...g, family: 'patches' as const, plates: { size, relax: 1, spread: 0 }, scale })
    expect(looksDifferent(patches(15), patches(15, 2), 'size')).toBe(false)
    expect(looksDifferent(patches(15), patches(18), 'size')).toBe(true)
  })
})

describe('words', () => {
  it('names an invented animal by its colours and pattern', () => {
    const g = { ...randomGenome(1, greys), family: 'spots' as const, colours: ['#f4c430', '#141414'] }
    expect(nameOf(g)).toBe('Black spots on yellow')
    expect(colourWord('#f6f3ec')).toBe('white')
    expect(colourWord('#1d4fd8')).toBe('blue')
  })
  it('names pale dots by the dots, not by the dark coat round them', () => {
    const g = { ...randomGenome(1, greys), family: 'holes' as const, colours: ['#f1f0ea', '#777777', '#101010'] }
    expect(nameOf(g)).toBe('White dots on black')
    expect(nameOf(g, ['#f4c430', '#141414'])).toBe('Yellow dots on black')
  })
  it('calls yellow yellow, and never calls sand or skin orange or green', () => {
    for (const [hex, word] of [['#dbc93e', 'yellow'], ['#f2cb1d', 'yellow'], ['#d4a25f', 'tan'], ['#8f4919', 'brown'], ['#ddd6b2', 'cream'], ['#2bb35a', 'green'], ['#e4572e', 'orange-red'], ['#ef8a22', 'orange']] as const) expect(colourWord(hex), hex).toBe(word)
  })
  it('calls a dark brown brown, not red', () => {
    for (const hex of ['#3c1d00', '#482000', '#402200']) expect(colourWord(hex), hex).toBe('dark brown')
    for (const [hex, word] of [['#4a0808', 'dark red'], ['#0c3312', 'dark green'], ['#0a1a4a', 'dark blue'], ['#1c130c', 'black']] as const) expect(colourWord(hex), hex).toBe(word)
    const g = { ...randomGenome(1, greys), family: 'stripes' as const, colours: ['#d4a25f', '#482000'] }
    expect(nameOf(g)).toBe('Dark brown stripes on tan')
  })
  it('keeps an animal’s name when a gene changes', () => {
    expect(remixName('Zebra', 'stripes', 'rings')).toBe('Zebra with ringed spots')
    expect(remixName('Zebra', 'stripes', 'maze')).toBe('Zebra with a maze')
    expect(remixName('Zebra', 'stripes', 'stripes')).toBe('Zebra, remixed')
  })
  it('says which way the size went, what the pattern became, and which gene Undo takes back', () => {
    const g = { ...randomGenome(1, greys), family: 'spots' as const, plates: null, scale: 1 }
    expect(geneWhy({ ...g, scale: 1.4 }, 'size', g)).toMatch(/bigger/)
    expect(geneWhy({ ...g, scale: 0.8 }, 'size', g)).toMatch(/smaller/)
    expect(geneWhy({ ...g, family: 'stripes' }, 'pattern', g)).toMatch(/^Pattern: spots became stripes\. In our model, /)
    expect(geneStep({ ...g, fine: 0.7 }, 'speckles')).toBe('Speckles on')
    expect(geneStep({ ...g, colours2: null }, 'shift')).toBe('Colour shift off')
    expect(geneStep(g, 'size')).toBe('Size changed')
  })
  it('says what size does to plates when the coat is made of plates', () => {
    const g = randomGenome(1, greys)
    const plates = { size: 1, relax: 1, seed: 1 } as unknown as NonNullable<typeof g.plates>
    expect(geneWhy({ ...g, family: 'patches', plates }, 'size')).toMatch(/plates/)
    expect(geneWhy({ ...g, family: 'spots', plates: null }, 'size')).not.toMatch(/plates/)
  })
  it('labels the size gene from small to big', () => {
    const g = { ...randomGenome(1, greys), family: 'spots' as const, plates: null }
    expect(geneLabel({ ...g, scale: 0.72 }, 'size')).toBe('Small')
    expect(geneLabel({ ...g, scale: 1.48 }, 'size')).toBe('Big')
  })
})
