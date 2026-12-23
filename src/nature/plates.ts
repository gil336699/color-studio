// Plates: a Voronoi diagram laid on the coat, for the patterns that come in pieces. A turtle's shell is scutes, each
// with its own rings; a giraffe's patches are plates parted by a pale net; a crab's blobs and a beetle's wing cases are
// pieces with their own markings. Seeds come from Voronoi Studio's own blue-noise sampling (vendor/voronoi-studio,
// shared rather than copied), then a few rounds of Lloyd relaxation even them out.
//
// The coat wraps round at its edges (a torus), so the plates do too: every distance is to the nearest copy of a seed.
// For each cell of the coat the field holds four numbers: the distance to the nearest plate edge (in cells), which
// plate it is in (a number from 0 to 1, the same for the whole plate), and the direction of that nearest edge (a unit
// vector), so stripes can run parallel to the plate's rim, ring inside ring, as on a turtle's scutes.
import { createRng } from '../../vendor/voronoi-studio/src/voronoi/random'
import { poissonDisk } from '../../vendor/voronoi-studio/src/voronoi/seeding'
import { sheetRegion } from '../../vendor/voronoi-studio/src/voronoi/region'

export interface PlateOptions {
  /** About how many plates across the coat. */
  readonly count: number
  /** Rounds of Lloyd relaxation: 0 = as sampled, 3 or more = even, almost hexagonal. */
  readonly relax: number
  /** How much plate sizes differ (0 = all alike; 1 = some about twice as wide as others), as power-diagram weights. */
  readonly spread: number
  readonly seed: number
}

export interface Plates {
  /** Seed positions in cells (x, y pairs) and their weights (squared cells). */
  readonly seeds: Float64Array
  readonly weights: Float64Array
  /** w × h × 4: edge distance (cells), plate id (0–1), edge direction x, y. Row by row from y = 0. */
  readonly field: Float32Array
}

/** The nearest copy of (dx, dy) on a w × h torus. */
const wrap = (d: number, size: number) => d - size * Math.round(d / size)

export function plates(w: number, h: number, o: PlateOptions): Plates {
  const rng = createRng(o.seed)
  const n = Math.max(2, Math.round(o.count))
  // Blue-noise seeds at the spacing that gives about n plates; trimmed or topped up to exactly n.
  const spacing = Math.sqrt((w * h) / n) * 0.8
  const pts = Array.from(poissonDisk(sheetRegion(w, h, 'rect'), spacing, 20, { mode: 'none', strength: 1, angle: 0, invert: false }, rng).points)
  while (pts.length / 2 > n) pts.splice(Math.floor(rng() * (pts.length / 2)) * 2, 2)
  while (pts.length / 2 < n) pts.push(rng() * w, rng() * h)
  const seeds = Float64Array.from(pts)
  // Power-diagram weights: a plate with a bigger weight reaches farther.
  const a = (w * h) / n
  const weights = Float64Array.from({ length: n }, () => (rng() - 0.5) * o.spread * a * 0.6)
  // Seeds sorted into buckets about one spacing wide, so each cell looks only at the plates near it. A weight moves a
  // wall by at most about 0.7 spacing, so the nearest two plates are always within R buckets. On a coat too small for
  // that many buckets (a beetle's three wing plates), every cell looks at every plate.
  const R = 3
  const bx = Math.max(1, Math.floor(w / spacing)), by = Math.max(1, Math.floor(h / spacing))
  const bucketed = bx >= 2 * R + 1 && by >= 2 * R + 1
  let start = new Int32Array(0), list = new Int32Array(0)
  const bucket = () => {
    if (!bucketed) return
    const cnt = new Int32Array(bx * by + 1)
    const at = (i: number) => (Math.min(by - 1, Math.floor((seeds[i * 2 + 1]! / h) * by)) * bx + Math.min(bx - 1, Math.floor((seeds[i * 2]! / w) * bx)))
    for (let i = 0; i < n; i++) cnt[at(i) + 1]!++
    for (let k = 0; k < bx * by; k++) cnt[k + 1]! += cnt[k]!
    start = cnt.slice()
    list = new Int32Array(n)
    const fill = cnt.slice()
    for (let i = 0; i < n; i++) list[fill[at(i)]!++] = i
  }
  const near = (x: number, y: number) => {
    let b1 = -1, b2 = -1, d1 = Infinity, d2 = Infinity
    const test = (i: number) => {
      const dx = wrap(seeds[i * 2]! - x, w), dy = wrap(seeds[i * 2 + 1]! - y, h)
      const d = dx * dx + dy * dy - weights[i]!
      if (d < d1) { d2 = d1; b2 = b1; d1 = d; b1 = i } else if (d < d2) { d2 = d; b2 = i }
    }
    if (!bucketed) { for (let i = 0; i < n; i++) test(i); return [b1, b2, d1, d2] as const }
    const cx = Math.min(bx - 1, Math.floor((x / w) * bx)), cy = Math.min(by - 1, Math.floor((y / h) * by))
    for (let oy = -R; oy <= R; oy++) {
      const row = ((cy + oy) % by + by) % by * bx
      for (let ox = -R; ox <= R; ox++) {
        const k = row + ((cx + ox) % bx + bx) % bx
        for (let q = start[k]!; q < start[k + 1]!; q++) test(list[q]!)
      }
    }
    return [b1, b2, d1, d2] as const
  }
  // Lloyd: move each seed to the middle of its plate (measured from the seed, so a plate across the wrap stays whole).
  for (let r = 0; r < o.relax; r++) {
    bucket()
    const sx = new Float64Array(n), sy = new Float64Array(n), cnt = new Float64Array(n)
    for (let y = 0; y < h; y += 2) for (let x = 0; x < w; x += 2) {
      const i = near(x + 0.5, y + 0.5)[0]
      sx[i] += wrap(x + 0.5 - seeds[i * 2]!, w); sy[i] += wrap(y + 0.5 - seeds[i * 2 + 1]!, h); cnt[i]++
    }
    for (let i = 0; i < n; i++) if (cnt[i]) {
      seeds[i * 2] = ((seeds[i * 2]! + sx[i]! / cnt[i]!) % w + w) % w
      seeds[i * 2 + 1] = ((seeds[i * 2 + 1]! + sy[i]! / cnt[i]!) % h + h) % h
    }
  }
  // A stable number per plate, so its look doesn't change when the seeds are relaxed.
  const ids = Float64Array.from({ length: n }, () => rng())
  bucket()
  const field = new Float32Array(w * h * 4)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const px = x + 0.5, py = y + 0.5
    const [i, j] = near(px, py)
    // The two seeds as seen from this cell (nearest copies), and the cell's distance to the wall between them.
    const ax = px + wrap(seeds[i * 2]! - px, w), ay = py + wrap(seeds[i * 2 + 1]! - py, h)
    const bx = px + wrap(seeds[j * 2]! - px, w), by = py + wrap(seeds[j * 2 + 1]! - py, h)
    const ex = bx - ax, ey = by - ay, len = Math.hypot(ex, ey) || 1
    const da = (px - ax) ** 2 + (py - ay) ** 2 - weights[i]!, db = (px - bx) ** 2 + (py - by) ** 2 - weights[j]!
    const k = (y * w + x) * 4
    field[k] = Math.max(0, (db - da) / (2 * len))
    field[k + 1] = ids[i]!
    // Along the wall: at right angles to the line between the seeds.
    field[k + 2] = -ey / len
    field[k + 3] = ex / len
  }
  return { seeds, weights, field }
}
