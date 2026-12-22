// Filled ribbons with a width at every point, for brush strokes and veins that taper smoothly (an SVG stroke has
// one width along its whole length). Both edges are smoothed with quadratic curves through midpoints, and each end
// gets a small rounded cap scaled to its own width, so a pointed end stays pointed. Pure: no DOM.

const f = (v: number) => (Math.round(v * 10) / 10).toString()

/** One edge, smoothed: through midpoints, with each point as the control. `p` is a flat [x0, y0, x1, y1, …]. */
function edge(p: readonly number[]): string {
  const n = p.length / 2
  let d = ''
  for (let k = 1; k < n - 1; k++) {
    const x = p[2 * k] as number, y = p[2 * k + 1] as number
    const mx = (x + (p[2 * k + 2] as number)) / 2, my = (y + (p[2 * k + 3] as number)) / 2
    d += `Q${f(x)} ${f(y)} ${f(mx)} ${f(my)}`
  }
  return d + `L${f(p[2 * n - 2] as number)} ${f(p[2 * n - 1] as number)}`
}

/**
 * The path of a ribbon along points `from` to `to` (exclusive) of xs/ys, `ws[i]` wide at each. `caps` says which
 * ends are rounded (1 the start, 2 the end, 3 both); an end without a cap is cut straight across, for joining
 * another ribbon there. Returns '' for fewer than two points.
 */
export function ribbonPath(xs: ArrayLike<number>, ys: ArrayLike<number>, ws: ArrayLike<number>, from = 0, to = xs.length, caps = 3): string {
  const n = to - from
  if (n < 2) return ''
  const L: number[] = [], R: number[] = []
  for (let i = from; i < to; i++) {
    const a = Math.max(from, i - 1), b = Math.min(to - 1, i + 1)
    let nx = -((ys[b] as number) - (ys[a] as number)), ny = (xs[b] as number) - (xs[a] as number)
    const m = Math.hypot(nx, ny) || 1
    nx /= m; ny /= m
    const h = (ws[i] as number) / 2
    L.push((xs[i] as number) + nx * h, (ys[i] as number) + ny * h)
    R.push((xs[i] as number) - nx * h, (ys[i] as number) - ny * h)
  }
  // Rounded caps: a curve that bulges past each end by its half-width.
  const cap = (i: number, j: number, toX: number, toY: number) => {
    const tx = (xs[i] as number) - (xs[j] as number), ty = (ys[i] as number) - (ys[j] as number), m = Math.hypot(tx, ty) || 1
    const h = ((ws[i] as number) / 2) * 1.3
    return `Q${f((xs[i] as number) + (tx / m) * h)} ${f((ys[i] as number) + (ty / m) * h)} ${f(toX)} ${f(toY)}`
  }
  const Rrev: number[] = []
  for (let k = R.length - 2; k >= 0; k -= 2) Rrev.push(R[k] as number, R[k + 1] as number)
  const end = caps & 2 ? cap(to - 1, to - 2, Rrev[0] as number, Rrev[1] as number) : `L${f(Rrev[0] as number)} ${f(Rrev[1] as number)}`
  const start = caps & 1 ? cap(from, from + 1, L[0] as number, L[1] as number) : ''
  return `M${f(L[0] as number)} ${f(L[1] as number)}` + edge(L) + end + edge(Rrev) + start + 'Z'
}

const smooth = (x: number) => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t) }

/**
 * A brush stroke's width along its length, as a share of the full width: the brush lands a little narrow and
 * spreads within about one width, holds with a slight wobble as the pressure changes, and lifts off over about
 * three widths to a point. `t` runs 0 to 1 along a stroke `len` long and `width` wide; `phase` varies the wobble.
 */
export function brushProfile(t: number, len: number, width: number, phase: number): number {
  const land = Math.min(0.2, (1.1 * width) / Math.max(1, len))
  const lift = Math.min(0.42, (3.2 * width) / Math.max(1, len))
  let p = 1
  if (t < land) p = 0.5 + 0.5 * smooth(t / land)
  else if (t > 1 - lift) p = 0.1 + 0.9 * Math.pow(smooth((1 - t) / lift), 0.75)
  const s = t * len
  return p * (1 + 0.055 * Math.sin(s / 23 + phase) + 0.035 * Math.sin(s / 9.3 + phase * 2.7))
}
