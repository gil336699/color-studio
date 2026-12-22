// Picture: whatever palette you made (from a sky, a leaf, a glow or Space) becomes a living painting, each colour
// covering its share of the picture. Hovering a variation repaints it before you choose. Space grows a fresh palette
// from the rule chosen above the picture (the frame runs it).
import { oklabToOklch, oklchToOklab, valueOf, type Oklch } from '../engine'
import { css } from '../modes/shared/kit'
import type { Frame, Pal, Source, Why } from '../frame'
import { FlowLines } from '../modes/grow/patterns/flow'
import { Pebbles } from '../modes/grow/patterns/pebbles'
import { Veins } from '../modes/grow/patterns/veins'
import type { Paint, Pattern, Stage } from '../modes/grow/patterns/types'
import { rampOrder } from '../modes/grow/patterns/shares'

/** Slots for colours: as many as a palette holds (MAX_COLORS), so every colour gets painted. */
const MAX = 12
/** The ground is the colour with the most room; a dark one darkens the paper too (Grow's rule). */
export function paperIsDark(p: Pal): boolean {
  let most = 0
  p.shares.forEach((x, i) => { if (x > (p.shares[most] ?? 0)) most = i })
  const g = p.colors[most]
  return g ? valueOf(g) < 50 : false
}

const PATTERN_TIPS = [
  'Flow lines: strokes follow a smooth flow; each colour covers about its share of the picture.',
  'Pebbles: packed stones; each colour covers about its share of the picture.',
  'Veins: branches grow out from the middle, like the veins of a leaf, in your colours.',
]

export class PictureSource implements Source {
  readonly id = 'picture'
  readonly name = 'Picture'
  readonly hint = matchMedia('(pointer: coarse)').matches ? 'Your palette as a painting. Tap New for another palette from the rule; tap the picture to add a swirl.' : 'Your palette as a painting. Hover a variation to try it. Space: a new palette from the rule. Click to add a swirl.'
  private host!: HTMLElement
  private frame!: Frame
  private svg!: SVGSVGElement
  private stage!: Stage
  private paint: Paint = { n: 0, colours: [], shares: [], order: [], ground: 0, darkPaper: false, steps: false, version: 0, shown: [], shownVersion: 0 }
  private patterns: Pattern[] = []
  private cur = 0
  private active = false
  private seg!: HTMLElement
  private started = new Set<number>()
  private style: HTMLStyleElement | null = null
  private unlisten: (() => void) | null = null

  mount(host: HTMLElement, frame: Frame) {
    this.host = host
    this.frame = frame
    host.style.background = '#f3f2ef'
    this.svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    this.svg.classList.add('scene', 'pic')
    this.svg.setAttribute('preserveAspectRatio', 'none')
    host.append(this.svg)
    const style = document.createElement('style')
    this.style = style
    style.textContent = Array.from({ length: MAX }, (_, i) => `.pic .s${i}{stroke:var(--p${i})}.pic .f${i}{fill:var(--p${i})}`).join('') + '.pic path{fill:none;stroke-linecap:round;stroke-linejoin:round}.pic circle{stroke:none}.pic g[stroke-width]{transition:stroke-width .45s ease}.pic .paper{fill:var(--paper,#f3f2ef)}'
    document.head.append(style)
    this.stage = { w: innerWidth, h: innerHeight, dpr: Math.min(2, devicePixelRatio || 1), svg: this.svg, gl: null, paint: this.paint, reduced: frame.reduced }
    this.svg.setAttribute('viewBox', `0 0 ${innerWidth} ${innerHeight}`)
    this.patterns = [new FlowLines(this.stage), new Pebbles(this.stage), new Veins(this.stage)]
    // Veins grow out from the middle here: from the bottom edge their root would sit under the palette strip.
    this.patterns[2]!.setPreset('bloom')
    // A quiet picture switch, top centre (the only control this source adds).
    this.seg = document.createElement('div')
    this.seg.className = 'picseg glass'
    this.seg.setAttribute('role', 'group')
    this.seg.setAttribute('aria-label', 'How the picture paints your palette')
    this.patterns.forEach((p, i) => {
      const b = document.createElement('button')
      b.type = 'button'
      b.textContent = p.label
      b.dataset.tip = PATTERN_TIPS[i] ?? p.label
      b.setAttribute('aria-pressed', String(i === this.cur))
      b.onclick = () => this.use(i)
      this.seg.append(b)
    })
    host.append(this.seg)
    host.addEventListener('pointerdown', (e) => { if (e.target === this.svg || this.svg.contains(e.target as Node)) this.patterns[this.cur]!.pointer('down', e.clientX, e.clientY) })
    this.unlisten = frame.listen((p) => this.setPaint(p))
  }

  light(shown: Pal) { return !paperIsDark(shown) }

  private use(i: number) {
    this.patterns[this.cur]!.show(false)
    this.cur = i
    const p = this.patterns[i]!
    p.show(true)
    if (!this.started.has(i)) { this.started.add(i); p.resize() }
    p.recolour()
    p.draw()
    ;[...this.seg.children].forEach((b, k) => { b.classList.toggle('on', k === i); b.setAttribute('aria-pressed', String(k === i)) })
  }

  /** The palette into the pattern's paint: colours, shares, value order, ground (the biggest share). */
  private setPaint(p: Pal) {
    const colours = p.colors.slice(0, MAX)
    if (!colours.length) return
    // Shares that don't match the colours (never expected) fall back to equal ones, so no stale slot is painted.
    const raw = p.shares.length === p.colors.length ? p.shares.slice(0, MAX) : colours.map(() => 1)
    const tot = raw.reduce((a, b) => a + b, 0) || 1
    const shares = raw.map((s) => s / tot)
    const v = colours.map(valueOf)
    const dark = paperIsDark({ colors: colours, shares })
    const { order, ground } = rampOrder(v, shares, dark)
    this.paint.n = colours.length
    this.paint.colours = colours
    this.paint.shares = shares
    this.paint.order = order
    this.paint.ground = ground
    this.paint.darkPaper = dark
    this.paint.shown = colours.map((c) => { const l = oklchToOklab(c); return [l[0], l[1], l[2]] })
    this.paint.version++
    this.paint.shownVersion++
    const root = this.host.style
    // Every slot gets a colour: slots past the palette repeat the ground, so a class left over from a longer
    // palette can never show a colour that is no longer in it.
    for (let i = 0; i < MAX; i++) root.setProperty(`--p${i}`, css(colours[i] ?? colours[ground]!))
    root.setProperty('--paper', dark ? '#1e1e20' : '#f3f2ef')
    root.background = dark ? '#1e1e20' : '#f3f2ef'
    if (this.active) { const pt = this.patterns[this.cur]!; pt.recolour(); pt.draw() }
  }

  show(on: boolean) {
    this.active = on
    if (on) {
      this.setPaint(this.frame.palette)
      this.use(this.cur)
      if (!this.raf) this.raf = requestAnimationFrame(this.loop)
    } else { cancelAnimationFrame(this.raf); this.raf = 0 }
  }
  private raf = 0
  private loop = () => {
    this.raf = 0
    if (!this.active) return
    const p = this.patterns[this.cur]!
    p.tick(1)
    p.draw()
    this.raf = requestAnimationFrame(this.loop)
  }
  resize() {
    this.stage.w = innerWidth; this.stage.h = innerHeight
    this.svg.setAttribute('viewBox', `0 0 ${innerWidth} ${innerHeight}`)
    for (const p of this.patterns) p.resize()
  }
  gradient() { return null }
  destroy() { for (const p of this.patterns) p.dispose(); this.style?.remove(); this.unlisten?.(); this.unlisten = null; this.svg.remove(); this.seg.remove() }
  why(): Why | null {
    // Squint: the palette in values only, as a strip, with the numbers.
    const p = this.frame.palette
    const order = p.colors.map((_, i) => i).sort((a, b) => valueOf(p.colors[b]!) - valueOf(p.colors[a]!))
    const W = 252, H = 64
    let x = 6
    const tot = p.shares.reduce((a, b) => a + b, 0) || 1
    const rects = order.map((i) => {
      const w = Math.max(14, ((p.shares[i] ?? 0) / tot) * (W - 12))
      const v = valueOf(p.colors[i]!)
      const grey: Oklch = oklabToOklch([greyL(v), 0, 0])
      const r = `<rect x="${x.toFixed(1)}" y="6" width="${(w - 2).toFixed(1)}" height="34" rx="5" fill="${css(grey)}"/><text x="${(x + w / 2).toFixed(1)}" y="56" font-size="10" text-anchor="middle" fill="var(--label-2)">${Math.round(v)}</text>`
      x += w
      return r
    }).join('')
    return { title: 'The same palette in grey', svg: `<svg viewBox="0 0 ${x + 6} ${H}">${rects}</svg>`, text: 'Values (0 black to 100 white) carry the picture. If two neighbours look alike here, their edge will look soft in the painting and their shapes will be hard to read, whatever their hues.' }
  }
}

/** OKLab L of the neutral grey with this value (CIELAB L*). */
function greyL(v: number): number {
  const y = v > 8 ? ((v + 16) / 116) ** 3 : v / 903.3
  return Math.cbrt(y)
}
