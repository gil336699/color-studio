// Birds in the Sky: a flock (nature/flock.ts) drawn over the sky picture, each bird coloured by the same physics as
// the hills: its feathers lit by the sun and the sky, then the air between it and you. Far birds look paler for the
// same reason far ridges do. Plain canvas 2D, at the screen's own pixel density, so every bird stays crisp.
import { SPACES } from '../engine'
import { Flock, NEIGHBOURS, type FlockKind, type V3 } from '../nature/flock'
import { VFOV, birdLight, display, screenOf, toXyz16, type Air } from '../nature/sky-model'

const TV = Math.tan((VFOV / 2) * Math.PI / 180)
const fromXyzSrgb = SPACES.srgb.fromXyz as unknown as number[][]
const encode = (v: number) => (v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055)
/** Distances (m) the bird colours are worked out at; a bird takes the nearest. */
const BINS = [60, 110, 180, 280, 420, 600, 850, 1200]
/** Feather reflectance: starlings are near black; a gull's white underside is in its own shade from below. */
const FEATHER: Record<Exclude<FlockKind, 'none'>, number> = { murmuration: 0.05, passing: 0.5 }
/** Birds drawn per simulated starling: itself and two companions at their own fixed offsets, so 600 look as dense as a real cloud. */
const DRAWN = 3
/** A fixed random offset (metres) for companion c of bird i: scattered in 3D, never in a line with the bird. */
function companion(i: number, c: number): V3 {
  if (!c) return [0, 0, 0]
  const h = (k: number) => { const x = Math.sin((i * 3 + c) * 12.9898 + k * 78.233) * 43758.5453; return x - Math.floor(x) }
  const th = h(1) * Math.PI * 2, z = h(2) * 2 - 1, r = 1.4 + h(3) * 2.2, q = Math.sqrt(1 - z * z)
  return [r * q * Math.cos(th), r * z * 0.6, r * q * Math.sin(th)]
}

export interface Light { sun: V3; air: Air; sunG: readonly number[]; skyE: readonly number[]; ms: readonly number[] | null; exposure: number; sunAz: number; sunEl: number }
export interface BirdHit { kind: Exclude<FlockKind, 'none'>; n: number; drawn: number; order: number; svg: string; dist: number }

export class Birds {
  readonly flock = new Flock(7)
  private canvas: HTMLCanvasElement
  private g: CanvasRenderingContext2D | null
  private light: Light | null = null
  private lightKey = ''
  private colours: string[] = []
  private colourFor = ''
  private last = 0
  private threat: { x: number; y: number; until: number } | null = null
  /** Each bird's bank angle (radians), from how hard it is turning: banked wings face us and look darker. */
  private bank = new Float32Array(0)
  private prevVel = new Float32Array(0)
  /** Screen positions from the last frame (CSS px), for holds and scares. */
  private screen = new Float32Array(0)
  private shown = false
  /** The device-pixel box drawn last frame: only it is cleared, so an empty sky costs nothing. */
  private box: [number, number, number, number] | null = null
  /** Companion offsets, three numbers per drawn bird. */
  private comp = new Float32Array(0)

  /** `ray` turns a screen point into a direction, through the same camera as the sky. */
  constructor(host: HTMLElement, private ray: (x: number, y: number) => V3) {
    this.canvas = document.createElement('canvas')
    this.canvas.className = 'sky-birds'
    this.canvas.setAttribute('aria-hidden', 'true')
    host.append(this.canvas)
    this.g = this.canvas.getContext('2d')
    this.resize()
  }

  resize() {
    const dpr = Math.min(2, devicePixelRatio || 1)
    this.canvas.width = Math.round(innerWidth * dpr)
    this.canvas.height = Math.round(innerHeight * dpr)
    this.box = null
    this.shown = false
  }

  /** The light changed: pick the flock this sun calls for, and work its colours out again. */
  setLight(l: Light, key: string) {
    this.light = l
    if (key === this.lightKey) return
    this.lightKey = key
    this.colourFor = ''
    this.flock.set(Flock.kindFor(l.sunEl), l.sunAz, (Math.atan((TV * innerWidth) / innerHeight) * 180) / Math.PI)
  }

  /** Which flock is out: starlings at dusk, gulls by day, or none. */
  get kind() { return this.flock.kind }

  /** The pointer as a predator, for a moment: birds near it on screen dart away. */
  scare(x: number, y: number, ms = 700) { this.threat = { x, y, until: performance.now() + ms } }

  /** One frame: move the birds (unless the user asked for less motion) and draw them. */
  frame(now: number, reduced: boolean) {
    const g = this.g
    if (!g) return
    if (reduced || !this.light) { this.last = now; if (this.shown) this.clear(); return }
    // About 30 steps a second while the flock is calm (smooth for birds this small, and half the work); every frame
    // while the hawk is after them.
    const chased = !!this.threat && now < this.threat.until
    if (!chased && this.last && now - this.last < 1000 / 30 - 4) return
    const dt = this.last ? Math.min(0.05, (now - this.last) / 1000) : 1 / 60
    this.last = now
    const f = this.flock
    const pxPerRad = (innerHeight / 2) / TV
    let threat: { dir: V3; reach: number } | null = null
    if (this.threat && now < this.threat.until) threat = { dir: this.ray(this.threat.x, this.threat.y), reach: 90 / pxPerRad }
    const before = f.n
    f.step(dt, threat)
    if (f.n !== before || this.bank.length !== f.n) {
      this.bank = new Float32Array(f.n); this.prevVel = Float32Array.from(f.vel); this.screen = new Float32Array(f.n * 2)
      this.comp = new Float32Array(f.n * DRAWN * 3)
      for (let i = 0; i < f.n; i++) for (let c = 0; c < DRAWN; c++) this.comp.set(companion(i, c), (i * DRAWN + c) * 3)
    }
    this.updateBank(dt)
    this.draw(g, pxPerRad, now / 1000)
  }

  private updateBank(dt: number) {
    const f = this.flock, v = f.vel, pv = this.prevVel
    for (let i = 0; i < f.n; i++) {
      const vx = v[i * 3]!, vy = v[i * 3 + 1]!, vz = v[i * 3 + 2]!
      const s = Math.hypot(vx, vy, vz) || 1
      // Sideways direction (heading × up) and the sideways part of the acceleration: a coordinated turn banks by atan(a/g).
      const sx = -vz / s, sz = vx / s
      const ax = (vx - pv[i * 3]!) / Math.max(dt, 1e-3), az = (vz - pv[i * 3 + 2]!) / Math.max(dt, 1e-3)
      const target = Math.atan(Math.max(-3, Math.min(3, (ax * sx + az * sz) / 9.81)))
      this.bank[i] = this.bank[i]! + (target - this.bank[i]!) * Math.min(1, dt * 8)
    }
    pv.set(v)
  }

  private clear() {
    this.g?.clearRect(0, 0, this.canvas.width, this.canvas.height)
    this.shown = false
    this.box = null
  }

  /** A colour per distance bin, for the flock's direction now (the light barely changes across one flock). */
  private colourTable(dir: V3) {
    const l = this.light!, kind = this.flock.kind
    if (kind === 'none') return
    const key = `${this.lightKey}|${Math.round(Math.atan2(dir[0], dir[2]) * 30)}|${Math.round(dir[1] * 30)}`
    if (key === this.colourFor) return
    this.colourFor = key
    this.colours = BINS.map((d) => {
      const L = birdLight(dir, l.sun, l.air, d / 1000, FEATHER[kind], l.sunG, l.skyE, l.ms)
      const rgb = display(toXyz16(L), l.exposure, fromXyzSrgb).map((c) => Math.round(255 * Math.min(1, Math.max(0, encode(c)))))
      return `rgb(${rgb[0]},${rgb[1]},${rgb[2]})`
    })
  }

  private draw(g: CanvasRenderingContext2D, pxPerRad: number, t: number) {
    const f = this.flock, W = innerWidth, H = innerHeight, aspect = W / H
    const dpr = this.canvas.width / W
    g.setTransform(1, 0, 0, 1, 0, 0)
    // Everything outside last frame's box is already clear: clear only that box.
    if (this.box) { const [x0, y0, x1, y1] = this.box; g.clearRect(x0, y0, x1 - x0, y1 - y0); this.box = null }
    this.shown = f.n > 0
    if (!f.n) return
    let bx0 = Infinity, by0 = Infinity, bx1 = -Infinity, by1 = -Infinity
    g.setTransform(dpr, 0, 0, dpr, 0, 0)
    // The flock's centre direction sets the colour table.
    let cx = 0, cy = 0, cz = 0
    for (let i = 0; i < f.n; i++) { cx += f.pos[i * 3]!; cy += f.pos[i * 3 + 1]!; cz += f.pos[i * 3 + 2]! }
    const cl = Math.hypot(cx, cy, cz) || 1
    this.colourTable([cx / cl, cy / cl, cz / cl])
    const starling = f.kind === 'murmuration'
    const comps = starling ? DRAWN : 1
    g.lineCap = 'round'; g.lineJoin = 'round'
    for (let i = 0; i < f.n; i++) {
      const vx = f.vel[i * 3]!, vy = f.vel[i * 3 + 1]!, vz = f.vel[i * 3 + 2]!
      const vs = Math.hypot(vx, vy, vz) || 1
      const b = this.bank[i]!
      for (let c = 0; c < comps; c++) {
        const o = (i * DRAWN + c) * 3
        const x = f.pos[i * 3]! + this.comp[o]!, y = f.pos[i * 3 + 1]! + this.comp[o + 1]!, z = f.pos[i * 3 + 2]! + this.comp[o + 2]!
        const r = Math.hypot(x, y, z)
        const d: V3 = [x / r, y / r, z / r]
        const p = screenOf(d, aspect)
        if (!p) continue
        const sx = ((p[0] + 1) / 2) * W, sy = ((1 - p[1]) / 2) * H
        if (c === 0) { this.screen[i * 2] = sx; this.screen[i * 2 + 1] = sy }
        if (sx < -20 || sx > W + 20 || sy < -20 || sy > H + 20) continue
        const span = (f.span / r) * pxPerRad
        const pad = span * 0.7 + 3
        if (sx - pad < bx0) bx0 = sx - pad; if (sx + pad > bx1) bx1 = sx + pad
        if (sy - pad < by0) by0 = sy - pad; if (sy + pad > by1) by1 = sy + pad
        let bin = 0
        while (bin < BINS.length - 1 && r > (BINS[bin]! + BINS[bin + 1]!) / 2) bin++
        g.fillStyle = g.strokeStyle = this.colours[bin] ?? '#000'
        // How much of the wing faces us: the wings' plane, tilted by the bank, against our line of sight.
        const hx = vx / vs, hz = vz / vs
        const nx = -hz * Math.sin(b), ny = Math.cos(b), nz = hx * Math.sin(b)
        const face = Math.abs(nx * d[0] + ny * d[1] + nz * d[2])
        if (span < 2.4) {
          // Smaller than a few pixels: a rounded speck, wider than tall (the wings seen nearly edge-on, fuller as
          // they turn to face us), drawn as two crossed bars so its middle is darker and its rim soft, not a square
          // grain. Its ink adds up to about the bird's real share of the pixel.
          const w = Math.max(1.5, span), h = Math.max(1.15, span * (0.45 + 0.45 * face))
          g.globalAlpha = Math.min(0.95, (starling ? 0.28 : 0.4) + (starling ? 0.75 : 0.5) * face + span * 0.25) * 0.75
          g.fillRect(sx - w / 2, sy - h * 0.3, w, h * 0.6)
          g.fillRect(sx - w * 0.3, sy - h / 2, w * 0.6, h)
        } else {
          // Near enough to see wings: a filled silhouette (a spindle body, each wing bent at the wrist and swept to a
          // pointed tip), built in the bird's own frame (along the wing, up, forward) and seen through the camera, so
          // wings pointing at you foreshorten and a bird seen from below shows its whole underside. It flaps at the
          // wrist and the tip, and banks with its turn.
          const beat = Math.sin(2 * Math.PI * (f.flapHz * t + f.phase[i]!))
          const hy = vy / vs, hh = Math.hypot(hx, hz) || 1
          const cb = Math.cos(b), sb = Math.sin(b)
          // Side (heading × up, banked), up (banked), forward: each one half-span long, onto the screen.
          const half = f.span / 2
          const sdx = (-hz / hh) * cb, sdy = sb, sdz = (hx / hh) * cb
          const udx = (hz / hh) * sb, udy = cb, udz = (-hx / hh) * sb
          const onto = (ax: number, ay: number, az: number): [number, number] => {
            const X = x + ax * half, Y = y + ay * half, Z = z + az * half, rr = Math.hypot(X, Y, Z)
            const q = screenOf([X / rr, Y / rr, Z / rr], aspect)
            return q ? [((q[0] + 1) / 2) * W - sx, ((1 - q[1]) / 2) * H - sy] : [0, 0]
          }
          const Su = onto(sdx, sdy, sdz), Sv = onto(udx, udy, udz), Sh = onto(hx, hy, hz)
          const P = (u: number, v: number, w: number): [number, number] => [sx + u * Su[0] + v * Sv[0] + w * Sh[0], sy + u * Su[1] + v * Sv[1] + w * Sh[1]]
          const wristV = 0.22 * beat + 0.04, tipV = 0.55 * beat - 0.06
          g.globalAlpha = 0.95
          g.beginPath()
          for (const sg of [-1, 1]) {
            // Gull proportions: a half-span of 1, the inner wing about 0.3 deep, the hand swept back to the tip.
            const pts = [P(sg * 0.08, 0, 0.12), P(sg * 0.26, wristV * 0.55, 0.14), P(sg * 0.48, wristV, 0.1), P(sg * 0.76, (wristV + tipV) / 2, -0.02),
              P(sg, tipV, -0.2), P(sg * 0.74, (wristV + tipV) / 2, -0.17), P(sg * 0.46, wristV, -0.16), P(sg * 0.22, wristV * 0.4, -0.2), P(sg * 0.07, 0, -0.18)]
            g.moveTo(pts[0]![0], pts[0]![1])
            for (let k = 1; k < pts.length - 1; k++) { const m = pts[k]!, n = pts[k + 1]!; g.quadraticCurveTo(m[0], m[1], (m[0] + n[0]) / 2, (m[1] + n[1]) / 2) }
            g.lineTo(pts[pts.length - 1]![0], pts[pts.length - 1]![1])
            g.closePath()
          }
          // The body: a spindle from the head to a short square tail, about 0.45 of the span long.
          const head = P(0, 0.02, 0.44), bl = P(-0.1, 0, 0.04), tail = P(0, 0, -0.46), br = P(0.1, 0, 0.04)
          const tl = P(-0.06, 0, -0.44), tr = P(0.06, 0, -0.44)
          g.moveTo(head[0], head[1]); g.quadraticCurveTo(bl[0], bl[1], tl[0], tl[1]); g.lineTo(tail[0], tail[1]); g.lineTo(tr[0], tr[1]); g.quadraticCurveTo(br[0], br[1], head[0], head[1])
          g.fill()
          // A hairline round the shape, so a wing turned edge-on still shows as a line.
          g.lineWidth = Math.max(0.5, span * 0.012)
          g.stroke()
        }
      }
    }
    g.globalAlpha = 1
    if (bx1 > bx0) {
      const cw = this.canvas.width, ch = this.canvas.height
      this.box = [Math.max(0, Math.floor(bx0 * dpr)), Math.max(0, Math.floor(by0 * dpr)), Math.min(cw, Math.ceil(bx1 * dpr)), Math.min(ch, Math.ceil(by1 * dpr))]
    }
  }

  /** The bird (or the flock) under a screen point, with a little picture of one bird and the seven it follows. */
  hit(x: number, y: number): BirdHit | null {
    const f = this.flock
    if (f.kind === 'none' || !f.n || !this.shown || this.screen.length < f.n * 2) return null
    let best = -1, bd = Infinity
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity
    for (let i = 0; i < f.n; i++) {
      const sx = this.screen[i * 2]!, sy = this.screen[i * 2 + 1]!
      minX = Math.min(minX, sx); maxX = Math.max(maxX, sx); minY = Math.min(minY, sy); maxY = Math.max(maxY, sy)
      const d = Math.hypot(sx - x, sy - y)
      if (d < bd) { bd = d; best = i }
    }
    const inside = x > minX - 14 && x < maxX + 14 && y > minY - 14 && y < maxY + 14
    if (best < 0 || (bd > 22 && !(f.kind === 'murmuration' && inside))) return null
    const dist = Math.round(Math.hypot(f.pos[best * 3]!, f.pos[best * 3 + 1]!, f.pos[best * 3 + 2]!))
    return { kind: f.kind, n: f.n, drawn: f.kind === 'murmuration' ? f.n * DRAWN : f.n, order: f.order(), svg: this.neighbourSvg(best), dist }
  }

  /** One bird and the seven nearest it follows, seen from above, with their headings. */
  private neighbourSvg(i: number): string {
    const f = this.flock, W = 252, H = 120
    const ids = [i, ...Array.from(f.nbr.subarray(i * NEIGHBOURS, (i + 1) * NEIGHBOURS)).filter((j) => j >= 0)]
    const xs = ids.map((j) => f.pos[j * 3]!), zs = ids.map((j) => f.pos[j * 3 + 2]!)
    const mx = xs[0]!, mz = zs[0]!
    const R = Math.max(4, ...ids.map((_, k) => Math.hypot(xs[k]! - mx, zs[k]! - mz))) * 1.15
    const sc = (H / 2 - 12) / R
    const P = (k: number): [number, number] => [W / 2 + (xs[k]! - mx) * sc, H / 2 - (zs[k]! - mz) * sc]
    const arrow = (k: number, colour: string, wd: number) => {
      const j = ids[k]!, [x, y] = P(k)
      const vx = f.vel[j * 3]!, vz = f.vel[j * 3 + 2]!, s = Math.hypot(vx, vz) || 1
      const ex = x + (vx / s) * 13, ey = y - (vz / s) * 13
      return `<line x1="${x.toFixed(1)}" y1="${y.toFixed(1)}" x2="${ex.toFixed(1)}" y2="${ey.toFixed(1)}" stroke="${colour}" stroke-width="${wd}" stroke-linecap="round"/><circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${k ? 2.6 : 3.6}" fill="${colour}"/>`
    }
    const links = ids.slice(1).map((_, k) => { const [x0, y0] = P(0), [x1, y1] = P(k + 1); return `<line x1="${x0.toFixed(1)}" y1="${y0.toFixed(1)}" x2="${x1.toFixed(1)}" y2="${y1.toFixed(1)}" stroke="var(--label-3)" stroke-width="0.8" stroke-dasharray="2 2"/>` }).join('')
    const birds = ids.map((_, k) => (k ? arrow(k, 'var(--label-2)', 1.2) : '')).join('') + arrow(0, 'currentColor', 1.8)
    return `<svg viewBox="0 0 ${W} ${H}" style="color:var(--label)">${links}${birds}<text x="6" y="${H - 4}" font-size="9" fill="var(--label-3)">from above · one bird and the ${ids.length - 1} it follows</text></svg>`
  }

  destroy() { this.canvas.remove() }
}
