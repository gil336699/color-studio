// Vector outlines from fields sampled on a grid: marching squares, with each crossing placed where the field is
// zero (linear interpolation along the grid edge), corners where walls meet restored to sharp points, and
// straight runs simplified. The loops are in grid units (x = column, y = row) and are drawn as smooth paths.
import type { Pt } from './svg'

/** Closed loops around where f > 0. f is nx × ny, row by row. Outside the grid counts as negative. */
export function trace(nx: number, ny: number, f: ArrayLike<number>, box?: { i0: number; j0: number; i1: number; j1: number }): Pt[][] {
  const i0 = Math.max(-1, (box?.i0 ?? 0) - 1), j0 = Math.max(-1, (box?.j0 ?? 0) - 1)
  const i1 = Math.min(nx - 1, box?.i1 ?? nx - 1), j1 = Math.min(ny - 1, box?.j1 ?? ny - 1)
  const at = (i: number, j: number) => (i < 0 || j < 0 || i >= nx || j >= ny ? -1e-9 : (f[j * nx + i] as number))
  const W = nx + 2
  const H = (i: number, j: number) => 2 * ((j + 1) * W + (i + 1)) // edge (i,j)–(i+1,j)
  const V = (i: number, j: number) => 2 * ((j + 1) * W + (i + 1)) + 1 // edge (i,j)–(i,j+1)
  const point = new Map<number, Pt>()
  const nbr = new Map<number, number[]>()
  const cross = (id: number, i: number, j: number, horiz: boolean) => {
    if (point.has(id)) return
    const a = at(i, j), b = horiz ? at(i + 1, j) : at(i, j + 1)
    const t = a === b ? 0.5 : Math.min(1, Math.max(0, a / (a - b)))
    point.set(id, horiz ? [i + t, j] : [i, j + t])
  }
  const link = (a: number, b: number) => { (nbr.get(a) ?? nbr.set(a, []).get(a) as number[]).push(b); (nbr.get(b) ?? nbr.set(b, []).get(b) as number[]).push(a) }
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const v0 = at(i, j), v1 = at(i + 1, j), v2 = at(i + 1, j + 1), v3 = at(i, j + 1)
    const k = (v0 > 0 ? 1 : 0) | (v1 > 0 ? 2 : 0) | (v2 > 0 ? 4 : 0) | (v3 > 0 ? 8 : 0)
    if (k === 0 || k === 15) continue
    const e = [H(i, j), V(i + 1, j), H(i, j + 1), V(i, j)] as const
    const mk = (a: 0 | 1 | 2 | 3, b: 0 | 1 | 2 | 3) => {
      for (const q of [a, b]) cross(e[q], q === 1 ? i + 1 : i, q === 2 ? j + 1 : j, q === 0 || q === 2)
      link(e[a], e[b])
    }
    const centre = (v0 + v1 + v2 + v3) / 4 > 0
    switch (k) {
      case 1: case 14: mk(3, 0); break
      case 2: case 13: mk(0, 1); break
      case 3: case 12: mk(3, 1); break
      case 4: case 11: mk(1, 2); break
      case 6: case 9: mk(0, 2); break
      case 7: case 8: mk(3, 2); break
      case 5: if (centre) { mk(0, 1); mk(2, 3) } else { mk(3, 0); mk(1, 2) } break
      case 10: if (centre) { mk(3, 0); mk(1, 2) } else { mk(0, 1); mk(2, 3) } break
    }
  }
  const loops: Pt[][] = []
  const seen = new Set<number>()
  for (const start of nbr.keys()) {
    if (seen.has(start)) continue
    const loop: Pt[] = []
    let prev = -1, cur = start
    while (!seen.has(cur)) {
      seen.add(cur)
      loop.push(point.get(cur) as Pt)
      const ns = nbr.get(cur) as number[]
      const next = ns[0] !== prev ? ns[0] : ns[1]
      if (next === undefined) break
      prev = cur; cur = next
    }
    if (loop.length >= 3) loops.push(loop)
  }
  return loops
}

const sub = (a: Pt, b: Pt): Pt => [a[0] - b[0], a[1] - b[1]]
function turn(a: Pt, b: Pt, c: Pt) {
  const u = sub(b, a), v = sub(c, b)
  const lu = Math.hypot(u[0], u[1]), lv = Math.hypot(v[0], v[1])
  if (lu < 1e-9 || lv < 1e-9) return 0
  return Math.acos(Math.max(-1, Math.min(1, (u[0] * v[0] + u[1] * v[1]) / (lu * lv))))
}
function meet(a: Pt, b: Pt, c: Pt, d: Pt): Pt | null {
  const r = sub(b, a), q = sub(d, c), den = r[0] * q[1] - r[1] * q[0]
  if (Math.abs(den) < 1e-9) return null
  const t = ((c[0] - a[0]) * q[1] - (c[1] - a[1]) * q[0]) / den
  return [a[0] + r[0] * t, a[1] + r[1] * t]
}

/** Restore corners that the grid cut off: a short run of bends becomes the meeting point of the lines on either
 *  side, if that point is close by. Returns the loop and which points are corners. */
export function sharpen(loop: Pt[], reach = 1.6): { pts: Pt[]; corner: boolean[] } {
  const n = loop.length
  const P = (i: number) => loop[((i % n) + n) % n] as Pt
  const bend = loop.map((_, i) => turn(P(i - 1), P(i), P(i + 1)) > 0.35)
  const pts: Pt[] = [], corner: boolean[] = []
  let i = 0
  // start just after a non-bend so runs don't wrap
  const s0 = bend.findIndex((b) => !b)
  if (s0 < 0) return { pts: loop.slice(), corner: loop.map(() => false) }
  while (i < n) {
    const k = (s0 + i) % n
    if (!bend[k]) { pts.push(P(k)); corner.push(false); i++; continue }
    let len = 1
    while (len < 4 && bend[(k + len) % n]) len++
    const a = P(k - 2), b = P(k - 1), c = P(k + len), d = P(k + len + 1)
    const m = meet(a, b, d, c)
    const mid: Pt = [(P(k)[0] + P(k + len - 1)[0]) / 2, (P(k)[1] + P(k + len - 1)[1]) / 2]
    if (m && Math.hypot(m[0] - mid[0], m[1] - mid[1]) < reach) { pts.push(m); corner.push(true) }
    else for (let q = 0; q < len; q++) { pts.push(P(k + q)); corner.push(turn(P(k + q - 1), P(k + q), P(k + q + 1)) > 0.8) }
    i += len
  }
  return { pts, corner }
}

/** Drop points that sit on a straight run (within tol), keeping corners. */
export function simplify(pts: Pt[], corner: boolean[], tol = 0.06): { pts: Pt[]; corner: boolean[] } {
  const n = pts.length
  if (n < 8) return { pts, corner }
  const keep = new Uint8Array(n)
  const anchors = corner.map((c, i) => (c ? i : -1)).filter((i) => i >= 0)
  if (anchors.length < 2) { anchors.length = 0; anchors.push(0, Math.floor(n / 2)) }
  for (const a of anchors) keep[a] = 1
  const dp = (a: number, b: number) => { // indices along the loop, a < b (b may exceed n)
    if (b - a < 2) return
    const A = pts[a % n] as Pt, B = pts[b % n] as Pt
    const dx = B[0] - A[0], dy = B[1] - A[1], L = Math.hypot(dx, dy) || 1e-9
    let best = -1, bd = tol
    for (let k = a + 1; k < b; k++) { const p = pts[k % n] as Pt; const d = Math.abs((p[0] - A[0]) * dy - (p[1] - A[1]) * dx) / L; if (d > bd) { bd = d; best = k } }
    if (best >= 0) { keep[best % n] = 1; dp(a, best); dp(best, b) }
  }
  for (let q = 0; q < anchors.length; q++) { const a = anchors[q] as number, b = q + 1 < anchors.length ? (anchors[q + 1] as number) : (anchors[0] as number) + n; dp(a, b) }
  // keep every other point on curved runs so smooth curves have enough control
  const out: Pt[] = [], oc: boolean[] = []
  for (let k = 0; k < n; k++) if (keep[k]) { out.push(pts[k] as Pt); oc.push(corner[k] === true) }
  return { pts: out, corner: oc }
}
