// Picture: your palette grown as an animal's coat. The coat is reaction–diffusion on the GPU (nature/coat-gl): two
// chemicals spread and react, and the palette's colours are laid along the amount of the second one, each cut so it
// covers exactly its share. So the colours are the chemistry, and the strip always matches the picture.
//
// Three links between colour and the chemistry are things you do here:
//  1. Walk along the animals (a sea bunny's dots to a guineafowl puffer's pale dots). The chemistry moves, and the
//     animal's own colours come with it.
//  2. Change the shares (drag a seam in the strip). Spots leave about two thirds of a coat as ground, mazes about half,
//     pale dots a quarter, so how much ground you ask for picks the pattern that fits.
//  3. Shrink it (scroll, or pinch). Too small to see, the colours mix in your eye; at feather scale the spacing itself
//     picks one colour, the way a jay's feather is blue with no blue pigment.
// Hold still on the coat to see the chemistry under your finger. Space still makes a new palette from the rule above.
import { oklabToLinear, oklabToOklch, oklchToOklab, valueOf, type Oklab, type Oklch } from '../engine'
import { css } from '../modes/shared/kit'
import { sameButCount, toCount } from '../frame/count'
import type { Frame, Knob, Pal, Scene, Source, Why } from '../frame'
import { Coat, type GenomeLook, type Look } from '../nature/coat-gl'
import { GENES, GENE_WHY, applyEdits, geneStep, geneWhy, nameOf, geneLabel, geneOn, genomeOf, remixName, isToggle, plateCount, randomGenome, tapEdit, toStop, type Edits, type Gene, type Genome } from '../nature/genome'
import { pigmentKit } from '../nature/pigments'
import { readAnimal, writeAnimal } from '../nature/saved-animal'
import { plateWeight, platesShowing, shiftDelta, walkGenes } from '../nature/walk-genes'
import { PlateStore } from '../nature/plate-store'
import { PATH, N, GROUND, sForGround, cutsFor, underSpeckles, OLD_COLOURS, bandShares, animalFor, paletteDistance, between, hexOklab, blendAt } from '../nature/coat-path'
import { dragPlace, placeAt, restPlace, rowShift, walkLayout, type WalkLayout } from '../lib/walk-strip'
import { bareSeeds } from '../nature/bare-plates'
import { spacingAt, mixes, structural, sizeWords } from '../nature/structural'
import { FlowLines } from '../modes/grow/patterns/flow'
import type { Paint, Stage } from '../modes/grow/patterns/types'
import { rampOrder } from '../modes/grow/patterns/shares'

/** The most colours the coat lays out (MAX_COLORS). */
const MAX = 12
/** CSS pixels per cell of the coat. */
const CELL = 2.4
const STILL_FRAMES = 420

/** The ground is the colour with the most room; a dark one darkens the paper too (Grow's rule, used by the fallback). */
export function paperIsDark(p: Pal): boolean {
  let most = 0
  p.shares.forEach((x, i) => { if (x > (p.shares[most] ?? 0)) most = i })
  const g = p.colors[most]
  return g ? valueOf(g) < 50 : false
}

/**
 * The order the coat lays a palette out in, from the ground (least of the second chemical) to the marks' cores: the
 * ground is the colour with the most room, then the rest from the nearest in value to the furthest, so the marks'
 * edges are soft and their cores stand out.
 */
export function coatOrder(colors: readonly Oklch[], shares: readonly number[]): number[] {
  if (!colors.length) return []
  const v = colors.map(valueOf)
  const { ground } = rampOrder(v, shares, false)
  const g = v[ground] ?? 50
  return [ground, ...colors.map((_, i) => i).filter((i) => i !== ground).sort((a, b) => Math.abs((v[a] ?? 0) - g) - Math.abs((v[b] ?? 0) - g))]
}

/** Every walk animal as a genome, so the genes row can show and change any of them. */
const GENOMES: readonly Genome[] = PATH.map(genomeOf)

/** An animal made from the rules: a walk animal (base) or a dice throw (base -1), with genes changed one at a time. */
interface Invented { readonly base: number; readonly dice: number; readonly edits: Edits; readonly g: Genome }
const startOf = (base: number, dice: number): Genome => (base >= 0 && base < N ? GENOMES[base]! : randomGenome(dice || 1, pigmentKit))
export const inventedGenome = (base: number, dice: number, edits: Edits): Genome => applyEdits(startOf(base, dice), edits, pigmentKit)
const oklabHex = (c: Oklab): string => '#' + oklabToLinear(c, 'srgb').map((v) => { const x = Math.max(0, Math.min(1, v)); return Math.round(255 * (x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055)).toString(16).padStart(2, '0') }).join('')
/** A number from a string, for plate seeds (the same invented animal always gets the same plates). */
function hash(s: string): number {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) }
  return (h >>> 0) || 1
}
const newSeed = () => 1 + Math.floor(Math.random() * 2147483646)

const ANIMAL_LCH: readonly Oklch[][] = PATH.map((a) => a.colours.map((h) => oklabToOklch(hexOklab(h))))
/** The animal whose own colours these are (within rounding), or -1. */
function ownAnimal(colors: readonly Oklch[]): number {
  for (let k = 0; k < PATH.length; k++) {
    if (paletteDistance(colors, ANIMAL_LCH[k]!) < 0.01) return k
    const old = OLD_COLOURS[PATH[k]!.id]
    if (old && paletteDistance(colors, old.map((h) => oklabToOklch(hexOklab(h)))) < 0.01) return k
  }
  return -1
}

export class PictureSource implements Source {
  readonly id = 'picture'
  readonly name = 'Skin'
  readonly hint = 'Your colours, grown into animal patterns. Drag along the animals, tap a gene to change it, or invent an animal.'
  private host!: HTMLElement
  /** The walk, the genes and the way back to full size go here, beside the stage. */
  private ui!: HTMLElement
  private row!: HTMLElement
  private frame!: Frame
  private canvas!: HTMLCanvasElement
  private coat: Coat | null = null
  private fallback: Fallback | null = null
  private walk!: HTMLElement
  private ring!: HTMLElement
  private active = false
  private raf = 0
  private frameNo = 0
  private still = 0
  private t0 = performance.now()
  private unlisten: (() => void) | null = null

  // The chemistry: where the coat is on the path, and where it is heading.
  private s = 1
  private sT = 1
  // The palette as the coat lays it out (ground first), with each colour's share and the current cuts.
  private order: number[] = []
  private cols: Oklab[] = []
  private shares: number[] = []
  private cuts: number[] = []
  private committed: Pal | null = null
  private sample: Float32Array = new Float32Array(0)
  /** When we last handed the frame a palette (its echo comes back through listen). */
  private emitted = 0
  private pendingTune = -1
  private keyTimer = 0

  // Size: 0 = as grown; 1 = the spacing inside a feather.
  private sizeU = 0
  private tiles = 1
  private nano: [number, number, number] = [0, 0, 0]
  private nanoMix = 0
  private sizeTimer = 0

  /** A press on the walk: where it began (px and place), whether it moved, and the finger's recent speed (px/ms). */
  private walking: { x: number; at: number; moved: boolean; lastX: number; lastT: number; v: number } | null = null
  /** Where the ring is: it gets to an animal in about 0.4 s, while the coat takes its time. */
  private rs = 1
  private lost = false
  private seedTimer = 0
  private emitNext = false
  private emittedCols: readonly Oklch[] = []
  private wr: DOMRect | null = null
  private draw: [number, number] | null = null
  private touches = new Map<number, [number, number]>()
  private pinch: { d: number; u: number } | null = null

  // Genes: an invented animal (or null on the walk), the plates on the coat now, and whose they are.
  private inv: Invented | null = null
  private store = new PlateStore()
  private plateKey: string | null = null
  private plateOwner = -1
  /** A point in the middle of every plate, the frame the plates came, and how often bare ones have been looked for. */
  private plateSeeds: ArrayLike<number> = []
  private plateAt = 0
  private bareLooks = 0
  /** The coat shows the animal's own colours (so its colour shift applies), not yours. */
  private ownShown = true
  private genesEl!: HTMLElement
  private geneBtns = new Map<Gene, HTMLButtonElement>()
  private genesShown = -2
  private pendingInvent = false

  mount(host: HTMLElement, frame: Frame, ui: HTMLElement = host) {
    this.host = host
    this.ui = ui
    this.frame = frame
    host.style.background = '#e9e3d3'
    this.canvas = document.createElement('canvas')
    this.canvas.className = 'coat'
    this.canvas.setAttribute('aria-hidden', 'true')
    host.append(this.canvas)
    try {
      this.coat = new Coat(this.canvas)
      this.coat.setStops(PATH)
    } catch {
      // No WebGL2 float targets: paint the palette as flow lines instead (the 0.4 Picture).
      this.canvas.remove()
      this.coat = null
      this.fallback = new Fallback(host, frame)
    }
    this.buildWalk()
    this.buildGenes()
    if (this.coat) {
      this.wire()
      // A lost GPU context (a driver reset, too many tabs): stop, then rebuild the coat when it comes back, or fall
      // back to flow lines if it can't be rebuilt.
      this.canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.lost = true; cancelAnimationFrame(this.raf); this.raf = 0 })
      this.canvas.addEventListener('webglcontextrestored', () => {
        this.lost = false
        try { this.coat!.init(); this.resize() } catch { this.toFallback() }
      })
    }
    this.unlisten = frame.listen((p, preview) => this.setPaint(p, preview))
  }

  // ---- The walk: the animals in a row; drag along them, or tap one.
  private buildWalk() {
    const w = document.createElement('div')
    w.className = 'coatwalk glass'
    w.style.setProperty('--n', String(N))
    w.classList.toggle('many', N > 12)
    // The stage is the slider for the keyboard and screen readers (knob, step); this row is for pointers.
    w.setAttribute('aria-hidden', 'true')
    // The row (ring and animals) shows through a window; on narrow screens it is longer than the window and slides.
    const view = document.createElement('div')
    view.className = 'cw-view'
    this.row = document.createElement('div')
    this.row.className = 'cw-row'
    this.ring = document.createElement('div')
    this.ring.className = 'cw-ring'
    const chips = document.createElement('div')
    chips.className = 'cw-chips'
    this.row.append(this.ring, chips)
    view.append(this.row)
    for (const a of PATH) {
      const c = document.createElement('span')
      c.className = 'cw-chip'
      c.dataset.tip = `${a.name}: ${a.pattern}`
      c.dataset.tipUnder = '.coatgenes'
      let acc = 0
      const stops = a.colours.map((col, i) => { const from = acc * 100; acc += a.shares[i] ?? 0; return `${col} ${from.toFixed(0)}% ${(acc * 100).toFixed(0)}%` }).join(', ')
      c.innerHTML = `<i style="background:conic-gradient(${stops})"></i><b>${a.short}</b>`
      chips.append(c)
      this.chips.push(c)
    }
    w.append(view)
    this.walk = w
    this.ui.append(w)
    // While the coat is shrunk, one button brings the animal back at full size.
    this.back = document.createElement('button')
    this.back.type = 'button'
    this.back.className = 'coat-back glass pill'
    this.back.textContent = '↺ Full size'
    this.back.dataset.tip = 'Back to the animal’s marks at full size'
    this.back.hidden = true
    this.back.addEventListener('click', () => { this.setSize(0) })
    this.ui.append(this.back)
    if (this.fallback) { w.style.display = 'none'; return }
    const inRow = (x: number) => x - this.walkBox().left - 3
    w.addEventListener('pointerdown', (e) => {
      if (!e.isPrimary) return
      this.leaveInv()
      this.walking = { x: e.clientX, at: this.rs, moved: false, lastX: e.clientX, lastT: e.timeStamp, v: 0 }
      this.passed = Math.round(this.sT)
      w.setPointerCapture(e.pointerId)
    })
    w.addEventListener('pointermove', (e) => {
      const k = this.walking
      if (!k) return
      if (Math.abs(e.clientX - k.x) > 6) k.moved = true
      if (!k.moved) return
      const dt = e.timeStamp - k.lastT
      if (dt > 0) { k.v += ((e.clientX - k.lastX) / dt - k.v) * Math.min(1, dt / 40); k.lastX = e.clientX; k.lastT = e.timeStamp }
      this.sT = dragPlace(this.lay(), inRow(e.clientX), inRow(k.x), k.at)
      this.s += (this.sT - this.s) * 0.5
      // The palette follows once per frame (in the loop), not once per pointer event.
      this.emitNext = true
      // Name each animal as the ring passes it, so a drag reads as a walk past the coats.
      const at = Math.round(this.sT)
      if (at !== this.passed) { this.passed = at; this.frame.whisper(`${PATH[at]!.name}: ${PATH[at]!.pattern}`) }
      this.wake()
    })
    const end = (e: PointerEvent) => {
      const k = this.walking
      if (!k) return
      this.walking = null
      this.emitNext = false
      if (e.type === 'pointercancel' && !k.moved) return
      // A finger that stopped before lifting doesn't flick.
      const v = e.type === 'pointerup' && e.timeStamp - k.lastT < 60 ? k.v : 0
      this.sT = k.moved ? restPlace(this.lay(), this.sT, v) : Math.round(placeAt(this.lay(), inRow(e.clientX), this.rs))
      this.resetSize()
      this.emit(this.sT, false)
      this.sayAnimal()
      this.frame.did?.('walk')
      this.wake()
    }
    w.addEventListener('pointerup', end)
    w.addEventListener('pointercancel', end)
  }

  // ---- Genes: the rules behind the coat on show, one chip each; tap one to change just that gene. The die invents an
  // animal from the same rules.
  private buildGenes() {
    const row = document.createElement('div')
    row.className = 'coatgenes'
    row.setAttribute('role', 'group')
    row.setAttribute('aria-label', 'Genes of this pattern')
    for (const gene of GENES) {
      const b = document.createElement('button')
      b.type = 'button'
      b.className = 'cg-gene glass pill'
      b.dataset.tip = `${GENE_WHY[gene]} ${matchMedia('(pointer: coarse)').matches ? 'Tap' : 'Click'} to change it.`
      // After a click the focus goes back to the page, so Space still makes a new palette; from the keyboard it stays.
      b.addEventListener('click', (e) => { this.tapGene(gene); if (e.detail) b.blur() })
      row.append(b)
      this.geneBtns.set(gene, b)
    }
    const dice = document.createElement('button')
    dice.type = 'button'
    dice.className = 'cg-dice glass pill'
    dice.innerHTML = '<span aria-hidden="true">⚄</span> Invent'
    dice.setAttribute('aria-label', 'Invent an animal')
    dice.dataset.tip = 'Invent an animal from the same rules: a pattern, plates or not, and colours from nature’s paint box'
    dice.addEventListener('click', (e) => { this.invent(); if (e.detail) dice.blur() })
    row.append(dice)
    this.genesEl = row
    this.ui.append(row)
    if (this.fallback) row.style.display = 'none'
    // On a sideways phone the rule picker sits under the genes, which take one line or two.
    else new ResizeObserver(() => this.markGenesEnd()).observe(row)
    this.renderGenes()
  }
  /** The genome on show: the invented animal, or the walk animal the coat is heading to. */
  private current(): Genome { return this.inv?.g ?? GENOMES[Math.round(this.sT)]! }
  private renderGenes() {
    if (!this.genesEl) return
    const g = this.current()
    for (const [gene, b] of this.geneBtns) {
      if (gene === 'colours') { this.paintColourGene(); continue }
      const label = geneLabel(g, gene)
      b.textContent = label
      const toggle = isToggle(gene), on = geneOn(g, gene)
      b.classList.toggle('off', toggle && !on)
      if (toggle) b.setAttribute('aria-pressed', String(on)); else b.removeAttribute('aria-pressed')
      b.setAttribute('aria-label', toggle ? `${label}: ${on ? 'on' : 'off'}` : `${gene[0]!.toUpperCase()}${gene.slice(1)}: ${label}. Change it`)
    }
  }
  /** The colours gene shows the colours on the coat now: yours, or the animal's own. */
  private paintColourGene() {
    const b = this.geneBtns.get('colours')
    if (!b) return
    const shown = this.cols.length ? this.cols.map((c) => css(oklabToOklch(c))) : this.current().colours
    const label = `${shown.length} colours`
    // On a coat whose colours shift, a second row of dots shows where they shift to.
    const far = this.extra()
    b.innerHTML = `<i aria-hidden="true">${shown.slice(0, 6).map((c) => `<b style="background:${c}"></b>`).join('')}</i>${label}${far.length ? `<i aria-hidden="true">${far.slice(0, 6).map((c) => `<b style="background:${css(c)}"></b>`).join('')}</i>` : ''}`
    b.setAttribute('aria-label', `Colours: ${label}${far.length ? `, shifting to ${far.length} more` : ''}. Change them`)
  }
  private markGenesEnd() {
    const r = this.genesEl.getBoundingClientRect()
    if (r.height) document.documentElement.style.setProperty('--genes-end', `${Math.round(r.bottom)}px`)
  }
  private placeGenes() {
    if (!this.genesEl || this.fallback) return
    const r = this.walkBox()
    this.genesEl.style.top = `${r.bottom + 8}px`
    this.markGenesEnd()
  }
  private tapGene(gene: Gene) {
    if (this.fallback || !this.coat) return
    const from = this.inv ?? { base: Math.round(this.sT), dice: 0, edits: {} as Edits }
    const before = this.scene(), was = this.current()
    const edits = tapEdit(startOf(from.base, from.dice), from.edits, gene, pigmentKit, newSeed)
    // Your own colours stay on the new pattern (only the colours gene changes them).
    const withColours = gene === 'colours' || this.ownShown
    // The history names the gene, not the animal: three taps are three different things to undo.
    this.step1 = geneStep(inventedGenome(from.base, from.dice, edits), gene)
    this.enterInv(from.base, from.dice, edits, withColours, gene === 'pattern')
    // Your colours stay on the new pattern: only the scene is a new step (handing the palette back would apply a kept
    // variation to it twice).
    if (!withColours) { this.naming = this.step1; this.frame.stepScene?.(before); this.naming = null }
    this.step1 = null
    this.frame.whisper(`${geneWhy(this.inv!.g, gene, was)}\nNow: ${this.nameNow().toLowerCase()}.`)
    this.frame.did?.('gene')
  }
  /** The invented animal's name, in the colours it wears now. */
  private nameNow(): string {
    const { g, base } = this.inv!
    if (base >= 0) return remixName(PATH[base]!.name, PATH[base]!.family, g.family)
    return this.ownShown || this.cols.length < 2 ? nameOf(g) : nameOf(g, this.cols.map(oklabHex))
  }
  private invent() {
    if (this.fallback || !this.coat) return
    this.enterInv(-1, newSeed(), {}, true, true)
    this.frame.whisper(`${nameOf(this.inv!.g)}: an animal invented from the same rules as our twenty.`)
    this.frame.did?.('invent')
  }
  private enterInv(base: number, dice: number, edits: Edits, withColours: boolean, regrow = false) {
    const g = inventedGenome(base, dice, edits)
    this.inv = { base, dice, edits, g }
    // A new pattern grows from fresh seeds, so you watch the animal come in (a small change keeps the coat).
    if (regrow && this.coat?.w) {
      this.coat.setup(this.coat.w, this.coat.h, dice ^ (edits.pattern ?? 0), g.scale > 1 ? 2.6 * g.scale : 2, g.family === 'holes' ? g : null)
      this.frameNo = 0
      this.sample = new Float32Array(0)
      if (this.plateKey) { this.coat.setPlates(null); this.plateKey = null; this.plateOwner = -1 }
    }
    this.coat?.setStops([toStop(g)])
    this.walk.classList.add('inv')
    this.resetSize()
    this.renderGenes()
    // The colours on screen may already be this animal's (Undo, a reload): then its colour shift shows.
    this.ownShown = withColours || (!!this.committed && paletteDistance(g.colours.map((h) => oklabToOklch(hexOklab(h))), this.committed.colors) < 0.02)
    if (withColours) this.emitGenome(g)
    // The colours were laid out before the frame said whose they are (a reload, a link): lay them out as this animal's.
    else if (this.committed && this.active) this.setPaint(this.committed, false)
    this.wake()
  }
  /** Back to the walk (a press on it, a step, a typed animal, Undo to a walk animal). */
  private leaveInv() {
    if (!this.inv) return
    this.inv = null
    this.coat?.setStops(PATH)
    this.s = this.sT
    this.walk.classList.remove('inv')
    this.renderGenes()
  }
  private emitGenome(g: Genome) {
    this.emitted = performance.now()
    this.naming = this.step1 ?? this.nameNow()
    const p = this.counted({ colors: g.colours.map((h) => oklabToOklch(hexOklab(h))), shares: [...g.shares] })
    this.emittedCols = p.colors
    this.frame.setPalette(p, false, true)
    this.naming = null
  }
  /**
   * A colour shift on your own colours: each moves by as much as the animal's colour at the same depth of a mark does,
   * in hue and strength. Its lightness moves only a little, so light stays light and dark stays dark all along the body.
   */
  private shiftYours(from: readonly string[], to: readonly string[]): Oklab[] {
    const d = from.map((h, k) => { const a = hexOklab(h), b = hexOklab(to[k] ?? h); return [(b[0] - a[0]) * 0.25, b[1] - a[1], b[2] - a[2]] as const })
    return this.cols.map((c, k) => {
      const t = this.cols.length > 1 ? (k / (this.cols.length - 1)) * (d.length - 1) : 0, i = Math.min(d.length - 1, Math.floor(t)), j = Math.min(d.length - 1, i + 1), f = t - i
      const m = (q: 0 | 1 | 2) => d[i]![q] + (d[j]![q] - d[i]![q]) * f
      return [c[0] + m(0), c[1] + m(1), c[2] + m(2)]
    })
  }
  /** The colours the coat shifts to at its far end, where they differ enough from the palette to see. */
  extra(): readonly Oklch[] {
    const g = this.current()
    if (this.fallback || !g.colours2 || (!this.inv && !this.ownShown)) return []
    const far = this.ownShown && g.colours2.length === this.cols.length ? g.colours2.map(hexOklab) : this.shiftYours(g.colours, g.colours2)
    const apart = (a: Oklab, b: Oklab) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) > 0.05
    return far.filter((c, k) => this.cols.every((d) => apart(c, d)) && far.slice(0, k).every((d) => apart(c, d))).map(oklabToOklch)
  }
  /** The genes for this frame: the invented animal's, or eased between the two walk animals either side. */
  private genomeLook(): GenomeLook | null {
    if (this.inv) {
      const g = this.inv.g
      const c2 = !g.colours2 ? null : this.ownShown && g.colours2.length === this.cols.length ? g.colours2.map(hexOklab) : this.shiftYours(g.colours, g.colours2)
      return { angle: g.angle, angleW: 1, follow: g.follow, net: g.net, vary: g.vary, breaks: g.breaks, tint: g.tint, fine: g.fine, colours2: c2, shiftAngle: g.shiftAngle, shiftRadial: false }
    }
    const i = Math.floor(this.s), j = Math.min(i + 1, N - 1), f = blendAt(this.s)
    const owner = this.plateOwner >= 0 ? GENOMES[this.plateOwner]! : null
    const wg = walkGenes(GENOMES[i]!, GENOMES[j]!, f, owner, owner ? plateWeight(this.s, this.plateOwner) : 0)
    const d = this.ownShown ? shiftDelta(GENOMES[i]!, GENOMES[j]!, f) : null
    const colours2 = d && d.length === this.cols.length ? this.cols.map((c, k) => [c[0] + d[k]![0], c[1] + d[k]![1], c[2] + d[k]![2]] as Oklab) : null
    return { ...wg, colours2, shiftRadial: false }
  }
  /** Put the right plates on the coat: the invented animal's, or the nearest walk animal's (built in a worker, kept). */
  private plateFor() {
    const coat = this.coat
    if (!coat?.w) return
    let key: string | null = null, g: Genome | null = null, owner = -1
    if (this.inv) {
      // Until its pattern, plates or size change, an edited animal keeps the walk animal's own plates.
      const e = this.inv.edits, same = this.inv.base >= 0 && !e.pattern && !e.plates && !e.size
      if (this.inv.g.plates) { g = this.inv.g; owner = -2; key = same ? `walk:${PATH[this.inv.base]!.id}` : `inv:${this.inv.base}:${this.inv.dice}:${this.inv.edits.pattern ?? 0}:${this.inv.edits.plates ?? 0}:${this.inv.edits.size ?? 0}` }
    } else {
      const k = Math.round(this.s)
      if (GENOMES[k]!.plates) { g = GENOMES[k]!; owner = k; key = `walk:${PATH[k]!.id}` }
    }
    if (key === this.plateKey) return
    // The old plates have faded out by now (they belong to an animal at least halfway away), so they can go.
    if (this.plateKey) { coat.setPlates(null); this.plateKey = null; this.plateOwner = -1 }
    if (!key || !g?.plates) return
    const b = this.store.get(key, coat.w, coat.h, this.plateOptions(key, g), () => this.wake())
    if (!b) return
    coat.setPlates(b.field, b.w, b.h)
    // Patches with a net between them: one mark starts in every patch, so none stays empty.
    if (g.net > 0 && g.follow < 0.5) coat.seedAt(b.seeds)
    this.plateSeeds = b.seeds
    this.plateAt = this.frameNo
    this.bareLooks = 0
    this.plateKey = key
    this.plateOwner = owner
  }

  // ---- Drawing, pinching and scrolling on the coat.
  private wire() {
    const cv = this.canvas
    const toCell = (cx: number, cy: number): [number, number] => {
      const coat = this.coat!
      const per = innerWidth / Math.max(1, coat.w)
      return [((cx / per) * this.tiles) % coat.w, ((cy / per) * this.tiles) % coat.h]
    }
    cv.addEventListener('pointerdown', (e) => {
      this.touches.set(e.pointerId, [e.clientX, e.clientY])
      if (this.touches.size === 2) {
        const [a, b] = [...this.touches.values()]
        this.pinch = { d: Math.hypot(a![0] - b![0], a![1] - b![1]), u: this.sizeU }
        this.draw = null
        return
      }
      if (!e.isPrimary) return
      cv.setPointerCapture(e.pointerId)
      // Nothing is drawn until the finger moves, so a still press-and-hold explains without dropping a blot.
      this.draw = [e.clientX, e.clientY]
      this.drawStart = [e.clientX, e.clientY]
      this.downAt = performance.now()
    })
    cv.addEventListener('pointermove', (e) => {
      if (this.touches.has(e.pointerId)) this.touches.set(e.pointerId, [e.clientX, e.clientY])
      if (this.pinch && this.touches.size >= 2) {
        const [a, b] = [...this.touches.values()]
        const d = Math.hypot(a![0] - b![0], a![1] - b![1])
        // Pinching in shrinks the coat: halving the distance moves about an eighth of the way to feather scale, so a
        // child's pinch blurs the marks without jumping past the stages.
        this.setSize(this.pinch.u - Math.log(d / Math.max(1, this.pinch.d)) * 0.18)
        return
      }
      if (!this.draw || this.frame.holding) return
      if (this.drawStart) {
        if (Math.hypot(e.clientX - this.drawStart[0], e.clientY - this.drawStart[1]) < 6) return
        this.drawStart = null
        this.drew()
      }
      const [x0, y0] = toCell(this.draw[0], this.draw[1]), [x1, y1] = toCell(e.clientX, e.clientY)
      const c = this.coat!
      if (Math.abs(x1 - x0) < c.w / 2 && Math.abs(y1 - y0) < c.h / 2) c.paint(x0, y0, x1, y1, 3, this.ink())
      this.draw = [e.clientX, e.clientY]
      this.wake()
    })
    const up = (e: PointerEvent) => {
      this.touches.delete(e.pointerId)
      if (this.touches.size < 2) this.pinch = null
      if (!this.touches.size) {
        // A tap (no move, no hold) leaves a dot.
        if (this.drawStart && e.type === 'pointerup' && !this.frame.holding && performance.now() - this.downAt < 350) {
          const [x, y] = toCell(this.drawStart[0], this.drawStart[1])
          this.coat?.paint(x, y, x, y, 3.5, this.ink())
          this.drew()
          this.wake()
        }
        this.draw = null
        this.drawStart = null
      }
    }
    cv.addEventListener('pointerup', up)
    cv.addEventListener('pointercancel', up)
    cv.addEventListener('lostpointercapture', up)
    this.host.addEventListener('wheel', (e) => {
      if (!this.active || this.fallback || Math.abs(e.deltaY) < Math.abs(e.deltaX)) return
      if (this.walk.contains(e.target as Node)) return
      // About 25 notches of a mouse wheel from the coat as grown to a feather's spacing, so every stage gets a look;
      // a trackpad's small steps add up the same way.
      this.setSize(this.sizeU + Math.max(-60, Math.min(60, e.deltaY)) * 0.0007)
    }, { passive: true })
  }

  /** Draw what shows: marks on a coat that is mostly ground, the ground on a coat that is mostly marks. */
  private ink() { return (this.shares[0] ?? 1) >= 0.4 ? 0.25 : 0 }
  private drawStart: [number, number] | null = null
  private downAt = 0
  private toldHeal = false
  private drew() {
    if (this.toldHeal) return
    this.toldHeal = true
    this.frame.whisper('Your line stays for a moment, then the skin heals it back into the pattern.')
  }

  private back!: HTMLButtonElement
  /** Back to the coat as grown, quietly (picking an animal shows its marks, not a blur). */
  private resetSize() {
    if (!this.sizeU) return
    this.sizeU = 0
    clearTimeout(this.sizeTimer)
    this.applySize()
  }

  private setSize(u: number) {
    const v = Math.max(0, Math.min(1, u))
    if (Math.abs(v - this.sizeU) < 1e-4) return
    this.sizeU = v
    this.applySize()
    this.wake()
    clearTimeout(this.sizeTimer)
    this.sizeTimer = window.setTimeout(() => {
      this.sizeTimer = 0
      this.frame.whisper(this.sizeU < 0.01 ? 'Back to the coat as it grows.' : sizeWords(spacingAt(this.sizeU)))
      if (this.sizeU > 0.2) this.frame.did?.('shrink')
    }, 260)
  }

  /** How many copies fit across, and how far the marks have mixed in the eye or become a feather's colour. */
  private applySize() {
    const d = spacingAt(this.sizeU)
    // Past five copies the repeat would show; the fade into one colour takes over from there.
    this.tiles = Math.min(5, 4e6 / d)
    const { eye, feather } = mixes(d)
    const avg: [number, number, number] = [0, 0, 0]
    this.cols.forEach((c, i) => { const l = oklabToLinear(c); for (let k = 0; k < 3; k++) avg[k] = avg[k]! + Math.max(0, l[k]!) * (this.shares[i] ?? 0) })
    const st = structural(d)
    this.nano = [0, 1, 2].map((k) => avg[k]! * (1 - feather) + st[k]! * feather) as [number, number, number]
    this.nanoMix = Math.max(eye, feather)
    this.back.hidden = this.sizeU < 0.01
    if (!this.back.hidden) {
      const r = this.walkBox()
      const g = this.genesEl && !this.fallback ? this.genesEl.getBoundingClientRect() : null
      this.back.style.left = `${r.left + r.width / 2}px`
      this.back.style.top = `${(g && g.height ? g.bottom : r.bottom) + 10}px`
    }
  }

  // ---- Palettes in and out.
  /** An animal's colours in the number the person asked for, made here so the coat knows them as its own and keeps its pattern. */
  private counted(p: Pal): Pal { return this.frame.count ? toCount(p, this.frame.count) : p }
  again() { if (this.inv) this.emitGenome(this.inv.g); else this.emit(this.sT, false) }

  /** Hand the frame the palette for a place on the path: a blend while walking, the animal's own when you let go. */
  private emit(sp: number, quiet: boolean) {
    const k = Math.round(sp)
    const p = quiet ? between(sp) : { colours: PATH[k]!.colours.map(hexOklab), shares: [...PATH[k]!.shares] }
    this.emitted = performance.now()
    // The frame names the step from the knob while the old palette is still on screen: say which animal this is.
    this.naming = PATH[k]!.name
    const q = this.counted({ colors: p.colours.map(oklabToOklch), shares: p.shares })
    this.emittedCols = q.colors
    this.frame.setPalette(q, quiet)
    this.naming = null
  }
  private naming: string | null = null
  /** The gene just tapped, while its new colours go to the frame. */
  private step1: string | null = null

  private sayAnimal() {
    const a = PATH[Math.round(this.sT)]!
    this.frame.whisper(`${a.name}: ${a.kid}\n${a.adult}`)
  }

  /** The palette on screen into the coat's colours, order and shares. */
  private setPaint(p: Pal, preview: boolean) {
    if (!this.active) return
    if (this.fallback) { this.fallback.paint(p); return }
    const colors = p.colors.slice(0, MAX)
    if (!colors.length) return
    const raw = p.shares.length === p.colors.length ? p.shares.slice(0, MAX) : colors.map(() => 1)
    const tot = raw.reduce((a, b) => a + b, 0) || 1
    const shares = raw.map((x) => x / tot)
    // Our own walk coming back (an animal's three colours, perhaps with a kept variation on them).
    const ours = performance.now() - this.emitted < 1500 && colors.length === this.emittedCols.length && paletteDistance(this.emittedCols, colors) < 0.12
    const own = ownAnimal(colors)
    const invOwn = !!this.inv && paletteDistance(this.inv.g.colours.map((h) => oklabToOklch(hexOklab(h))), colors) < 0.02
    const prev = this.committed
    const near = !!prev && paletteDistance(prev.colors.slice(0, MAX), colors) < 0.12
    // One colour more or fewer, the others as they were: the coat keeps its pattern and takes the colour in.
    const stepped = !!prev && sameButCount(prev.colors, colors)
    let order: number[]
    // An animal's own colours are in its own order, ground to heart, whatever their shares.
    if (own >= 0 || ours || invOwn) order = colors.map((_, i) => i)
    else if (near && this.order.length === colors.length) order = this.order
    else order = coatOrder(colors, shares)
    this.ownShown = own >= 0 || ours || invOwn
    if (!preview) {
      const g = shares[order[0]!] ?? 0
      const before = prev && this.order.length ? (prev.shares[this.order[0]!] ?? 0) / (prev.shares.reduce((a, b) => a + b, 0) || 1) : -1
      // An animal with a changed gene still wears its own colours: that is not a way back to the walk.
      if (own >= 0 && !ours && !this.walking && !invOwn) { this.leaveInv(); this.sT = own }
      else if (!this.inv && !ours && own < 0 && !stepped && (!near || Math.abs(g - before) > 0.02)) {
        // Shares you asked for pick the pattern that leaves that much ground.
        const was = Math.round(this.sT)
        // Rounded to the nearest animal, so the ring rests on a chip, not between two.
        this.sT = Math.round(sForGround(g))
        // Said only for shares you moved: a new palette has its own line to say.
        if (near && paletteDistance(prev.colors.slice(0, MAX), colors) < 0.02 && Math.round(this.sT) !== was) this.frame.whisper(`${Math.round(g * 100)} % ground: it grows as ${PATH[Math.round(this.sT)]!.pattern}, like a ${PATH[Math.round(this.sT)]!.name.toLowerCase()}’s coat.`)
      }
      this.committed = { colors, shares }
      // Your own colours on an animal's pattern: the ring is drawn as an outline, so it doesn't claim "this is a giraffe".
      this.walk.classList.toggle('mine', ownAnimal(colors) < 0)
      this.order = order
    }
    // A colour with no share (dragged to nothing) is left out, so it doesn't show as a thin edge.
    const used = order.filter((i, n) => n === 0 || (shares[i] ?? 0) > 1e-4)
    this.cols = used.map((i) => oklchToOklab(colors[i]!))
    this.shares = used.map((i) => shares[i] ?? 0)
    this.paintColourGene()
    // Cut at once from the last sample, so a hovered variation repaints this frame.
    this.cuts = this.sample.length ? cutsFor(this.sample, this.cutShares(), undefined, true) : this.shares.slice(0, -1).map((_, i) => 0.08 + i * 0.05)
    if (this.sizeU > 0) this.applySize()
    this.host.style.background = css(oklabToOklch(this.cols[0]!))
    this.wake()
  }

  /** The shares to cut the coat at: yours, less what the speckles on top add to the marks. */
  private cutShares() { return underSpeckles(this.shares, this.inv ? this.inv.g.fine : 0) }

  // ---- The loop.
  private look(): Look {
    const reduced = this.frame.reduced
    return {
      s: this.inv ? 0 : this.s, wave: reduced ? 0 : 0.18, t: reduced ? 0 : (performance.now() - this.t0) / 1000, pulse: !reduced,
      colours: this.cols, cuts: this.cuts, tiles: this.tiles, nano: this.nano, nanoMix: this.nanoMix,
      grey: this.frame.holding,
      genome: this.genomeLook(),
    }
  }
  private lastStop = -1
  private dotsAgain = -1
  private passed = -1
  private onChip = -1
  private chips: HTMLElement[] = []
  private loop = () => {
    this.raf = 0
    if (!this.active || !this.coat || this.lost) return
    const moving = Math.abs(this.sT - this.s) > 0.002
    this.s += (this.sT - this.s) * (this.walking ? 0.25 : 0.035)
    if (this.emitNext && this.walking) { this.emitNext = false; this.emit(this.sT, true) }
    this.plateFor()
    // The genes row shows the animal the walk is heading to.
    const gk = this.inv ? -1 : Math.round(this.sT)
    if (gk !== this.genesShown) { this.genesShown = gk; if (gk >= 0) this.renderGenes() }
    const look = this.look()
    // Grow fast at first and after a walk, then at the pace of the slow pulse.
    this.coat.run(this.frameNo < 200 || moving ? 28 : 12, look)
    this.coat.draw(look)
    // Stripes keep their direction when the stretch lets go, so an unstretched coat that arrives striped
    // is given a few breaks (as a real puffer's maze starts from many points), and meanders from there.
    const at = this.inv ? -1 : Math.round(this.s)
    if (at >= 0 && Math.abs(this.s - at) < (PATH[at]!.family === 'holes' ? 0.2 : 0.08) && at !== this.lastStop) {
      // The way to a coat of pale dots leads past the giraffe, whose chemistry fills the skin: open the dots at once.
      // (Only where the walk is heading; small dots stand closer.)
      if (PATH[at]!.family === 'holes' && at === Math.round(this.sT)) { this.coat.scatter(0, PATH[at]!.scale < 1 ? 0.12 : 0.05); this.dotsAgain = this.frameNo + 40 }
      if (PATH[at]!.aniso === 0 && PATH[this.lastStop]?.aniso) this.coat.scatter(PATH[at]!.family === 'maze' ? 0.06 : 0.004, PATH[at]!.family === 'maze' ? 0.14 : 0.012)
      this.lastStop = at
    }
    // Some of those dots close again; a second drop fills the gaps they leave.
    if (this.frameNo === this.dotsAgain) this.coat.scatter(0, PATH[at < 0 ? 0 : at]!.family === 'holes' ? 0.06 : 0)
    if (this.frameNo % 30 === 5) this.measure()
    this.placeRing(false)
    this.frameNo++
    this.still = moving ? 0 : this.still + 1
    // With less motion the coat settles and stops; anything you do wakes it.
    if (this.frame.reduced && this.still > STILL_FRAMES && !this.walking && !this.draw) return
    this.raf = requestAnimationFrame(this.loop)
  }
  private layout: WalkLayout | null = null
  /** The walk's layout, worked out once per window size. */
  private lay(): WalkLayout {
    if (!this.layout) {
      this.layout = walkLayout(Math.max(1, this.walkBox().width - 6), N)
      this.walk.classList.toggle('strip', this.layout.strip)
      this.row.style.width = this.layout.strip ? `${this.layout.slot * N}px` : ''
    }
    return this.layout
  }
  /** Move the ring toward the animal the walk is heading to (or straight there), and name it. */
  private placeRing(now: boolean) {
    if (!this.walkBox().width) return
    const l = this.lay()
    this.rs = now || this.walking || this.frame.reduced || Math.abs(this.sT - this.rs) < 0.005 ? this.sT : this.rs + (this.sT - this.rs) * 0.2
    this.ring.style.left = `${((this.rs + 0.5) / N) * 100}%`
    this.row.style.transform = l.strip ? `translateX(${rowShift(l, this.rs).toFixed(2)}px)` : ''
    const at = this.inv ? -1 : Math.round(this.rs)
    if (at !== this.onChip) { this.chips[this.onChip]?.classList.remove('on'); this.chips[at]?.classList.add('on'); this.onChip = at }
  }
  private wake() { this.still = 0; if (this.active && this.coat && !this.lost && !this.raf) this.raf = requestAnimationFrame(this.loop) }
  /** The walk's box, read once per layout (reading it on every render forced a layout per pointer move). */
  private walkBox(): DOMRect { if (!this.wr || !this.wr.width) this.wr = this.walk.getBoundingClientRect(); return this.wr }
  /** The coat can't run (a lost context that won't come back): paint the palette as flow lines from now on. */
  private toFallback() {
    cancelAnimationFrame(this.raf); this.raf = 0
    this.coat = null
    this.canvas.remove()
    this.walk.style.display = 'none'
    if (this.genesEl) this.genesEl.style.display = 'none'
    this.back.hidden = true
    this.fallback = new Fallback(this.host, this.frame)
    if (this.active) this.fallback.show(true)
  }

  /** Read the coat back: cut it so each colour covers its share, and nudge a coat that has drifted from its pattern. */
  private measure() {
    const v = this.coat!.probe()
    if (!v.length) return
    // Sorted once here; the cuts, the flat check and the next repaint all read the sorted copy.
    if (this.sample.length !== v.length) this.sample = new Float32Array(v.length)
    this.sample.set(v); this.sample.sort()
    const sorted = this.sample
    const target = cutsFor(sorted, this.cutShares(), undefined, true)
    // Ease the cuts, so the edges never jump while the chemistry breathes.
    this.cuts = target.length === this.cuts.length ? target.map((c, i) => this.cuts[i]! + (c - this.cuts[i]!) * 0.5) : target
    // A coat that has gone flat (all ground, or all filled in) has no pattern to cut: seed it, or punch holes, at once.
    const lo = sorted[Math.floor(v.length * 0.05)]!, hi = sorted[Math.floor(v.length * 0.95)]!
    if (hi - lo < 0.04 && this.frameNo > 60) { this.coat!.scatter(hi < 0.1 ? 0.02 : 0, hi < 0.1 ? 0 : 0.03); return }
    // Now and then a plate stays empty (no seed landed in it): about 5, 8 and 11 s after the plates come, start a mark
    // in each bare one.
    if (this.plateKey && this.bareLooks < 3 && this.frameNo - this.plateAt > 300 + 180 * this.bareLooks) {
      this.bareLooks++
      const bare = bareSeeds(v, Math.ceil(this.coat!.w / 3), Math.ceil(this.coat!.h / 3), this.plateSeeds, 3)
      if (bare.length) this.coat!.seedAt(bare)
    }
    if (this.frameNo < 300 || Math.abs(this.s - this.sT) > 0.05 || this.walking || this.inv) return
    // The chemistry's own ground at this place on the path, against what the coat shows at that animal's own cut.
    const i = Math.floor(this.s), j = Math.min(i + 1, N - 1), f = blendAt(this.s)
    // Plates set their own ground (the net), so there is no natural share to hold them to. Only the animals whose
    // coat is showing count: at a stop that is this animal alone, not the next one along the walk.
    if (platesShowing(GENOMES, i, j, f)) return
    const cut0 = PATH[i]!.cuts[0] + (PATH[j]!.cuts[0] - PATH[i]!.cuts[0]) * f
    const want = GROUND[i]! + (GROUND[j]! - GROUND[i]!) * f
    const got = bandShares(v, [cut0])[0]!
    if (got > want + 0.12) this.coat!.scatter(got > 0.97 ? 0.02 : 0.006, 0)
    else if (got < want - 0.12) this.coat!.scatter(0, 0.008)
  }

  // ---- The frame's side.
  show(on: boolean) {
    this.active = on
    if (this.fallback) { this.fallback.show(on); return }
    if (on) {
      if (!this.coat?.w) this.resize()
      if (this.pendingInvent && this.coat) {
        this.pendingInvent = false
        this.setPaint(this.frame.palette, false)
        this.invent()
      } else if (this.pendingTune >= 0) {
        // A typed animal: show its colours now (as a preview, so the old palette can't move the chemistry); the
        // frame's echo of the new palette then commits it.
        const k = this.pendingTune
        this.pendingTune = -1
        this.sT = k
        this.emit(k, true)
        this.setPaint({ colors: ANIMAL_LCH[k]!, shares: [...PATH[k]!.shares] }, true)
      } else this.setPaint(this.frame.palette, false)
      this.buildAhead()
      this.wake()
    } else {
      cancelAnimationFrame(this.raf); this.raf = 0; clearTimeout(this.keyTimer); this.keyTimer = 0
      // A stroke that was still going when the scene changed is dropped, not drawn all at once on the way back.
      this.draw = null; this.drawStart = null; this.coat?.clearPaint()
    }
  }
  resize() {
    if (this.fallback) { this.fallback.resize(); return }
    if (!this.coat) return
    const dpr = Math.min(1.5, devicePixelRatio || 1)
    this.canvas.width = Math.round(innerWidth * dpr)
    this.canvas.height = Math.round(innerHeight * dpr)
    this.wr = null
    this.layout = null
    // A new coat only when the grid changes size, and only once the window stops moving (so a drawing survives small
    // changes, and a window drag doesn't re-seed it 60 times a second). The first coat, or a rebuilt one, comes at once.
    const gw = Math.max(60, Math.round(innerWidth / CELL)), gh = Math.max(60, Math.round(innerHeight / CELL))
    const seed = () => {
      this.seedTimer = 0
      if (!this.coat) return
      this.coat.setup(gw, gh, 3)
      // Plates are made for one coat size: drop the old ones, and build again for this size.
      this.coat.setPlates(null); this.plateKey = null; this.plateOwner = -1
      this.store.keepOnly(gw, gh)
      this.frameNo = 0
      this.sample = new Float32Array(0)
      this.applySize()
      this.buildAhead()
      this.wake()
    }
    clearTimeout(this.seedTimer)
    if (!this.coat.w) seed()
    else if (gw !== this.coat.w || gh !== this.coat.h) this.seedTimer = window.setTimeout(seed, 250)
    this.placeGenes()
    this.placeRing(true)
    this.applySize()
    this.wake()
  }
  private ahead = 0
  /** While the coat rests, build the plates of the walk's plated animals one after another, so none arrives bare. */
  private buildAhead() {
    clearTimeout(this.ahead)
    this.ahead = window.setTimeout(() => {
      const coat = this.coat
      if (!this.active || !coat?.w) return
      for (let k = 0; k < N; k++) {
        const g = GENOMES[k]!, key = `walk:${PATH[k]!.id}`
        if (g.plates && !this.store.get(key, coat.w, coat.h, this.plateOptions(key, g), () => this.buildAhead())) return
      }
    }, 900)
  }
  private plateOptions(key: string, g: Genome) {
    return { count: plateCount(g, this.coat!.w, this.coat!.h), relax: g.plates!.relax, spread: g.plates!.spread, seed: hash(key) }
  }
  drawNow() { if (this.coat) this.coat.draw(this.look()) }
  light(shown: Pal) {
    const tot = shown.shares.reduce((a, b) => a + b, 0) || 1
    return shown.colors.reduce((a, c, i) => a + valueOf(c) * (shown.shares[i] ?? 0), 0) / tot > 50
  }
  gradient() { return null }

  knob(): Knob | null {
    // Asked during the app's first render, before mount: no walk yet, so no knob yet.
    if (this.fallback || !this.walk) return null
    const k = Math.round(this.sT)
    const r = this.walkBox()
    if (this.inv) {
      const name = this.nameNow(), yours = this.ownShown ? '' : ', your colours'
      return { label: 'Animal', value: this.inv.base >= 0 ? this.inv.base : k, min: 0, max: N - 1, text: this.naming ?? `${name}${yours}`, spoken: `Invented: ${name}${yours}`, at: [r.left + r.width / 2, r.top + r.height / 2] }
    }
    const mine = ownAnimal(this.committed?.colors ?? []) < 0
    return { label: 'Animal', value: k, min: 0, max: N - 1, text: this.naming ?? (mine ? `${PATH[k]!.name}’s pattern, your colours` : PATH[k]!.name), spoken: `${PATH[k]!.name}, ${PATH[k]!.pattern}${mine ? ', your colours' : ''}`, at: [this.lay().strip ? r.left + r.width / 2 : r.left + ((this.sT + 0.5) / N) * r.width, r.top + r.height / 2] }
  }
  step(dir: -1 | 1, big: boolean) {
    if (this.fallback) return
    // From an invented animal, the keys step along the walk from the animal it started as.
    if (this.inv) { if (this.inv.base >= 0) this.sT = this.inv.base; this.leaveInv() }
    this.keyTo(Math.round(this.sT) + dir * (big ? 2 : 1))
  }
  toEnd(last: boolean) {
    if (this.fallback) return
    this.leaveInv()
    this.keyTo(last ? N - 1 : 0)
  }
  private keyTo(k: number) {
    this.sT = Math.max(0, Math.min(N - 1, k))
    this.resetSize()
    this.emit(this.sT, true)
    this.wake()
    clearTimeout(this.keyTimer)
    // Steps in a row become one undo step.
    this.keyTimer = window.setTimeout(() => { this.keyTimer = 0; this.emit(this.sT, false); this.sayAnimal() }, 500)
  }
  scene(): Scene { return writeAnimal(Math.round(this.sT), this.inv) }
  restore(scene: Scene) {
    const saved = readAnimal(scene)
    if (!saved) return
    this.sT = saved.place
    // On a fresh page the coat starts there; later (Undo) it walks there.
    if (!this.committed) this.s = this.sT
    // Put the animal back without handing the frame a palette: the palette comes back with the scene.
    if (saved.invented && !this.fallback) { const { base, dice, edits } = saved.invented; this.enterInv(base, dice, edits, false); return }
    this.leaveInv()
    this.sT = saved.place
    if (!this.committed) this.s = this.sT
    this.wake()
  }
  tune(word: string): string | null {
    const w = word.trim().toLowerCase().replace(/[!?.]+$/, '')
    if (!this.fallback && /^(invent|invent an animal|new animal|surprise me|dice|random animal|make an animal)$/.test(w)) {
      // From another scene the frame asks before it brings Skin up: invent on arrival.
      if (!this.active) { this.pendingInvent = true; return 'An animal invented from the same rules as our twenty.' }
      this.invent()
      return `${nameOf(this.inv!.g)}: an animal invented from the same rules as our twenty.`
    }
    // The scene's own name (and its old one).
    if (/^(skin|skins|picture|coat|coats|animal patterns?)$/.test(w)) return this.hint
    const k = animalFor(word)
    if (k < 0) return null
    this.leaveInv()
    // Without the coat, a typed animal still brings its colours, drawn as flow lines.
    if (this.fallback) { this.emit(k, false); return `${PATH[k]!.name}’s colours, drawn as flow lines: this browser can’t grow the coat.` }
    this.sT = k
    if (this.active) this.emit(k, false)
    else this.pendingTune = k
    this.resetSize()
    const a = PATH[k]!
    return `${a.name}: ${a.kid}\n${a.adult}`
  }

  why(x: number, y: number): Why | null {
    if (!this.walk || this.walk.contains(document.elementFromPoint(x, y))) return null
    if (this.fallback) return this.fallback.why()
    const coat = this.coat!
    if (!coat.w) return null
    const per = innerWidth / coat.w
    const gx = Math.floor(((x / per) * this.tiles) % coat.w), gy = Math.floor(((y / per) * this.tiles) % coat.h)
    const row = coat.row(gy)
    if (!row.length) return null
    // The second chemical along 81 cells of this row, centred on the finger.
    const n = 81, half = 40, W = 252, H = 108, top = 8, plot = 64, band = 14
    const vs = Array.from({ length: n }, (_, i) => row[((gx - half + i) % coat.w + coat.w) % coat.w] ?? 0)
    const vMax = Math.max(0.42, ...vs)
    const X = (i: number) => 6 + (i / (n - 1)) * (W - 12)
    const Y = (v: number) => top + plot - (v / vMax) * plot
    const colourAt = (v: number) => { let b = 0; while (b < this.cuts.length && v >= this.cuts[b]!) b++; return css(oklabToOklch(this.cols[b] ?? this.cols[0]!)) }
    const bands = vs.map((v, i) => `<rect x="${(X(i) - (W - 12) / (n - 1) / 2).toFixed(1)}" y="${top + plot + 8}" width="${((W - 12) / (n - 1) + 0.6).toFixed(1)}" height="${band}" fill="${colourAt(v)}"/>`).join('')
    const lines = this.cuts.map((c) => `<line x1="6" x2="${W - 6}" y1="${Y(c).toFixed(1)}" y2="${Y(c).toFixed(1)}" stroke="var(--label-2)" stroke-width="0.8" stroke-dasharray="3 3"/>`).join('')
    const curve = vs.map((v, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)} ${Y(v).toFixed(1)}`).join('')
    const mid = `<line x1="${X(half)}" x2="${X(half)}" y1="${top}" y2="${top + plot + 8 + band}" stroke="var(--label)" stroke-width="1" opacity=".35"/>`
    const svg = `<svg viewBox="0 0 ${W} ${H - 12}">${lines}${mid}<path d="${curve}" fill="none" stroke="var(--label)" stroke-width="1.6" stroke-linejoin="round"/>${bands}</svg>`
    const k = Math.round(this.s)
    const own = ownAnimal(this.committed?.colors ?? []) >= 0
    const who = this.inv ? this.nameNow() : own ? PATH[k]!.name : `Your colours, as ${PATH[k]!.pattern}`
    return {
      title: 'The chemistry under your finger',
      svg,
      text: `${who}. The curve is the second chemical along this row; where it crosses a dashed line, the next colour starts. In zebrafish, pigment cells play the chemicals’ part.`,
    }
  }

  whyAt(): [number, number] { return [innerWidth / 2, innerHeight / 2] }
  /** + shrinks the marks a step (as about two wheel notches do), − grows them back, 0 is full size. */
  zoom(dir: -1 | 0 | 1) { if (!this.fallback) this.setSize(dir === 0 ? 0 : this.sizeU + dir * 0.05) }

  destroy() {
    cancelAnimationFrame(this.raf)
    clearTimeout(this.keyTimer); clearTimeout(this.sizeTimer); clearTimeout(this.seedTimer)
    this.unlisten?.(); this.unlisten = null
    this.coat?.dispose(); this.coat = null
    this.store.dispose()
    this.fallback?.destroy()
    this.canvas.remove(); this.walk.remove(); this.back.remove(); this.genesEl?.remove()
  }
}

/** Without WebGL2 float targets: the palette as flow lines (as Picture painted it in 0.4). */
class Fallback {
  private svg: SVGSVGElement
  private style: HTMLStyleElement
  private paintState: Paint = { n: 0, colours: [], shares: [], order: [], ground: 0, darkPaper: false, steps: false, version: 0, shown: [], shownVersion: 0 }
  private stage: Stage
  private flow: FlowLines
  private raf = 0
  private on = false
  constructor(private host: HTMLElement, private frame: Frame) {
    this.svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    this.svg.classList.add('scene', 'pic')
    this.svg.setAttribute('preserveAspectRatio', 'none')
    host.append(this.svg)
    this.style = document.createElement('style')
    this.style.textContent = Array.from({ length: MAX }, (_, i) => `.pic .s${i}{stroke:var(--p${i})}.pic .f${i}{fill:var(--p${i})}`).join('') + '.pic path{fill:none;stroke-linecap:round;stroke-linejoin:round}.pic circle{stroke:none}.pic .paper{fill:var(--paper,#f3f2ef)}'
    document.head.append(this.style)
    this.stage = { w: innerWidth, h: innerHeight, dpr: Math.min(2, devicePixelRatio || 1), svg: this.svg, gl: null, paint: this.paintState, reduced: frame.reduced }
    this.svg.setAttribute('viewBox', `0 0 ${innerWidth} ${innerHeight}`)
    this.flow = new FlowLines(this.stage)
  }
  paint(p: Pal) {
    const colours = p.colors.slice(0, MAX)
    if (!colours.length) return
    const raw = p.shares.length === p.colors.length ? p.shares.slice(0, MAX) : colours.map(() => 1)
    const tot = raw.reduce((a, b) => a + b, 0) || 1
    const shares = raw.map((s) => s / tot)
    const dark = paperIsDark({ colors: colours, shares })
    const { order, ground } = rampOrder(colours.map(valueOf), shares, dark)
    Object.assign(this.paintState, { n: colours.length, colours, shares, order, ground, darkPaper: dark, shown: colours.map((c) => { const l = oklchToOklab(c); return [l[0], l[1], l[2]] }) })
    this.paintState.version++; this.paintState.shownVersion++
    for (let i = 0; i < MAX; i++) this.host.style.setProperty(`--p${i}`, css(colours[i] ?? colours[ground]!))
    this.host.style.setProperty('--paper', dark ? '#1e1e20' : '#f3f2ef')
    this.host.style.background = dark ? '#1e1e20' : '#f3f2ef'
    this.flow.recolour(); this.flow.draw(); this.wake()
  }
  show(on: boolean) {
    this.on = on
    if (on) { this.paint(this.frame.palette); this.flow.show(true); this.flow.resize(); this.wake() } else { cancelAnimationFrame(this.raf); this.raf = 0 }
  }
  resize() { this.stage.w = innerWidth; this.stage.h = innerHeight; this.svg.setAttribute('viewBox', `0 0 ${innerWidth} ${innerHeight}`); this.flow.resize(); this.wake() }
  private loop = () => { this.raf = 0; if (!this.on) return; this.flow.tick(1); this.flow.draw(); if (this.flow.settled()) return; this.raf = requestAnimationFrame(this.loop) }
  private wake() { if (this.on && !this.raf) this.raf = requestAnimationFrame(this.loop) }
  why(): Why | null { return null }
  destroy() { cancelAnimationFrame(this.raf); this.flow.dispose(); this.style.remove(); this.svg.remove() }
}
