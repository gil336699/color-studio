// Pebbles: circles drop into free spots and grow until they touch (a growing circle packing). Each circle holds a
// stone: a slightly oval, irregular outline that fits inside it, matte (a low dome of light from the top left and a
// darker rim) with a soft contact shadow, like a pebble mosaic set in mortar. Area picture: the ground colour keeps
// its share as the gaps (packing stops when the stones cover the rest; when they jam first, the joints narrow and
// smaller stones fill in), and each new pebble takes the colour furthest below its share of the stone area, so the
// real shares match the share bar. Packing has a floor: below a ground share of about 35 % the stones cannot close
// the gaps, and the shares reported are the ones they reached.
import { mulberry32 } from '../../../engine'
import { discCoverage, discRoom, discsToLift } from './fill'
import { figureShares, pickBehind, shareOut } from './shares'
import type { Pattern, Preset, Stage } from './types'

const NS = 'http://www.w3.org/2000/svg'
/** A pebble: its circle (x, y, r) for packing, the stone shape drawn at s × r and its drawn area as a share of the
 * circle's (k), and its elements (the stone with its light, and its shadow). */
interface Pebble { x: number; y: number; r: number; max: number; room: number; grow: boolean; colour: number; shape: number; s: number; k: number; el: SVGGElement; body: SVGUseElement; sh: SVGUseElement }
interface PebbleSet { min: number; max: number; skew: number; gap: number }
const SETS: Record<string, PebbleSet> = {
  mixed: { min: 3, max: 90, skew: 2.6, gap: 1.8 },
  even: { min: 9, max: 16, skew: 1, gap: 2 },
  big: { min: 2.5, max: 170, skew: 4, gap: 1.6 },
}
const CELL = 24
const SHAPES = 40
/** How far a stone may reach past its circle: not at all, so stones never overlap and the cover counted is the cover
 * seen. */
const SPILL = 1
/** The smallest stone that may fill a gap (px) once the set's own sizes find no more room. */
const FILL_MIN = 2.5
/** The narrowest joint between stones (px), for a picture whose ground share is small. */
const GAP_MIN = 0.2
/** How far past its planned size a stone may grow, at most, to close the gaps. */
const MAX_SCALE = 1.6
/** How much of the room around it a growing stone is booked at (its neighbours grow into some of it). */
const ROOM_FILL = 0.8
let instances = 0

/**
 * Stone outlines that fit inside the unit circle: an oval (aspect 0.86 to 0.98) with three gentle bulges, turned at
 * random (the turn is built in, so the light stays at the top left), scaled so the farthest point touches the circle.
 * Returns the paths and each one's area as a share of the circle's.
 */
export function stoneShapes(count: number, rand: () => number): { d: string; k: number }[] {
  const out: { d: string; k: number }[] = []
  const M = 48
  for (let s = 0; s < count; s++) {
    const q = 0.86 + 0.12 * rand(), turn = rand() * Math.PI
    const a3 = 0.035 * rand(), a4 = 0.022 * rand(), a5 = 0.014 * rand()
    const p3 = rand() * 6.283, p4 = rand() * 6.283, p5 = rand() * 6.283
    const pts: [number, number][] = []
    let far = 0
    for (let i = 0; i < M; i++) {
      const th = (i / M) * Math.PI * 2
      const e = q / Math.sqrt((q * Math.cos(th)) ** 2 + Math.sin(th) ** 2)
      const r = e * (1 + a3 * Math.cos(3 * th + p3) + a4 * Math.cos(4 * th + p4) + a5 * Math.cos(5 * th + p5))
      const x = r * Math.cos(th + turn), y = r * Math.sin(th + turn)
      pts.push([x, y])
      far = Math.max(far, Math.hypot(x, y))
    }
    for (const p of pts) { p[0] /= far; p[1] /= far }
    let area = 0
    for (let i = 0, j = M - 1; i < M; j = i++) area += ((pts[j] as [number, number])[0] + (pts[i] as [number, number])[0]) * ((pts[j] as [number, number])[1] - (pts[i] as [number, number])[1])
    const f = (v: number) => v.toFixed(4)
    const mid = (i: number): [number, number] => { const a = pts[i % M] as [number, number], b = pts[(i + 1) % M] as [number, number]; return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] }
    let d = `M${f(mid(0)[0])} ${f(mid(0)[1])}`
    for (let i = 1; i <= M; i++) { const c = pts[i % M] as [number, number], m = mid(i); d += `Q${f(c[0])} ${f(c[1])} ${f(m[0])} ${f(m[1])}` }
    out.push({ d: d + 'Z', k: Math.abs(area / 2) / Math.PI })
  }
  return out
}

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
  private shadows: SVGGElement
  private stones: { d: string; k: number }[]
  private ids: string
  private all: Pebble[] = []
  private grid: Pebble[][] = []
  private cols = 0
  private rows = 0
  private rand = mulberry32(9)
  private fails = 0
  /** The smallest stone a free spot must hold now: the set's own minimum, smaller once the gaps get tight. */
  private minNow = 0
  /** The joint between stones now: the set's own, narrower once the gaps get tight. */
  private gapNow = 0
  /** How far past its planned size a stone may grow now (1 at first, more once the gaps get tight). */
  private maxScale = 1
  private have: number[] = []

  constructor(private s: Stage) {
    this.root = document.createElementNS(NS, 'g')
    this.bg = document.createElementNS(NS, 'rect')
    this.g = document.createElementNS(NS, 'g')
    this.shadows = document.createElementNS(NS, 'g')
    this.ids = `peb${++instances}`
    this.stones = stoneShapes(SHAPES, mulberry32(41))
    // Shared shapes and lights: every stone is a <use> of one of the shapes; the light and the shadow are gradients
    // over each stone's own box, so they never turn with it.
    const defs = document.createElementNS(NS, 'defs')
    defs.innerHTML = this.stones.map((st, i) => `<path id="${this.ids}-s${i}" d="${st.d}" style="fill:inherit;stroke:none"/>`).join('') +
      `<radialGradient id="${this.ids}-li" cx=".45" cy=".42" r=".66" fx=".38" fy=".33"><stop offset="0" stop-color="#fff" stop-opacity=".13"/><stop offset=".55" stop-color="#fff" stop-opacity=".08"/><stop offset=".76" stop-color="#fff" stop-opacity="0"/><stop offset=".82" stop-color="#000" stop-opacity="0"/><stop offset=".95" stop-color="#000" stop-opacity=".14"/><stop offset="1" stop-color="#000" stop-opacity=".24"/></radialGradient>` +
      `<radialGradient id="${this.ids}-sh" cx=".5" cy=".5" r=".5"><stop offset=".55" stop-color="#000" stop-opacity=".42"/><stop offset="1" stop-color="#000" stop-opacity="0"/></radialGradient>`
    this.root.append(defs, this.bg, this.shadows, this.g)
    this.root.style.display = 'none'
    s.svg.append(this.root)
  }

  /** Place a pebble's stone and shadow at its circle. */
  private place(p: Pebble) {
    const t = `translate(${p.x.toFixed(1)} ${p.y.toFixed(1)}) scale(${(p.r * p.s).toFixed(2)})`
    p.el.setAttribute('transform', t)
    p.sh.setAttribute('transform', `translate(${(p.x + p.r * 0.07).toFixed(1)} ${(p.y + p.r * 0.11).toFixed(1)}) scale(${(p.r * p.s * 1.06).toFixed(2)})`)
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
    this.shadows.replaceChildren()
    this.all = []
    this.cols = Math.ceil(this.s.w / CELL) + 1
    this.rows = Math.ceil(this.s.h / CELL) + 1
    this.grid = Array.from({ length: this.cols * this.rows }, () => [])
    this.fails = 0
    this.minNow = this.set.min
    this.gapNow = this.set.gap
    this.maxScale = 1
    this.calm = false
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

  private calm = false
  settled() { return this.calm }

  tick(boost: number) {
    this.calm = false
    const set = this.set
    const limit = this.wanted()
    const until = performance.now() + 4 * boost
    // Grow the growing ones.
    const speed = 1.6 * boost
    let growing = 0
    for (const p of this.all) {
      if (!p.grow) continue
      const max = p.max * this.maxScale
      let r = Math.min(max, p.r + speed)
      const edge = Math.min(p.x, p.y, this.s.w - p.x, this.s.h - p.y)
      r = Math.min(r, edge)
      let room = Math.min(max, edge)
      this.around(p.x, p.y, r + set.max * this.maxScale + this.gapNow, (q) => {
        if (q === p) return false
        const d = Math.hypot(q.x - p.x, q.y - p.y) - q.r - this.gapNow
        if (d < r) r = Math.max(p.r, d)
        if (d < room) room = Math.max(p.r, d)
        return false
      })
      p.room = room
      if (r <= p.r + 0.01 || r >= max) p.grow = false
      p.r = r
      this.place(p)
      if (p.grow) growing++
    }
    this.steps++
    // Drop new ones while the ground still has more than its share (counting what growing pebbles will likely add);
    // at the share, everything stops growing.
    const room = discRoom(this.all.map((p) => ({ r: Pebbles.eq(p), max: p.max * this.maxScale * Math.sqrt(p.k), grow: p.grow })), this.s.w * this.s.h, limit)
    if (room === 'full') { for (const p of this.all) p.grow = false; this.calm = true; return }
    if (room === 'wait') return
    let made = 0
    while (made < 14 * boost && growing < 260 && performance.now() < until) {
      const min = this.minNow
      const x = min + this.rand() * (this.s.w - 2 * min), y = min + this.rand() * (this.s.h - 2 * min)
      const hit = this.around(x, y, set.max * this.maxScale + min + this.gapNow, (q) => Math.hypot(q.x - x, q.y - y) < q.r + min + this.gapNow)
      if (hit) {
        if (++this.fails <= 4000) continue
        this.tighten()
        break
      }
      this.fails = Math.max(0, this.fails - 20)
      const max = min + (set.max - min) * Math.pow(this.rand(), set.skew)
      const shape = Math.floor(this.rand() * SHAPES)
      const k0 = (this.stones[shape] as { k: number }).k
      const sc = Math.min(SPILL, 1 / Math.sqrt(k0))
      const k = k0 * sc * sc
      // The room it can grow into now (the nearest stone or edge), for booking its area before it has grown.
      let room = Math.min(max, x, y, this.s.w - x, this.s.h - y)
      this.around(x, y, set.max * this.maxScale + max + this.gapNow, (q) => { room = Math.min(room, Math.hypot(q.x - x, q.y - y) - q.r - this.gapNow); return false })
      room = Math.max(min, room)
      const colour = pickBehind(figureShares(this.s.paint), this.have, Pebbles.booked(room, k))
      const p = this.stone(x, y, max, room, shape, sc, k, colour)
      this.all.push(p)
      ;(this.grid[this.cellOf(x, y)] as Pebble[]).push(p)
      this.have[colour] = (this.have[colour] ?? 0) + Pebbles.booked(room, k)
      made++
      growing++
    }
    // No stone growing and no room found for even the smallest: the picture is done until something changes.
    if (growing === 0 && this.fails > 4000 && this.tight()) this.calm = true
    this.rebalance()
  }

  private tight() { return this.minNow <= FILL_MIN && this.gapNow <= GAP_MIN && this.maxScale >= MAX_SCALE }
  /**
   * No more room for stones of this size, and the ground still has more than its share: the joints narrow and the
   * stones settle closer (each may grow a little past its planned size, into the space around it), and smaller stones
   * may fill the gaps, down to grains, as in a real pebble floor.
   */
  private tighten() {
    if (this.tight()) return
    // First the stones already there settle closer (no new elements); only then do smaller ones come in.
    if (this.gapNow > GAP_MIN || this.maxScale < MAX_SCALE) {
      this.gapNow = Math.max(GAP_MIN, this.gapNow * 0.75)
      this.maxScale = Math.min(MAX_SCALE, this.maxScale * 1.15)
      for (const p of this.all) p.grow = true
    } else this.minNow = Math.max(FILL_MIN, this.minNow * 0.75)
    this.fails = 0
  }

  /** A new stone: the body (its colour) with the light over it, and its shadow underneath all stones. */
  private stone(x: number, y: number, max: number, room: number, shape: number, s: number, k: number, colour: number): Pebble {
    const el = document.createElementNS(NS, 'g')
    const body = document.createElementNS(NS, 'use')
    body.setAttribute('href', `#${this.ids}-s${shape}`)
    body.setAttribute('class', `f${colour}`)
    const light = document.createElementNS(NS, 'use')
    light.setAttribute('href', `#${this.ids}-s${shape}`)
    light.setAttribute('fill', `url(#${this.ids}-li)`)
    el.append(body, light)
    const sh = document.createElementNS(NS, 'use')
    sh.setAttribute('href', `#${this.ids}-s${shape}`)
    sh.setAttribute('fill', `url(#${this.ids}-sh)`)
    this.g.append(el)
    this.shadows.append(sh)
    const p: Pebble = { x, y, r: 1, max, room, grow: true, colour, shape, s, k, el, body, sh }
    this.place(p)
    return p
  }

  /** The circle of a stone with the same area, for the area maths. */
  private static eq(p: Pebble): number { return p.r * Math.sqrt(p.k) }

  /** The area booked for a stone still growing: most of the room it has now (its neighbours grow too). */
  private static booked(room: number, k: number) { return Math.PI * k * (ROOM_FILL * room) ** 2 }

  /** Book the real areas (and, for stones still growing, most of the room they have now), so the next picks follow
   * what pebbles really become. */
  private rebalance() {
    const have = new Array<number>(this.s.paint.n).fill(0)
    for (const p of this.all) have[p.colour] = (have[p.colour] ?? 0) + (p.grow ? Math.max(Math.PI * p.k * p.r * p.r, Pebbles.booked(p.room, p.k)) : Math.PI * p.k * p.r * p.r)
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
      if (this.s.reduced) { p.el.remove(); p.sh.remove() }
      else for (const e of [p.el, p.sh]) { const a = e.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 350, fill: 'forwards' }); a.onfinish = () => e.remove() }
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
    const lift = discsToLift(this.all.map(Pebbles.eq), this.s.w * this.s.h, this.wanted())
    if (lift.length) {
      const gone = new Set(lift.map((i) => this.all[i]))
      for (const p of gone) {
        if (!p) continue
        const cell = this.grid[this.cellOf(p.x, p.y)] as Pebble[]
        cell.splice(cell.indexOf(p), 1)
        p.el.remove()
        p.sh.remove()
      }
      this.all = this.all.filter((p) => !gone.has(p))
    }
    // Too little cover (the ground's share shrank): growth resumes, and new stones come in where they fit.
    this.fails = 0
    this.calm = false
    const { colour, have } = shareOut(this.all.map((p) => Math.PI * p.k * p.r * p.r), figureShares(paint), paint.n)
    this.all.forEach((p, i) => { p.colour = colour[i] ?? 0; p.body.setAttribute('class', `f${p.colour}`) })
    this.have = have
  }

  achieved(): number[] {
    const paint = this.s.paint
    return discCoverage(this.all.map((p) => ({ r: Pebbles.eq(p), colour: p.colour })), this.s.w * this.s.h, paint.n, paint.ground)
  }

  dispose() { this.root.remove(); this.all = []; this.grid = [] }
}
