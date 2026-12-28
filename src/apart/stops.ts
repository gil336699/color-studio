// Where every pixel stands at each stop of Take it apart. A stop only moves pixels: it never adds, drops or recolours one.
import type { Pixels } from './pixels'

export type StopId = 'picture' | 'sort' | 'tidy' | 'measure' | 'relate'
export const STOPS: readonly { readonly id: StopId; readonly name: string; readonly tip: string }[] = [
  { id: 'picture', name: 'Picture', tip: 'Your picture as dots, each one a real pixel of it' },
  { id: 'sort', name: 'Sort', tip: 'Each column puts its light pixels on top and its dark ones below' },
  { id: 'tidy', name: 'Tidy', tip: 'One band for each colour, as wide as its share of the picture' },
  { id: 'measure', name: 'Measure', tip: 'One column for each colour, as tall as its share of the picture' },
  { id: 'relate', name: 'Relate', tip: 'Every pixel near its own colour: light at the top, hue around, vivid colours outside. A bigger ball means more pixels.' },
]
export type V3 = readonly [number, number, number]
export interface Stop {
  /** x, y, z of every pixel. */
  readonly pos: Float32Array
  /** The size of one dot, in the same units. */
  readonly dot: number
  /** 0 flat, 1 turns with the hand. */
  readonly solid: number
  /** 0 square, 1 round. */
  readonly round: number
  /** Where each colour's label belongs: under its band, on its column, at its place in colour space. */
  readonly at: readonly V3[]
  /** How wide each colour's place is, for its label. */
  readonly wide: readonly number[]
  /** The room the stop needs, centred on 0. */
  readonly box: { readonly w: number; readonly h: number }
}

/** The picture's frame, about as large whatever its shape. */
export function frameOf(p: Pick<Pixels, 'w' | 'h'>): { cell: number; W: number; H: number } {
  const cell = Math.min(3.2 / p.w, 2.2 / p.h)
  return { cell, W: p.w * cell, H: p.h * cell }
}
const put = (pos: Float32Array, i: number, x: number, y: number, z = 0) => { pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z }
/** A dot is a little larger than its cell, so a full area shows no lines between dots. */
const FULL = 1.06

function picture(p: Pixels): Stop {
  const { cell, W, H } = frameOf(p), pos = new Float32Array(p.n * 3)
  p.at.forEach((g, i) => put(pos, i, ((g % p.w) + 0.5) * cell - W / 2, H / 2 - (Math.floor(g / p.w) + 0.5) * cell))
  return { pos, dot: cell * FULL, solid: 0, round: 0, at: [], wide: [], box: { w: W, h: H } }
}

/** Pixel sorting: every column keeps its own pixels and puts them light to dark. Clear places stay clear. */
function sort(p: Pixels): Stop {
  const { cell, W, H } = frameOf(p), pos = new Float32Array(p.n * 3), cols: number[][] = Array.from({ length: p.w }, () => [])
  p.at.forEach((g, i) => cols[g % p.w]?.push(i))
  cols.forEach((col, x) => {
    const rows = col.map((i) => Math.floor((p.at[i] ?? 0) / p.w))
    ;[...col].sort((a, b) => (p.value[b] ?? 0) - (p.value[a] ?? 0) || a - b).forEach((i, r) => put(pos, i, (x + 0.5) * cell - W / 2, H / 2 - ((rows[r] ?? r) + 0.5) * cell))
  })
  return { pos, dot: cell * FULL, solid: 0, round: 0, at: [], wide: [], box: { w: W, h: H } }
}

/** Fill a box with one colour's pixels, light at the top. Along a row they run by hue, so the grain is calm. */
function fill(p: Pixels, m: Uint32Array, pos: Float32Array, x0: number, top: number, w: number, h: number, cols: number) {
  const rows = Math.ceil(m.length / cols)
  for (let r = 0; r < rows; r++) [...m.subarray(r * cols, (r + 1) * cols)].sort((a, b) => (p.hue[a] ?? 0) - (p.hue[b] ?? 0)).forEach((i, c) => put(pos, i, x0 + ((c + 0.5) * w) / cols, top - ((r + 0.5) * h) / rows))
}

/** The same frame, tidied: one band for each colour, as wide as its share. */
function tidy(p: Pixels): Stop {
  const { W, H } = frameOf(p), pos = new Float32Array(p.n * 3), step = Math.sqrt((W * H) / p.n), at: V3[] = [], wide: number[] = []
  let x = -W / 2, big = step
  p.members.forEach((m) => {
    const w = (m.length / p.n) * W, cols = Math.max(1, Math.round(w / step))
    fill(p, m, pos, x, H / 2, w, H, cols)
    big = Math.max(big, w / cols, H / Math.ceil(m.length / cols))
    at.push([x + w / 2, -H / 2, 0]); wide.push(w); x += w
  })
  return { pos, dot: Math.min(big, step * 1.5) * FULL, solid: 0, round: 0, at, wide, box: { w: W, h: H } }
}

/** Columns of one width. Every dot has one size, so height is share. `tall` suits a window higher than it is wide. */
function measure(p: Pixels, tall: boolean): Stop {
  const k = p.members.length, W = tall ? 2.2 : 3.2, H = tall ? 2.5 : 1.95, gap = Math.min(0.1, W / k / 5), bw = (W - gap * (k - 1)) / k
  const most = Math.max(1, ...p.members.map((m) => m.length)), s = Math.min(Math.sqrt((H * bw) / most), bw / 4), cols = Math.max(1, Math.round(bw / s)), cell = bw / cols
  const pos = new Float32Array(p.n * 3), at: V3[] = [], high = Math.ceil(most / cols) * cell
  p.members.forEach((m, g) => { const x = -W / 2 + g * (bw + gap), h = Math.ceil(m.length / cols) * cell; fill(p, m, pos, x, h - high / 2, bw, h, cols); at.push([x + bw / 2, h - high / 2, 0]) })
  return { pos, dot: cell * FULL, solid: 0, round: 0, at, wide: at.map(() => bw + gap), box: { w: W, h: high } }
}

/** Colourfulness is drawn this many times wider than lightness is tall: a quiet picture would be a thin stick. Help says so. */
export const WIDE = 2
export const TALL_OF_SPACE = 2.4
/** A colour's place: light up, hue around, vivid outside. */
export const placeOf = (l: number, a: number, b: number): V3 => [a * WIDE * TALL_OF_SPACE, (l - 0.5) * TALL_OF_SPACE, -b * WIDE * TALL_OF_SPACE]
/** The ring of hues, at this OKLCH chroma. */
export const RING = 0.18
const TURN = Math.PI * (3 - Math.sqrt(5))

/** Colour space. Pixels of one colour share one place, so they pack into a small ball there: more pixels, a bigger ball. */
function relate(p: Pixels): Stop {
  const pos = new Float32Array(p.n * 3), cells = new Map<string, number[]>(), cell = 0.02, unit = 0.0052 * Math.cbrt(107_000 / p.n)
  for (let i = 0; i < p.n; i++) {
    const key = [0, 1, 2].map((c) => Math.round((p.lab[i * 3 + c] ?? 0) / cell)).join(), at = cells.get(key)
    if (at) at.push(i); else cells.set(key, [i])
  }
  cells.forEach((list) => {
    const mean = [0, 1, 2].map((c) => list.reduce((s, i) => s + (p.lab[i * 3 + c] ?? 0), 0) / list.length), [x, y, z] = placeOf(mean[0] ?? 0, mean[1] ?? 0, mean[2] ?? 0), R = unit * Math.cbrt(list.length)
    list.sort((a, b) => (p.value[b] ?? 0) - (p.value[a] ?? 0)).forEach((i, j) => {
      const up = 1 - (2 * (j + 0.5)) / list.length, q = Math.sqrt(1 - up * up), f = j * TURN, r = R * Math.cbrt(((j * 0.7549) % 1) * 0.9 + 0.1)
      put(pos, i, x + r * q * Math.cos(f), y + r * up, z + r * q * Math.sin(f))
    })
  })
  // Room for the most vivid pixel there is, whichever way it is turned.
  let out = RING
  for (let i = 0; i < p.n; i++) out = Math.max(out, Math.hypot(p.lab[i * 3 + 1] ?? 0, p.lab[i * 3 + 2] ?? 0))
  return { pos, dot: 0.0085 * Math.cbrt(107_000 / p.n), solid: 1, round: 1, at: p.colours.map((c) => placeOf(...c.lab)), wide: p.colours.map(() => 0), box: { w: 2 * out * WIDE * TALL_OF_SPACE + 0.4, h: 2.6 } }
}

export function stopOf(id: StopId, p: Pixels, tall = false): Stop {
  switch (id) {
    case 'picture': return picture(p)
    case 'sort': return sort(p)
    case 'tidy': return tidy(p)
    case 'measure': return measure(p, tall)
    case 'relate': return relate(p)
  }
}
