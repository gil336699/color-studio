// Pebbles: circles drop into free spots and grow until they touch (a growing circle packing). Area picture: the
// ground colour keeps its share as the gaps (packing stops when the pebbles cover the rest), and each new pebble
// takes the colour furthest below its share of the pebble area, so the real shares match the share bar.
import { mulberry32 } from '../../../engine'
import { discCoverage, discRoom, discsToLift } from './fill'
import { figureShares, pickBehind, shareOut } from './shares'
import type { Pattern, Preset, Stage } from './types'

const NS = 'http://www.w3.org/2000/svg'
interface Pebble { x: number; y: number; r: number; max: number; grow: boolean; colour: number; el: SVGCircleElement }
interface PebbleSet { min: number; max: number; skew: number; gap: number }
const SETS: Record<string, PebbleSet> = {
  mixed: { min: 3, max: 90, skew: 2.6, gap: 1.8 },
  even: { min: 9, max: 16, skew: 1, gap: 2 },
  big: { min: 2.5, max: 170, skew: 4, gap: 1.6 },
}
const CELL = 24

export class Pebbles implements Pattern {
  readonly id = 'pebbles'
  readonly label = 'Pebbles'
  readonly caption = 'Pebbles grow until they touch. The ground keeps its share as the gaps and every pebble colour gets its share of the area; squint, and pebbles with the ground\u2019s value sink into it.'
  readonly hint = 'Tap or drag to clear a patch'
  readonly kind = 'svg' as const
  readonly picture = 'area' as const
  readonly presets: readonly Preset[] = [{ id: 'mixed', label: 'Mixed sizes' }, { id: 'even', label: 'Even' }, { id: 'big', label: 'Big and small' }]
  preset = 'mixed'
  steps = 0
  private root: SVGGElement
  private bg: SVGRectElement
  private g: SVGGElement
  private all: Pebble[] = []
  private grid: Pebble[][] = []
  private cols = 0
  private rows = 0
  private rand = mulberry32(9)
  private fails = 0
  private have: number[] = []

  constructor(private s: Stage) {
    this.root = document.createElementNS(NS, 'g')
    this.bg = document.createElementNS(NS, 'rect')
    this.g = document.createElementNS(NS, 'g')
    this.root.append(this.bg, this.g)
    this.root.style.display = 'none'
    s.svg.append(this.root)
  }

  private get set(): PebbleSet { return SETS[this.preset] ?? (SETS.mixed as PebbleSet) }
  show(on: boolean) { this.root.style.display = on ? '' : 'none' }

  resize() {
    this.bg.setAttribute('width', String(this.s.w))
    this.bg.setAttribute('height', String(this.s.h))
    this.restart()
  }

  private restart() {
    this.g.replaceChildren()
    this.all = []
    this.cols = Math.ceil(this.s.w / CELL) + 1
    this.rows = Math.ceil(this.s.h / CELL) + 1
    this.grid = Array.from({ length: this.cols * this.rows }, () => [])
    this.fails = 0
    this.have = new Array<number>(this.s.paint.n).fill(0)
  }

  private cellOf(x: number, y: number) {
    const cx = Math.min(this.cols - 1, Math.max(0, Math.floor(x / CELL))), cy = Math.min(this.rows - 1, Math.max(0, Math.floor(y / CELL)))
    return cy * this.cols + cx
  }

  /** Pebbles whose centres are within `r` of (x, y)'s cell neighbourhood. */
  private around(x: number, y: number, r: number, f: (p: Pebble) => boolean): boolean {
    const reach = Math.ceil(r / CELL)
    const cx = Math.floor(x / CELL), cy = Math.floor(y / CELL)
    for (let j = Math.max(0, cy - reach); j <= Math.min(this.rows - 1, cy + reach); j++) {
      for (let i = Math.max(0, cx - reach); i <= Math.min(this.cols - 1, cx + reach); i++) {
        for (const p of this.grid[j * this.cols + i] as Pebble[]) if (f(p)) return true
      }
    }
    return false
  }

  private wanted(): number { const paint = this.s.paint; return 1 - (paint.shares[paint.ground] ?? 0) }

  tick(boost: number) {
    const set = this.set
    const limit = this.wanted()
    const until = performance.now() + 4 * boost
    // Grow the growing ones.
    const speed = 1.6 * boost
    let growing = 0
    for (const p of this.all) {
      if (!p.grow) continue
      let r = Math.min(p.max, p.r + speed)
      r = Math.min(r, p.x, p.y, this.s.w - p.x, this.s.h - p.y)
      this.around(p.x, p.y, r + set.max + set.gap, (q) => {
        if (q === p) return false
        const d = Math.hypot(q.x - p.x, q.y - p.y) - q.r - set.gap
        if (d < r) r = Math.max(p.r, d)
        return false
      })
      if (r <= p.r + 0.01 || r >= p.max) p.grow = false
      p.r = r
      p.el.setAttribute('r', r.toFixed(2))
      if (p.grow) growing++
    }
    this.steps++
    // Drop new ones while the ground still has more than its share (counting what growing pebbles will likely add);
    // at the share, everything stops growing.
    const room = discRoom(this.all, this.s.w * this.s.h, limit)
    if (room === 'full') { for (const p of this.all) p.grow = false; return }
    if (room === 'wait') return
    let made = 0
    while (made < 14 * boost && growing < 260 && performance.now() < until) {
      const x = set.min + this.rand() * (this.s.w - 2 * set.min), y = set.min + this.rand() * (this.s.h - 2 * set.min)
      const hit = this.around(x, y, set.max + set.min + set.gap, (q) => Math.hypot(q.x - x, q.y - y) < q.r + set.min + set.gap)
      if (hit) { if (++this.fails > 4000) break; continue }
      this.fails = Math.max(0, this.fails - 20)
      const max = set.min + (set.max - set.min) * Math.pow(this.rand(), set.skew)
      const colour = pickBehind(figureShares(this.s.paint), this.have, Math.PI * max * max * 0.7)
      const el = document.createElementNS(NS, 'circle')
      el.setAttribute('cx', x.toFixed(1))
      el.setAttribute('cy', y.toFixed(1))
      el.setAttribute('r', '1')
      el.setAttribute('class', `f${colour}`)
      this.g.append(el)
      const p: Pebble = { x, y, r: 1, max, grow: true, colour, el }
      this.all.push(p)
      ;(this.grid[this.cellOf(x, y)] as Pebble[]).push(p)
      this.have[colour] = (this.have[colour] ?? 0) + Math.PI * max * max * 0.7
      made++
      growing++
    }
    this.rebalance()
  }

  /** Book the real areas, so the next picks follow what pebbles really became. */
  private rebalance() {
    const have = new Array<number>(this.s.paint.n).fill(0)
    for (const p of this.all) have[p.colour] = (have[p.colour] ?? 0) + Math.PI * (p.grow ? Math.max(p.r, p.max * 0.7) : p.r) ** 2
    this.have = have
  }

  draw() { this.bg.setAttribute('class', `f${this.s.paint.ground}`) }

  private pop(x: number, y: number, r: number) {
    const gone = new Set<Pebble>()
    this.around(x, y, r + this.set.max, (p) => { if (Math.hypot(p.x - x, p.y - y) < r + p.r * 0.5) gone.add(p); return false })
    if (!gone.size) return
    for (const p of gone) {
      const cell = this.grid[this.cellOf(p.x, p.y)] as Pebble[]
      cell.splice(cell.indexOf(p), 1)
      if (this.s.reduced) p.el.remove()
      else { const a = p.el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 350, fill: 'forwards' }); a.onfinish = () => p.el.remove() }
    }
    this.all = this.all.filter((p) => !gone.has(p))
    this.fails = 0
    this.rebalance()
  }

  pointer(kind: 'down' | 'move' | 'up', x: number, y: number) { if (kind !== 'up') this.pop(x, y, 46) }
  seed() { this.pop(this.s.w * (0.15 + 0.7 * this.rand()), this.s.h * (0.15 + 0.7 * this.rand()), 110) }
  clear() { this.restart() }
  setPreset(id: string) { if (SETS[id]) { this.preset = id; this.restart() } }

  recolour() {
    const paint = this.s.paint
    // Too much ground cover for the new share? Lift the smallest pebbles until it fits; too little, and growth resumes.
    const lift = discsToLift(this.all.map((p) => p.r), this.s.w * this.s.h, this.wanted())
    if (lift.length) {
      const gone = new Set(lift.map((i) => this.all[i]))
      for (const p of gone) {
        if (!p) continue
        const cell = this.grid[this.cellOf(p.x, p.y)] as Pebble[]
        cell.splice(cell.indexOf(p), 1)
        p.el.remove()
      }
      this.all = this.all.filter((p) => !gone.has(p))
    }
    this.fails = 0
    const { colour, have } = shareOut(this.all.map((p) => Math.PI * p.r * p.r), figureShares(paint), paint.n)
    this.all.forEach((p, i) => { p.colour = colour[i] ?? 0; p.el.setAttribute('class', `f${p.colour}`) })
    this.have = have
  }

  achieved(): number[] {
    const paint = this.s.paint
    return discCoverage(this.all, this.s.w * this.s.h, paint.n, paint.ground)
  }

  dispose() { this.root.remove(); this.all = []; this.grid = [] }
}
