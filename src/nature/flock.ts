// A flock, from three local rules (Reynolds' boids, 1987): keep a little space, match your neighbours' heading, stay
// near them. Real starlings each follow a fixed number of nearest neighbours, about seven, however far apart they are
// (Ballerini et al. 2008, "topological" interaction), and that is what this does. No bird leads; the swirling shape of
// a murmuration comes only from these rules, a pull toward the roost and a predator to flee (the pointer).
// Units: metres and seconds, the camera at the origin, y up, z toward azimuth 0. Plain TypeScript, no DOM.

export type V3 = [number, number, number]
export type FlockKind = 'murmuration' | 'passing' | 'none'

/** Nearest neighbours each bird follows (Ballerini et al. 2008 measured six to seven). */
export const NEIGHBOURS = 7

interface Params { n: number; speed: number; sep: number; span: number; flapHz: number }
const KINDS: Record<Exclude<FlockKind, 'none'>, Params> = {
  // Starlings: 0.38 m wingspan, about 12 m/s in a murmuration.
  murmuration: { n: 600, speed: 12, sep: 5, span: 0.38, flapHz: 11 },
  // Gulls: about 1.2 m wingspan, slow wingbeats.
  passing: { n: 7, speed: 11, sep: 7, span: 1.2, flapHz: 2.6 },
}

function mulberry(seed: number) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296 } }
const fromAzEl = (az: number, el: number, r: number): V3 => {
  const a = (az * Math.PI) / 180, e = (el * Math.PI) / 180
  return [r * Math.cos(e) * Math.sin(a), r * Math.sin(e), r * Math.cos(e) * Math.cos(a)]
}

export class Flock {
  kind: FlockKind = 'none'
  n = 0
  span = 0.38
  flapHz = 11
  /** Positions and velocities, three numbers per bird. */
  pos = new Float32Array(0)
  vel = new Float32Array(0)
  /** Each bird's nearest neighbours from the last step (-1 where there are fewer). */
  nbr = new Int16Array(0)
  /** A phase per bird for its wingbeat. */
  phase = new Float32Array(0)
  time = 0
  private rand: () => number
  private home: V3 = [0, 120, 800]
  private radius: V3 = [100, 45, 100]
  private p: Params = KINDS.murmuration
  /** Seconds until the next passing group, when none is in view. */
  private wait = 4
  private halfView = 45

  constructor(seed = 1) { this.rand = mulberry(seed) }

  /** Which flock the light calls for: starlings gather at dusk and dawn, gulls pass by day, none fly at night. */
  static kindFor(sunEl: number): FlockKind { return sunEl > 7 ? 'passing' : sunEl > -5 ? 'murmuration' : 'none' }

  /**
   * Set the flock for this sun; birds already flying keep flying when the kind does not change. `halfView` is how far
   * the picture reaches to each side, in degrees: about 43 on a wide screen, 15 on a phone held upright.
   */
  set(kind: FlockKind, sunAz: number, halfView = 45) {
    this.halfView = halfView
    if (kind === this.kind && this.n > 0) { if (kind === 'murmuration') this.roostNear(sunAz); return }
    this.kind = kind
    if (kind === 'none') { this.alloc(0); return }
    this.p = KINDS[kind]
    this.span = this.p.span
    this.flapHz = this.p.flapHz
    if (kind === 'murmuration') { this.roostNear(sunAz); this.spawnCloud() }
    else { this.alloc(0); this.wait = 2 + this.rand() * 4 }
  }

  /** The murmuration swirls to one side of the sun, in the bright sky but not in its glare, and inside the picture. */
  private roostNear(sunAz: number) {
    const side = Math.min(26, this.halfView * 0.72), edge = Math.max(3, Math.min(36, this.halfView - 8))
    const az = Math.max(-edge, Math.min(edge, sunAz + (sunAz > 0 ? -side : side)))
    this.home = fromAzEl(az, 10, 560)
  }

  private alloc(n: number) {
    this.n = n
    this.pos = new Float32Array(n * 3)
    this.vel = new Float32Array(n * 3)
    this.nbr = new Int16Array(n * NEIGHBOURS).fill(-1)
    this.phase = new Float32Array(n)
  }

  /**
   * The murmuration appears already in flight: a bent, tapering cloud, thick near its head, with every bird heading
   * along it. Birds are thickest in the middle and thin out at the edge, so it never shows a straight side.
   */
  private spawnCloud() {
    const r = this.rand, n = this.p.n
    this.alloc(n)
    // Normally spread offsets have no edge, so the cloud has no corners.
    const normal = () => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r())
    const dir = r() < 0.5 ? 1 : -1, bend = (0.35 + r() * 0.35) * (r() < 0.5 ? 1 : -1), phase = r() * Math.PI
    const L = this.radius[0] * 0.8, H = this.radius[1] * 0.62
    // The cloud's middle line at t (0 tail, 1 head), relative to the roost.
    const line = (t: number): V3 => [dir * (t - 0.5) * 2 * L, H * bend * Math.sin(phase + t * 3.4), L * 0.45 * Math.sin(phase * 1.7 + t * 2.6)]
    for (let i = 0; i < n; i++) {
      // More birds toward the thick end; the tail trails off to a few.
      const t = Math.min(1, Math.max(0, 0.62 + normal() * 0.21))
      const thick = 0.12 + 0.88 * Math.sin(Math.PI * Math.min(1, t * 1.02) ** 1.5)
      const c = line(t), d = line(Math.min(1, t + 0.02)), e = line(Math.min(1, t + 0.02) - 0.04)
      this.pos.set([
        this.home[0] + c[0] + normal() * 9 * thick,
        this.home[1] + c[1] + normal() * H * 0.36 * thick,
        this.home[2] + c[2] + normal() * L * 0.3 * thick,
      ], i * 3)
      const vx = d[0] - e[0], vy = (d[1] - e[1]) * 0.5, vz = d[2] - e[2], v = Math.sqrt(vx * vx + vy * vy + vz * vz) || 1
      this.vel.set([(vx / v) * this.p.speed + (r() - 0.5) * 2, (vy / v) * this.p.speed + (r() - 0.5), (vz / v) * this.p.speed + (r() - 0.5) * 2], i * 3)
      this.phase[i] = r()
    }
  }

  /** A group of gulls enters from one side and crosses the view. */
  private spawnPassing() {
    const r = this.rand, n = this.p.n
    this.alloc(n)
    const fromLeft = r() < 0.5, dist = 70 + r() * 80, el = 9 + r() * 12
    const start = fromAzEl(fromLeft ? -52 : 52, el, dist)
    const dirX = fromLeft ? 1 : -1
    for (let i = 0; i < n; i++) {
      // A loose echelon: each bird behind and to one side of the one before.
      this.pos.set([start[0] - dirX * i * 6 + (r() - 0.5) * 4, start[1] + (r() - 0.5) * 6 - i * 0.8, start[2] + (i % 2 ? 5 : -5) * Math.ceil(i / 2)], i * 3)
      this.vel.set([dirX * this.p.speed, (r() - 0.5) * 0.6, (r() - 0.5) * 2], i * 3)
      this.phase[i] = r()
    }
  }

  /**
   * One step of dt seconds. `threat` is the predator: a direction from the camera (unit) that birds near it on screen
   * flee from, with how close counts, in radians.
   */
  step(dt: number, threat: { dir: V3; reach: number } | null = null) {
    dt = Math.min(dt, 0.05)
    this.time += dt
    if (this.kind === 'passing' && this.n === 0) {
      this.wait -= dt
      if (this.wait <= 0) this.spawnPassing()
      return
    }
    const n = this.n
    if (!n) return
    const { pos, vel, nbr } = this, P = this.p
    const K = NEIGHBOURS
    if (this.acc.length < n * 3) this.acc = new Float32Array(n * 3)
    const acc = this.acc
    const nd2 = this.neighbours()
    for (let i = 0; i < n; i++) {
      const xi = pos[i * 3]!, yi = pos[i * 3 + 1]!, zi = pos[i * 3 + 2]!
      let cx = 0, cy = 0, cz = 0, vx = 0, vy = 0, vz = 0, sx = 0, sy = 0, sz = 0, m = 0
      for (let k = 0; k < K; k++) {
        const j = nbr[i * K + k]!
        if (j < 0) continue
        m++
        const jx = pos[j * 3]!, jy = pos[j * 3 + 1]!, jz = pos[j * 3 + 2]!
        cx += jx; cy += jy; cz += jz
        vx += vel[j * 3]!; vy += vel[j * 3 + 1]!; vz += vel[j * 3 + 2]!
        const d = Math.sqrt(nd2[i * K + k]!) || 1e-3
        if (d < P.sep) { const f = ((P.sep - d) / P.sep) * 28 / d; sx += (xi - jx) * f; sy += (yi - jy) * f; sz += (zi - jz) * f }
      }
      let ax = sx, ay = sy, az = sz
      if (m) {
        // Match heading (alignment) and stay near (cohesion).
        ax += (vx / m - vel[i * 3]!) * 1.6; ay += (vy / m - vel[i * 3 + 1]!) * 1.6; az += (vz / m - vel[i * 3 + 2]!) * 1.6
        ax += (cx / m - xi) * 0.3; ay += (cy / m - yi) * 0.3; az += (cz / m - zi) * 0.3
      }
      if (this.kind === 'murmuration') {
        // The roost: a soft pull back once a bird strays outside the flock's space, which drifts slowly.
        const t = this.time
        const hx = this.home[0] + Math.sin(t * 0.07) * 60, hy = this.home[1] + Math.sin(t * 0.11 + 1) * 18, hz = this.home[2] + Math.cos(t * 0.05) * 60
        const ex = (xi - hx) / this.radius[0], ey = (yi - hy) / this.radius[1], ez = (zi - hz) / this.radius[2]
        const e = Math.sqrt(ex * ex + ey * ey + ez * ez)
        if (e > 1) { const f = (e - 1) * 9 / e; ax -= ex * this.radius[0] * f * 0.02; ay -= ey * this.radius[1] * f * 0.06; az -= ez * this.radius[2] * f * 0.02 }
      }
      if (threat) {
        // Flee the predator: birds near its line of sight dart away from it, across the view.
        const r = Math.sqrt(xi * xi + yi * yi + zi * zi) || 1
        const bx = xi / r, by = yi / r, bz = zi / r
        const dot = bx * threat.dir[0] + by * threat.dir[1] + bz * threat.dir[2]
        const ang = Math.acos(Math.min(1, dot))
        if (ang < threat.reach) {
          let ox = bx - threat.dir[0] * dot, oy = by - threat.dir[1] * dot, oz = bz - threat.dir[2] * dot
          const ol = Math.sqrt(ox * ox + oy * oy + oz * oz) || 1e-6
          ox /= ol; oy /= ol; oz /= ol
          const f = 70 * (1 - ang / threat.reach)
          ax += ox * f; ay += oy * f; az += oz * f
        }
      }
      // A little wander keeps it alive.
      ax += (this.rand() - 0.5) * 1.2; ay += (this.rand() - 0.5) * 0.6; az += (this.rand() - 0.5) * 1.2
      acc[i * 3] = ax; acc[i * 3 + 1] = ay; acc[i * 3 + 2] = az
    }
    let out = 0
    for (let i = 0; i < n; i++) {
      let vx = vel[i * 3]! + acc[i * 3]! * dt, vy = vel[i * 3 + 1]! + acc[i * 3 + 1]! * dt, vz = vel[i * 3 + 2]! + acc[i * 3 + 2]! * dt
      // Birds keep their cruising speed: never stall, never race.
      const s = Math.sqrt(vx * vx + vy * vy + vz * vz) || 1e-6
      const target = Math.min(P.speed * 1.5, Math.max(P.speed * 0.7, s + (P.speed - s) * 0.5 * dt))
      vx *= target / s; vy *= target / s; vz *= target / s
      vel[i * 3] = vx; vel[i * 3 + 1] = vy; vel[i * 3 + 2] = vz
      pos[i * 3]! += vx * dt; pos[i * 3 + 1]! += vy * dt; pos[i * 3 + 2]! += vz * dt
      if (this.kind === 'passing') { const az = (Math.atan2(pos[i * 3]!, pos[i * 3 + 2]!) * 180) / Math.PI; if (Math.abs(az) > 56) out++ }
    }
    // The gulls have crossed: the sky is empty for a while.
    if (this.kind === 'passing' && out === n && this.time > 1) { this.alloc(0); this.wait = 14 + this.rand() * 26 }
  }

  // Reused buffers for the neighbour search, so a step allocates nothing.
  private acc = new Float32Array(0)
  private nd2 = new Float32Array(0)
  private cellStart = new Int32Array(0)
  private cellItem = new Int32Array(0)
  private cellOf = new Int32Array(0)
  private cellFill = new Int32Array(0)

  /**
   * Each bird's seven nearest neighbours, however far apart they are (topological, as starlings do), into `nbr`, with
   * their squared distances. Birds are sorted into a grid of cells; each bird searches rings of cells outward and stops
   * once no unvisited cell can hold anything nearer. Exact, and about n·K work instead of n².
   */
  private neighbours(): Float32Array {
    const n = this.n, K = NEIGHBOURS, pos = this.pos, nbr = this.nbr
    if (this.nd2.length < n * K) this.nd2 = new Float32Array(n * K)
    const nd2 = this.nd2
    let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity
    for (let i = 0; i < n; i++) {
      const x = pos[i * 3]!, y = pos[i * 3 + 1]!, z = pos[i * 3 + 2]!
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z
    }
    // Cells about 10 m across, grown if the birds are spread so wide that the grid would be huge.
    let C = 10, gx = 1, gy = 1, gz = 1
    for (;;) {
      gx = Math.floor((x1 - x0) / C) + 1; gy = Math.floor((y1 - y0) / C) + 1; gz = Math.floor((z1 - z0) / C) + 1
      if (gx * gy * gz <= 8 * n + 4096) break
      C *= 1.5
    }
    const cells = gx * gy * gz
    if (this.cellStart.length < cells + 1) this.cellStart = new Int32Array(cells + 1)
    if (this.cellItem.length < n) { this.cellItem = new Int32Array(n); this.cellOf = new Int32Array(n) }
    const start = this.cellStart, item = this.cellItem, of = this.cellOf
    start.fill(0, 0, cells + 1)
    for (let i = 0; i < n; i++) {
      const c = (Math.floor((pos[i * 3]! - x0) / C) * gy + Math.floor((pos[i * 3 + 1]! - y0) / C)) * gz + Math.floor((pos[i * 3 + 2]! - z0) / C)
      of[i] = c; start[c + 1]!++
    }
    for (let c = 0; c < cells; c++) start[c + 1]! += start[c]!
    if (this.cellFill.length < cells) this.cellFill = new Int32Array(cells)
    const fill = this.cellFill
    fill.set(start.subarray(0, cells))
    for (let i = 0; i < n; i++) item[fill[of[i]!]!++] = i
    const maxR = Math.max(gx, gy, gz)
    for (let i = 0; i < n; i++) {
      const xi = pos[i * 3]!, yi = pos[i * 3 + 1]!, zi = pos[i * 3 + 2]!
      const ci = Math.floor((xi - x0) / C), cj = Math.floor((yi - y0) / C), ck = Math.floor((zi - z0) / C)
      const o = i * K
      for (let k = 0; k < K; k++) { nd2[o + k] = Infinity; nbr[o + k] = -1 }
      for (let r = 0; r <= maxR; r++) {
        for (let a = ci - r; a <= ci + r; a++) {
          if (a < 0 || a >= gx) continue
          for (let b = cj - r; b <= cj + r; b++) {
            if (b < 0 || b >= gy) continue
            const edgeAB = a === ci - r || a === ci + r || b === cj - r || b === cj + r
            for (let c = ck - r; c <= ck + r; c += edgeAB ? 1 : 2 * r || 1) {
              if (c < 0 || c >= gz) continue
              const cell = (a * gy + b) * gz + c
              for (let q = start[cell]!, qe = start[cell + 1]!; q < qe; q++) {
                const j = item[q]!
                if (j === i) continue
                const dx = pos[j * 3]! - xi, dy = pos[j * 3 + 1]! - yi, dz = pos[j * 3 + 2]! - zi
                const d2 = dx * dx + dy * dy + dz * dz
                if (d2 >= nd2[o + K - 1]!) continue
                let k = K - 1
                while (k > 0 && nd2[o + k - 1]! > d2) { nd2[o + k] = nd2[o + k - 1]!; nbr[o + k] = nbr[o + k - 1]!; k-- }
                nd2[o + k] = d2; nbr[o + k] = j
              }
            }
          }
        }
        // Anything in ring r + 1 is at least r cells away: once the seventh is nearer than that, the search is done.
        if (nd2[o + K - 1]! <= (r * C) * (r * C)) break
      }
    }
    return nd2
  }

  /** How aligned the flock is: 1 when every bird flies the same way, near 0 when headings are random. */
  order(): number {
    let x = 0, y = 0, z = 0
    for (let i = 0; i < this.n; i++) {
      const vx = this.vel[i * 3]!, vy = this.vel[i * 3 + 1]!, vz = this.vel[i * 3 + 2]!
      const s = Math.sqrt(vx * vx + vy * vy + vz * vz) || 1
      x += vx / s; y += vy / s; z += vz / s
    }
    return this.n ? Math.sqrt(x * x + y * y + z * z) / this.n : 0
  }
}
