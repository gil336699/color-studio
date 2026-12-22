// Veins by space colonisation (Runions et al. 2005, "Modeling and visualization of leaf venation patterns"): food
// points are scattered over the page; each pulls on the nearest vein tip within reach, every pulled tip grows one
// step toward the average pull, and food that a vein reaches is eaten. Widths follow the pipe model (Shinozaki
// 1964): a vein's cross-section grows with the number of tips it feeds, so width goes with its square root.
// Line picture on neutral paper: colours run from the tips (near the paper's value) to the trunk (far from it), cut so
// each colour gets its share of the ink.
import { mulberry32 } from '../../../engine'
import { asShares } from './shares'
import type { Pattern, Preset, Stage } from './types'

const NS = 'http://www.w3.org/2000/svg'
const REACH = 70 // px: how far a food point pulls
const EAT = 7 // px: a vein this close eats it
const STEP = 5 // px a tip grows per step
const SPACING = 15 // px between food points (jittered grid)
const MAX_NODES = 14000

export class Veins implements Pattern {
  readonly id = 'veins'
  readonly label = 'Veins'
  readonly caption = 'Veins grow toward food and thicken as they feed more tips. Colours run from twigs to trunk by value, each with its share of the ink; twigs near the paper\u2019s value fade like distant branches.'
  readonly hint = 'Tap to plant a root'
  readonly kind = 'svg' as const
  readonly picture = 'line' as const
  readonly presets: readonly Preset[] = [{ id: 'fan', label: 'Fan' }, { id: 'roots', label: 'Roots' }, { id: 'bloom', label: 'Bloom' }]
  preset = 'fan'
  steps = 0
  private root: SVGGElement
  private bg: SVGRectElement
  private g: SVGGElement
  private pool = new Map<string, SVGPathElement>()
  private rand = mulberry32(17)
  // Food
  private ax: number[] = []
  private ay: number[] = []
  private alive: number[] = []
  private near: number[] = []
  private nearD: number[] = []
  private acells: number[][] = []
  private acols = 0
  private arows = 0
  // Veins
  private nx: number[] = []
  private ny: number[] = []
  private parent: number[] = []
  private depth: number[] = []
  private kids: number[] = []
  private leaves: number[] = []
  private idle = 0
  private done = false
  private dirty = true
  private got: number[] | null = null

  constructor(private s: Stage) {
    this.root = document.createElementNS(NS, 'g')
    this.bg = document.createElementNS(NS, 'rect')
    this.bg.setAttribute('class', 'paper')
    this.g = document.createElementNS(NS, 'g')
    this.root.append(this.bg, this.g)
    this.root.style.display = 'none'
    s.svg.append(this.root)
  }

  show(on: boolean) { this.root.style.display = on ? '' : 'none' }
  resize() {
    this.bg.setAttribute('width', String(this.s.w))
    this.bg.setAttribute('height', String(this.s.h))
    this.clear()
  }

  private sprinkle(cx: number, cy: number, r: number) {
    const W = this.s.w, H = this.s.h
    for (let y = SPACING / 2; y < H; y += SPACING) for (let x = SPACING / 2; x < W; x += SPACING) {
      const px = x + (this.rand() - 0.5) * SPACING * 0.9, py = y + (this.rand() - 0.5) * SPACING * 0.9
      if (px < 6 || py < 6 || px > W - 6 || py > H - 6) continue
      if (Math.hypot(px - cx, py - cy) > r) continue
      // Not on top of an existing vein.
      let blocked = false
      this.eachNode(px, py, EAT * 2, () => { blocked = true })
      if (blocked) continue
      const i = this.ax.length
      this.ax.push(px); this.ay.push(py); this.alive.push(1); this.near.push(-1); this.nearD.push(Infinity)
      ;(this.acells[this.acell(px, py)] as number[]).push(i)
      // Find its nearest vein node already there.
      this.eachNode(px, py, REACH, (n, d) => { if (d < (this.nearD[i] as number)) { this.nearD[i] = d; this.near[i] = n } })
    }
    this.done = false
    this.idle = 0
  }

  private acell(x: number, y: number) {
    const cx = Math.min(this.acols - 1, Math.max(0, Math.floor(x / REACH))), cy = Math.min(this.arows - 1, Math.max(0, Math.floor(y / REACH)))
    return cy * this.acols + cx
  }

  /** Every vein node within r (brute force over the few thousand; used only when food is sprinkled). */
  private eachNode(x: number, y: number, r: number, f: (n: number, d: number) => void) {
    for (let n = 0; n < this.nx.length; n++) { const d = Math.hypot((this.nx[n] as number) - x, (this.ny[n] as number) - y); if (d < r) f(n, d) }
  }

  private addNode(x: number, y: number, parent: number) {
    const n = this.nx.length
    this.nx.push(x); this.ny.push(y); this.parent.push(parent); this.kids.push(0); this.leaves.push(1)
    this.depth.push(parent >= 0 ? (this.depth[parent] as number) + Math.hypot(x - (this.nx[parent] as number), y - (this.ny[parent] as number)) : 0)
    if (parent >= 0) {
      const had = this.kids[parent] as number
      this.kids[parent] = had + 1
      // A new branch (not just a longer one) feeds one more tip all the way down to the root.
      if (had > 0) for (let p = parent; p >= 0; p = this.parent[p] as number) this.leaves[p] = (this.leaves[p] as number) + 1
    }
    // Food near the new node: maybe nearer now, maybe eaten.
    const cx = Math.floor(x / REACH), cy = Math.floor(y / REACH)
    for (let j = Math.max(0, cy - 1); j <= Math.min(this.arows - 1, cy + 1); j++) {
      for (let i = Math.max(0, cx - 1); i <= Math.min(this.acols - 1, cx + 1); i++) {
        for (const a of this.acells[j * this.acols + i] as number[]) {
          if (!this.alive[a]) continue
          const d = Math.hypot((this.ax[a] as number) - x, (this.ay[a] as number) - y)
          if (d < EAT) { this.alive[a] = 0; continue }
          if (d < REACH && d < (this.nearD[a] as number)) { this.nearD[a] = d; this.near[a] = n }
        }
      }
    }
    this.dirty = true
  }

  private step() {
    if (this.done) return
    const pull = new Map<number, [number, number]>()
    for (let a = 0; a < this.ax.length; a++) {
      if (!this.alive[a]) continue
      const n = this.near[a] as number
      if (n < 0) continue
      const d = this.nearD[a] as number
      const v = pull.get(n) ?? [0, 0]
      v[0] += ((this.ax[a] as number) - (this.nx[n] as number)) / d
      v[1] += ((this.ay[a] as number) - (this.ny[n] as number)) / d
      pull.set(n, v)
    }
    let grew = 0
    for (const [n, v] of pull) {
      const m = Math.hypot(v[0], v[1])
      if (m < 0.05 || this.nx.length >= MAX_NODES) continue
      this.addNode((this.nx[n] as number) + (v[0] / m) * STEP, (this.ny[n] as number) + (v[1] / m) * STEP, n)
      grew++
    }
    this.steps++
    if (!grew) { if (++this.idle > 3) this.done = true } else this.idle = 0
  }

  tick(boost: number) {
    const until = performance.now() + 6 * boost
    for (let i = 0; i < 6 * boost && !this.done && performance.now() < until; i++) this.step()
  }

  draw() {
    if (!this.dirty) return
    this.dirty = false
    const paint = this.s.paint
    const N = this.nx.length
    // Segments from the tips inward, cut into shares of ink (length × width) along the value ramp.
    const segs: number[] = []
    for (let n = 0; n < N; n++) if ((this.parent[n] as number) >= 0) segs.push(n)
    segs.sort((a, b) => (this.depth[b] as number) - (this.depth[a] as number))
    const width = (n: number) => Math.min(18, 1.1 * Math.sqrt(this.leaves[n] as number))
    const ink = (n: number) => STEP * width(n)
    let total = 0
    for (const n of segs) total += ink(n)
    const cum: number[] = []
    let acc = 0
    for (const idx of paint.order) { acc += paint.shares[idx] ?? 0; cum.push(acc) }
    const cuts = cum.map((c) => (c / (acc || 1)) * total)
    const groups = new Map<string, string[]>()
    const got = new Array<number>(paint.n).fill(0)
    let run = 0, k = 0
    const f = (v: number) => v.toFixed(1)
    for (const n of segs) {
      const a = ink(n)
      while (k < cuts.length - 1 && run + a / 2 >= (cuts[k] as number)) k++
      run += a
      const c = paint.order[k] ?? 0
      got[c] = (got[c] ?? 0) + a
      const w = Math.round(width(n) * 2) / 2
      const key = `${c}|${w}`
      const p = this.parent[n] as number
      let list = groups.get(key)
      if (!list) { list = []; groups.set(key, list) }
      list.push(`M${f(this.nx[p] as number)} ${f(this.ny[p] as number)}L${f(this.nx[n] as number)} ${f(this.ny[n] as number)}`)
    }
    for (const [key, el] of this.pool) if (!groups.has(key)) { el.remove(); this.pool.delete(key) }
    // Thin first, so thick veins sit on top where they meet.
    const keys = [...groups.keys()].sort((a, b) => Number(a.split('|')[1]) - Number(b.split('|')[1]))
    for (const key of keys) {
      let el = this.pool.get(key)
      const [c, w] = key.split('|')
      if (!el) { el = document.createElementNS(NS, 'path'); el.setAttribute('class', `line s${c}`); el.setAttribute('stroke-width', String(w)); this.pool.set(key, el) }
      el.setAttribute('d', (groups.get(key) as string[]).join(''))
      this.g.append(el)
    }
    this.got = asShares(got)
  }

  private plant(x: number, y: number) {
    this.addNode(Math.min(this.s.w - 4, Math.max(4, x)), Math.min(this.s.h - 4, Math.max(4, y)), -1)
    this.sprinkle(x, y, 260)
  }

  pointer(kind: 'down' | 'move' | 'up', x: number, y: number) { if (kind === 'down') this.plant(x, y) }
  seed() { this.plant(this.s.w * (0.1 + 0.8 * this.rand()), this.s.h * (0.1 + 0.8 * this.rand())) }

  clear() {
    const W = this.s.w, H = this.s.h
    this.ax = []; this.ay = []; this.alive = []; this.near = []; this.nearD = []
    this.nx = []; this.ny = []; this.parent = []; this.depth = []; this.kids = []; this.leaves = []
    this.acols = Math.ceil(W / REACH) + 1
    this.arows = Math.ceil(H / REACH) + 1
    this.acells = Array.from({ length: this.acols * this.arows }, () => [])
    for (const el of this.pool.values()) el.remove()
    this.pool.clear()
    if (this.preset === 'roots') for (const x of [0.22, 0.5, 0.78]) this.addNode(W * x, 6, -1)
    else if (this.preset === 'bloom') this.addNode(W / 2, H / 2, -1)
    else this.addNode(W / 2, H - 6, -1)
    this.sprinkle(W / 2, H / 2, Infinity)
    this.dirty = true
  }

  setPreset(id: string) { if (id === 'fan' || id === 'roots' || id === 'bloom') { this.preset = id; this.clear() } }
  recolour() { this.dirty = true }
  achieved() { return this.got }
  dispose() { this.root.remove(); this.pool.clear() }
}
