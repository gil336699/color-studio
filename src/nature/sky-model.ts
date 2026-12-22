// The sky, computed from the physics of sunlight in air (single scattering, after Nishita et al. 1993 and Bruneton
// 2017). Air molecules scatter short wavelengths far more than long ones (Rayleigh, ~1/λ⁴), haze scatters all of them
// and mostly forward (Mie), and ozone absorbs orange-red a little (the Chappuis band, which keeps twilight blue).
// Light is followed at 16 wavelengths and seen through the CIE 1931 observer, so every colour on screen and in the
// palette comes from the same equations. The CPU functions here and the GLSL in skyShader() are twins.
import { cmf, planck, pbrNeutral } from './spectral'

// Lengths in km.
export const R_EARTH = 6360
export const R_TOP = 6420
export const H_RAY = 8
export const H_MIE = 1.2
export const CAM_H = 0.3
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
}
export const AIR: Air = { mie: 0.014, g: 0.76, ozone: 1 }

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
function toSun(p: V3, s: V3, n = 8): V3 | null {
  if (sphere(p, s, R_EARTH) > 0 && dot(p, s) < 0) return null
  const t = sphere(p, s, R_TOP)
  let r = 0, m = 0, o = 0
  for (let j = 0; j < n; j++) {
    const u = (j + 0.5) / n, tt = t * u * u, ds = (2 * t * u) / n
    const q: V3 = [p[0] + s[0] * tt, p[1] + s[1] * tt, p[2] + s[2] * tt]
    const h = Math.sqrt(dot(q, q)) - R_EARTH
    if (h < 0) return null
    r += Math.exp(-h / H_RAY) * ds; m += Math.exp(-h / H_MIE) * ds; o += ozoneDensity(h) * ds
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
  const ds = t / n, mu = dot(d, s)
  const pr = phaseR(mu), pm = phaseM(mu, air.g)
  const L = new Array<number>(WL.length).fill(0)
  let vr = 0, vm = 0, vo = 0
  for (let i = 0; i < n; i++) {
    const q: V3 = [p0[0] + d[0] * ds * (i + 0.5), p0[1] + d[1] * ds * (i + 0.5), p0[2] + d[2] * ds * (i + 0.5)]
    const h = Math.sqrt(dot(q, q)) - R_EARTH
    const dr = Math.exp(-h / H_RAY) * ds, dm = Math.exp(-h / H_MIE) * ds, dz = ozoneDensity(h) * ds
    vr += dr / 2; vm += dm / 2; vo += dz / 2
    const ls = toSun(q, s)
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
  const od = toSun(p0, s, 64)
  const zen = toSun(p0, [0, 1, 0], 64)!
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
export const HORIZON_Y = -0.52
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
  { d: 60, base: 1.2, amp: 2.4, freq: 0.035 },
  { d: 18, base: 0.2, amp: 1.8, freq: 0.06 },
  { d: 5, base: -1.0, amp: 1.6, freq: 0.1 },
  { d: 1.2, base: -4.5, amp: 2.2, freq: 0.16 },
] as const
/** Vegetation reflectance: dark, a little green bump near 550 nm, the "red edge" rising past 700 nm. */
export const LEAF_R: readonly number[] = WL.map((l) => 0.035 + 0.05 * Math.exp(-0.5 * ((l - 550) / 35) ** 2) + 0.3 / (1 + Math.exp(-(l - 712) / 9)))
const hash = (n: number) => { const s = Math.sin(n * 127.1) * 43758.5453; return s - Math.floor(s) }
const vnoise = (x: number) => { const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f); return hash(i) * (1 - u) + hash(i + 1) * u }
/** Ridge elevation (degrees) of hill layer k at azimuth az. */
export function ridge(k: number, az: number, seed: number): number {
  const h = HILLS[k]!
  const x = az * h.freq * 4 + seed * 13.7 + k * 31
  const n = vnoise(x) * 0.6 + vnoise(x * 2.1) * 0.28 + vnoise(x * 4.3) * 0.12
  return h.base + h.amp * n
}
export const HILL_GLSL = `
float hash1(float n) { return fract(sin(n * 127.1) * 43758.5453); }
float vnoise(float x) { float i = floor(x), f = x - i, u = f * f * (3. - 2. * f); return mix(hash1(i), hash1(i + 1.), u); }
float ridge(int k, float az) {
  float x = az * uHill[k].z * 4. + uSeed * 13.7 + float(k) * 31.;
  float n = vnoise(x) * 0.6 + vnoise(x * 2.1) * 0.28 + vnoise(x * 4.3) * 0.12;
  return uHill[k].x + uHill[k].y * n;
}`

/** Radiance of a hill surface at distance d seen along direction dir: sky light plus sunlight on leaves, then the air in between. */
export function hillLight(dir: V3, s: V3, air: Air, d: number, sunG: number[], skyE: number[], ms: readonly number[] | null = null): number[] {
  const { radiance, transmit } = inscatter(dir, s, air, d, 16, ms)
  // The hills face us and we look toward the sun, so their slopes catch only part of the direct light.
  const cosS = Math.max(0, s[1]) * 0.5
  return WL.map((_, k) => radiance[k]! + transmit[k]! * (LEAF_R[k]! / Math.PI) * (sunG[k]! * cosS + skyE[k]!))
}

/** Exposure that keeps dusk darker than noon but still readable: partial adaptation to the sky's brightness. */
export function exposureFor(y: number, noonY: number, key = 0.2, adapt = 0.82): number {
  return key / (Math.pow(Math.max(y, 1e-12), adapt) * Math.pow(noonY, 1 - adapt))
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
uniform float uMie, uG, uOzone, uExposure, uSeed, uSunSize;
uniform mat3 uFromXyz;   // XYZ (D65) to display linear RGB
uniform vec3 uHill[4];   // base, amplitude, frequency (degrees)
uniform float uHillD[4]; // distance, km
uniform float uSunG[16]; // sunlight at the ground
uniform float uSkyE[16]; // sky light on flat ground
uniform float uMs[16];   // second-bounce source
uniform float uAspect, uPitch, uTv;
uniform vec2 uRes;
const float R_EARTH = ${R_EARTH.toFixed(1)}, R_TOP = ${R_TOP.toFixed(1)}, H_RAY = ${H_RAY.toFixed(2)}, H_MIE = ${H_MIE.toFixed(2)}, CAM_H = ${CAM_H.toFixed(2)};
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
bool toSun(vec3 p, vec3 s, out vec3 od) {
  od = vec3(0);
  if (sphere(p, s, R_EARTH) > 0. && dot(p, s) < 0.) return false;
  float t = sphere(p, s, R_TOP);
  for (int j = 0; j < 8; j++) {
    float u = (float(j) + .5) / 8., ds = 2. * t * u / 8.;
    vec3 q = p + s * (t * u * u);
    float h = length(q) - R_EARTH;
    if (h < 0.) return false;
    od += vec3(exp(-h / H_RAY), exp(-h / H_MIE), ozoneD(h)) * ds;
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
  float ds = t / 16., mu = dot(d, uSun);
  float pr = phaseR(mu), pm = phaseM(mu, uG);
  for (int k = 0; k < 16; k++) L[k] = 0.;
  vec3 v = vec3(0);
  for (int i = 0; i < 16; i++) {
    vec3 q = p0 + d * ds * (float(i) + .5);
    float h = length(q) - R_EARTH;
    vec3 dd = vec3(exp(-h / H_RAY), exp(-h / H_MIE), ozoneD(h)) * ds;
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
void main() {
  float cp = cos(uPitch), sp = sin(uPitch);
  vec2 xy = vUv * 2. - 1.;
  float rx = xy.x * uTv * uAspect, ry = xy.y * uTv;
  vec3 d = normalize(vec3(rx, sp + ry * cp, cp - ry * sp));
  float az = degrees(atan(d.x, d.z)), el = degrees(asin(clamp(d.y, -1., 1.)));
  // Which hill (nearest first) covers this pixel?
  int hill = -1;
  for (int k = 3; k >= 0; k--) { if (hill < 0 && el < ridge(k, az)) hill = k; }
  float L[16]; float T[16];
  float tMax = hill >= 0 ? uHillD[hill] : 1e9;
  light(d, tMax, L, T);
  vec3 xyz = vec3(0);
  float cosS = max(0., uSun.y) * .5;
  float sunA = acos(clamp(dot(d, uSun), -1., 1.));
  bool sunDisk = hill < 0 && sunA < radians(uSunSize);
  for (int k = 0; k < 16; k++) {
    float v = L[k];
    if (hill >= 0) v += T[k] * (LEAF[k] / PI) * (uSunG[k] * cosS + uSkyE[k]);
    if (sunDisk) v += T[k] * SUN[k] * 4.0e3;
    xyz += v * vec3(WX[k], WY[k], WZ[k]);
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
