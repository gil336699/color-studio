// Veins by space colonisation (Runions et al. 2005, "Modeling and visualization of leaf venation patterns"): food
// points are scattered over the page; each pulls on the nearest vein tip within reach, every pulled tip grows one
// step toward the average pull, and food that a vein reaches is eaten. Widths follow the pipe model (Shinozaki
// 1964): a vein's cross-section grows with the number of tips it feeds, so width goes with its square root. Each
// vein is drawn as one filled ribbon from where it branches off to its tip, tapering smoothly.
// Line picture on neutral paper: colours run from the tips (near the paper's value) to the trunk (far from it), cut so
// each colour gets its share of the ink.
import { mulberry32, oklabToOklch } from '../../../engine'
import { css } from '../../shared/kit'
import { ribbonPath } from './ribbon'
import { asShares } from './shares'
import type { Pattern, Preset, Stage } from './types'

const NS = 'http://www.w3.org/2000/svg'
const REACH = 70 // px: how far a food point pulls
const EAT = 7 // px: a vein this close eats it
const STEP = 5 // px a tip grows per step
const SPACING = 15 // px between food points (jittered grid)
const MAX_NODES = 14000
/** Nodes before and after a colour change that the soft join spans (about 20 px: two widths of a twig). */
const JOIN = 2
let instances = 0

/** A soft join where a vein changes colour: a short piece over the cut, shaded from one colour into the next. */
interface Join { d: string; x1: number; y1: number; x2: number; y2: number; from: number; to: number }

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
  private defs: SVGDefsElement
  private ids: string
  private joins: Join[] = []
  private joinsShown = -1
  private jpool = new Map<string, SVGGElement>()

  constructor(private s: Stage) {
    this.root = document.createElementNS(NS, 'g')
    this.bg = document.createElementNS(NS, 'rect')
    this.bg.setAttribute('class', 'paper')
    this.g = document.createElementNS(NS, 'g')
    this.defs = document.createElementNS(NS, 'defs')
    this.ids = `vj${++instances}`
    this.root.append(this.defs, this.bg, this.g)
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

  /**
   * The tree as chains: each starts where it leaves its parent and follows the child that feeds the most tips, so a
   * trunk runs on as one stroke and side veins start their own. Widths follow the pipe model, eased down after each
   * branch instead of stepping, and taper to a point over the last few nodes. Spurs of four nodes or fewer (about 20 px) are left out.
   */
  private chains(): { nodes: number[]; xs: number[]; ys: number[]; ws: number[] }[] {
    const N = this.nx.length
    const kids: number[][] = Array.from({ length: N }, () => [])
    for (let n = 0; n < N; n++) { const p = this.parent[n] as number; if (p >= 0) (kids[p] as number[]).push(n) }
    const raw = (n: number) => Math.min(18, 1.1 * Math.sqrt(this.leaves[n] as number))
    const out: { nodes: number[]; xs: number[]; ys: number[]; ws: number[] }[] = []
    const starts: [number, number][] = []
    for (let n = 0; n < N; n++) if ((this.parent[n] as number) < 0) for (const c of kids[n] as number[]) starts.push([n, c])
    while (starts.length) {
      const [j, c] = starts.pop() as [number, number]
      const nodes = [j, c]
      for (let at = c; ;) {
        const ks = kids[at] as number[]
        if (!ks.length) break
        let best = ks[0] as number
        for (const k of ks) if ((this.leaves[k] as number) > (this.leaves[best] as number)) best = k
        for (const k of ks) if (k !== best) starts.push([at, k])
        nodes.push(best)
        at = best
      }
      if (nodes.length <= 5 && (this.leaves[c] as number) <= 1) continue
      const m = nodes.length
      const xs = nodes.map((n) => this.nx[n] as number), ys = nodes.map((n) => this.ny[n] as number)
      // One pass of smoothing takes out the step-by-step zigzag; the ends stay put so branches still meet.
      const sx = xs.slice(), sy = ys.slice()
      for (let i = 1; i < m - 1; i++) { sx[i] = ((xs[i - 1] as number) + 2 * (xs[i] as number) + (xs[i + 1] as number)) / 4; sy[i] = ((ys[i - 1] as number) + 2 * (ys[i] as number) + (ys[i + 1] as number)) / 4 }
      const ws = new Array<number>(m)
      ws[0] = raw(c)
      for (let i = 1; i < m; i++) ws[i] = Math.min(ws[i - 1] as number, Math.max(raw(nodes[i] as number), (ws[i - 1] as number) * 0.94))
      for (let i = 0; i < m; i++) ws[i] = Math.max(0.6, (ws[i] as number) * (0.3 + 0.7 * Math.min(1, (m - 1 - i) / 4)))
      out.push({ nodes, xs: sx, ys: sy, ws })
    }
    return out
  }

  draw() {
    // A colour fade (Grow) repaints the joins' gradients, which hold real colours (a saved picture keeps them).
    if (!this.dirty) { if (this.joinsShown !== this.s.paint.shownVersion) this.paintJoins(); return }
    this.dirty = false
    const paint = this.s.paint
    const chains = this.chains()
    // Ink per segment (the vein reaching node n): its length times its mean width.
    const ink = new Map<number, number>()
    for (const ch of chains) for (let i = 1; i < ch.nodes.length; i++) {
      ink.set(ch.nodes[i] as number, Math.hypot((ch.xs[i] as number) - (ch.xs[i - 1] as number), (ch.ys[i] as number) - (ch.ys[i - 1] as number)) * (((ch.ws[i] as number) + (ch.ws[i - 1] as number)) / 2))
    }
    // Colours from the tips inward, cut into shares of ink along the value ramp.
    const segs = [...ink.keys()].sort((a, b) => (this.depth[b] as number) - (this.depth[a] as number))
    let total = 0
    for (const n of segs) total += ink.get(n) as number
    const cum: number[] = []
    let acc = 0
    for (const idx of paint.order) { acc += paint.shares[idx] ?? 0; cum.push(acc) }
    const cuts = cum.map((c) => (c / (acc || 1)) * total)
    const rampAt = new Map<number, number>()
    const got = new Array<number>(paint.n).fill(0)
    let run = 0, k = 0
    for (const n of segs) {
      const a = ink.get(n) as number
      while (k < cuts.length - 1 && run + a / 2 >= (cuts[k] as number)) k++
      run += a
      rampAt.set(n, k)
      const c = paint.order[k] ?? 0
      got[c] = (got[c] ?? 0) + a
    }
    // Each chain in runs of one colour, one ribbon per run. Where the colour changes the runs are cut straight
    // across, and the twig-side run (drawn first) reaches one node under the trunk-side one, so no seam shows; a
    // short piece over the cut then shades the trunk's colour into the twig's, as pigment and light do along a vein.
    const groups = new Map<number, string[]>()
    const joins = new Map<number, Join[]>()
    for (const ch of chains) {
      let from = 0
      let capStart = true
      const m = ch.nodes.length
      for (let i = 1; i <= m; i++) {
        const here = i < m ? (rampAt.get(ch.nodes[i] as number) ?? 0) : -1
        const prev = rampAt.get(ch.nodes[Math.max(1, i - 1)] as number) ?? 0
        if (i < m && (i === 1 || here === prev)) continue
        const last = i === m
        const d = ribbonPath(ch.xs, ch.ys, ch.ws, from, i, (capStart ? 1 : 0) | (last ? 2 : 0))
        if (d) { let list = groups.get(prev); if (!list) { list = []; groups.set(prev, list) } list.push(d) }
        if (!last) {
          // The cut is at node i - 1; the join spans JOIN nodes either side, its ends over its own two colours.
          const a = Math.max(0, i - 1 - JOIN), b = Math.min(m - 1, i - 1 + JOIN)
          const jd = ribbonPath(ch.xs, ch.ys, ch.ws, a, b + 1, (a === 0 && capStart ? 1 : 0) | (b === m - 1 ? 2 : 0))
          if (jd) {
            let list = joins.get(prev); if (!list) { list = []; joins.set(prev, list) }
            list.push({ d: jd, x1: ch.xs[a] as number, y1: ch.ys[a] as number, x2: ch.xs[b] as number, y2: ch.ys[b] as number, from: paint.order[prev] ?? 0, to: paint.order[here] ?? 0 })
          }
        }
        from = Math.max(0, i - 2)
        capStart = false
      }
    }
    for (const [key, el] of this.pool) if (!groups.has(Number(key))) { el.remove(); this.pool.delete(key) }
    for (const [key, el] of this.jpool) if (!joins.has(Number(key))) { el.remove(); this.jpool.delete(key) }
    // Twig colours first, so the trunk's sit on top where veins meet; each colour's joins right over it.
    this.joins = []
    for (const r of [...groups.keys()].sort((a, b) => a - b)) {
      const key = String(r)
      let el = this.pool.get(key)
      if (!el) { el = document.createElementNS(NS, 'path'); this.pool.set(key, el) }
      el.setAttribute('class', `vein f${paint.order[r] ?? 0}`)
      el.setAttribute('d', (groups.get(r) as string[]).join(''))
      this.g.append(el)
      const js = joins.get(r)
      if (!js) continue
      let jg = this.jpool.get(key)
      if (!jg) { jg = document.createElementNS(NS, 'g'); this.jpool.set(key, jg) }
      jg.innerHTML = js.map((j, n) => `<path d="${j.d}" style="fill:url(#${this.ids}-${this.joins.length + n})"/>`).join('')
      this.joins.push(...js)
      this.g.append(jg)
    }
    this.paintJoins()
    this.got = asShares(got)
  }

  /** The joins' gradients, in the colours on screen now: from the trunk's colour at one end to the twig's at the other. */
  private paintJoins() {
    const shown = this.s.paint.shown
    this.joinsShown = this.s.paint.shownVersion
    const cols = new Map<number, string>()
    const col = (i: number) => {
      let c = cols.get(i)
      if (c === undefined) { const lab = shown[i]; c = lab ? css(oklabToOklch(lab)) : '#888'; cols.set(i, c) }
      return c
    }
    const f = (v: number) => v.toFixed(1)
    this.defs.innerHTML = this.joins.map((j, n) => `<linearGradient id="${this.ids}-${n}" gradientUnits="userSpaceOnUse" x1="${f(j.x1)}" y1="${f(j.y1)}" x2="${f(j.x2)}" y2="${f(j.y2)}"><stop offset="0" stop-color="${col(j.from)}"/><stop offset="1" stop-color="${col(j.to)}"/></linearGradient>`).join('')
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
    for (const el of this.jpool.values()) el.remove()
    this.jpool.clear()
    this.joins = []
    this.defs.replaceChildren()
    if (this.preset === 'roots') for (const x of [0.22, 0.5, 0.78]) this.addNode(W * x, 6, -1)
    else if (this.preset === 'bloom') this.addNode(W / 2, H / 2, -1)
    else this.addNode(W / 2, H - 6, -1)
    this.sprinkle(W / 2, H / 2, Infinity)
    this.dirty = true
  }

  setPreset(id: string) { if (id === 'fan' || id === 'roots' || id === 'bloom') { this.preset = id; this.clear() } }
  recolour() { this.dirty = true }
  achieved() { return this.got }
  dispose() { this.root.remove(); this.pool.clear(); this.jpool.clear() }
}
