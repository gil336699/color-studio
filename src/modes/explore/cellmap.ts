// A flat map of colour cells, as vector outlines. Give it a way to find the colour at any point of a square
// (colourAt(u, v), u and v 0..1, v down) and the seeds; it samples a grid, works out each seed's field (how much
// nearer it is than its nearest rival) and traces each cell's outline where that field is zero, and the gamut's
// edge where the colour leaves 0..1. Walls land between grid points by interpolation, corners are restored and
// curves come out as smooth paths, so the map stays sharp at any zoom.
import type { Rgb } from '../../engine'
import { metricOf, placeSeeds, type Metric, type Seed } from './cells'
import { sharpen, simplify, trace } from './contour'
import type { Pt } from './svg'

export interface Loop { pts: Pt[]; corner: boolean[] }
export interface CellMap {
  n: number
  gamut: Loop[]
  cells: Loop[][] // per seed
  share: number[] // per seed, share of the in-gamut area
  edge: boolean[] // per seed, touches the gamut's edge
  value: Loop[][] // iso-value outlines (classic view), per level
  levels: number[]
}
const inside = (c: Rgb) => Math.min(c[0], c[1], c[2], 1 - c[0], 1 - c[1], 1 - c[2])
const lstar = (c: Rgb) => {
  const lin = c.map((v) => { const a = Math.abs(v), e = a <= 0.04045 ? a / 12.92 : ((a + 0.055) / 1.055) ** 2.4; return v < 0 ? -e : e })
  const Y = 0.2126 * (lin[0] as number) + 0.7152 * (lin[1] as number) + 0.0722 * (lin[2] as number)
  return Y > 0.008856 ? 116 * Math.cbrt(Y) - 16 : 903.3 * Y
}
function finish(loops: Pt[][], n: number): Loop[] {
  const sc = 1 / (n - 1)
  return loops.map((l) => { const a = sharpen(l); const b = simplify(a.pts, a.corner); return { pts: b.pts.map(([x, y]) => [x * sc, y * sc] as Pt), corner: b.corner } })
}

export function buildCellMap(colourAt: (u: number, v: number) => Rgb | null, seeds: Seed[], metric: Metric, stretch: number, n: number, opts: { cells: boolean; values: boolean; w?: number[] }): CellMap {
  const N = n * n
  const g = new Float32Array(N), rgb = new Float32Array(N * 3), ok = new Uint8Array(N)
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const k = j * n + i, c = colourAt(i / (n - 1), j / (n - 1))
    if (!c) { g[k] = -1; continue }
    ok[k] = 1; g[k] = inside(c); rgb[k * 3] = c[0]; rgb[k * 3 + 1] = c[1]; rgb[k * 3 + 2] = c[2]
  }
  const gamut = finish(trace(n, n, g), n)
  const S = seeds.length
  const cells: Loop[][] = seeds.map(() => [])
  const share = new Array<number>(S).fill(0), edge = new Array<boolean>(S).fill(false)
  if (opts.cells && S > 0) {
    const placed = placeSeeds(seeds, metric, stretch)
    const at = placed.at, w = opts.w ?? placed.w // solved weights (composition ratio) replace the pulls when given
    const X = new Float32Array(N * 3), p1 = new Float32Array(N), p2 = new Float32Array(N), i1 = new Int16Array(N).fill(-1)
    const near = (k: number) => g[k] as number > -0.08 // only work near the gamut
    for (let k = 0; k < N; k++) {
      if (!ok[k] || !near(k)) continue
      const m = metricOf(metric, [rgb[k * 3] as number, rgb[k * 3 + 1] as number, rgb[k * 3 + 2] as number])
      X[k * 3] = m[0] * stretch; X[k * 3 + 1] = m[1]; X[k * 3 + 2] = m[2]
      let a = Infinity, b = Infinity, ia = 0
      for (let s = 0; s < S; s++) { const q = at[s] as [number, number, number]; const d = (m[0] * stretch - q[0]) ** 2 + (m[1] - q[1]) ** 2 + (m[2] - q[2]) ** 2 - (w[s] as number); if (d < a) { b = a; a = d; ia = s } else if (d < b) b = d }
      p1[k] = a; p2[k] = b; i1[k] = ia
      if ((g[k] as number) > 0) share[ia] = (share[ia] as number) + 1
    }
    let total = share.reduce((x, y) => x + y, 0) || 1
    for (let s = 0; s < S; s++) share[s] = (share[s] as number) / total
    total = 0
    const f = new Float32Array(N)
    for (let s = 0; s < S; s++) {
      let i0 = n, j0 = n, iM = -1, jM = -1
      for (let k = 0; k < N; k++) if (i1[k] === s) { const i = k % n, j = (k / n) | 0; if (i < i0) i0 = i; if (i > iM) iM = i; if (j < j0) j0 = j; if (j > jM) jM = j }
      if (iM < 0) continue
      const box = { i0: Math.max(0, i0 - 2), j0: Math.max(0, j0 - 2), i1: Math.min(n - 1, iM + 2), j1: Math.min(n - 1, jM + 2) }
      const q = at[s] as [number, number, number], ws = w[s] as number
      for (let j = box.j0; j <= box.j1; j++) for (let i = box.i0; i <= box.i1; i++) {
        const k = j * n + i
        if ((i1[k] as number) < 0) { f[k] = -1; continue }
        if (i1[k] === s) { f[k] = (p2[k] as number) - (p1[k] as number); if ((g[k] as number) > 0 && ((i > 0 && (g[k - 1] as number) <= 0) || (i < n - 1 && (g[k + 1] as number) <= 0) || (j > 0 && (g[k - n] as number) <= 0) || (j < n - 1 && (g[k + n] as number) <= 0))) edge[s] = true }
        else { const ps = (X[k * 3] as number - q[0]) ** 2 + (X[k * 3 + 1] as number - q[1]) ** 2 + (X[k * 3 + 2] as number - q[2]) ** 2 - ws; f[k] = (p1[k] as number) - ps }
      }
      cells[s] = finish(trace(n, n, f, box), n)
      for (let j = box.j0; j <= box.j1; j++) for (let i = box.i0; i <= box.i1; i++) f[j * n + i] = 0
    }
  }
  const levels: number[] = [], value: Loop[][] = []
  if (opts.values) {
    const L = new Float32Array(N)
    for (let k = 0; k < N; k++) L[k] = ok[k] ? lstar([rgb[k * 3] as number, rgb[k * 3 + 1] as number, rgb[k * 3 + 2] as number]) : -999
    for (let lv = 10; lv <= 90; lv += 10) {
      const f = new Float32Array(N)
      for (let k = 0; k < N; k++) f[k] = (L[k] as number) - lv
      levels.push(lv); value.push(finish(trace(n, n, f), n))
    }
  }
  return { n: S, gamut, cells, share, edge, value, levels }
}
