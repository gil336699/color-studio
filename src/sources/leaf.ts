// Leaf: drag through the seasons, and three pigments make the palette. Chlorophyll hides yellow carotenoids all summer;
// in autumn it is broken down first, so the yellow shows; some trees then make red anthocyanins. Each leaf's colour is
// computed from its pigments' light absorption, seen in daylight through the CIE observer.
import { oklabToOklch, parseHex, rgbToOklab, type Oklch } from '../engine'
import { clamp, css } from '../modes/shared/kit'
import { mainColours, type Frame, type Knob, type Source, type Why } from '../frame'
import { LAMBDA, surfaceXyz, xyzToLab } from '../nature/spectral'
import { spectrumSvg } from './chart'

const g = (l: number, mu: number, s: number) => Math.exp(-0.5 * ((l - mu) / s) ** 2)
/**
 * Absorption shapes (relative), simplified from measured spectra in solvent: chlorophyll a peaks near 430 and 662 nm,
 * chlorophyll b near 453 and 642 nm (taken together here), carotenoids three bands near 425, 450 and 478 nm (at these
 * widths they merge into one hump peaking near 452 nm), and cyanidin anthocyanins one broad band near 530 nm. Peak
 * positions follow the literature for pigments in solvent (in a living leaf chlorophyll's red band sits near 675-680 nm);
 * widths are approximate.
 */
const CHL = LAMBDA.map((l) => 1.0 * g(l, 432, 16) + 0.55 * g(l, 455, 14) + 0.78 * g(l, 664, 11) + 0.35 * g(l, 642, 12) + 0.12 * g(l, 615, 18) + 0.24 * g(l, 560, 70))
const CAR = LAMBDA.map((l) => 0.75 * g(l, 425, 13) + 1.0 * g(l, 452, 14) + 0.85 * g(l, 480, 13) + (l < 420 ? 0.3 : 0))
const ANT = LAMBDA.map((l) => 1.0 * g(l, 532, 38) + 0.15 * g(l, 420, 25))
/** What a leaf's cells reflect before pigments: fairly white, a little brown from the cell walls. */
const BASE = LAMBDA.map((l) => 0.42 + 0.06 * Math.tanh((l - 600) / 60))
/** Bark: brown, made of tannins absorbing short waves. */
const BARK = LAMBDA.map((l) => 0.06 + 0.16 / (1 + Math.exp(-(l - 600) / 45)))

export interface Pigments { chl: number; car: number; ant: number; brown: number }
export function leafReflectance(p: Pigments): number[] {
  return LAMBDA.map((_, i) => {
    const a = p.chl * CHL[i]! * 2.6 + p.car * CAR[i]! * 1.3 + p.ant * ANT[i]! * 2.2 + p.brown * (1.4 - i / LAMBDA.length)
    // About 4 % comes straight off the waxy surface before any pigment acts on it.
    return 0.04 + BASE[i]! * Math.pow(10, -a)
  })
}
const labOfR = (R: readonly number[]): [number, number, number] => { const l = xyzToLab(surfaceXyz(R)); return [l[0], l[1], l[2]] }

interface Species { name: string; red: number; yellow: number; early: number }
const SPECIES: Species[] = [
  { name: 'Red maple', red: 1.0, yellow: 0.8, early: 0 },
  { name: 'Ginkgo', red: 0.0, yellow: 1.1, early: 0.05 },
  { name: 'Sugar maple', red: 0.55, yellow: 1.0, early: 0.02 },
  { name: 'Sweetgum', red: 0.85, yellow: 0.9, early: -0.04 },
  { name: 'Birch', red: 0.05, yellow: 0.9, early: 0.08 },
]

interface LeafShape { x: number; y: number; r: number; a: number; lag: number; red: number; path: string }

const PAPER_HEX = '#eeece6'
const PAPER: Oklch = oklabToOklch(rgbToOklab(parseHex(PAPER_HEX)!))

export class LeafSource implements Source {
  readonly id = 'leaf'
  readonly name = 'Leaf'
  readonly hint = matchMedia('(pointer: coarse)').matches ? 'Drag across the branch to turn the season. Tap New for another tree. Hold to see why.' : 'Drag across the branch to turn the season. Space: another tree. Hold to see why.'
  private frame!: Frame
  private svg!: SVGSVGElement
  private season = 0.15
  private keyTimer = 0
  private sp = 0
  private leaves: LeafShape[] = []
  private els: SVGPathElement[] = []
  private veins: SVGPathElement[] = []
  private active = false
  private colourCache: Oklch[] = []

  mount(host: HTMLElement, frame: Frame) {
    this.frame = frame
    this.svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    this.svg.classList.add('scene')
    host.append(this.svg)
    // A warm paper, the same in light and dark mode: it is part of the picture, so it is part of the palette.
    host.style.background = PAPER_HEX
    let down: [number, number, number] | null = null
    host.addEventListener('pointerdown', (e) => { host.setPointerCapture(e.pointerId); down = [e.clientX, e.clientY, this.season] })
    host.addEventListener('pointermove', (e) => {
      if (!down) return
      const dx = (e.clientX - down[0]) / Math.min(innerWidth, 900)
      if (Math.abs(e.clientX - down[0]) < 6) return
      this.season = clamp(down[2] + dx, 0, 1)
      this.recolour(false)
    })
    host.addEventListener('pointerup', (e) => {
      if (!down) return
      // A tap that did not turn the season changes nothing (it may only be closing a card).
      const moved = Math.abs(e.clientX - down[0]) >= 6
      down = null
      if (this.frame.holding || !moved) return
      this.recolour(true); this.say()
    })
    this.layout()
  }

  show(on: boolean) { this.active = on; if (on) { this.layout(); this.recolour(true) } }
  resize() { this.layout(); this.recolour(false) }
  knob(): Knob {
    const s = this.season
    const L = this.leaves[Math.floor(this.leaves.length / 2)]
    return { label: 'Season', value: Math.round(s * 100), min: 0, max: 100, text: s < 0.25 ? 'Summer' : s < 0.55 ? 'Early autumn' : s < 0.9 ? 'Autumn' : 'Late autumn', at: L ? [L.x, L.y] : [innerWidth / 2, innerHeight * 0.55] }
  }
  step(dir: -1 | 1, big: boolean) {
    this.season = clamp(Math.round(this.season * 100) / 100 + dir * (big ? 0.1 : 0.02), 0, 1)
    this.recolour(false)
    clearTimeout(this.keyTimer)
    this.keyTimer = window.setTimeout(() => { this.recolour(true); this.say() }, 450)
  }
  light() { return true }
  renew() {
    this.sp = (this.sp + 1) % SPECIES.length
    this.layout()
    this.recolour(true)
    this.frame.whisper(`${SPECIES[this.sp]!.name}. ${SPECIES[this.sp]!.red > 0.4 ? 'It makes red anthocyanins in autumn.' : 'It makes no red pigment, so autumn is yellow.'}`)
  }

  /** A branch with leaves along it; each leaf turns at its own pace (sun-side leaves first). */
  private layout() {
    const W = innerWidth, H = innerHeight
    const rand = mulberry(17 + this.sp * 101)
    this.svg.setAttribute('viewBox', `0 0 ${W} ${H}`)
    this.svg.replaceChildren()
    const ns = 'http://www.w3.org/2000/svg'
    // Branch: a gentle curve across the picture, with twigs.
    const branch = document.createElementNS(ns, 'path')
    const y0 = H * 0.55
    const pts: [number, number][] = Array.from({ length: 9 }, (_, i) => [W * (-0.05 + i * 0.14), y0 + Math.sin(i * 0.9 + this.sp) * H * 0.06 - i * H * 0.012])
    branch.setAttribute('d', smooth(pts))
    branch.setAttribute('fill', 'none')
    branch.setAttribute('stroke', css(oklabToOklch(labOfR(BARK))))
    branch.setAttribute('stroke-width', String(Math.max(6, W * 0.008)))
    branch.setAttribute('stroke-linecap', 'round')
    this.svg.append(branch)
    this.leaves = []
    const n = 34
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n
      const k = Math.min(pts.length - 2, Math.floor(t * (pts.length - 1)))
      const f = t * (pts.length - 1) - k
      const bx = pts[k]![0] + (pts[k + 1]![0] - pts[k]![0]) * f, by = pts[k]![1] + (pts[k + 1]![1] - pts[k]![1]) * f
      const side = i % 2 ? 1 : -1
      const r = Math.min(W, H) * (0.07 + rand() * 0.05)
      const a = side * (0.6 + rand() * 0.9) - Math.PI / 2 * (side > 0 ? -1 : 1) * 0.1
      const ang = (side > 0 ? Math.PI / 2 : -Math.PI / 2) + (rand() - 0.5) * 1.2
      const x = bx + Math.cos(ang) * r * 0.9, y = by + Math.sin(ang) * r * 0.9
      // Twig from branch to leaf base.
      const twig = document.createElementNS(ns, 'path')
      twig.setAttribute('d', `M${bx.toFixed(1)},${by.toFixed(1)}L${(bx + Math.cos(ang) * r * 0.25).toFixed(1)},${(by + Math.sin(ang) * r * 0.25).toFixed(1)}`)
      twig.setAttribute('stroke', branch.getAttribute('stroke')!)
      twig.setAttribute('stroke-width', '2')
      this.svg.append(twig)
      const lag = (rand() - 0.5) * 0.35 + (y < y0 ? -0.08 : 0.06) // higher leaves catch more sun and turn first
      this.leaves.push({ x, y, r, a: ang, lag, red: 0.5 + rand() * 0.8, path: leafPath(x, y, r, ang, SPECIES[this.sp]!.name === 'Ginkgo') })
      void a
    }
    this.els = this.leaves.map((L) => {
      const p = document.createElementNS(ns, 'path')
      p.setAttribute('d', L.path)
      this.svg.append(p)
      return p
    })
    this.veins = this.leaves.map((L) => {
      const v = document.createElementNS(ns, 'path')
      const tx = L.x + Math.cos(L.a) * L.r * 0.95, ty = L.y + Math.sin(L.a) * L.r * 0.95
      const bx = L.x - Math.cos(L.a) * L.r * 0.65, by = L.y - Math.sin(L.a) * L.r * 0.65
      v.setAttribute('d', `M${bx.toFixed(1)},${by.toFixed(1)}L${tx.toFixed(1)},${ty.toFixed(1)}`)
      v.setAttribute('stroke-width', '1.2')
      v.setAttribute('fill', 'none')
      v.setAttribute('opacity', '.35')
      this.svg.append(v)
      return v
    })
  }

  /** Pigments in one leaf at the current season. */
  private pigments(L: LeafShape): Pigments {
    const sp = SPECIES[this.sp]!
    const s = clamp(this.season + L.lag * 0.6 + sp.early, 0, 1.2)
    const chl = 1.0 * (1 - smoothstep(0.25, 0.7, s))
    const car = 0.55 * sp.yellow * (1 - 0.6 * smoothstep(0.85, 1.15, s))
    // Late in the season anthocyanins break down too and brown compounds take over: red trees go maroon, then brown.
    const ant = sp.red * L.red * 0.9 * smoothstep(0.45, 0.8, s) * (1 - 0.85 * smoothstep(0.86, 1.08, s))
    const brown = 0.7 * smoothstep(0.84, 1.08, s)
    return { chl, car, ant, brown }
  }

  scene() { return { season: this.season, species: this.sp } }
  restore(k: Readonly<Record<string, number>>) {
    if (typeof k.species === 'number' && Number.isInteger(k.species) && k.species >= 0 && k.species < SPECIES.length && k.species !== this.sp) { this.sp = k.species; if (this.active) this.layout() }
    if (typeof k.season === 'number' && Number.isFinite(k.season)) this.season = clamp(k.season, 0, 1)
    this.recolour(false, false)
  }

  private recolour(commit: boolean, emit = true) {
    if (!this.active) return
    const labs = this.leaves.map((L) => labOfR(leafReflectance(this.pigments(L))))
    this.colourCache = labs.map((l) => oklabToOklch(l))
    this.els.forEach((e, i) => e.setAttribute('fill', css(this.colourCache[i]!)))
    this.veins.forEach((v, i) => { const c = this.colourCache[i]!; v.setAttribute('stroke', css({ l: c.l * 0.75, c: c.c * 0.9, h: c.h })) })
    const samples = this.leaves.map((L, i) => ({ lab: labs[i]!, w: L.r * L.r }))
    // Leaves that come out almost alike (a summer tree) are one colour, not two near-copies.
    const main: { lab: readonly [number, number, number]; share: number }[] = []
    for (const m of mainColours(samples, 4)) {
      const near = main.find((x) => Math.hypot(x.lab[0] - m.lab[0], x.lab[1] - m.lab[1], x.lab[2] - m.lab[2]) < 0.03)
      if (near) near.share += m.share; else main.push({ lab: m.lab, share: m.share })
    }
    const bark = labOfR(BARK)
    // The picture's own composition: the paper is most of it, the leaves the subject, the bark a dark accent.
    let colors = main.map((m) => oklabToOklch(m.lab))
    let shares = main.map((m) => m.share * 0.38)
    colors.push(oklabToOklch(bark)); shares.push(0.08)
    colors.push(PAPER); shares.push(0.54)
    const order = colors.map((_, i) => i).sort((a, b) => colors[b]!.l - colors[a]!.l)
    colors = order.map((i) => colors[i]!); shares = order.map((i) => shares[i]!)
    if (emit) this.frame.setPalette({ colors, shares }, !commit)
  }

  private say() {
    const s = this.season
    this.frame.whisper(s < 0.25 ? 'Summer: chlorophyll absorbs red and blue light, so leaves reflect green.' : s < 0.55 ? 'Early autumn: chlorophyll is broken down first. The yellow carotenoids were there all summer.' : s < 0.9 ? (SPECIES[this.sp]!.red > 0.4 ? 'Autumn: this tree makes new red anthocyanins in the leaves.' : 'Autumn: the chlorophyll is gone and the carotenoids show, so the tree turns gold.') : 'Late autumn: the pigments break down; brown tannins and other oxidised compounds are left. Red trees darken to maroon, then brown.')
  }

  tune(w: string): string | null {
    const at = (season: number, sp: number | null, line: string) => { if (sp !== null && sp !== this.sp) { this.sp = sp; this.layout() } this.season = season; if (this.active) this.recolour(true); return line }
    const species = SPECIES.findIndex((x) => w.includes(x.name.toLowerCase().split(' ').pop()!))
    if (/winter|late autumn|late fall|november|brown/.test(w)) return at(1.0, species >= 0 ? species : null, 'Late autumn: the pigments break down; brown tannins and other oxidised compounds are left.')
    if (/autumn|fall\b|october|harvest/.test(w)) return at(0.68, species >= 0 ? species : null, 'Autumn: chlorophyll gone, carotenoids showing, red where the tree makes anthocyanin.')
    if (/spring/.test(w)) return at(0.0, species >= 0 ? species : null, 'Spring and summer: chlorophyll absorbs red and blue, so leaves reflect green. (This model does not show the paler green of new spring leaves.)')
    if (/summer|green|forest|leaf|leaves|jungle/.test(w)) return at(0.08, species >= 0 ? species : null, 'Summer: chlorophyll absorbs red and blue, so leaves reflect green.')
    if (species >= 0) return at(0.62, species, `${SPECIES[species]!.name} in autumn.`)
    return null
  }

  gradient() {
    // The season itself: one leaf from summer to late autumn.
    const L = this.leaves[Math.floor(this.leaves.length / 2)]
    if (!L) return null
    const keep = this.season
    const out: Oklch[] = []
    for (let i = 0; i < 6; i++) { this.season = i / 5; out.push(oklabToOklch(labOfR(leafReflectance(this.pigments({ ...L, lag: 0 }))))) }
    this.season = keep
    return out
  }

  why(x: number, y: number): Why | null {
    let best = -1, bd = Infinity
    this.leaves.forEach((L, i) => { const d = Math.hypot(L.x - x, L.y - y); if (d < bd) { bd = d; best = i } })
    const L = this.leaves[best]
    if (!L || bd > L.r * 1.3) {
      return { title: 'Three pigments', svg: spectrumSvg([{ s: CHL, label: 'chlorophyll', colour: '#2f8f3a' }, { s: CAR, label: 'carotenoids', colour: '#d89a00' }, { s: ANT, label: 'anthocyanins', colour: '#b0254f' }], LAMBDA), text: 'How much light each pigment absorbs, by wavelength. A leaf reflects what its pigments leave: chlorophyll takes red and blue, carotenoids take blue, anthocyanins take green.' }
    }
    const p = this.pigments(L)
    const R = leafReflectance(p)
    return {
      // Each amount as a share of the most a leaf holds in this model (carotenoids up to 0.605, red up to 1.17).
      title: `This leaf: chlorophyll ${Math.round(p.chl * 100)}, carotenoids ${Math.round((p.car / 0.605) * 100)}, red ${Math.round((p.ant / 1.17) * 100)} (100 = the most a leaf holds here)`,
      svg: spectrumSvg([{ s: R, label: 'light the leaf reflects', colour: css(this.colourCache[best]!) }], LAMBDA),
      text: 'The curve is what reaches your eye. Its colour is what your three cone types make of that curve.',
    }
  }
}

const smoothstep = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t) }
function mulberry(seed: number) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296 } }
function smooth(p: [number, number][]): string {
  let d = `M${p[0]![0].toFixed(1)},${p[0]![1].toFixed(1)}`
  for (let i = 1; i < p.length; i++) { const a = p[i - 1]!, b = p[i]!; const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2; d += `Q${a[0].toFixed(1)},${a[1].toFixed(1)} ${mx.toFixed(1)},${my.toFixed(1)}` }
  const last = p[p.length - 1]!
  return d + `L${last[0].toFixed(1)},${last[1].toFixed(1)}`
}
/** A leaf outline: a pointed ellipse (or a ginkgo fan), as two curves. */
function leafPath(x: number, y: number, r: number, a: number, fan: boolean): string {
  const c = Math.cos(a), s = Math.sin(a)
  const P = (u: number, v: number) => `${(x + c * u - s * v).toFixed(1)},${(y + s * u + c * v).toFixed(1)}`
  if (fan) return `M${P(-r * 0.7, 0)}C${P(-r * 0.2, -r * 0.2)} ${P(r * 0.6, -r * 0.9)} ${P(r * 0.9, -r * 0.5)}Q${P(r, 0)} ${P(r * 0.9, r * 0.5)}C${P(r * 0.6, r * 0.9)} ${P(-r * 0.2, r * 0.2)} ${P(-r * 0.7, 0)}Z`
  return `M${P(-r * 0.7, 0)}C${P(-r * 0.3, -r * 0.5)} ${P(r * 0.5, -r * 0.45)} ${P(r, 0)}C${P(r * 0.5, r * 0.45)} ${P(-r * 0.3, r * 0.5)} ${P(-r * 0.7, 0)}Z`
}
