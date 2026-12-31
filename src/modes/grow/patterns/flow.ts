// Flow lines: brush strokes that follow a swirling current. The current is the curl of smooth noise (it never
// bunches up or drains away), and strokes are spaced evenly with Jobard and Lefer's 1997 method: each new stroke
// starts one spacing away from an old one and stops when it comes within half a spacing of any other.
// Each stroke is a filled ribbon shaped like a real brush mark: it lands a little narrow, spreads, wobbles with the
// pressure and lifts off to a point, with two faint bristle streaks along it.
// Area picture: the ground colour fills what the strokes leave, so its share sets the brush width; the other
// colours share the strokes by ink (each new stroke goes to the colour furthest below its share).
import { mulberry32 } from '../../../engine'
import { ribbonCoverage, ribbonWidth } from './fill'
import { noise2 } from './noise'
import { brushProfile, ribbonPath } from './ribbon'
import { figureShares, pickBehind, shareOut } from './shares'
import type { Pattern, Preset, Stage } from './types'

const NS = 'http://www.w3.org/2000/svg'
interface Swirl { x: number; y: number; a: number; s: number }
/** A stroke: its centre line (xs, ys, every 4 px), where each point sits along it (t, 0 to 1), its brush profile at
 * width 1 (prof), its ink (area at width 1) and how much of it is drawn in so far (f). */
interface Line { xs: number[]; ys: number[]; t: number[]; prof: number[]; len: number; ink: number; colour: number; el: SVGPathElement; born: number; f: number }
interface FlowSet { sep: number; freq: number; swirls: number }
const SETS: Record<string, FlowSet> = {
  broad: { sep: 20, freq: 1 / 460, swirls: 0 },
  fine: { sep: 10, freq: 1 / 320, swirls: 0 },
  swirls: { sep: 15, freq: 1 / 380, swirls: 4 },
}
const H = 2 // px per tracing step
const DRAW_IN = 800 // ms for a stroke to paint itself in
const ease = (x: number) => 1 - Math.pow(1 - Math.min(1, Math.max(0, x)), 3)

export class FlowLines implements Pattern {
  readonly id = 'flow'
  readonly label = 'Flow lines'
  readonly caption = 'Strokes follow a current, one colour each. The ground fills what the strokes leave, so its share sets their width; the others share the strokes by length. Drag a line in the strip to give one more room.'
  readonly hint = 'Tap to add a swirl'
  readonly kind = 'svg' as const
  readonly picture = 'area' as const
  readonly presets: readonly Preset[] = [{ id: 'broad', label: 'Broad' }, { id: 'fine', label: 'Fine' }, { id: 'swirls', label: 'Swirls' }]
  preset = 'broad'
  steps = 0
  private root: SVGGElement
  private bg: SVGRectElement
  private g: SVGGElement
  private strokes: SVGGElement
  private hi: SVGPathElement
  private lo: SVGPathElement
  private streaksDirty = false
  private drawnW = 0
  private lastDraw = 0
  private lines: Line[] = []
  private field: (x: number, y: number) => number = noise2(1)
  private swirls: Swirl[] = []
  private noiseSeed = 1
  private rand = mulberry32(3)
  // Evenly spaced strokes: every traced point, binned by cell.
  private px: number[] = []
  private py: number[] = []
  private pl: number[] = []
  private ps: number[] = []
  private cells: number[][] = []
  private cols = 0
  private rows = 0
  private queue: [number, number][] = []
  private fails = 0
  private done = false
  /** True once no stroke fits: the picture is finished and can stop drawing. */
  settled() { return this.done }
  private width = 10
  private have: number[] = []

  constructor(private s: Stage) {
    this.root = document.createElementNS(NS, 'g')
    this.bg = document.createElementNS(NS, 'rect')
    this.g = document.createElementNS(NS, 'g')
    this.strokes = document.createElementNS(NS, 'g')
    this.hi = document.createElementNS(NS, 'path')
    this.lo = document.createElementNS(NS, 'path')
    this.root.append(this.bg, this.g)
    this.root.style.display = 'none'
    s.svg.append(this.root)
    this.reseed(false)
  }

  private get set(): FlowSet { return SETS[this.preset] ?? (SETS.broad as FlowSet) }

  show(on: boolean) { this.root.style.display = on ? '' : 'none' }
  resize() { this.restart() }

  private reseed(swirl: boolean) {
    this.noiseSeed = Math.floor(this.rand() * 1e9)
    this.field = noise2(this.noiseSeed)
    this.swirls = []
    const k = swirl ? this.set.swirls : 0
    for (let i = 0; i < k; i++) this.addSwirl(this.s.w * (0.15 + 0.7 * this.rand()), this.s.h * (0.15 + 0.7 * this.rand()))
  }

  private addSwirl(x: number, y: number) {
    const s = Math.min(this.s.w, this.s.h) * (0.12 + this.rand() * 0.1)
    this.swirls.push({ x, y, s, a: (this.rand() < 0.5 ? -1 : 1) * s * this.set.freq * 4.5 })
  }

  /** Stream function: noise plus swirls. The current runs along its contours. */
  private psi(x: number, y: number): number {
    const f = this.set.freq
    let v = this.field(x * f, y * f) + 0.45 * this.field(x * f * 2.1 + 31.7, y * f * 2.1 + 17.3)
    for (const w of this.swirls) { const d2 = ((x - w.x) ** 2 + (y - w.y) ** 2) / (w.s * w.s); v += w.a * Math.exp(-d2) }
    return v
  }

  private dir(x: number, y: number): [number, number] | null {
    const e = 1
    const vx = this.psi(x, y + e) - this.psi(x, y - e)
    const vy = -(this.psi(x + e, y) - this.psi(x - e, y))
    const m = Math.hypot(vx, vy)
    return m > 1e-9 ? [vx / m, vy / m] : null
  }

  /** Start over with the same current: fade the old strokes out while new ones draw in. */
  restart() {
    const old = this.g
    this.g = document.createElementNS(NS, 'g')
    // Strokes, then the bristle streaks over them (light catching the ridges, paint pooling in the grooves).
    this.strokes = document.createElementNS(NS, 'g')
    this.hi = document.createElementNS(NS, 'path')
    this.lo = document.createElementNS(NS, 'path')
    this.hi.setAttribute('stroke', 'rgba(255,255,255,.17)')
    this.lo.setAttribute('stroke', 'rgba(0,0,0,.13)')
    this.g.append(this.strokes, this.lo, this.hi)
    this.root.append(this.g)
    if (old.childNodes.length && !this.s.reduced) {
      const a = old.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 450, fill: 'forwards' })
      a.onfinish = () => old.remove()
    } else old.remove()
    this.bg.setAttribute('width', String(this.s.w))
    this.bg.setAttribute('height', String(this.s.h))
    this.lines = []
    this.px = []; this.py = []; this.pl = []; this.ps = []
    const sep = this.set.sep
    this.cols = Math.ceil(this.s.w / sep) + 1
    this.rows = Math.ceil(this.s.h / sep) + 1
    this.cells = Array.from({ length: this.cols * this.rows }, () => [])
    this.queue = [[this.s.w / 2, this.s.h / 2]]
    this.fails = 0
    this.done = false
    this.have = new Array<number>(this.s.paint.n).fill(0)
    this.fitWidth(true)
  }

  private cellOf(x: number, y: number) {
    const sep = this.set.sep
    const cx = Math.min(this.cols - 1, Math.max(0, Math.floor(x / sep))), cy = Math.min(this.rows - 1, Math.max(0, Math.floor(y / sep)))
    return cy * this.cols + cx
  }

  /** Distance test against every stroke point near (x, y). Same-line points count only when far back along the line. */
  private near(x: number, y: number, r: number, line: number, seq: number, lag: number): boolean {
    const sep = this.set.sep
    const cx = Math.floor(x / sep), cy = Math.floor(y / sep)
    const reach = Math.ceil(r / sep)
    for (let j = cy - reach; j <= cy + reach; j++) {
      if (j < 0 || j >= this.rows) continue
      for (let i = cx - reach; i <= cx + reach; i++) {
        if (i < 0 || i >= this.cols) continue
        for (const k of this.cells[j * this.cols + i] as number[]) {
          const l = this.pl[k] as number
          if (l < 0) continue
          if (l === line && Math.abs((this.ps[k] as number) - seq) < lag) continue
          const dx = (this.px[k] as number) - x, dy = (this.py[k] as number) - y
          if (dx * dx + dy * dy < r * r) return true
        }
      }
    }
    return false
  }

  private trace(sx: number, sy: number): void {
    const sep = this.set.sep, test = sep * 0.5
    const id = this.lines.length
    const lag = Math.ceil((sep * 3) / H)
    const added: number[] = []
    const add = (x: number, y: number, seq: number) => {
      const k = this.px.length
      this.px.push(x); this.py.push(y); this.pl.push(id); this.ps.push(seq)
      ;(this.cells[this.cellOf(x, y)] as number[]).push(k)
      added.push(k)
    }
    const halves: number[][] = []
    add(sx, sy, 0)
    for (const sign of [1, -1]) {
      const out: number[] = []
      let x = sx, y = sy
      for (let seq = 1; seq < 1600; seq++) {
        const d1 = this.dir(x, y)
        if (!d1) break
        const d2 = this.dir(x + d1[0] * sign * H * 0.5, y + d1[1] * sign * H * 0.5)
        if (!d2) break
        const nx = x + d2[0] * sign * H, ny = y + d2[1] * sign * H
        if (nx < 0 || ny < 0 || nx > this.s.w || ny > this.s.h) break
        if (this.near(nx, ny, test, id, seq * sign, lag)) break
        add(nx, ny, seq * sign)
        out.push(nx, ny)
        x = nx; y = ny
      }
      halves.push(out)
    }
    const back = halves[1] ?? [], fwd = halves[0] ?? []
    // Paint from the end the current comes from, as a hand would.
    const pts: number[] = []
    for (let i = back.length - 2; i >= 0; i -= 2) pts.push(back[i] as number, back[i + 1] as number)
    pts.push(sx, sy, ...fwd)
    let len = 0
    for (let i = 2; i < pts.length; i += 2) len += Math.hypot((pts[i] as number) - (pts[i - 2] as number), (pts[i + 1] as number) - (pts[i - 1] as number))
    if (len < sep * 2.5) {
      for (const k of added) this.pl[k] = -1
      this.fails++
      return
    }
    // Keep it: its centre line every 4 px, its brush profile and ink, then its colour; queue seeds to either side.
    const xs: number[] = [], ys: number[] = [], t: number[] = []
    let run = 0
    for (let i = 0; i < pts.length; i += 4) {
      if (xs.length) run += Math.hypot((pts[i] as number) - (xs[xs.length - 1] as number), (pts[i + 1] as number) - (ys[ys.length - 1] as number))
      xs.push(pts[i] as number); ys.push(pts[i + 1] as number); t.push(run)
    }
    const lx = pts[pts.length - 2] as number, ly = pts[pts.length - 1] as number
    if (lx !== xs[xs.length - 1] || ly !== ys[ys.length - 1]) { run += Math.hypot(lx - (xs[xs.length - 1] as number), ly - (ys[ys.length - 1] as number)); xs.push(lx); ys.push(ly); t.push(run) }
    const phase = this.rand() * 6.283
    // The taper scales with the spacing (not the fitted width), so each stroke's ink is fixed and the width solve is exact.
    const prof = t.map((d) => brushProfile(d / (run || 1), run, sep, phase))
    let ink = 0
    for (let i = 1; i < t.length; i++) ink += (((prof[i] as number) + (prof[i - 1] as number)) / 2) * ((t[i] as number) - (t[i - 1] as number))
    for (let i = 0; i < t.length; i++) t[i] = (t[i] as number) / (run || 1)
    const colour = pickBehind(figureShares(this.s.paint), this.have, ink)
    this.have[colour] = (this.have[colour] ?? 0) + ink
    const el = document.createElementNS(NS, 'path')
    el.setAttribute('class', `f${colour}`)
    this.strokes.append(el)
    const line: Line = { xs, ys, t, prof, len: run, ink, colour, el, born: performance.now(), f: -1 }
    this.lines.push(line)
    if (this.s.reduced) this.shape(line, 1)
    const every = Math.max(2, Math.round(sep / H / 1.5)) * 2
    for (let i = 0; i + 3 < pts.length; i += every) {
      const x = pts[i] as number, y = pts[i + 1] as number
      const tx = (pts[i + 2] as number) - x, ty = (pts[i + 3] as number) - y, m = Math.hypot(tx, ty) || 1
      this.queue.push([x - (ty / m) * sep, y + (tx / m) * sep], [x + (ty / m) * sep, y - (tx / m) * sep])
    }
  }

  /** The ground keeps its share: a brush as wide as what's left of the picture, spread over the strokes' ink. */
  private fitWidth(guess: boolean) {
    const paint = this.s.paint
    const ink = this.lines.reduce((a, l) => a + l.ink, 0)
    this.width = ribbonWidth({ cover: 1 - (paint.shares[paint.ground] ?? 0), sep: this.set.sep, ink, area: this.s.w * this.s.h, guess })
    if (this.s.reduced || !this.drawnW) this.drawnW = this.width
  }

  /** A stroke's ribbon at the brush width drawn now, painted in up to `f` of its length (a soft head while it moves). */
  private shape(l: Line, f: number) {
    l.f = f
    const n = l.xs.length
    const k = f >= 1 ? n : Math.max(2, Math.ceil(f * n))
    const ws = new Array<number>(k)
    for (let i = 0; i < k; i++) {
      let w = this.drawnW * (l.prof[i] as number)
      if (k < n) w *= 0.35 + 0.65 * Math.min(1, (k - 1 - i) / 3)
      ws[i] = w
    }
    l.el.setAttribute('d', ribbonPath(l.xs, l.ys, ws, 0, k))
    if (f >= 1) this.streaksDirty = true
  }

  /** Two faint streaks along each finished stroke, like bristle marks: light on one side, shadow on the other. */
  private streaks() {
    this.streaksDirty = false
    const W = this.drawnW
    const f = (v: number) => (Math.round(v * 10) / 10).toString()
    const line = (l: Line, off: number, a: number, b: number): string => {
      let d = ''
      const n = l.xs.length
      for (let i = 1; i < n - 1; i += 2) {
        const t = l.t[i] as number
        if (t < a || t > b) continue
        const tx = (l.xs[i + 1] as number) - (l.xs[i - 1] as number), ty = (l.ys[i + 1] as number) - (l.ys[i - 1] as number), m = Math.hypot(tx, ty) || 1
        const h = (W * (l.prof[i] as number) * off) / 2
        d += `${d ? 'L' : 'M'}${f((l.xs[i] as number) - (ty / m) * h)} ${f((l.ys[i] as number) + (tx / m) * h)}`
      }
      return d
    }
    let hi = '', lo = ''
    for (const l of this.lines) {
      if (l.f < 1 || l.len < this.set.sep * 3) continue
      hi += line(l, 0.42, 0.05, 0.72)
      lo += line(l, -0.3, 0.12, 0.86)
      if (W > 9) hi += line(l, -0.66, 0.2, 0.6)
    }
    this.hi.setAttribute('d', hi); this.hi.setAttribute('stroke-width', (W * 0.1).toFixed(2))
    this.lo.setAttribute('d', lo); this.lo.setAttribute('stroke-width', (W * 0.09).toFixed(2))
  }

  tick(boost: number) {
    if (this.done) return
    const until = performance.now() + 5 * boost
    while (performance.now() < until) {
      const next = this.queue.shift()
      if (!next) {
        // Fill any gaps left: random seeds, until many fail in a row.
        if (this.fails > 60) { this.done = true; this.fitWidth(false); break }
        const x = this.rand() * this.s.w, y = this.rand() * this.s.h
        if (!this.near(x, y, this.set.sep, -2, 0, 0)) this.trace(x, y)
        else this.fails++
        continue
      }
      const [x, y] = next
      if (x < 0 || y < 0 || x > this.s.w || y > this.s.h) continue
      if (this.near(x, y, this.set.sep * 0.98, -2, 0, 0)) continue
      this.trace(x, y)
      this.steps++
    }
  }

  draw() {
    this.bg.setAttribute('class', `f${this.s.paint.ground}`)
    const now = performance.now()
    const dt = this.lastDraw ? Math.min(100, now - this.lastDraw) : 16
    this.lastDraw = now
    // The brush width eases to its new fit (about 0.4 s) when the shares change, instead of jumping.
    let all = false
    if (Math.abs(this.drawnW - this.width) > 0.01) {
      this.drawnW = this.s.reduced ? this.width : this.drawnW + (this.width - this.drawnW) * Math.min(1, dt / 120)
      if (Math.abs(this.drawnW - this.width) <= 0.02) this.drawnW = this.width
      all = true
    }
    for (const l of this.lines) {
      const f = this.s.reduced ? 1 : ease((now - l.born) / DRAW_IN)
      if (all || f !== l.f) this.shape(l, f)
    }
    if (this.streaksDirty || all) this.streaks()
  }

  pointer(kind: 'down' | 'move' | 'up', x: number, y: number) {
    if (kind !== 'down') return
    this.addSwirl(x, y)
    if (this.swirls.length > 8) this.swirls.shift()
    this.restart()
  }

  seed() { this.addSwirl(this.s.w * (0.1 + 0.8 * this.rand()), this.s.h * (0.1 + 0.8 * this.rand())); this.restart() }
  clear() { this.reseed(true); this.restart() }
  setPreset(id: string) { if (SETS[id]) { this.preset = id; this.reseed(true); this.restart() } }

  recolour() {
    const paint = this.s.paint
    const { colour, have } = shareOut(this.lines.map((l) => l.ink), figureShares(paint), paint.n)
    this.lines.forEach((l, i) => { l.colour = colour[i] ?? 0; l.el.setAttribute('class', `f${l.colour}`) })
    this.have = have
    this.fitWidth(!this.done)
  }

  achieved(): number[] {
    const paint = this.s.paint
    return ribbonCoverage(this.lines, this.width, this.s.w * this.s.h, paint.n, paint.ground)
  }

  dispose() { this.root.remove(); this.lines = []; this.queue = [] }
}
