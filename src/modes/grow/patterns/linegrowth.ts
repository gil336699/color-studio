// Differential line growth, a compact version of the rules in Gil's Line Growth app: every node is pushed away from
// nearby nodes, pulled toward its neighbours' ideal spacing and toward the middle of its neighbours, and edges split
// when they stretch (and now and then at random), so the line keeps getting longer and has to fold. A grid finds
// nearby nodes. (Line Growth's own engine is not shared here: it doesn't compile under this project's stricter
// TypeScript settings, and it is built for millimetres, boundaries and a worker.)
// Line picture on neutral paper: the line's length is shared out by the share bar.
import { mulberry32 } from '../../../engine'
import { asShares, rampBand, thereAndBack } from './shares'
import type { Pattern, Preset, Stage } from './types'

const NS = 'http://www.w3.org/2000/svg'
interface Loop { x: number[]; y: number[]; b: number[] }
const P = { L: 6, R: 17, split: 8.5, maxNodes: 7000, rep: 0.55, spring: 0.3, align: 0.22, maxStep: 1.3, grow: 0.004 }
const CYCLES = 3 // times the ramp runs there and back round each loop

export class LineGrowth implements Pattern {
  readonly id = 'line'
  readonly label = 'Line growth'
  readonly caption = 'A line that keeps growing in a small space has to fold, like a gut or a brain coral. Its length is shared out by the share bar; neighbours along it are neighbours in value.'
  readonly hint = 'Tap to start a new loop'
  readonly kind = 'svg' as const
  readonly picture = 'line' as const
  readonly presets: readonly Preset[] = [{ id: 'along', label: 'Along the line' }, { id: 'age', label: 'By age' }]
  preset = 'along'
  steps = 0
  private root: SVGGElement
  private bg: SVGRectElement
  private paths: SVGPathElement[] = []
  private loops: Loop[] = []
  private rand = mulberry32(21)
  private X = new Float64Array(0)
  private Y = new Float64Array(0)
  private FX = new Float64Array(0)
  private FY = new Float64Array(0)
  private nxt = new Int32Array(0)
  private head = new Int32Array(0)
  private got: number[] | null = null
  private dirty = true

  constructor(private s: Stage) {
    this.root = document.createElementNS(NS, 'g')
    this.bg = document.createElementNS(NS, 'rect')
    this.bg.setAttribute('class', 'paper')
    this.root.append(this.bg)
    this.root.style.display = 'none'
    s.svg.append(this.root)
  }

  show(on: boolean) { this.root.style.display = on ? '' : 'none' }

  resize() {
    this.bg.setAttribute('width', String(this.s.w))
    this.bg.setAttribute('height', String(this.s.h))
    if (!this.loops.length) this.clear()
    // Keep the lines inside the new edges.
    for (const lp of this.loops) for (let k = 0; k < lp.x.length; k++) {
      lp.x[k] = Math.min(this.s.w - 8, Math.max(8, lp.x[k] as number))
      lp.y[k] = Math.min(this.s.h - 8, Math.max(8, lp.y[k] as number))
    }
    this.dirty = true
  }

  private loopAt(x: number, y: number, r: number) {
    const n = Math.max(8, Math.round((2 * Math.PI * r) / P.L))
    const lp: Loop = { x: [], y: [], b: [] }
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2
      lp.x.push(x + Math.cos(a) * r); lp.y.push(y + Math.sin(a) * r); lp.b.push(this.steps)
    }
    this.loops.push(lp)
    this.dirty = true
  }

  private count() { let n = 0; for (const lp of this.loops) n += lp.x.length; return n }

  private step() {
    const N = this.count()
    if (N < 3) return
    if (this.X.length < N) {
      const cap = Math.max(1024, N * 2)
      this.X = new Float64Array(cap); this.Y = new Float64Array(cap); this.FX = new Float64Array(cap); this.FY = new Float64Array(cap); this.nxt = new Int32Array(cap)
    }
    const { X, Y, FX, FY, nxt } = this
    const W = this.s.w, H = this.s.h
    let o = 0
    for (const lp of this.loops) for (let k = 0; k < lp.x.length; k++) { X[o] = lp.x[k] as number; Y[o] = lp.y[k] as number; FX[o] = 0; FY[o] = 0; o++ }
    // Grid of nodes, cells one repel radius wide.
    const R = P.R, R2 = R * R, inv = 1 / R
    const cols = Math.ceil(W * inv) + 3, rows = Math.ceil(H * inv) + 3
    if (this.head.length < cols * rows) this.head = new Int32Array(cols * rows)
    const head = this.head
    head.fill(-1, 0, cols * rows)
    const cellX = (x: number) => Math.min(cols - 1, Math.max(0, Math.floor(x * inv) + 1))
    const cellY = (y: number) => Math.min(rows - 1, Math.max(0, Math.floor(y * inv) + 1))
    for (let i = 0; i < N; i++) { const c = cellY(Y[i] as number) * cols + cellX(X[i] as number); nxt[i] = head[c] as number; head[c] = i }
    // Repulsion, each pair once.
    for (let i = 0; i < N; i++) {
      const xi = X[i] as number, yi = Y[i] as number
      const cx = cellX(xi), cy = cellY(yi)
      let fx = 0, fy = 0
      for (let gy = Math.max(0, cy - 1); gy <= Math.min(rows - 1, cy + 1); gy++) {
        for (let gx = Math.max(0, cx - 1); gx <= Math.min(cols - 1, cx + 1); gx++) {
          let j = head[gy * cols + gx] as number
          while (j >= 0) {
            if (j > i) {
              const dx = xi - (X[j] as number), dy = yi - (Y[j] as number)
              const d2 = dx * dx + dy * dy
              if (d2 < R2 && d2 > 1e-8) {
                const d = Math.sqrt(d2)
                const f = (P.rep * (R - d)) / (R * d)
                fx += dx * f; fy += dy * f
                FX[j] = (FX[j] as number) - dx * f
                FY[j] = (FY[j] as number) - dy * f
              }
            }
            j = nxt[j] as number
          }
        }
      }
      FX[i] = (FX[i] as number) + fx
      FY[i] = (FY[i] as number) + fy
    }
    // Springs to the ideal spacing, and smoothing toward the neighbours' middle.
    o = 0
    for (const lp of this.loops) {
      const n = lp.x.length
      for (let k = 0; k < n; k++) {
        const i = o + k, p = o + ((k - 1 + n) % n), q = o + ((k + 1) % n)
        const xi = X[i] as number, yi = Y[i] as number
        const xp = X[p] as number, yp = Y[p] as number, xq = X[q] as number, yq = Y[q] as number
        let fx = ((xp + xq) * 0.5 - xi) * P.align, fy = ((yp + yq) * 0.5 - yi) * P.align
        let dx = xp - xi, dy = yp - yi, d = Math.hypot(dx, dy)
        if (d > 1e-6) { const s = (P.spring * (d - P.L)) / d; fx += dx * s; fy += dy * s }
        dx = xq - xi; dy = yq - yi; d = Math.hypot(dx, dy)
        if (d > 1e-6) { const s = (P.spring * (d - P.L)) / d; fx += dx * s; fy += dy * s }
        FX[i] = (FX[i] as number) + fx
        FY[i] = (FY[i] as number) + fy
      }
      o += n
    }
    // Soft walls, a speed limit, and back into the loops.
    const m = 10
    o = 0
    for (const lp of this.loops) {
      for (let k = 0; k < lp.x.length; k++, o++) {
        let x = X[o] as number, y = Y[o] as number, fx = FX[o] as number, fy = FY[o] as number
        if (x < m) fx += (m - x) * 0.5; else if (x > W - m) fx -= (x - (W - m)) * 0.5
        if (y < m) fy += (m - y) * 0.5; else if (y > H - m) fy -= (y - (H - m)) * 0.5
        const f = Math.hypot(fx, fy)
        if (f > P.maxStep) { fx *= P.maxStep / f; fy *= P.maxStep / f }
        x += fx; y += fy
        lp.x[k] = x; lp.y[k] = y
      }
    }
    // Growth: split stretched edges, and a few at random, while there's budget.
    let budget = P.maxNodes - N
    if (budget > 0) {
      for (const lp of this.loops) {
        const n = lp.x.length
        let any = false
        const nx: number[] = [], ny: number[] = [], nb: number[] = []
        for (let k = 0; k < n; k++) {
          const x0 = lp.x[k] as number, y0 = lp.y[k] as number
          nx.push(x0); ny.push(y0); nb.push(lp.b[k] as number)
          const q = (k + 1) % n
          const x1 = lp.x[q] as number, y1 = lp.y[q] as number
          const d = Math.hypot(x1 - x0, y1 - y0)
          if (budget > 0 && (d > P.split || (d > P.L * 0.7 && this.rand() < P.grow))) {
            const nudge = (this.rand() - 0.5) * 0.6
            const tx = (x1 - x0) / (d || 1), ty = (y1 - y0) / (d || 1)
            nx.push((x0 + x1) / 2 - ty * nudge); ny.push((y0 + y1) / 2 + tx * nudge); nb.push(this.steps)
            budget--
            any = true
          }
        }
        if (any) { lp.x = nx; lp.y = ny; lp.b = nb }
      }
    }
    this.steps++
    this.dirty = true
  }

  tick(boost: number) {
    const until = performance.now() + 7 * boost
    for (let i = 0; i < 8 * boost && performance.now() < until; i++) this.step()
  }

  draw() {
    if (!this.dirty) return
    this.dirty = false
    const paint = this.s.paint
    const n = paint.n
    while (this.paths.length < n) { const p = document.createElementNS(NS, 'path'); p.setAttribute('stroke-width', '2.6'); this.root.append(p); this.paths.push(p) }
    while (this.paths.length > n) this.paths.pop()?.remove()
    const band = rampBand(paint.order, paint.shares)
    // By age: oldest edges first, cut by length into shares along the ramp.
    let ageColour: Uint8Array[] | null = null
    if (this.preset === 'age') {
      const items: { l: number; k: number; b: number; len: number }[] = []
      let total = 0
      this.loops.forEach((lp, l) => {
        const m = lp.x.length
        for (let k = 0; k < m; k++) {
          const q = (k + 1) % m
          const len = Math.hypot((lp.x[q] as number) - (lp.x[k] as number), (lp.y[q] as number) - (lp.y[k] as number))
          items.push({ l, k, b: Math.max(lp.b[k] as number, lp.b[q] as number), len }); total += len
        }
      })
      items.sort((a, b) => a.b - b.b)
      ageColour = this.loops.map((lp) => new Uint8Array(lp.x.length))
      let run = 0
      for (const it of items) { (ageColour[it.l] as Uint8Array)[it.k] = band((run + it.len / 2) / Math.max(1e-9, total)); run += it.len }
    }
    const ds = new Array<string>(n).fill('')
    const lens = new Array<number>(n).fill(0)
    const f = (v: number) => v.toFixed(1)
    this.loops.forEach((lp, l) => {
      const m = lp.x.length
      const el = new Float64Array(m)
      let total = 0
      for (let k = 0; k < m; k++) { const q = (k + 1) % m; const d = Math.hypot((lp.x[q] as number) - (lp.x[k] as number), (lp.y[q] as number) - (lp.y[k] as number)); el[k] = d; total += d }
      let run = 0, prev = -1
      for (let k = 0; k < m; k++) {
        const len = el[k] as number
        let c: number
        if (ageColour) c = (ageColour[l] as Uint8Array)[k] as number
        else c = band(thereAndBack((run + len / 2) / Math.max(1e-9, total), CYCLES))
        run += len
        lens[c] = (lens[c] ?? 0) + len
        const q = (k + 1) % m
        if (c !== prev) ds[c] += `M${f(lp.x[k] as number)} ${f(lp.y[k] as number)}`
        ds[c] += `L${f(lp.x[q] as number)} ${f(lp.y[q] as number)}`
        prev = c
      }
    })
    this.paths.forEach((p, i) => { p.setAttribute('d', ds[i] || 'M0 0'); p.setAttribute('class', `line s${i}`) })
    this.got = asShares(lens)
  }

  pointer(kind: 'down' | 'move' | 'up', x: number, y: number) {
    if (kind !== 'down') return
    this.loopAt(Math.min(this.s.w - 30, Math.max(30, x)), Math.min(this.s.h - 30, Math.max(30, y)), 14)
  }

  seed() { this.loopAt(this.s.w * (0.15 + 0.7 * this.rand()), this.s.h * (0.15 + 0.7 * this.rand()), 14) }
  clear() { this.loops = []; this.loopAt(this.s.w / 2, this.s.h / 2, 36) }
  setPreset(id: string) { if (id === 'along' || id === 'age') { this.preset = id; this.dirty = true } }
  recolour() { this.dirty = true }
  achieved() { return this.got }
  dispose() { this.root.remove(); this.paths = []; this.loops = [] }
}
