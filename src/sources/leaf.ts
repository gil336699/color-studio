// Leaf: drag through the seasons, and three pigments make the palette. Chlorophyll hides yellow carotenoids all summer;
// in autumn it is broken down first, so the yellow shows; some trees then make red anthocyanins. Each leaf's colour is
// computed from its pigments' light absorption, seen in daylight through the CIE observer.
import { oklabToOklch, parseHex, rgbToOklab, type Oklch } from '../engine'
import { clamp, css } from '../modes/shared/kit'
import { mainColours, type Frame, type Knob, type Source, type Why } from '../frame'
import { LAMBDA, surfaceXyz, xyzToLab } from '../nature/spectral'
import { spectrumSvg } from './chart'
import { FORMS, leafForm, ribbon, type Pt } from './leaf-shapes'
import { leafSeason } from '../nature/sun-position'
import type { Place } from '../nature/place'
import { hasWord } from '../lib/words'

const g = (l: number, mu: number, s: number) => Math.exp(-0.5 * ((l - mu) / s) ** 2)
/**
 * Absorption shapes (relative), placed where the bands sit in a living leaf, which is longer than in solvent: chlorophyll
 * a's red band near 678 nm (662 in solvent) and its blue band near 438; chlorophyll b near 650 and 472 (taken together
 * here, with a weak shoulder near 615 and a broad tail through the green); carotenoids about 20 nm longer than in
 * solvent (bands near 445, 472 and 500 nm), which closes the blue-green window of yellow leaves; cyanidin anthocyanins
 * one broad band near 532 nm. Widths are approximate. Checked against measured leaves (USGS splib07): summer green
 * near L* 35, C* 22, h 124 (maple 19.7, walnut 23.9); ginkgo gold near C* 62, h 83 (yellow aspen 63, 88).
 */
const CHL = LAMBDA.map((l) => 1.0 * g(l, 438, 18) + 0.7 * g(l, 472, 16) + 0.85 * g(l, 678, 13) + 0.45 * g(l, 650, 14) + 0.3 * g(l, 615, 16) + 0.27 * g(l, 560, 55))
const CAR = LAMBDA.map((l) => 0.7 * g(l, 445, 14) + 1.0 * g(l, 472, 15) + 0.9 * g(l, 500, 14) + (l < 430 ? 0.35 : 0))
const ANT = LAMBDA.map((l) => 1.0 * g(l, 532, 36) + 0.15 * g(l, 420, 25))
/** What a leaf's cells reflect before pigments: fairly white, a little brown from the cell walls. */
const BASE = LAMBDA.map((l) => 0.44 + 0.06 * Math.tanh((l - 600) / 60))
/**
 * Twig bark: low-chroma grey-brown, reflecting about 5-20 % and rising gently toward the red (tannins absorb short
 * waves). Red maple's young twigs are reddish; birch twigs are a dark red-brown (the white is on the trunk).
 */
const TWIG = [
  LAMBDA.map((l) => 0.1 + 0.08 / (1 + Math.exp(-(l - 590) / 60))),
  LAMBDA.map((l) => 0.08 + 0.12 / (1 + Math.exp(-(l - 610) / 30))),
  LAMBDA.map((l) => 0.06 + 0.08 / (1 + Math.exp(-(l - 620) / 40))),
]

export interface Pigments { chl: number; car: number; ant: number; brown: number }
export function leafReflectance(p: Pigments): number[] {
  return LAMBDA.map((_, i) => {
    const a = p.chl * CHL[i]! * 3.2 + p.car * CAR[i]! * 2.5 + p.ant * ANT[i]! * 2.2 + p.brown * (1.4 - i / LAMBDA.length)
    // A few per cent comes straight off the waxy surface before any pigment acts on it.
    return 0.035 + BASE[i]! * Math.pow(10, -a)
  })
}
const labOfR = (R: readonly number[]): [number, number, number] => { const l = xyzToLab(surfaceXyz(R)); return [l[0], l[1], l[2]] }

/** Each tree: how much red and yellow it makes, when it turns, how its leaves sit on the twig, and its twig's bark. */
interface Species { name: string; red: number; yellow: number; early: number; opposite: boolean; twig: number }
const SPECIES: Species[] = [
  // Twig: 0 grey-brown, 1 reddish (red maple), 2 dark red-brown (birch).
  { name: 'Red maple', red: 1.0, yellow: 0.8, early: 0, opposite: true, twig: 1 },
  { name: 'Ginkgo', red: 0.0, yellow: 1.1, early: 0.05, opposite: false, twig: 0 },
  { name: 'Sugar maple', red: 0.55, yellow: 1.0, early: 0.02, opposite: true, twig: 0 },
  { name: 'Sweetgum', red: 0.85, yellow: 0.9, early: -0.04, opposite: false, twig: 0 },
  { name: 'Birch', red: 0.05, yellow: 0.9, early: 0.08, opposite: false, twig: 2 },
]

interface LeafShape { x: number; y: number; r: number; a: number; lag: number; red: number; base: Pt; len: number }
/** How far ahead of the leaf's middle its margin is, and how far behind its veins are, in the season (0 to 1). */
const EDGE_AHEAD = 0.09, VEIN_BEHIND = 0.12

const PAPER_HEX = '#eeece6'
const PAPER: Oklch = oklabToOklch(rgbToOklab(parseHex(PAPER_HEX)!))

export class LeafSource implements Source {
  readonly id = 'leaf'
  readonly name = 'Leaf'
  readonly hint = matchMedia('(pointer: coarse)').matches ? 'Drag across the branch to turn the season. Tap New for another tree. Touch and hold to see why.' : 'Drag across the branch to turn the season. Space: another tree. Press and hold to see why.'
  private frame!: Frame
  private svg!: SVGSVGElement
  private season = 0.15
  private keyTimer = 0
  /** A drag that starts while an arrow-key run is still settling: the key run becomes its own undo step first. */
  private flushKeys() {
    if (!this.keyTimer) return
    clearTimeout(this.keyTimer); this.keyTimer = 0
    this.recolour(true); this.say()
  }
  private sp = 0
  private leaves: LeafShape[] = []
  /** Per leaf: the three stops of its fill (veins, middle, margin), its veins, its petiole. */
  private stops: SVGStopElement[][] = []
  private veins: SVGPathElement[] = []
  private petioles: SVGPathElement[] = []
  private shadow!: SVGSVGElement
  private active = false
  private colourCache: Oklch[] = []

  mount(host: HTMLElement, frame: Frame) {
    this.frame = frame
    // Two layers: soft shadows on the paper (drawn once per layout, so turning the season never re-blurs them), then
    // the branch and leaves.
    this.shadow = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    this.shadow.classList.add('scene', 'leaf-shadow')
    this.svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    this.svg.classList.add('scene')
    host.append(this.shadow, this.svg)
    // A warm paper, the same in light and dark mode: it is part of the picture, so it is part of the palette. A faint
    // grain, so it reads as paper; its average is the paper colour.
    host.style.background = `${PAPER_HEX} url(${paperGrain()})`
    let down: [number, number, number] | null = null
    host.addEventListener('pointerdown', (e) => { this.flushKeys(); host.setPointerCapture(e.pointerId); down = [e.clientX, e.clientY, this.season] })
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
    // The system took the pointer: keep the season the drag reached, as letting go would.
    const cancel = () => {
      if (!down) return
      const moved = this.season !== down[2]
      down = null
      if (moved && !this.frame.holding) { this.recolour(true); this.say() }
    }
    host.addEventListener('pointercancel', cancel)
    host.addEventListener('lostpointercapture', cancel)
    this.layout()
  }

  /** What the leaves were last laid out for: a switch back to Leaf skips the layout (13 ms) when nothing changed. */
  private laidFor = ''
  private layoutKey() { return `${this.sp}|${innerWidth}x${innerHeight}` }
  show(on: boolean) { this.active = on; if (on) { if (this.laidFor !== this.layoutKey()) this.layout(); this.recolour(true) } }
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
    this.keyTimer = window.setTimeout(() => { this.keyTimer = 0; this.recolour(true); this.say() }, 450)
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
    this.laidFor = this.layoutKey()
    const W = innerWidth, H = innerHeight
    const sp = SPECIES[this.sp]!
    const rand = mulberry(17 + this.sp * 101)
    for (const el of [this.svg, this.shadow]) { el.setAttribute('viewBox', `0 0 ${W} ${H}`); el.replaceChildren() }
    const ns = 'http://www.w3.org/2000/svg'
    const mk = <K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number>, parent: Element = this.svg): SVGElementTagNameMap[K] => {
      const e = document.createElementNS(ns, tag)
      for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v))
      parent.append(e)
      return e
    }
    const defs = mk('defs', {})
    const sdefs = mk('defs', {}, this.shadow)
    const blur = mk('filter', { id: 'leaf-soft', x: '-20%', y: '-20%', width: '140%', height: '140%' }, sdefs)
    mk('feGaussianBlur', { stdDeviation: Math.max(2.5, Math.min(W, H) * 0.006) }, blur)
    const shadows = mk('g', { filter: 'url(#leaf-soft)', fill: 'rgb(70,52,34)', opacity: 0.2 }, this.shadow)
    // The light comes from the upper left: shadows fall a little down and to the right.
    const off = Math.min(W, H) * 0.012
    const shadowOf = (d: string) => mk('path', { d, transform: `translate(${off * 0.6},${off})` }, shadows)
    // Leaf on leaf: each leaf also casts a closer, sharper shadow on the leaves and the branch under it (they are
    // near it, so the shadow is small and only a little soft). It lives in the leaf layer, just under its leaf, and is
    // clipped to what lies below, so the paper keeps only its own soft shadow. Drawn once per layout.
    const cast = mk('filter', { id: 'leaf-cast', x: '-10%', y: '-10%', width: '120%', height: '120%' }, defs)
    mk('feGaussianBlur', { stdDeviation: Math.max(1.2, Math.min(W, H) * 0.0025) }, cast)
    const boxes: { d: string; x0: number; y0: number; x1: number; y1: number }[] = []
    // One path per clip, every outline wound the same way, so the clip is their union (a clip of many shapes or of
    // <use> copies costs Chrome a mask on every repaint, which made the season drag stutter).
    const wound = (q: readonly Pt[]) => {
      let a = 0
      for (let k = 0, j = q.length - 1; k < q.length; j = k++) a += (q[j]![0] - q[k]![0]) * (q[j]![1] + q[k]![1])
      const r = a < 0 ? [...q].reverse() : q
      return 'M' + r.map((v) => `${v[0].toFixed(1)},${v[1].toFixed(1)}`).join('L') + 'Z'
    }

    // Branch: a gentle curve across the picture that tapers toward its tip.
    const y0 = H * 0.55
    const pts: Pt[] = Array.from({ length: 9 }, (_, i) => [W * (-0.05 + i * 0.14), y0 + Math.sin(i * 0.9 + this.sp) * H * 0.06 - i * H * 0.012])
    const curve = dense(pts, 12)
    const thick = Math.max(9, W * 0.012)
    const barkLab = labOfR(TWIG[sp.twig]!)
    const bark = oklabToOklch(barkLab)
    const branchD = ribbon(curve, thick, thick * 0.3)
    shadowOf(branchD)
    const grad = mk('linearGradient', { id: 'leaf-bark', x1: 0, y1: 0, x2: 0, y2: 1 }, defs)
    // A round branch: lit on top, darker underneath, with a little light bounced back from the paper at the bottom edge.
    for (const [o, dl, op] of [[0, 0.1, 1], [0.32, 0.04, 1], [0.7, -0.07, 1], [1, -0.03, 1]] as const) mk('stop', { offset: o, 'stop-color': css({ l: bark.l + dl, c: bark.c, h: bark.h }), 'stop-opacity': op }, grad)
    mk('path', { d: branchD, fill: 'url(#leaf-bark)' })
    const branchNums = (branchD.match(/-?\d*\.?\d+/g) ?? []).map(Number)
    const branchClip = wound(Array.from({ length: branchNums.length >> 1 }, (_, k): Pt => [branchNums[2 * k]!, branchNums[2 * k + 1]!]))
    // Bark: long, thin fissures that wander along the branch at different depths across its width (fainter toward the
    // lit top and the edges, where the round branch turns away), and small pale lenticels across it.
    const along = (i: number): [Pt, Pt, number] => {
      const a = curve[Math.max(0, i - 1)]!, b = curve[Math.min(curve.length - 1, i + 1)]!, l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
      return [curve[i]!, [-(b[1] - a[1]) / l, (b[0] - a[0]) / l], thick * (1 - 0.7 * (i / (curve.length - 1)))]
    }
    // The bark has its own random numbers; the leaves draw the same ones as before, so they stay where they were.
    for (let i = 2; i < curve.length - 2; i++) { if (rand() < 0.7) { rand(); rand() } if (rand() < 0.25) rand() }
    const brand = mulberry(911 + this.sp * 37)
    const fissures: [string, number][] = [], dots: string[] = []
    for (let f = 0; f < 26; f++) {
      const i0 = 1 + Math.floor(brand() * (curve.length - 6)), n = 3 + Math.floor(brand() * 6), o = brand() - 0.5, ph = brand() * 6
      const pts: string[] = []
      for (let i = i0; i < Math.min(curve.length - 1, i0 + n); i++) {
        const [q, nrm, w] = along(i), oo = (o + 0.06 * Math.sin(i * 1.7 + ph)) * w * 0.8
        pts.push(`${(q[0] + nrm[0] * oo).toFixed(1)},${(q[1] + nrm[1] * oo).toFixed(1)}`)
      }
      if (pts.length > 1) fissures.push([`M${pts.join('L')}`, (0.35 + 0.45 * brand()) * (1 - Math.abs(o) * 1.2) * (o < 0 ? 0.7 : 1)])
    }
    for (let i = 2; i < curve.length - 2; i++) if (brand() < 0.22) {
      const [q, nrm, w] = along(i), o = (brand() - 0.5) * w * 0.6, tx = nrm[1], ty = -nrm[0]
      dots.push(`M${(q[0] + nrm[0] * o - nrm[0] * w * 0.04).toFixed(1)},${(q[1] + nrm[1] * o - nrm[1] * w * 0.04).toFixed(1)}l${(nrm[0] * w * 0.08 + tx * 0.3).toFixed(1)},${(nrm[1] * w * 0.08 + ty * 0.3).toFixed(1)}`)
    }
    const fissure = css({ l: bark.l - 0.13, c: bark.c, h: bark.h })
    for (const [d, op] of fissures) mk('path', { d, stroke: fissure, 'stroke-width': Math.max(0.7, thick * 0.08), opacity: op.toFixed(2), fill: 'none', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' })
    mk('path', { d: dots.join(''), stroke: css({ l: bark.l + 0.14, c: bark.c * 0.5, h: bark.h }), 'stroke-width': Math.max(1, thick * 0.09), opacity: 0.45, fill: 'none', 'stroke-linecap': 'round' })
    const nodes: string[] = []
    const nodePath = mk('path', { stroke: css({ l: bark.l - 0.05, c: bark.c, h: bark.h }), 'stroke-width': Math.max(1.5, thick * 0.2), 'stroke-linecap': 'round', fill: 'none' })

    this.leaves = []; this.stops = []; this.veins = []; this.petioles = []
    const n = sp.opposite ? 32 : 34
    for (let i = 0; i < n; i++) {
      // Maples grow their leaves in opposite pairs; the others alternate along the twig.
      const t = sp.opposite ? (Math.floor(i / 2) + 0.5) / (n / 2) : (i + 0.5) / n
      const k = Math.min(pts.length - 2, Math.floor(t * (pts.length - 1)))
      const f = t * (pts.length - 1) - k
      const bx = pts[k]![0] + (pts[k + 1]![0] - pts[k]![0]) * f, by = pts[k]![1] + (pts[k + 1]![1] - pts[k]![1]) * f
      const side = i % 2 ? 1 : -1
      const r = Math.min(W, H) * (0.062 + rand() * 0.045)
      const ang = (side > 0 ? Math.PI / 2 : -Math.PI / 2) + (rand() - 0.5) * 1.2 + (sp.opposite ? 0.25 * (t - 0.5) : 0)
      // The petiole: from the branch out to the leaf, a little curved, thinning.
      const plen = r * (sp.name === 'Ginkgo' ? 0.55 : 0.38)
      const base: Pt = [bx + Math.cos(ang) * plen, by + Math.sin(ang) * plen]
      const len = r * 1.7
      const x = base[0] + Math.cos(ang) * len * 0.45, y = base[1] + Math.sin(ang) * len * 0.45
      const lag = (rand() - 0.5) * 0.35 + (y < y0 ? -0.08 : 0.06) // higher leaves catch more sun and turn first
      const L: LeafShape = { x, y, r, a: ang, lag, red: 0.5 + rand() * 0.8, base, len }
      this.leaves.push(L)
      const form = leafForm(sp.name, rand)
      const c = Math.cos(ang), sn = Math.sin(ang)
      const T = (p: Pt): Pt => [base[0] + (c * p[0] - sn * p[1]) * len, base[1] + (sn * p[0] + c * p[1]) * len]
      const outlineD = 'M' + form.outline.map((p) => { const q = T(p); return `${q[0].toFixed(1)},${q[1].toFixed(1)}` }).join('L') + 'Z'
      const mid: Pt = [(bx + base[0]) / 2 + Math.cos(ang + Math.PI / 2) * plen * 0.08, (by + base[1]) / 2 + Math.sin(ang + Math.PI / 2) * plen * 0.08]
      const petD = ribbon(dense([[bx, by], mid, base], 8), Math.max(1.6, len * 0.028), Math.max(1, len * 0.016))
      shadowOf(outlineD); shadowOf(petD)
      // Its shadow on the leaves and branch already drawn under it: upper leaves (later, on top) stand a little higher.
      const q = form.outline.map(T), lift = off * (0.35 + 0.3 * (i / n)), pad = lift * 1.6
      const box = { d: wound(q), x0: Math.min(...q.map((v) => v[0])) - pad, y0: Math.min(...q.map((v) => v[1])) - pad, x1: Math.max(...q.map((v) => v[0])) + pad, y1: Math.max(...q.map((v) => v[1])) + pad }
      const under = boxes.filter((b) => b.x0 < box.x1 && b.x1 > box.x0 && b.y0 < box.y1 && b.y1 > box.y0)
      const clip = mk('clipPath', { id: `leaf-under-${i}` }, defs)
      mk('path', { d: branchClip + under.map((b) => b.d).join('') }, clip)
      const castG = mk('g', { 'clip-path': `url(#leaf-under-${i})` })
      mk('path', { d: outlineD + petD, transform: `translate(${lift * 0.6},${lift})`, fill: 'rgb(36,26,16)', opacity: 0.3, filter: 'url(#leaf-cast)' }, castG)
      boxes.push(box)
      // A bud and a small swelling (node) where the petiole joins the branch.
      nodes.push(`M${(bx + Math.cos(ang) * thick * 0.18).toFixed(1)},${(by + Math.sin(ang) * thick * 0.18).toFixed(1)}l${(Math.cos(ang + 0.5) * thick * 0.22).toFixed(1)},${(Math.sin(ang + 0.5) * thick * 0.22).toFixed(1)}`)
      this.petioles.push(mk('path', { d: petD }))
      // The fill: veins and the middle of the leaf lag, the margin and tip lead (chlorophyll goes from the edges first).
      const g = mk('radialGradient', { id: `leaf-${i}`, gradientUnits: 'userSpaceOnUse', cx: T([0.32, 0])[0], cy: T([0.32, 0])[1], r: len * 0.72 }, defs)
      this.stops.push([0, 0.45, 1].map((o) => mk('stop', { offset: o }, g)))
      mk('path', { d: outlineD, fill: `url(#leaf-${i})` })
      if (FORMS[sp.name]?.kind === 'fan') {
        // A ginkgo fan has no midrib to fold along: it is gently cupped, a little lighter near the stalk and toward the
        // light, darker out at its rim.
        const cup = mk('radialGradient', { id: `fold-${i}`, gradientUnits: 'userSpaceOnUse', cx: base[0], cy: base[1], r: len * 1.05 }, defs)
        for (const [o, col, op] of [[0, '#fff', 0.12], [0.45, '#fff', 0.04], [0.75, '#000', 0], [1, '#000', 0.1]] as [number, string, number][]) mk('stop', { offset: o, 'stop-color': col, 'stop-opacity': op }, cup)
        mk('path', { d: outlineD, fill: `url(#fold-${i})` })
        this.veins.push(mk('path', { d: form.veins.map((v) => ribbon(v.pts.map(T), v.w0 * len, v.w1 * len)).join(''), opacity: 0.75 }))
        continue
      }
      // A soft fold along the midrib: the half facing the light is lighter, with a little sheen near the fold.
      const nx = -sn, ny = c, cx = T([0.45, 0])
      const fold = mk('linearGradient', { id: `fold-${i}`, gradientUnits: 'userSpaceOnUse', x1: cx[0] - nx * len * 0.4, y1: cx[1] - ny * len * 0.4, x2: cx[0] + nx * len * 0.4, y2: cx[1] + ny * len * 0.4 }, defs)
      const lightTop = ny < 0 // the side toward the top of the screen faces the light
      for (const [o, col, op] of (lightTop ? [[0, '#fff', 0.1], [0.46, '#fff', 0.14], [0.5, '#fff', 0], [0.52, '#000', 0.06], [1, '#000', 0.13]] : [[0, '#000', 0.13], [0.48, '#000', 0.06], [0.5, '#fff', 0], [0.54, '#fff', 0.14], [1, '#fff', 0.1]]) as [number, string, number][]) mk('stop', { offset: o, 'stop-color': col, 'stop-opacity': op }, fold)
      mk('path', { d: outlineD, fill: `url(#fold-${i})` })
      this.veins.push(mk('path', { d: form.veins.map((v) => ribbon(v.pts.map(T), v.w0 * len, v.w1 * len)).join(''), opacity: 0.75 }))
    }
    nodePath.setAttribute('d', nodes.join(''))
  }

  /** Pigments in one leaf at the current season. */
  private pigments(L: LeafShape, ahead = 0): Pigments {
    const sp = SPECIES[this.sp]!
    const s = clamp(this.season + L.lag * 0.6 + sp.early + ahead, 0, 1.2)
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

  again() { this.recolour(true) }

  private recolour(commit: boolean, emit = true) {
    if (!this.active) return
    const labs = this.leaves.map((L) => labOfR(leafReflectance(this.pigments(L))))
    this.colourCache = labs.map((l) => oklabToOklch(l))
    const sp = SPECIES[this.sp]!
    this.leaves.forEach((L, i) => {
      const at = (d: number) => oklabToOklch(labOfR(leafReflectance(this.pigments(L, d))))
      const inner = at(-VEIN_BEHIND * 0.5), outer = at(EDGE_AHEAD)
      const st = this.stops[i]!
      st[0]?.setAttribute('stop-color', css(inner)); st[1]?.setAttribute('stop-color', css(this.colourCache[i]!)); st[2]?.setAttribute('stop-color', css(outer))
      // Veins hold fewer chloroplasts: from above they look paler and less colourful than the blade, and in autumn
      // they keep their green longest.
      const v = at(-VEIN_BEHIND)
      this.veins[i]?.setAttribute('fill', css({ l: Math.min(0.95, v.l + 0.09), c: v.c * 0.7, h: v.h }))
      // Red maple's petioles are red; the others take a darker, yellower version of the leaf.
      const p = this.pigments(L, 0.05)
      const pet = oklabToOklch(labOfR(leafReflectance({ ...p, chl: p.chl * 0.6, ant: Math.max(p.ant, sp.twig === 1 ? 0.8 : 0), brown: p.brown + 0.15 })))
      this.petioles[i]?.setAttribute('fill', css({ l: pet.l * 0.9, c: pet.c, h: pet.h }))
    })
    const samples = this.leaves.map((L, i) => ({ lab: labs[i]!, w: L.r * L.r }))
    // Leaves that come out almost alike (a summer tree) are one colour, not two near-copies.
    const main: { lab: readonly [number, number, number]; share: number }[] = []
    // The bark and the paper are two more, so the leaves give two fewer than the number asked for.
    const asked = this.frame.count
    for (const m of mainColours(samples, asked ? Math.max(1, asked - 2) : 4)) {
      const near = main.find((x) => Math.hypot(x.lab[0] - m.lab[0], x.lab[1] - m.lab[1], x.lab[2] - m.lab[2]) < 0.03)
      if (near) near.share += m.share; else main.push({ lab: m.lab, share: m.share })
    }
    const bark = labOfR(TWIG[SPECIES[this.sp]!.twig]!)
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

  now(t: Date, place: Place): string {
    const { season, note } = leafSeason(t, place.lat)
    this.season = season
    if (this.active) this.recolour(true)
    const date = t.toLocaleDateString(undefined, { day: 'numeric', month: 'long' })
    return `${date} ${place.label}: ${this.knob().text.toLowerCase()} for the ${SPECIES[this.sp]!.name.toLowerCase()}.${note ? ` ${note}` : ''}`
  }

  tune(w: string): string | null {
    const at = (season: number, sp: number | null, line: string) => { if (sp !== null && sp !== this.sp) { this.sp = sp; this.layout() } this.season = season; if (this.active) this.recolour(true); return line }
    // The full name first ("sugar maple" is not "red maple"), then the last word alone ("maple" means red maple).
    const full = SPECIES.findIndex((x) => w.includes(x.name.toLowerCase()))
    const species = full >= 0 ? full : SPECIES.findIndex((x) => hasWord(w, x.name.toLowerCase().split(' ').pop()!))
    if (hasWord(w, 'winter|late autumn|late fall|november|brown')) return at(1.0, species >= 0 ? species : null, 'Late autumn: the pigments break down; brown tannins and other oxidised compounds are left.')
    if (hasWord(w, 'autumn|fall|october|harvest')) { const r = at(0.68, species >= 0 ? species : null, ''); void r; return SPECIES[this.sp]!.red > 0.4 ? `${SPECIES[this.sp]!.name} in autumn: the chlorophyll is gone, the carotenoids show, and this tree makes new red anthocyanins.` : `${SPECIES[this.sp]!.name} in autumn: the chlorophyll is gone and the carotenoids show. This tree makes no red, so it turns gold.` }
    if (hasWord(w, 'spring|springtime')) return at(0.0, species >= 0 ? species : null, 'Spring and summer: chlorophyll absorbs red and blue, so leaves reflect green. (This model does not show the paler green of new spring leaves.)')
    if (hasWord(w, 'summer|summertime|green|evergreen|forest|leaf|leafy|leaves|jungle')) return at(0.08, species >= 0 ? species : null, 'Summer: chlorophyll absorbs red and blue, so leaves reflect green.')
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
      text: 'The curve is the share of daylight the leaf sends back at each wavelength. Its colour is what your three cone types make of that light. The margin turns first and the veins keep their green longest.',
    }
  }
}

const smoothstep = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t) }
function mulberry(seed: number) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296 } }
/** A smooth curve through the points (quadratic midpoints), as many short segments. */
function dense(p: Pt[], per: number): Pt[] {
  const out: Pt[] = [p[0]!]
  for (let i = 1; i < p.length - 1; i++) {
    const a: Pt = [(p[i - 1]![0] + p[i]![0]) / 2, (p[i - 1]![1] + p[i]![1]) / 2], c = p[i]!, b: Pt = [(p[i]![0] + p[i + 1]![0]) / 2, (p[i]![1] + p[i + 1]![1]) / 2]
    for (let k = 1; k <= per; k++) { const t = k / per, u = 1 - t; out.push([u * u * a[0] + 2 * u * t * c[0] + t * t * b[0], u * u * a[1] + 2 * u * t * c[1] + t * t * b[1]]) }
  }
  out.push(p[p.length - 1]!)
  return out
}
/** A small tile of paper grain (light and dark specks that average out), as a data URL. */
let grain = ''
function paperGrain(): string {
  if (grain) return grain
  const c = document.createElement('canvas'); c.width = c.height = 160
  const g = c.getContext('2d')
  if (!g) return ''
  const img = g.createImageData(160, 160), rand = mulberry(5)
  for (let i = 0; i < img.data.length; i += 4) { const v = rand() < 0.5 ? 0 : 255; img.data[i] = img.data[i + 1] = img.data[i + 2] = v; img.data[i + 3] = Math.round(rand() * 9) }
  g.putImageData(img, 0, 0)
  grain = c.toDataURL()
  return grain
}
