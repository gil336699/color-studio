// The sky, computed from the physics of sunlight in air (single scattering, after Nishita et al. 1993 and Bruneton
// 2017). Air molecules scatter short wavelengths far more than long ones (Rayleigh, ~1/λ⁴), haze scatters all of them
// and mostly forward (Mie), and ozone absorbs orange-red a little (the Chappuis band, which keeps twilight blue).
// Light is followed at 16 wavelengths and seen through the CIE 1931 observer, so every colour on screen and in the
// palette comes from the same equations. The CPU functions here and the GLSL in skyShader() are twins.
import { cmf, planck } from './spectral'

// Lengths in km.
export const R_EARTH = 6360
// The air runs to 100 km: above about 60 km there is almost none, but in deep twilight that thin, still-sunlit air
// (seen through the ozone layer, which takes out orange) is what keeps the sky overhead blue.
export const R_TOP = 6460
export const H_RAY = 8
export const H_MIE = 1.2
export const CAM_H = 0.3
/** Valley mist: a thin haze that hugs the ground (radiation fog), scale height in km. */
export const H_FOG = 0.12
/** 16 wavelengths, 395 to 695 nm. */
export const WL: readonly number[] = Array.from({ length: 16 }, (_, i) => 395 + i * 20)
/** Rayleigh scattering per km at sea level: 5.8e-3 at 680 nm, rising as λ⁻⁴ (33e-3 at 440 nm, Bruneton's values). */
export const BETA_R: readonly number[] = WL.map((l) => 5.8e-3 * (680 / l) ** 4)
/** Ozone absorption per km at peak density: a Chappuis-band bump near 600 nm (a Gaussian that matches Bruneton's value at 550 nm; it is higher at 680 nm and lower at 440 nm than his). */
export const BETA_O: readonly number[] = WL.map((l) => 2.9e-3 * Math.exp(-0.5 * ((l - 600) / 54) ** 2))
/** Sunlight above the air: a 5778 K black body (the Sun's surface temperature), in arbitrary units. */
export const SUN: readonly number[] = WL.map((l) => planck(l, 5778) / planck(560, 5778))
/** CIE weights per wavelength (x̄, ȳ, z̄ times the 20 nm step). */
export const W_XYZ: readonly (readonly [number, number, number])[] = WL.map((l) => { const c = cmf(l); return [c[0] * 20, c[1] * 20, c[2] * 20] as const })

export interface Air {
  /** Haze: Mie scattering per km at sea level (0.004 crystal clear, 0.021 typical, 0.06 hazy). */
  mie: number
  /** Mie forward peak (0.76 typical). */
  g: number
  /** Ozone amount, 1 = typical. */
  ozone: number
  /** Valley mist: extra Mie scattering per km at the ground, thinning with height (H_FOG). 0 = none. */
  mist: number
}
export const AIR: Air = { mie: 0.014, g: 0.76, ozone: 1, mist: 0.03 }
/** Haze density at height h (km), relative to the Mie coefficient: the haze layer plus the valley mist. */
const mieDensity = (h: number, air: Air) => Math.exp(-h / H_MIE) + (air.mist / Math.max(air.mie, 1e-6)) * Math.exp(-Math.max(h, 0) / H_FOG)

type V3 = [number, number, number]
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
/** Distance along a ray from p (dir d, unit) to a sphere of radius r centred at the Earth's centre; -1 if missed. */
function sphere(p: V3, d: V3, r: number): number {
  const b = dot(p, d), c = dot(p, p) - r * r, disc = b * b - c
  if (disc < 0) return -1
  const s = Math.sqrt(disc), t1 = -b - s, t2 = -b + s
  return t1 > 0 ? t1 : t2 > 0 ? t2 : -1
}
const ozoneDensity = (h: number) => Math.max(0, 1 - Math.abs(h - 25) / 15)

/** Optical depth (Rayleigh, Mie, ozone) from p toward the sun; null when the Earth is in the way. */
/** Steps bunch near the start (t ∝ u²), where the air is densest, so grazing rays at sunset stay accurate. */
function toSun(p: V3, s: V3, n = 8, air: Air = AIR): V3 | null {
  if (sphere(p, s, R_EARTH) > 0 && dot(p, s) < 0) return null
  const t = sphere(p, s, R_TOP)
  let r = 0, m = 0, o = 0
  for (let j = 0; j < n; j++) {
    const u = (j + 0.5) / n, tt = t * u * u, ds = (2 * t * u) / n
    const q: V3 = [p[0] + s[0] * tt, p[1] + s[1] * tt, p[2] + s[2] * tt]
    const h = Math.sqrt(dot(q, q)) - R_EARTH
    if (h < 0) return null
    r += Math.exp(-h / H_RAY) * ds; m += mieDensity(h, air) * ds; o += ozoneDensity(h) * ds
  }
  return [r, m, o]
}

const phaseR = (mu: number) => (3 / (16 * Math.PI)) * (1 + mu * mu)
const phaseM = (mu: number, g: number) => (3 / (8 * Math.PI)) * ((1 - g * g) * (1 + mu * mu)) / ((2 + g * g) * (1 + g * g - 2 * g * mu) ** 1.5)

export interface Light { radiance: number[]; transmit: number[] }
/**
 * Sky light arriving at the camera from direction d (unit, y up), with the sun in direction s, along at most tMax km
 * (hills stop the ray early). Returns the in-scattered radiance and the transmittance back along the ray, per wavelength.
 */
export function inscatter(d: V3, s: V3, air: Air = AIR, tMax = Infinity, n = 16, ms: readonly number[] | null = null): Light {
  const p0: V3 = [0, R_EARTH + CAM_H, 0]
  const tTop = sphere(p0, d, R_TOP)
  const tGround = sphere(p0, d, R_EARTH)
  let t = Math.min(tMax, tTop)
  if (tGround > 0) t = Math.min(t, tGround)
  const mu = dot(d, s)
  const pr = phaseR(mu), pm = phaseM(mu, air.g)
  const L = new Array<number>(WL.length).fill(0)
  let vr = 0, vm = 0, vo = 0
  // Steps bunch near the camera (t ∝ u²), where the air is densest; the far, thin air gets the long steps.
  for (let i = 0; i < n; i++) {
    const u = (i + 0.5) / n, tt = t * u * u, ds = (2 * t * u) / n
    const q: V3 = [p0[0] + d[0] * tt, p0[1] + d[1] * tt, p0[2] + d[2] * tt]
    const h = Math.sqrt(dot(q, q)) - R_EARTH
    const dr = Math.exp(-h / H_RAY) * ds, dm = mieDensity(h, air) * ds, dz = ozoneDensity(h) * ds
    vr += dr / 2; vm += dm / 2; vo += dz / 2
    const ls = toSun(q, s, 8, air)
    if (ls) {
      for (let k = 0; k < WL.length; k++) {
        const tau = BETA_R[k]! * (vr + ls[0]) + (air.mie / 0.9) * (vm + ls[1]) + BETA_O[k]! * air.ozone * (vo + ls[2])
        L[k]! += SUN[k]! * Math.exp(-tau) * (BETA_R[k]! * dr * pr + air.mie * dm * pm)
      }
    }
    if (ms) {
      // Light scattered more than once: sky light from every side, scattered again (isotropic approximation).
      for (let k = 0; k < WL.length; k++) {
        const tv = Math.exp(-(BETA_R[k]! * vr + (air.mie / 0.9) * vm + BETA_O[k]! * air.ozone * vo))
        L[k]! += ms[k]! * tv * (BETA_R[k]! * dr + air.mie * dm)
      }
    }
    vr += dr / 2; vm += dm / 2; vo += dz / 2
  }
  const transmit = WL.map((_, k) => Math.exp(-(BETA_R[k]! * vr + (air.mie / 0.9) * vm + BETA_O[k]! * air.ozone * vo)))
  return { radiance: L, transmit }
}

/** Sunlight reaching the ground per wavelength (0 below the horizon), and how many times more air it crossed than at noon. */
export function sunAtGround(s: V3, air: Air = AIR): { spectrum: number[]; airMass: number } {
  const p0: V3 = [0, R_EARTH + CAM_H, 0]
  const od = toSun(p0, s, 64, air)
  const zen = toSun(p0, [0, 1, 0], 64, air)!
  if (!od) return { spectrum: WL.map(() => 0), airMass: Infinity }
  return {
    spectrum: WL.map((_, k) => SUN[k]! * Math.exp(-(BETA_R[k]! * od[0] + (air.mie / 0.9) * od[1] + BETA_O[k]! * air.ozone * od[2]))),
    airMass: od[0] / zen[0],
  }
}

/** Sky light falling on flat ground (irradiance), from a coarse sum over the dome. */
export function skyIrradiance(s: V3, air: Air = AIR): number[] {
  const E = new Array<number>(WL.length).fill(0)
  const nEl = 6, nAz = 12
  for (let i = 0; i < nEl; i++) {
    const el = ((i + 0.5) / nEl) * (Math.PI / 2)
    for (let j = 0; j < nAz; j++) {
      const az = ((j + 0.5) / nAz) * Math.PI * 2
      const d: V3 = [Math.cos(el) * Math.sin(az), Math.sin(el), Math.cos(el) * Math.cos(az)]
      const L = inscatter(d, s, air, Infinity, 8).radiance
      const w = Math.sin(el) * Math.cos(el) * (Math.PI / 2 / nEl) * (2 * Math.PI / nAz)
      for (let k = 0; k < WL.length; k++) E[k]! += L[k]! * w
    }
  }
  return E
}

/** Source for the second bounce: sky light falling on a particle from every side, E/(2π) per unit scattering. */
export const msSource = (skyE: readonly number[]): number[] => skyE.map((e) => (e / (2 * Math.PI)) * 1.6)

/**
 * A pinhole camera looking toward azimuth 0, tilted up by PITCH so the horizon sits low on the screen. x and y are
 * screen positions from -1 to 1 (y up); the vertical field of view is VFOV degrees.
 */
export const VFOV = 60
export const HORIZON_Y = -0.28
const TV = Math.tan((VFOV / 2) * Math.PI / 180)
export const PITCH = Math.atan(-HORIZON_Y * TV)
export function rayOf(x: number, y: number, aspect: number): V3 {
  const cp = Math.cos(PITCH), sp = Math.sin(PITCH)
  const rx = x * TV * aspect, ry = y * TV
  const d: V3 = [rx, sp + ry * cp, cp - ry * sp]
  const l = Math.hypot(d[0], d[1], d[2])
  return [d[0] / l, d[1] / l, d[2] / l]
}
/** Screen position (-1..1) of a direction, or null if behind the camera. */
export function screenOf(d: V3, aspect: number): [number, number] | null {
  const cp = Math.cos(PITCH), sp = Math.sin(PITCH)
  const f = d[1] * sp + d[2] * cp
  if (f <= 0) return null
  const u = d[1] * cp - d[2] * sp
  return [d[0] / f / (TV * aspect), u / f / TV]
}
export const azElOf = (d: V3): [number, number] => [Math.atan2(d[0], d[2]) * 180 / Math.PI, Math.asin(Math.max(-1, Math.min(1, d[1]))) * 180 / Math.PI]

export const toXyz16 = (L: readonly number[]): V3 => {
  let x = 0, y = 0, z = 0
  for (let k = 0; k < WL.length; k++) { const w = W_XYZ[k]!; x += L[k]! * w[0]; y += L[k]! * w[1]; z += L[k]! * w[2] }
  return [x, y, z]
}

/** Direction for a screen point: x is azimuth from the view centre, y elevation; both in degrees. */
export const dirOf = (azDeg: number, elDeg: number): V3 => {
  const a = (azDeg * Math.PI) / 180, e = (elDeg * Math.PI) / 180
  return [Math.cos(e) * Math.sin(a), Math.sin(e), Math.cos(e) * Math.cos(a)]
}

// ---- Hills: silhouettes at set distances, coloured by the same light (aerial perspective emerges by itself).
// `valley`: the layer's base and the share of its height it keeps at the floor of the valley (see VALLEY_AZ).
export const HILLS = [
  { d: 60, base: 1.2, amp: 2.4, freq: 0.035, crown: 0, valley: [0.05, 0.2] },
  { d: 18, base: 0.2, amp: 1.8, freq: 0.06, crown: 0, valley: [-0.3, 0.25] },
  { d: 5, base: -1.0, amp: 1.6, freq: 0.1, crown: 0.1, valley: [-1.25, 0.45] },
  { d: 1.2, base: -4.5, amp: 2.2, freq: 0.16, crown: 0.42, valley: [-4.5, 1] },
] as const
/**
 * The land opens into a valley at azimuth VALLEY_AZ (where the words and Now put the sun), about VALLEY_W degrees
 * wide: the far ridges fall away there, so a setting sun meets a low ridge instead of hiding behind the mountains.
 */
export const VALLEY_AZ = 4, VALLEY_W = 9
const valleyAt = (az: number) => Math.exp(-(((az - VALLEY_AZ) / VALLEY_W) ** 2))
/**
 * How far away the land is at elevation el (degrees) on hill layer k, whose ridge at this azimuth is at ridgeEl and d km
 * away. The slope comes down toward you: model it as a plane falling with gradient g from the ridge, so looking lower
 * meets it nearer (x = d (g − tan r) / (g − tan el)). The air in front of the land thins toward the bottom of the
 * screen, as it does in a real valley, instead of one haze per layer that jumps at each ridge.
 */
export function slopeDist(d: number, ridgeEl: number, el: number): number {
  const tr = Math.tan((ridgeEl * Math.PI) / 180), te = Math.tan((Math.min(el, ridgeEl) * Math.PI) / 180)
  const g = Math.max(SLOPE_G, tr + 0.1)
  return Math.min(d, Math.max(d * SLOPE_MIN, (d * (g - tr)) / (g - te)))
}
/** The slope's gradient (rise over run) and the nearest it comes, as a share of the ridge's distance. */
export const SLOPE_G = 0.25, SLOPE_MIN = 0.12
/** Tree crowns along the near ridges: about 9 m wide, so their angular width shrinks with distance. */
export const CROWN_M = 9
/** Vegetation reflectance: dark, a little green bump near 550 nm, the "red edge" rising past 700 nm. */
export const LEAF_R: readonly number[] = WL.map((l) => 0.035 + 0.05 * Math.exp(-0.5 * ((l - 550) / 35) ** 2) + 0.3 / (1 + Math.exp(-(l - 712) / 9)))
const hash = (n: number) => { const s = Math.sin(n * 127.1) * 43758.5453; return s - Math.floor(s) }
const vnoise = (x: number) => { const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f); return hash(i) * (1 - u) + hash(i + 1) * u }
/** A row of rounded tree crowns (0 to 1 high), one per unit of x, each with its own size and place. */
export function crowns(x: number): number {
  const i = Math.floor(x), f = x - i
  let top = 0
  for (let j = -1; j <= 1; j++) {
    const n = i + j, c = j + 0.5 + (hash(n * 1.7) - 0.5) * 0.5, w = 0.45 + 0.35 * hash(n * 3.1), hgt = 0.55 + 0.45 * hash(n * 5.3)
    const u = (f - c) / w
    if (u > -1 && u < 1) top = Math.max(top, hgt * Math.sqrt(1 - u * u))
  }
  return top
}
const fract = (v: number) => v - Math.floor(v)
const hash22 = (x: number, y: number): [number, number] => [fract(Math.sin(x * 127.1 + y * 311.7) * 43758.5453), fract(Math.sin(x * 269.5 + y * 183.3) * 43758.5453)]
/**
 * Tree crowns over the near hillsides, in cells about one crown across: `a` is the azimuth (radians), `qy` counts
 * crowns up the slope and `kc` is the slope's scale (K, see the shader's terrain(), over the crown width). Each cell
 * holds one round crown of its own size; where crowns overlap, the lower one is nearer and hides the bottom of the one
 * behind, so the slope shows rows of rounded tops. Returns the two nearest crowns over the point, front first, each as
 * its cover (soft at the rim) and the point on it as a unit-disc vector (x right, y up). Twin in the shader.
 */
export function crownCover(a: number, qy: number, kc: number): [number, number, number][] {
  const ny = Math.floor(qy), fy = qy - ny
  const hit: [number, number, number, number][] = []
  for (let j = -1; j <= 1; j++) {
    // Each row of crowns is laid out across at its own distance, so the crowns stay round on the screen, and shifted.
    const row = ny + j, px = (a * Math.exp((row + 0.5) / kc)) / (CROWN_M * 1e-3) + hash22(row, -7)[0], nx = Math.floor(px), fx = px - nx
    for (let i = -1; i <= 1; i++) {
      const h = hash22(nx + i, row), ox = i + 0.15 + 0.7 * h[0] - fx, oy = j + 0.15 + 0.7 * h[1] - fy
      const r = 0.55 + 0.2 * fract(h[0] * 7.13 + h[1] * 3.71), d = Math.hypot(ox, oy) / r
      if (d < 1) hit.push([oy, 1 - smooth(0.8, 1, d), -ox / r, -oy / r])
    }
  }
  return hit.sort((p, q) => p[0] - q[0]).slice(0, 2).map((h) => [h[1], h[2], h[3]])
}
/**
 * The light on the crowns, as factors on the direct and the sky light, each averaging about 1 over many crowns, so the
 * light on the hillside as a whole is what it was (and what the palette, which uses the average, takes). Each crown is
 * a dome: lit from the front, by the sun on the side facing it; lit from behind, by light coming through the leaves,
 * more at the top; by the sky from above. The gaps get only light bounced off the leaves around them. `sun` is the
 * sun in the crowns' frame: x right, y up, z toward you. Twin of crownTex() in the shader.
 */
export function crownTex(a: number, qy: number, kc: number, sun: V3): [number, number] {
  let cover = 0, lit = 0, top = 0
  for (const [al, ux, uy] of crownCover(a, qy, kc)) {
    const w = al * (1 - cover), nz = Math.sqrt(Math.max(0, 1 - ux * ux - uy * uy))
    lit += w * Math.max(0, ux * sun[0] + uy * sun[1] + nz * sun[2]); top += (w * (1 + uy)) / 2; cover += w
  }
  const { mask: mm, sky, bounce, gapSky } = CROWN_MEAN, gap = 1 - cover, open = 1 + bounce * (1 - mm)
  const e = crownLit(sun), w = smooth(0.02, 0.12, e)
  const front = (lit + bounce * e * gap) / Math.max(e * open, 1e-4), back = (top + bounce * sky * gap) / (sky * open)
  return [back * (1 - w) + front * w, (top + gapSky * gap) / (sky + gapSky * (1 - mm))]
}
const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }
/**
 * Over many crowns: the mean crown cover and the mean sky view of the crowns ((1 + up) / 2 per point), both measured
 * (see the test); the light the gaps get, as a share of the crowns' (bounced sun) and of the open sky.
 */
export const CROWN_MEAN = { mask: 0.836, sky: 0.4605, bounce: 0.25, gapSky: 0.22 }
/**
 * Mean sunlight on the crowns (with their cover), measured over many crowns for suns across z (toward you, −1 to 1,
 * 9 steps) and y (up, 0 to 1, 6 steps); x is what is left, either side (see the test). Read between steps.
 */
export const CROWN_LIT: readonly number[] = [
  0, 0.006, 0.0349, 0.0852, 0.1553, 0.2448, 0.3541, 0.4845, 0.6374,
  0, 0.007, 0.0382, 0.0911, 0.1638, 0.256, 0.3678, 0.5006, 0.6417,
  0.0002, 0.0079, 0.0417, 0.0971, 0.1725, 0.2673, 0.3817, 0.5167, 0.6234,
  0.0016, 0.0087, 0.0451, 0.1032, 0.1813, 0.2788, 0.3958, 0.5329, 0.5909,
  0.0061, 0.0167, 0.0482, 0.1094, 0.1903, 0.2906, 0.4103, 0.5049, 0.5532,
  0.0137, 0.0297, 0.0611, 0.1168, 0.1995, 0.2976, 0.39, 0.4634, 0.5165,
]
export function crownLit(sun: V3): number {
  const fi = Math.min(Math.max((sun[2] + 1) * 4, 0), 8), fj = Math.min(Math.max(sun[1] * 5, 0), 5)
  const i = Math.min(7, Math.floor(fi)), j = Math.min(4, Math.floor(fj)), u = fi - i, v = fj - j, t = (a: number, b: number) => CROWN_LIT[b * 9 + a]!
  return (t(i, j) * (1 - u) + t(i + 1, j) * u) * (1 - v) + (t(i, j + 1) * (1 - u) + t(i + 1, j + 1) * u) * v
}
/** Ridge elevation (degrees) of hill layer k at azimuth az: the land's shape, finer detail, and trees on near ridges. */
export function ridge(k: number, az: number, seed: number): number {
  const h = HILLS[k]!
  const x = az * h.freq * 4 + seed * 13.7 + k * 31
  // On ridges with trees the crowns make the fine skyline; the two finest octaves would only add spikes there.
  const fine = h.crown > 0 ? 0 : (vnoise(x * 9.7) - 0.5) * 0.07 + (vnoise(x * 21.1) - 0.5) * 0.03
  const n = vnoise(x) * 0.6 + vnoise(x * 2.1) * 0.28 + vnoise(x * 4.3) * 0.12 + fine
  const t = h.crown > 0 ? h.crown * crowns(az / ((CROWN_M / (h.d * 1000)) * 180 / Math.PI) + seed * 7.3 + k * 11) : 0
  const v = valleyAt(az)
  return h.base + (h.valley[0] - h.base) * v + h.amp * (1 + (h.valley[1] - 1) * v) * n + t
}
/**
 * Where the sky's own gradient is sampled, in screen pixels: a column 4° of view
 * beside the sun (toward the middle, so the sun's disc and glare stay out of it),
 * from the top of the view down to 0.5° above the highest ridge in that column.
 */
export function gradientColumn(sunX: number, w: number, h: number, seed: number): [number, number] {
  const aspect = w / h, pxDeg = h / VFOV
  const side = sunX > w / 2 ? -1 : 1
  const col = Math.min(w - 8, Math.max(8, sunX + side * Math.max(40, 4 * pxDeg)))
  const hy = ((1 - HORIZON_Y) / 2) * h
  // A screen column bends slightly in azimuth as it goes down, so settle the end row in a few passes.
  let end = hy
  for (let pass = 0; pass < 3; pass++) {
    const [az] = azElOf(rayOf((col / w) * 2 - 1, 1 - (end / h) * 2, aspect))
    let top = -90
    for (let k = 0; k < HILLS.length; k++) top = Math.max(top, ridge(k, az, seed))
    const p = screenOf(dirOf(az, top + 0.5), aspect)
    end = p ? ((1 - p[1]) / 2) * h : hy - 8
  }
  return [col, Math.min(h - 8, Math.max(40, end))]
}
export const HILL_GLSL = `
float hash1(float n) { return fract(sin(n * 127.1) * 43758.5453); }
float vnoise(float x) { float i = floor(x), f = x - i, u = f * f * (3. - 2. * f); return mix(hash1(i), hash1(i + 1.), u); }
float crowns(float x) {
  float i = floor(x), f = x - i, top = 0.;
  for (int j = -1; j <= 1; j++) {
    float n = i + float(j), c = float(j) + .5 + (hash1(n * 1.7) - .5) * .5, w = .45 + .35 * hash1(n * 3.1), hg = .55 + .45 * hash1(n * 5.3);
    float u = (f - c) / w;
    if (u > -1. && u < 1.) top = max(top, hg * sqrt(1. - u * u));
  }
  return top;
}
const vec2 VALLEY[4] = vec2[4](${HILLS.map((h) => `vec2(${h.valley[0].toFixed(3)}, ${h.valley[1].toFixed(3)})`).join(', ')});
float ridge(int k, float az) {
  float x = az * uHill[k].z * 4. + uSeed * 13.7 + float(k) * 31.;
  float fine = uCrown[k] > 0. ? 0. : (vnoise(x * 9.7) - .5) * .07 + (vnoise(x * 21.1) - .5) * .03;
  float n = vnoise(x) * 0.6 + vnoise(x * 2.1) * 0.28 + vnoise(x * 4.3) * 0.12 + fine;
  float t = uCrown[k] > 0. ? uCrown[k] * crowns(az / degrees(${CROWN_M}e-3 / uHillD[k]) + uSeed * 7.3 + float(k) * 11.) : 0.;
  float v = exp(-pow((az - ${VALLEY_AZ.toFixed(1)}) / ${VALLEY_W.toFixed(1)}, 2.));
  return uHill[k].x + (VALLEY[k].x - uHill[k].x) * v + uHill[k].y * (1. + (VALLEY[k].y - 1.) * v) * n + t;
}
float slopeDist(float d, float r, float el) {
  float tr = tan(radians(r)), te = tan(radians(min(el, r)));
  float g = max(${SLOPE_G.toFixed(3)}, tr + .1);
  return min(d, max(d * ${SLOPE_MIN.toFixed(3)}, d * (g - tr) / (g - te)));
}`

/** The Sun's real angular radius, degrees (0.533° across). */
export const SUN_R = 0.2666
/** Solid angle of the Sun's disc, steradians. */
export const SUN_OMEGA = 2 * Math.PI * (1 - Math.cos((SUN_R * Math.PI) / 180))
/** Limb darkening (linear law): the disc's edge is dimmer, more so at short wavelengths; coefficients from the measured solar values (Hestroffer and Magnan 1998: 0.81, 0.60, 0.48 at 400, 560, 700 nm). */
export const LIMB_U: readonly number[] = WL.map((l) => (l <= 560 ? 0.81 - (0.21 * (l - 400)) / 160 : 0.6 - (0.12 * (l - 560)) / 140))
/** Brightness across the disc at r (0 centre, 1 edge) for wavelength index k, averaging 1 over the disc. */
export function limb(r: number, k: number): number {
  const u = LIMB_U[k]!, mu = Math.sqrt(Math.max(0, 1 - r * r))
  return (1 - u * (1 - mu)) / (1 - u / 3)
}
/**
 * Glare around a bright light: the CIE 2002 glare spread function (Vos and van den Berg), as radiance per unit of the
 * light's illuminance, per steradian, at theta degrees (young eye, brown iris). A camera lens spreads much less, so the
 * sky uses a fraction of it (GLARE).
 */
export function glareSpread(thetaDeg: number): number {
  const t = Math.max(thetaDeg, SUN_R)
  return 10 / t ** 3 + (5 / t ** 2 + 0.05 / t) * 1.0256 + 0.00125
}
export const GLARE = 0.03

/**
 * Atmospheric refraction (Bennett 1982), arcminutes, at apparent elevation h degrees: near the horizon the air bends
 * the light from the Sun's lower edge up more than from its upper edge.
 */
export const refraction = (h: number) => 1 / Math.tan(((h + 7.31 / (h + 4.4)) * Math.PI) / 180)
/** How much refraction flattens the Sun's disc at apparent elevation h (vertical over horizontal size): about 0.8 on the horizon, 1 high up. */
export function refractionSquash(h: number): number {
  const e = Math.max(0, h)
  return 1 + (refraction(e + 0.05) - refraction(e)) / 0.05 / 60
}
/**
 * How white the Sun's own light looks at its brightest (0 to 1): its brightness against the Sun high in clean air.
 * A bright sun blinds the eye and a camera alike, so it shows white; dimmed and reddened low in the air, it shows its
 * colour. A display choice, like the tone map: the light itself is computed.
 */
export function sunWhite(sunG: readonly number[]): number {
  return Math.min(1, Math.pow(toXyz16(sunG)[1] / SUN_REF_Y, 0.8))
}
const SUN_REF_Y = (() => { const s = sunAtGround([0, Math.sin(Math.PI / 4), Math.cos(Math.PI / 4)], AIR).spectrum; return toXyz16(s)[1] * 0.85 })()

/** Radiance of a hill surface at distance d seen along direction dir: sky light plus sunlight on leaves, then the air in between. */
export function hillLight(dir: V3, s: V3, air: Air, d: number, sunG: number[], skyE: number[], ms: readonly number[] | null = null): number[] {
  const { radiance, transmit } = inscatter(dir, s, air, d, 16, ms)
  // The hills face us and we look toward the sun, so their slopes catch only part of the direct light.
  const cosS = Math.max(0, s[1]) * 0.5
  return WL.map((_, k) => radiance[k]! + transmit[k]! * (LEAF_R[k]! / Math.PI) * (sunG[k]! * cosS + skyE[k]!))
}

/**
 * Radiance of a bird at d km along dir: grey feathers of reflectance r, lit by the sky and by the part of the sunlight
 * that falls on the side we see, then the air in between (the same aerial perspective as the hills).
 */
export function birdLight(dir: V3, s: V3, air: Air, d: number, r: number, sunG: readonly number[], skyE: readonly number[], ms: readonly number[] | null = null): number[] {
  const { radiance, transmit } = inscatter(dir, s, air, d, 6, ms)
  // Looking toward the sun we see the bird's shaded side (a dark silhouette); with the sun behind us, its lit side.
  const lit = 0.12 + 0.5 * Math.max(0, -(dir[0] * s[0] + dir[1] * s[1] + dir[2] * s[2]))
  return WL.map((_, k) => radiance[k]! + transmit[k]! * (r / Math.PI) * (sunG[k]! * lit + skyE[k]! * 0.5))
}

/**
 * Exposure that keeps dusk darker than noon but still readable: partial adaptation to the sky's brightness. Down to
 * a hundredth of noon the eye adapts by `adapt`; deeper into twilight it adapts less and less (to 0.5 at about
 * 1/30,000 of noon), so night gets dark instead of a faint glow being stretched to white.
 */
export function exposureFor(y: number, noonY: number, key = 0.24, adapt = 0.82): number {
  const yy = Math.max(y, 1e-12)
  const r = Math.log10(yy / noonY)
  const x = Math.min(1, Math.max(0, (r + 4.5) / 2.5))
  const a = 0.5 + (adapt - 0.5) * x * x * (3 - 2 * x)
  return key / (Math.pow(yy, a) * Math.pow(noonY, 1 - a))
}

type M3 = readonly (readonly number[])[]
const mul3 = (m: M3, v: readonly number[]): V3 => [
  m[0]![0]! * v[0]! + m[0]![1]! * v[1]! + m[0]![2]! * v[2]!,
  m[1]![0]! * v[0]! + m[1]![1]! * v[1]! + m[1]![2]! * v[2]!,
  m[2]![0]! * v[0]! + m[2]![1]! * v[1]! + m[2]![2]! * v[2]!,
]
// OKLab (Ottosson 2020) from and to XYZ (D65), for gamut mapping.
const OK_M1: M3 = [[0.8189330101, 0.3618667424, -0.1288597137], [0.0329845436, 0.9293118715, 0.0361456387], [0.0482003018, 0.2643662691, 0.633851707]]
const OK_M2: M3 = [[0.2104542553, 0.793617785, -0.0040720468], [1.9779984951, -2.428592205, 0.4505937099], [0.0259040371, 0.7827717662, -0.808675766]]
const OK_M1I: M3 = [[1.2270138511, -0.5577999807, 0.281256149], [-0.0405801784, 1.1122568696, -0.0716766787], [-0.0763812845, -0.4214819784, 1.5861632204]]
const OK_M2I: M3 = [[1, 0.3963377774, 0.2158037573], [1, -0.1055613458, -0.0638541728], [1, -0.0894841775, -1.291485548]]
/**
 * XYZ to display linear RGB, with colours outside the display's gamut (a channel below 0, as for a deep sunset orange)
 * brought inside by lowering their chroma at the same OKLab lightness and hue, instead of clipping the channel (which
 * shifts the hue). GLSL twin: gamut() in the shader.
 */
export function toDisplayGamut(xyz: readonly number[], fromXyz: M3): V3 {
  const rgb = mul3(fromXyz, xyz)
  if (Math.min(rgb[0], rgb[1], rgb[2]) >= 0) return rgb
  const lab = mul3(OK_M2, mul3(OK_M1, xyz).map(Math.cbrt))
  if (lab[0] <= 0) return [0, 0, 0]
  const at = (t: number) => mul3(fromXyz, mul3(OK_M1I, mul3(OK_M2I, [lab[0], lab[1] * t, lab[2] * t]).map((v) => v * v * v)))
  let lo = 0, hi = 1
  for (let i = 0; i < 12; i++) { const t = (lo + hi) / 2, c = at(t); if (Math.min(c[0], c[1], c[2]) >= 0) lo = t; else hi = t }
  const c = at(lo)
  return [Math.max(0, c[0]), Math.max(0, c[1]), Math.max(0, c[2])]
}
/**
 * Khronos PBR Neutral (adapted from github.com/KhronosGroup/ToneMapping, Apache 2.0), as in nature/spectral.ts but with
 * less desaturation (0.05, not 0.15): the sky's bright parts near the sun and the horizon keep more of their colour.
 */
export function skyTone(c: V3): V3 {
  const startCompression = 0.8 - 0.04, desaturation = SKY_DESATURATION
  const x = Math.min(c[0], c[1], c[2])
  const offset = x < 0.08 ? x - 6.25 * x * x : 0.04
  let r = c[0] - offset, g = c[1] - offset, b = c[2] - offset
  const peak = Math.max(r, g, b)
  if (peak < startCompression) return [r, g, b]
  const d = 1 - startCompression
  const newPeak = 1 - (d * d) / (peak + d - startCompression)
  r *= newPeak / peak; g *= newPeak / peak; b *= newPeak / peak
  const f = 1 - 1 / (desaturation * (peak - newPeak) + 1)
  return [r + (newPeak - r) * f, g + (newPeak - g) * f, b + (newPeak - b) * f]
}
export const SKY_DESATURATION = 0.05
/**
 * The Sun's own light (its disc and the glare around it), display linear RGB in, 0 to 1 out. It is far brighter than
 * the screen, so its brightness is compressed (logarithmically above 1, keeping its hue), then each channel saturates
 * as on film or in the eye: red first, so an orange sun shows yellow at its core and a white sun white, never pink.
 * `white` (sunWhite) sets how hard the compressed light is pushed: a high sun's disc and glare are white, a low,
 * dimmed sun's disc yellow-orange in an orange glow. Faint glare adds as light.
 */
export function sunTone(lin: V3, white: number): V3 {
  const m = Math.max(lin[0], lin[1], lin[2])
  if (m <= 0) return [0, 0, 0]
  const x = m < 1 ? m : 1 + (0.4 + 2.6 * white) * Math.log10(m)
  return lin.map((v) => 1 - Math.exp(-(Math.max(0, v) / m) * x)) as V3
}
/** Scene XYZ (sky, hills, birds) to display linear RGB (tone mapped), through a given XYZ→RGB matrix. */
export function display(xyz: V3, exposure: number, fromXyz: M3): V3 {
  return skyTone(toDisplayGamut(xyz.map((v) => v * exposure), fromXyz))
}
/**
 * One pixel of the sky picture: the sky (or hill) light tone mapped, and the Sun's own light over it, its hue kept,
 * joined as light on film is (screen: neither can push the other past white). The CPU twin of the shader's last step.
 */
export function pixel(skyXyz: V3, sunXyz: V3, exposure: number, fromXyz: M3, white: number): V3 {
  const a = display(skyXyz, exposure, fromXyz)
  const s = sunTone(toDisplayGamut(sunXyz.map((v) => v * exposure), fromXyz), white)
  return [1 - (1 - a[0]) * (1 - s[0]), 1 - (1 - a[1]) * (1 - s[1]), 1 - (1 - a[2]) * (1 - s[2])]
}
/** The Sun's disc at (dx, dy) degrees from its centre (dy up), flattened by refraction: 0 at the centre, 1 at the edge, more outside. */
export const discR = (dx: number, dy: number, squash: number) => Math.hypot(dx, dy / squash) / SUN_R

/** The fragment shader: the same light, per pixel. */
export function skyShader(): string {
  const arr = (xs: readonly number[]) => `float[16](${xs.map((v) => v.toExponential(6)).join(',')})`
  const w = (i: number) => `float[16](${W_XYZ.map((c) => c[i]!.toExponential(6)).join(',')})`
  return `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 outColor;
uniform vec3 uSun;       // direction to the sun
uniform float uMie, uG, uOzone, uExposure, uSeed, uMist, uSunVis, uGlare;
uniform float uSquash;   // refraction: the disc's height over its width
uniform float uSunWhite; // how white the Sun's brightest light looks (sunWhite)
uniform mat3 uFromXyz;   // XYZ (D65) to display linear RGB
uniform vec3 uHill[4];   // base, amplitude, frequency (degrees)
uniform float uHillD[4]; // distance, km
uniform float uCrown[4]; // tree crown height, degrees at that distance
uniform float uSunG[16]; // sunlight at the ground
uniform float uSkyE[16]; // sky light on flat ground
uniform float uMs[16];   // second-bounce source
uniform float uAspect, uPitch, uTv;
uniform vec2 uRes;
const float R_EARTH = ${R_EARTH.toFixed(1)}, R_TOP = ${R_TOP.toFixed(1)}, H_RAY = ${H_RAY.toFixed(2)}, H_MIE = ${H_MIE.toFixed(2)}, CAM_H = ${CAM_H.toFixed(2)}, H_FOG = ${H_FOG.toFixed(3)};
const float SUN_R = ${SUN_R.toFixed(4)}, SUN_OMEGA = ${SUN_OMEGA.toExponential(6)};
const float LIMB_U[16] = ${arr(LIMB_U)};
const float BETA_R[16] = ${arr(BETA_R)};
const float BETA_O[16] = ${arr(BETA_O)};
const float SUN[16] = ${arr(SUN)};
const float LEAF[16] = ${arr(LEAF_R)};
const float WX[16] = ${w(0)};
const float WY[16] = ${w(1)};
const float WZ[16] = ${w(2)};
const float PI = 3.14159265;
${PBR_GLSL}
${HILL_GLSL}
float sphere(vec3 p, vec3 d, float r) {
  float b = dot(p, d), c = dot(p, p) - r * r, disc = b * b - c;
  if (disc < 0.) return -1.;
  float s = sqrt(disc), t1 = -b - s, t2 = -b + s;
  return t1 > 0. ? t1 : (t2 > 0. ? t2 : -1.);
}
float ozoneD(float h) { return max(0., 1. - abs(h - 25.) / 15.); }
float mieD(float h) { return exp(-h / H_MIE) + uMist / max(uMie, 1e-6) * exp(-max(h, 0.) / H_FOG); }
bool toSun(vec3 p, vec3 s, out vec3 od) {
  od = vec3(0);
  if (sphere(p, s, R_EARTH) > 0. && dot(p, s) < 0.) return false;
  float t = sphere(p, s, R_TOP);
  for (int j = 0; j < 8; j++) {
    float u = (float(j) + .5) / 8., ds = 2. * t * u / 8.;
    vec3 q = p + s * (t * u * u);
    float h = length(q) - R_EARTH;
    if (h < 0.) return false;
    od += vec3(exp(-h / H_RAY), mieD(h), ozoneD(h)) * ds;
  }
  return true;
}
float phaseR(float mu) { return 3. / (16. * PI) * (1. + mu * mu); }
float phaseM(float mu, float g) { return 3. / (8. * PI) * ((1. - g * g) * (1. + mu * mu)) / ((2. + g * g) * pow(1. + g * g - 2. * g * mu, 1.5)); }
void light(vec3 d, float tMax, out float L[16], out float T[16]) {
  vec3 p0 = vec3(0, R_EARTH + CAM_H, 0);
  float tTop = sphere(p0, d, R_TOP), tG = sphere(p0, d, R_EARTH);
  float t = min(tMax, tTop);
  if (tG > 0.) t = min(t, tG);
  float mu = dot(d, uSun);
  float pr = phaseR(mu), pm = phaseM(mu, uG);
  for (int k = 0; k < 16; k++) L[k] = 0.;
  vec3 v = vec3(0);
  for (int i = 0; i < 16; i++) {
    float u = (float(i) + .5) / 16., ds = 2. * t * u / 16.;
    vec3 q = p0 + d * (t * u * u);
    float h = length(q) - R_EARTH;
    vec3 dd = vec3(exp(-h / H_RAY), mieD(h), ozoneD(h)) * ds;
    v += dd * .5;
    vec3 ls;
    if (toSun(q, uSun, ls)) {
      vec3 tot = v + ls;
      for (int k = 0; k < 16; k++) {
        float tau = BETA_R[k] * tot.x + uMie / .9 * tot.y + BETA_O[k] * uOzone * tot.z;
        L[k] += SUN[k] * exp(-tau) * (BETA_R[k] * dd.x * pr + uMie * dd.y * pm);
      }
    }
    for (int k = 0; k < 16; k++) {
      float tv = exp(-(BETA_R[k] * v.x + uMie / .9 * v.y + BETA_O[k] * uOzone * v.z));
      L[k] += uMs[k] * tv * (BETA_R[k] * dd.x + uMie * dd.y);
    }
    v += dd * .5;
  }
  for (int k = 0; k < 16; k++) T[k] = exp(-(BETA_R[k] * v.x + uMie / .9 * v.y + BETA_O[k] * uOzone * v.z));
}
float hash2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
// Gradient noise (0 to 1, mean 0.5). Value noise would go flat along every grid line, and its slope shading would show
// as faint vertical bands across the hills; gradient noise keeps a slope there.
vec2 grad2(vec2 i) { float a = hash2(i) * 6.2831853; return vec2(cos(a), sin(a)); }
float vnoise2(vec2 p) {
  vec2 i = floor(p), f = p - i, u = f * f * f * (f * (f * 6. - 15.) + 10.);
  float a = dot(grad2(i), f), b = dot(grad2(i + vec2(1, 0)), f - vec2(1, 0));
  float c = dot(grad2(i + vec2(0, 1)), f - vec2(0, 1)), e = dot(grad2(i + vec2(1, 1)), f - vec2(1, 1));
  return clamp(.5 + .75 * mix(mix(a, b, u.x), mix(c, e, u.x), u.y), 0., 1.);
}
vec2 hash22(vec2 p) { return fract(sin(vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)))) * 43758.5453); }
const float CROWN_LIT[54] = float[54](${CROWN_LIT.map((v) => v.toFixed(4)).join(',')});
float crownLit(vec3 sun) {
  float fi = clamp((sun.z + 1.) * 4., 0., 8.), fj = clamp(sun.y * 5., 0., 5.);
  int i = min(7, int(fi)), j = min(4, int(fj));
  float u = fi - float(i), v = fj - float(j);
  return mix(mix(CROWN_LIT[j * 9 + i], CROWN_LIT[j * 9 + i + 1], u), mix(CROWN_LIT[j * 9 + 9 + i], CROWN_LIT[j * 9 + 10 + i], u), v);
}
// Twin of crownCover() and crownTex(): the two nearest crowns over the point (each row laid out across at its own
// distance, so the crowns stay round), the front one over the one behind. lc: the point relative to its crown.
vec2 crownTex(float a, float qy, float kc, vec2 seed, vec3 sun, out vec2 lc) {
  float ny = floor(qy), fy = qy - ny, y0 = 9., y1 = 9., d0 = 2., d1 = 2.;
  vec2 u0 = vec2(0), u1 = vec2(0);
  lc = vec2(0);
  for (int j = -1; j <= 1; j++) {
    float row = ny + float(j), px = a * exp((row + .5) / kc) / ${CROWN_M.toFixed(1)}e-3 + hash22(vec2(row, -7.)).x, nx = floor(px), fx = px - nx;
    for (int i = -1; i <= 1; i++) {
      vec2 h = hash22(vec2(nx + float(i), row) + seed), o = vec2(float(i), float(j)) + .15 + .7 * h - vec2(fx, fy);
      float r = .55 + .2 * fract(h.x * 7.13 + h.y * 3.71), dr = length(o) / r;
      if (dr >= 1.) continue;
      if (o.y < y0) { y1 = y0; d1 = d0; u1 = u0; y0 = o.y; d0 = dr; u0 = -o / r; lc = h * 17. - o; }
      else if (o.y < y1) { y1 = o.y; d1 = dr; u1 = -o / r; }
    }
  }
  float c0 = 1. - smoothstep(.8, 1., d0), c1 = (1. - smoothstep(.8, 1., d1)) * (1. - c0);
  vec3 n0 = vec3(u0, sqrt(max(0., 1. - dot(u0, u0)))), n1 = vec3(u1, sqrt(max(0., 1. - dot(u1, u1))));
  float lit = c0 * max(0., dot(n0, sun)) + c1 * max(0., dot(n1, sun));
  float top = (c0 * (1. + u0.y) + c1 * (1. + u1.y)) * .5, gap = 1. - c0 - c1;
  float mm = ${CROWN_MEAN.mask.toFixed(3)}, sky = ${CROWN_MEAN.sky.toFixed(4)}, bo = ${CROWN_MEAN.bounce.toFixed(3)}, gs = ${CROWN_MEAN.gapSky.toFixed(3)};
  float e = crownLit(sun), w = smoothstep(.02, .12, e), open = 1. + bo * (1. - mm);
  float front = (lit + bo * e * gap) / max(e * open, 1e-4), back = (top + bo * sky * gap) / (sky * open);
  return vec2(mix(back, front, w), (top + gs * gap) / (sky + gs * (1. - mm)));
}
// The land under a ridge, as factors on the direct and the sky light (each averaging about 1). Far ridges: slopes that
// face the sun are lighter, and woods make a fine grain. Near ridges (with trees): tree crowns, each about CROWN_M
// across wherever it stands, so they grow toward the bottom of the screen as the slope comes nearer (x km away).
// Features keep their size in metres and fade out before they are smaller than a pixel or two.
vec2 terrain(int k, float az, float el, float pxDeg, float x, float rk) {
  float d = uHillD[k];
  vec2 p = vec2(az, el * 1.6) * d / 9. + vec2(uSeed * 3.1 + float(k) * 17.);
  float big = vnoise2(p) * .6 + vnoise2(p * 2.3) * .4;
  float dx = (vnoise2(p + vec2(.15, 0)) - vnoise2(p - vec2(.15, 0))) / .3;
  float sunAz = degrees(atan(uSun.x, uSun.z));
  float side = clamp(clamp((sunAz - az) / 6., -1., 1.) * dx * .55, -.35, .35) * smoothstep(-2., 6., degrees(asin(uSun.y)));
  float fineF = d / .9, fade = clamp(1. - fineF * pxDeg * 1.5, 0., 1.);
  float fine = (vnoise2(vec2(az, el * 1.3) * fineF + float(k) * 5.) - .5) * fade;
  float tex = 1. + (big - .5) * .45 + side + fine * .5;
  vec2 far = vec2(tex, .75 + .25 * tex);
  if (uCrown[k] <= 0.) return far;
  // Crowns: across, the lateral distance in crown widths; down the slope, a coordinate whose step is one crown's
  // angular height at every distance (the slope's distance x = K / (g − tan el), so ln x does it).
  float C = ${CROWN_M.toFixed(1)}e-3, crownPx = degrees(C / x) / pxDeg;
  float cf = smoothstep(1.5, 4., crownPx);
  if (cf <= 0.) return far;
  float tr = tan(radians(rk)), K = d * (max(${SLOPE_G.toFixed(3)}, tr + .1) - tr);
  float ra = radians(sunAz - az), ce = sqrt(max(0., 1. - uSun.y * uSun.y));
  vec2 lc;
  vec2 c = crownTex(radians(az), K * log(x) / C, K / C, vec2(uSeed * 7.1 + float(k) * 13.), vec3(sin(ra) * ce, uSun.y, -cos(ra) * ce), lc);
  // Leaves within each crown: a fine, sharp stipple once the crowns are big enough to hold it.
  float st = 1. + (vnoise2(lc * 4.7) - .5) * .7 * smoothstep(2.5, 6., crownPx / 4.7 * 1.6);
  return mix(far, c * st, cf);
}
vec3 toXyz(float L[16]) { vec3 x = vec3(0); for (int k = 0; k < 16; k++) x += L[k] * vec3(WX[k], WY[k], WZ[k]); return x; }
void main() {
  float cp = cos(uPitch), sp = sin(uPitch);
  vec2 xy = vUv * 2. - 1.;
  float rx = xy.x * uTv * uAspect, ry = xy.y * uTv;
  vec3 d = normalize(vec3(rx, sp + ry * cp, cp - ry * sp));
  float az = degrees(atan(d.x, d.z)), el = degrees(asin(clamp(d.y, -1., 1.)));
  float pxDeg = degrees(2. * uTv / uRes.y);
  float cosS = max(0., uSun.y) * .5;
  // Front to back: each ridge covers what is behind it, with its edge blended over one pixel (no jagged steps).
  vec3 xyz = vec3(0);
  float rest = 1.;
  float L[16]; float T[16];
  for (int k = 3; k >= 0; k--) {
    if (rest < .002) break;
    float rk = ridge(k, az);
    float cov = clamp((rk - el) / pxDeg + .5, 0., 1.);
    if (cov <= 0.) continue;
    float x = slopeDist(uHillD[k], rk, el);
    light(d, x, L, T);
    vec2 tex = terrain(k, az, el, pxDeg, x, rk);
    // On a crest against the sun, light shining through the leaves at the very edge makes a thin bright rim (drawn,
    // a stand-in for the leaves' forward scattering; too thin to change the palette).
    float rim = uCrown[k] > 0. ? (1. - smoothstep(0., 2.2 * pxDeg, rk - el)) * exp(-degrees(acos(clamp(dot(d, uSun), -1., 1.))) / 9.) * uSunVis * .6 : 0.;
    for (int i = 0; i < 16; i++) L[i] += T[i] * (LEAF[i] / PI) * (uSunG[i] * (cosS * tex.x + rim) + uSkyE[i] * tex.y);
    xyz += rest * cov * toXyz(L);
    rest *= 1. - cov;
  }
  float sunA = degrees(acos(clamp(dot(d, uSun), -1., 1.)));
  vec3 sunX = vec3(0);
  if (rest > .002) {
    light(d, 1e9, L, T);
    xyz += rest * toXyz(L);
    // The Sun's disc at its real size, flattened by refraction near the horizon, darker and redder toward its edge
    // (limb darkening), with an anti-aliased rim.
    if (sunA < 2.) {
      vec3 e = normalize(vec3(uSun.z, 0., -uSun.x)), u = cross(uSun, e);
      float rd = degrees(length(vec2(dot(d, e), dot(d, u) / uSquash)));
      float edge = clamp((SUN_R - rd) / pxDeg + .5, 0., 1.);
      if (edge > 0.) {
        float r = min(rd / SUN_R, 1.), mu = sqrt(max(0., 1. - r * r));
        for (int i = 0; i < 16; i++) L[i] = uSunG[i] / SUN_OMEGA * (1. - LIMB_U[i] * (1. - mu)) / (1. - LIMB_U[i] / 3.);
        sunX += rest * edge * toXyz(L);
      }
    }
  }
  // Glare: light from the visible part of the Sun spread by the lens over everything near it, hills included.
  if (uSunVis > 0.) {
    float t = max(sunA, SUN_R);
    float gs = (10. / (t * t * t) + (5. / (t * t) + .05 / t) * 1.0256 + .00125) * uGlare * uSunVis;
    vec3 gx = vec3(0);
    for (int i = 0; i < 16; i++) gx += uSunG[i] * vec3(WX[i], WY[i], WZ[i]);
    sunX += gs * gx;
  }
  // The sky tone mapped, then the Sun's own light over it with its hue kept (twin of pixel()).
  vec3 c = skyTone(gamut(xyz * uExposure));
  vec3 sc = sunTone(gamut(sunX * uExposure), uSunWhite);
  c = 1. - (1. - c) * (1. - sc);
  c = mix(12.92 * c, 1.055 * pow(c, vec3(1. / 2.4)) - .055, step(.0031308, c));
  float n = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
  outColor = vec4(c + (n - .5) / 255., 1);
}`
}
const m3 = (m: M3) => m.map((r) => `vec3(${r.map((v) => v.toFixed(10)).join(', ')})`)
const okRows = (name: string, m: M3) => m3(m).map((r, i) => `const vec3 ${name}${i} = ${r};`).join('\n')
const PBR_GLSL = `
vec3 skyTone(vec3 color) {
  const float startCompression = 0.8 - 0.04;
  const float desaturation = ${SKY_DESATURATION.toFixed(3)};
  float x = min(color.r, min(color.g, color.b));
  float offset = x < 0.08 ? x - 6.25 * x * x : 0.04;
  color -= offset;
  float peak = max(color.r, max(color.g, color.b));
  if (peak < startCompression) return color;
  const float d = 1. - startCompression;
  float newPeak = 1. - d * d / (peak + d - startCompression);
  color *= newPeak / peak;
  float g = 1. - 1. / (desaturation * (peak - newPeak) + 1.);
  return mix(color, newPeak * vec3(1, 1, 1), g);
}
${okRows('OKA', OK_M1)}
${okRows('OKB', OK_M2)}
${okRows('OKAI', OK_M1I)}
${okRows('OKBI', OK_M2I)}
vec3 rows(vec3 a, vec3 b, vec3 c, vec3 v) { return vec3(dot(a, v), dot(b, v), dot(c, v)); }
vec3 okToRgb(vec3 lab) { vec3 l = rows(OKBI0, OKBI1, OKBI2, lab); return uFromXyz * rows(OKAI0, OKAI1, OKAI2, l * l * l); }
// Twin of toDisplayGamut(): out-of-gamut colours lose chroma at the same OKLab lightness and hue.
vec3 gamut(vec3 xyz) {
  vec3 rgb = uFromXyz * xyz;
  if (min(rgb.r, min(rgb.g, rgb.b)) >= 0.) return rgb;
  vec3 lms = rows(OKA0, OKA1, OKA2, xyz);
  vec3 lab = rows(OKB0, OKB1, OKB2, sign(lms) * pow(abs(lms), vec3(1. / 3.)));
  if (lab.x <= 0.) return vec3(0);
  float lo = 0., hi = 1.;
  for (int i = 0; i < 12; i++) {
    float t = (lo + hi) * .5;
    vec3 c = okToRgb(vec3(lab.x, lab.yz * t));
    if (min(c.r, min(c.g, c.b)) >= 0.) lo = t; else hi = t;
  }
  return max(okToRgb(vec3(lab.x, lab.yz * lo)), 0.);
}
// Twin of sunTone().
vec3 sunTone(vec3 lin, float white) {
  float m = max(lin.r, max(lin.g, lin.b));
  if (m <= 0.) return vec3(0);
  float x = m < 1. ? m : 1. + (.4 + 2.6 * white) * log2(m) * .30103;
  return 1. - exp(-max(lin, 0.) / m * x);
}`
