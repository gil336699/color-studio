// The sky, computed from the physics of sunlight in air (single scattering, after Nishita et al. 1993 and Bruneton
// 2017). Air molecules scatter short wavelengths far more than long ones (Rayleigh, ~1/λ⁴), haze scatters all of them
// and mostly forward (Mie), and ozone absorbs orange-red a little (the Chappuis band, which keeps twilight blue).
// Light is followed at 16 wavelengths and seen through the CIE 1931 observer, so every colour on screen and in the
// palette comes from the same equations. The CPU functions here and the GLSL in skyShader() are twins.
import { cmf, planck, pbrNeutral } from './spectral'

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
export const HILLS = [
  { d: 60, base: 1.2, amp: 2.4, freq: 0.035, crown: 0 },
  { d: 18, base: 0.2, amp: 1.8, freq: 0.06, crown: 0 },
  { d: 5, base: -1.0, amp: 1.6, freq: 0.1, crown: 0.1 },
  { d: 1.2, base: -4.5, amp: 2.2, freq: 0.16, crown: 0.42 },
] as const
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
/** Ridge elevation (degrees) of hill layer k at azimuth az: the land's shape, finer detail, and trees on near ridges. */
export function ridge(k: number, az: number, seed: number): number {
  const h = HILLS[k]!
  const x = az * h.freq * 4 + seed * 13.7 + k * 31
  const n = vnoise(x) * 0.6 + vnoise(x * 2.1) * 0.28 + vnoise(x * 4.3) * 0.12 + (vnoise(x * 9.7) - 0.5) * 0.07 + (vnoise(x * 21.1) - 0.5) * 0.03
  const t = h.crown > 0 ? h.crown * crowns(az / ((CROWN_M / (h.d * 1000)) * 180 / Math.PI) + seed * 7.3 + k * 11) : 0
  return h.base + h.amp * n + t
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
float ridge(int k, float az) {
  float x = az * uHill[k].z * 4. + uSeed * 13.7 + float(k) * 31.;
  float n = vnoise(x) * 0.6 + vnoise(x * 2.1) * 0.28 + vnoise(x * 4.3) * 0.12 + (vnoise(x * 9.7) - .5) * .07 + (vnoise(x * 21.1) - .5) * .03;
  float t = uCrown[k] > 0. ? uCrown[k] * crowns(az / degrees(${CROWN_M}e-3 / uHillD[k]) + uSeed * 7.3 + float(k) * 11.) : 0.;
  return uHill[k].x + uHill[k].y * n + t;
}`

/** The Sun's real angular radius, degrees (0.533° across). */
export const SUN_R = 0.2666
/** Solid angle of the Sun's disc, steradians. */
export const SUN_OMEGA = 2 * Math.PI * (1 - Math.cos((SUN_R * Math.PI) / 180))
/** Limb darkening (linear law, approximate): the disc's edge is dimmer, more so at short wavelengths. */
export const LIMB_U: readonly number[] = WL.map((l) => 0.85 - 0.0016 * (l - 400))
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
export function exposureFor(y: number, noonY: number, key = 0.2, adapt = 0.82): number {
  const yy = Math.max(y, 1e-12)
  const r = Math.log10(yy / noonY)
  const x = Math.min(1, Math.max(0, (r + 4.5) / 2.5))
  const a = 0.5 + (adapt - 0.5) * x * x * (3 - 2 * x)
  return key / (Math.pow(yy, a) * Math.pow(noonY, 1 - a))
}

/** Scene XYZ to display linear RGB (tone mapped), through a given XYZ→RGB matrix. */
export function display(xyz: V3, exposure: number, fromXyz: readonly (readonly number[])[]): V3 {
  const x = xyz.map((v) => v * exposure) as V3
  const lin: V3 = [
    fromXyz[0]![0]! * x[0] + fromXyz[0]![1]! * x[1] + fromXyz[0]![2]! * x[2],
    fromXyz[1]![0]! * x[0] + fromXyz[1]![1]! * x[1] + fromXyz[1]![2]! * x[2],
    fromXyz[2]![0]! * x[0] + fromXyz[2]![1]! * x[1] + fromXyz[2]![2]! * x[2],
  ]
  return pbrNeutral([Math.max(0, lin[0]), Math.max(0, lin[1]), Math.max(0, lin[2])])
}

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
// The land under a ridge: slopes that face the sun are lighter, and woods make a fine grain. Features keep their size
// in metres, so they shrink with distance and fade out before they are smaller than a pixel. Averages about 1.
float terrain(int k, float az, float el, float pxDeg) {
  float d = uHillD[k];
  vec2 p = vec2(az, el * 1.6) * d / 9. + vec2(uSeed * 3.1 + float(k) * 17.);
  float big = vnoise2(p) * .6 + vnoise2(p * 2.3) * .4;
  float dx = (vnoise2(p + vec2(.15, 0)) - vnoise2(p - vec2(.15, 0))) / .3;
  float side = clamp(clamp((degrees(atan(uSun.x, uSun.z)) - az) / 6., -1., 1.) * dx * .55, -.35, .35) * smoothstep(-2., 6., degrees(asin(uSun.y)));
  float fineF = d / .9, fade = clamp(1. - fineF * pxDeg * 1.5, 0., 1.);
  float fine = (vnoise2(vec2(az, el * 1.3) * fineF + float(k) * 5.) - .5) * fade;
  return 1. + (big - .5) * .45 + side + fine * .5;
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
    float cov = clamp((ridge(k, az) - el) / pxDeg + .5, 0., 1.);
    if (cov <= 0.) continue;
    light(d, uHillD[k], L, T);
    float tex = terrain(k, az, el, pxDeg);
    for (int i = 0; i < 16; i++) L[i] += T[i] * (LEAF[i] / PI) * (uSunG[i] * cosS * tex + uSkyE[i] * (.75 + .25 * tex));
    xyz += rest * cov * toXyz(L);
    rest *= 1. - cov;
  }
  float sunA = degrees(acos(clamp(dot(d, uSun), -1., 1.)));
  if (rest > .002) {
    light(d, 1e9, L, T);
    // The Sun's disc at its real size, darker toward its edge (limb darkening), with an anti-aliased rim.
    float edge = clamp((SUN_R - sunA) / pxDeg + .5, 0., 1.);
    if (edge > 0.) {
      float r = min(sunA / SUN_R, 1.);
      float mu = sqrt(max(0., 1. - r * r));
      for (int i = 0; i < 16; i++) L[i] += edge * uSunG[i] / SUN_OMEGA * (1. - LIMB_U[i] * (1. - mu)) / (1. - LIMB_U[i] / 3.);
    }
    xyz += rest * toXyz(L);
  }
  // Glare: light from the visible part of the Sun spread by the lens over everything near it, hills included.
  if (uSunVis > 0.) {
    float t = max(sunA, SUN_R);
    float gs = (10. / (t * t * t) + (5. / (t * t) + .05 / t) * 1.0256 + .00125) * uGlare * uSunVis;
    vec3 gx = vec3(0);
    for (int i = 0; i < 16; i++) gx += uSunG[i] * vec3(WX[i], WY[i], WZ[i]);
    xyz += gs * gx;
  }
  vec3 lin = max(uFromXyz * (xyz * uExposure), 0.);
  vec3 c = pbrNeutral(lin);
  c = mix(12.92 * c, 1.055 * pow(c, vec3(1. / 2.4)) - .055, step(.0031308, c));
  float n = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
  outColor = vec4(c + (n - .5) / 255., 1);
}`
}
const PBR_GLSL = `
vec3 pbrNeutral(vec3 color) {
  const float startCompression = 0.8 - 0.04;
  const float desaturation = 0.15;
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
}`
