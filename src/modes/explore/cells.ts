// Voronoi cells in colour space. Each cell holds the colours nearest to its seed, so the cells' shapes show how a
// colour measure judges "near". Used by Shapes for the 3D solids (a GPU shader on the gamut's skin and its cut faces)
// and the 2D territory map (the same measures, on the CPU). The JS and GLSL measures below are kept line for line
// alike, so a wall drawn in 3D and in 2D falls in the same place.
//   Weighted (power) cells: distance² − w. A seed with more weight pushes its walls out (a colour's share).
//   Stretched cells: the lightness axis is scaled before measuring, so lightness counts more (layers of value) or
//   less (columns of hue).
import * as THREE from 'three'
import { UNROLL_GLSL } from './unroll'
import { CVD_MATRICES, CVD_TRITAN_PLANE, type Rgb, type Vision } from '../../engine'

export type V3 = [number, number, number]
export type Metric = 'rgb' | 'hsv' | 'lab' | 'oklab'
export const METRICS: [Metric, string][] = [['rgb', 'Screen RGB'], ['hsv', 'HSV'], ['lab', 'CIELAB'], ['oklab', 'OKLab']]
export const METRIC_INDEX: Record<Metric, number> = { rgb: 0, hsv: 1, lab: 2, oklab: 3 }

// ---- Colour maths, mirrored in the shader ----
const lin1 = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
const enc1 = (c: number) => { const x = Math.min(1, Math.max(0, c)); return x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055 }
export const toLin = (c: Rgb): V3 => [lin1(c[0]), lin1(c[1]), lin1(c[2])]
export const toGamma = (c: V3): Rgb => [enc1(c[0]), enc1(c[1]), enc1(c[2])]
export function oklabOfLin([r, g, b]: V3): V3 {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s]
}
export function linOfOklab([L, a, b]: V3): V3 {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3, m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3, s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3
  return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s]
}
export const linOfXyz = ([X, Y, Z]: V3): V3 => [3.2404542 * X - 1.5371385 * Y - 0.4985314 * Z, -0.969266 * X + 1.8760108 * Y + 0.041556 * Z, 0.0556434 * X - 0.2040259 * Y + 1.0572252 * Z]
function labOfLin([r, g, b]: V3): V3 {
  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116)
  const fx = f((0.4124564 * r + 0.3575761 * g + 0.1804375 * b) / 0.95047), fy = f(0.2126729 * r + 0.7151522 * g + 0.072175 * b), fz = f((0.0193339 * r + 0.119192 * g + 0.9503041 * b) / 1.08883)
  return [1.16 * fy - 0.16, 5 * (fx - fy), 2 * (fy - fz)] // CIELAB / 100
}
function hsvM([r, g, b]: Rgb): V3 {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn
  let h = 0
  if (d > 1e-6) h = mx === r ? (((g - b) / d) % 6 + 6) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4
  h *= Math.PI / 3
  const s = mx > 0 ? d / mx : 0
  return [mx, s * Math.cos(h), s * Math.sin(h)]
}
/** A colour's place under a measure, as (lightness-like axis, two colour axes). Stretch scales the first. */
export function metricOf(m: Metric, rgb: Rgb): V3 {
  const [r, g, b] = rgb
  if (m === 'rgb') return [(r + g + b) * 0.5773503, (2 * r - g - b) * 0.4082483, (g - b) * 0.7071068]
  if (m === 'hsv') return hsvM(rgb)
  const lin = toLin(rgb)
  return m === 'lab' ? labOfLin(lin) : oklabOfLin(lin)
}

// ---- Seeds ----
export interface Seed { rgb: Rgb; pull: number }
/** Farthest-point sampling: each new seed is the candidate farthest from every seed so far. Even spacing in the
 *  measure, whatever the candidates' density, and the same seeds every time. */
export function evenSeeds(cands: Rgb[], metric: Metric, n: number): Rgb[] {
  if (!cands.length) return []
  const pts = cands.map((c) => metricOf(metric, c))
  const mean: V3 = [0, 0, 0]
  for (const p of pts) { mean[0] += p[0] / pts.length; mean[1] += p[1] / pts.length; mean[2] += p[2] / pts.length }
  const d2 = (p: V3, q: V3) => (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2
  let first = 0
  pts.forEach((p, i) => { if (d2(p, mean) > d2(pts[first] as V3, mean)) first = i })
  const out = [first]
  const near = pts.map((p) => d2(p, pts[first] as V3))
  while (out.length < Math.min(n, pts.length)) {
    let best = 0
    for (let i = 1; i < near.length; i++) if ((near[i] as number) > (near[best] as number)) best = i
    out.push(best)
    const q = pts[best] as V3
    for (let i = 0; i < near.length; i++) near[i] = Math.min(near[i] as number, d2(pts[i] as V3, q))
  }
  return out.map((i) => cands[i] as Rgb)
}

/** Seeds placed for measuring: stretched coordinates and power weights (pull × typical spacing²). */
export function placeSeeds(seeds: Seed[], metric: Metric, stretch: number): { at: V3[]; w: number[] } {
  const at = seeds.map((s) => { const p = metricOf(metric, s.rgb); return [p[0] * stretch, p[1], p[2]] as V3 })
  let sum = 0, k = 0
  at.forEach((p, i) => {
    let best = Infinity
    at.forEach((q, j) => { if (i !== j) best = Math.min(best, (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2) })
    if (Number.isFinite(best)) { sum += Math.sqrt(best); k++ }
  })
  const D = k ? sum / k : 0.2
  return { at, w: seeds.map((s) => 0.25 * s.pull * D * D) } // a full pull moves a wall about an eighth of the spacing
}

// ---- The shaders ----
// One fragment program draws both the solid's skin (colour from the surface's own exact formula, interpolated
// only where it is exact: linear across each RGB-cube face) and the knife plane (colour from the inverse model
// map at every pixel, so a cut at any angle is exact). Cells, seams and value lines are worked out per pixel
// and sized with screen derivatives, so they stay one crisp line wide at any zoom.
export const MAXS = 64
const GLSL_RGB_AT = /* glsl */ `
vec3 hsv2rgb(float h, float s, float v) { vec3 k = mod(vec3(5.0, 3.0, 1.0) + h / 60.0, 6.0); return v - v * s * clamp(min(k, 4.0 - k), 0.0, 1.0); }
vec3 hsl2rgb(float h, float s, float l) { float a = s * min(l, 1.0 - l); vec3 k = mod(vec3(0.0, 8.0, 4.0) + h / 30.0, 12.0); return l - a * clamp(min(k - 3.0, 9.0 - k), -1.0, 1.0); }
vec3 labToLin(vec3 lab) {
  float fy = (lab.x + 16.0) / 116.0; vec3 f = vec3(fy + lab.y / 500.0, fy, fy - lab.z / 200.0);
  vec3 t = mix((f - 16.0 / 116.0) / 7.787, f * f * f, step(vec3(0.2068966), f));
  return mat3(3.2404542, -0.9692660, 0.0556434, -1.5371385, 1.8760108, -0.2040259, -0.4985314, 0.0415560, 1.0572252) * (t * vec3(0.95047, 1.0, 1.08883));
}
vec3 pushOut(vec3 c, float e) { float lo = min(min(c.r, c.g), c.b), hi = max(max(c.r, c.g), c.b); return lo <= 1.0 - hi ? c - e : c + e; }
vec3 rgbAtPos(vec3 p) {
  if (uModel <= 1) {
    float S = (p.y + 1.0) * 1.5, A = p.x * 2.1213203, C = p.z * 1.2247449;
    float r = (S + A) / 3.0; vec3 c = vec3(r, (S - r + C) * 0.5, (S - r - C) * 0.5);
    return uModel == 0 ? c : 1.0 - c;
  }
  float h = degrees(atan(p.z, p.x)); if (h < 0.0) h += 360.0;
  float rad = length(p.xz);
  // Round models: beyond the side wall, push the colour out of range by the distance past the wall, so the solid's
  // edge is clean even where every saturation is the same colour (black at the bottom, white at HSL's top).
  if (uModel == 2) { float v = (p.y + 1.0) * 0.5, k = 0.95; return pushOut(hsv2rgb(h, clamp(rad / k, 0.0, 1.0), v), 2.0 * max(0.0, rad - k)); }
  if (uModel == 3) { float v = (p.y + 1.0) * 0.5, k = 0.95 * max(v, 0.0); return pushOut(hsv2rgb(h, k > 1e-5 ? clamp(rad / k, 0.0, 1.0) : 0.0, v), 2.0 * max(0.0, rad - k)); }
  if (uModel == 4) { float l = (p.y + 1.0) * 0.5, k = 0.95 * max(0.0, 1.0 - abs(2.0 * l - 1.0)); return pushOut(hsl2rgb(h, k > 1e-5 ? clamp(rad / k, 0.0, 1.0) : 0.0, l), 2.0 * max(0.0, rad - k)); }
  if (uModel == 5) return toEncExt(labToLin(vec3((p.y + 1.0) * 50.0, p.x * 110.0, p.z * 110.0)));
  return toEncExt(linOfOklab(vec3((p.y + 1.0) * 0.5, p.x / 3.3, p.z / 3.3)));
}`

const vert = /* glsl */ `
${UNROLL_GLSL}
#ifndef PLANE
attribute vec3 rgb;
#endif
varying vec3 vRgb;
varying vec3 vPos;
void main() {
#ifndef PLANE
  vRgb = rgb;
#else
  vRgb = vec3(0.0);
#endif
  vec4 w = modelMatrix * vec4(position, 1.0);
  vPos = w.xyz;
#ifndef PLANE
  w.xyz = unroll(w.xyz);
#endif
  gl_Position = projectionMatrix * viewMatrix * w;
}`
const frag = /* glsl */ `
#define MAXS ${MAXS}
uniform vec4 uSeed[MAXS];
uniform vec3 uCol[MAXS];
uniform int uCount;
uniform int uMetric;
uniform int uModel;
uniform float uStretch;
uniform float uFlat;
uniform float uSeams;
uniform float uIso;
uniform float uSquint;
uniform float uCut;
uniform vec4 uPlane;
uniform float uSeamPx;
uniform vec3 uGap;
uniform float uGrid; // over 0: fine cells, one jittered seed in every box of a grid this wide
// Colour-vision simulation, the engine's own maths (Viénot et al. 1999 for protan and deutan; Brettel's two planes for
// tritan): 0 normal, 1 one matrix, 2 tritan, 3 luminance only.
uniform int uVision;
uniform vec3 uVa0; uniform vec3 uVa1; uniform vec3 uVa2;
uniform vec3 uVb0; uniform vec3 uVb1; uniform vec3 uVb2;
uniform vec3 uVn;
varying vec3 vRgb;
varying vec3 vPos;
vec3 toLin(vec3 c) { return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(vec3(0.04045), c)); }
vec3 toEnc(vec3 c) { c = clamp(c, 0.0, 1.0); return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), c)); }
vec3 toEncExt(vec3 c) { vec3 a = abs(c); return sign(c) * mix(a * 12.92, 1.055 * pow(a, vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), a)); }
vec3 cbrt3(vec3 v) { return sign(v) * pow(abs(v), vec3(1.0 / 3.0)); }
vec3 oklab(vec3 lin) {
  vec3 lms = cbrt3(mat3(0.4122214708, 0.2119034982, 0.0883024619, 0.5363325363, 0.6806995451, 0.2817188376, 0.0514459929, 0.1073969566, 0.6299787005) * lin);
  return mat3(0.2104542553, 1.9779984951, 0.0259040371, 0.7936177850, -2.4285922050, 0.7827717662, -0.0040720468, 0.4505937099, -0.8086757660) * lms;
}
vec3 linOfOklab(vec3 lab) {
  vec3 lms = mat3(1.0, 1.0, 1.0, 0.3963377774, -0.1055613458, -0.0894841775, 0.2158037573, -0.0638541728, -1.2914855480) * lab;
  lms = lms * lms * lms;
  return mat3(4.0767416621, -1.2684380046, -0.0041960863, -3.3077115913, 2.6097574011, -0.7034186147, 0.2309699292, -0.3413193965, 1.7076147010) * lms;
}
vec3 cielab(vec3 lin) {
  vec3 xyz = (mat3(0.4124564, 0.2126729, 0.0193339, 0.3575761, 0.7151522, 0.1191920, 0.1804375, 0.0721750, 0.9503041) * lin) / vec3(0.95047, 1.0, 1.08883);
  vec3 f = mix(7.787 * xyz + 16.0 / 116.0, cbrt3(xyz), step(vec3(0.008856), xyz));
  return vec3(1.16 * f.y - 0.16, 5.0 * (f.x - f.y), 2.0 * (f.y - f.z));
}
vec3 hsvm(vec3 c) {
  float mx = max(c.r, max(c.g, c.b)), mn = min(c.r, min(c.g, c.b)), d = mx - mn, h = 0.0;
  if (d > 1e-6) { if (mx == c.r) h = mod((c.g - c.b) / d, 6.0); else if (mx == c.g) h = (c.b - c.r) / d + 2.0; else h = (c.r - c.g) / d + 4.0; }
  h *= 1.0471975512;
  float s = mx > 0.0 ? d / mx : 0.0;
  return vec3(mx, s * cos(h), s * sin(h));
}
vec3 measure(vec3 c, vec3 lin) {
  if (uMetric == 0) return vec3((c.r + c.g + c.b) * 0.5773503, (2.0 * c.r - c.g - c.b) * 0.4082483, (c.g - c.b) * 0.7071068);
  if (uMetric == 1) return hsvm(c);
  if (uMetric == 2) return cielab(lin);
  return oklab(lin);
}
${GLSL_RGB_AT}
// Fine cells: a pixel asks only the 27 boxes round it, so thirty thousand cells cost what thirty do.
vec3 jitter(vec3 b) { vec3 q = vec3(dot(b, vec3(127.1, 311.7, 74.7)), dot(b, vec3(269.5, 183.3, 246.1)), dot(b, vec3(113.5, 271.9, 124.6))); return b + 0.5 + (fract(sin(q) * 43758.5453) - 0.5) * 0.75; }
/** The screen colour at a place in the measure (outside 0..1 when no screen has it). */
vec3 colourOf(vec3 m) {
  if (uMetric == 0) return m.x * vec3(0.5773503) + m.y * 0.4082483 * vec3(2.0, -1.0, -1.0) + m.z * 0.7071068 * vec3(0.0, 1.0, -1.0);
  if (uMetric == 1) { float s = length(m.yz), h = degrees(atan(m.z, m.y)); return pushOut(hsv2rgb(h < 0.0 ? h + 360.0 : h, min(s, 1.0), m.x), max(0.0, s - 1.0)); }
  if (uMetric == 2) return toEncExt(labToLin(m * 100.0));
  return toEncExt(linOfOklab(m));
}
float beyond(vec3 c) { return max(-min(min(c.r, c.g), c.b), max(max(c.r, c.g), c.b) - 1.0); }
/** A seed just outside the solid shows the nearest colour toward grey that a screen has. */
vec3 seedColour(vec3 s) {
  vec3 m = s / vec3(uStretch, 1.0, 1.0);
  m.x = clamp(m.x, 0.0, uMetric == 0 ? 1.7320508 : 1.0);
  vec3 c = colourOf(m);
  if (beyond(c) > 1e-3) { float lo = 0.0, hi = 1.0; for (int i = 0; i < 9; i++) { float t = 0.5 * (lo + hi); if (beyond(colourOf(vec3(m.x, m.yz * t))) > 1e-3) hi = t; else lo = t; } c = colourOf(vec3(m.x, m.yz * lo)); }
  return clamp(c, 0.0, 1.0);
}
void main() {
#ifdef PLANE
  vec3 raw = rgbAtPos(vPos);
  // Keep only the inside, to half a pixel: a fixed tolerance would let a smear through near black, where values barely change.
  float e = min(min(min(raw.r, raw.g), raw.b), 1.0 - max(max(raw.r, raw.g), raw.b));
  if (e < -0.6 * fwidth(e)) discard;
  vec3 c = clamp(raw, 0.0, 1.0);
#else
  vec3 c = clamp(vRgb, 0.0, 1.0);
#endif
  vec3 lin = toLin(c);
  vec3 x = measure(c, lin) * vec3(uStretch, 1.0, 1.0);
  // How the measure changes per screen pixel, in each screen direction (taken before any discard).
  vec3 xdx = dFdx(x), xdy = dFdy(x);
  float Y = dot(lin, vec3(0.2126, 0.7152, 0.0722));
  float Lstar = Y > 0.008856 ? 116.0 * pow(Y, 1.0 / 3.0) - 16.0 : 903.3 * Y;
  float isoW = max(1e-5, fwidth(Lstar));
#ifndef PLANE
  if (uCut > 0.5 && dot(vPos, uPlane.xyz) > uPlane.w) discard;
#endif
  vec3 fill;
  float seam;
  if (uGrid > 0.0) {
    vec3 q = x / uGrid, b = floor(q), best = q, box = b;
    float m = 1e9, wall = 1e9;
    for (int i = -1; i < 2; i++) for (int j = -1; j < 2; j++) for (int k = -1; k < 2; k++) { vec3 t = b + vec3(i, j, k), o = jitter(t), d = o - q; float e = dot(d, d); if (e < m) { m = e; best = o; box = t; } }
    vec3 un = vec3(1.0, 0.0, 0.0);
    for (int i = -1; i < 2; i++) for (int j = -1; j < 2; j++) for (int k = -1; k < 2; k++) {
      vec3 t = b + vec3(i, j, k);
      if (t == box) continue;
      vec3 o = jitter(t), n = normalize(o - best); float e = dot(0.5 * (best + o) - q, n);
      if (e < wall) { wall = e; un = n; }
    }
    float px = max(1e-7, length(vec2(dot(xdx, un), dot(xdy, un))) / uGrid); // one screen pixel, in cells
    // Seams give way when cells are a few pixels wide, or they would grey the picture.
    seam = uSeams * (1.0 - smoothstep(uSeamPx, uSeamPx + 1.0, wall / px)) * (1.0 - smoothstep(0.07, 0.16, px));
    fill = mix(c, seedColour(best * uGrid), uFlat);
  } else {
  float p1 = 1e9, p2 = 1e9;
  int i1 = 0, i2 = 0;
  for (int i = 0; i < MAXS; i++) {
    if (i >= uCount) break;
    vec3 d = x - uSeed[i].xyz;
    float p = dot(d, d) - uSeed[i].w;
    if (p < p1) { p2 = p1; i2 = i1; p1 = p; i1 = i; } else if (p < p2) { p2 = p; i2 = i; }
  }
  // Distance to the wall between the two nearest seeds, measured in screen pixels along the wall's own normal, so a
  // gap is the same width everywhere, even on a surface seen at a slant.
  vec3 d12 = uSeed[i2].xyz - uSeed[i1].xyz;
  float len12 = max(1e-6, length(d12));
  float wall = (p2 - p1) / (2.0 * len12);
  vec3 un = d12 / len12;
  float wpx = wall / max(1e-7, length(vec2(dot(xdx, un), dot(xdy, un))));
  seam = uSeams * (uCount > 1 ? 1.0 - smoothstep(uSeamPx, uSeamPx + 1.0, wpx) : 0.0);
  fill = mix(c, uCol[i1], uFlat);
  }
  if (uVision > 0) {
    vec3 l = toLin(clamp(fill, 0.0, 1.0));
    vec3 o = l;
    if (uVision == 3) o = vec3(dot(l, vec3(0.2126, 0.7152, 0.0722)));
    else if (uVision == 2 && dot(l, uVn) < 0.0) o = vec3(dot(uVb0, l), dot(uVb1, l), dot(uVb2, l));
    else o = vec3(dot(uVa0, l), dot(uVa1, l), dot(uVa2, l));
    fill = toEnc(o);
  }
  if (uSquint > 0.5) fill = toEnc(vec3(dot(toLin(fill), vec3(0.2126, 0.7152, 0.0722))));
  // No shading: colour is the subject, so every pixel shows its exact colour.
  float iso = uIso * (1.0 - smoothstep(0.35, 1.25, abs(mod(Lstar + 5.0, 10.0) - 5.0) / isoW));
  fill = mix(fill, vec3(Lstar > 55.0 ? 0.0 : 1.0), iso * 0.32);
  fill = mix(fill, uGap, seam); // cells meet with a gap of the page colour, not a dark line
  gl_FragColor = vec4(fill, 1.0);
}`

export function cellMaterial(plane: boolean): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: vert,
    fragmentShader: frag,
    defines: plane ? { PLANE: '' } : {},
    side: THREE.DoubleSide,
    uniforms: {
      uSeed: { value: Array.from({ length: MAXS }, () => new THREE.Vector4()) },
      uCol: { value: Array.from({ length: MAXS }, () => new THREE.Vector3()) },
      uCount: { value: 0 }, uMetric: { value: 3 }, uModel: { value: 6 }, uStretch: { value: 1 }, uFlat: { value: 1 }, uSeams: { value: 1 }, uIso: { value: 0 },
      uSquint: { value: 0 }, uCut: { value: 0 }, uPlane: { value: new THREE.Vector4(0, 1, 0, 2) }, uSeamPx: { value: 0.95 },
      uGap: { value: new THREE.Vector3(0.9, 0.9, 0.9) },
      uGrid: { value: 0 }, uUnroll: { value: 0 },
      uVision: { value: 0 },
      uVa0: { value: new THREE.Vector3(1, 0, 0) }, uVa1: { value: new THREE.Vector3(0, 1, 0) }, uVa2: { value: new THREE.Vector3(0, 0, 1) },
      uVb0: { value: new THREE.Vector3(1, 0, 0) }, uVb1: { value: new THREE.Vector3(0, 1, 0) }, uVb2: { value: new THREE.Vector3(0, 0, 1) },
      uVn: { value: new THREE.Vector3(0, 0, 0) },
    },
  })
}

// ---- The skin: the six faces of the RGB cube, every colour on the gamut's surface ----
export interface Grid { rgb: Float32Array; index: Uint32Array }
/** Faces are gridded finely enough that the flat pieces sit within a hundredth of a pixel of the true curved
 *  surface even at the closest zoom (a chord of s pixels on a radius of R pixels bows s²/8R). */
export function skinGrid(G: number): Grid {
  const rgb: number[] = [], index: number[] = []
  for (let axis = 0; axis < 3; axis++) for (const v of [0, 1]) {
    const off = rgb.length / 3
    for (let i = 0; i <= G; i++) for (let j = 0; j <= G; j++) {
      const c = [0, 0, 0]; c[axis] = v; c[(axis + 1) % 3] = i / G; c[(axis + 2) % 3] = j / G
      rgb.push(c[0] as number, c[1] as number, c[2] as number)
    }
    for (let i = 0; i < G; i++) for (let j = 0; j < G; j++) {
      const a = off + i * (G + 1) + j, b = a + 1, c = a + G + 1, d = c + 1
      index.push(a, c, b, b, c, d)
    }
  }
  return { rgb: Float32Array.from(rgb), index: Uint32Array.from(index) }
}

/** The skin sampled by hue (every degree, with the cube's edges at 0, 60, 120… exact) and by a path that runs
 *  black → pure hue → white (t 0..2). Every grid cell lies on one face of the RGB cube, so colours interpolate exactly,
 *  and the round models come out whole: black and white are poles, so HSV's bottom and top discs, the cone's tip
 *  and HSL's two tips are drawn as fans of thin pieces instead of a few stretched ones. */
export function hueSkin(H = 360, T = 128): Grid {
  const rgb: number[] = [], index: number[] = []
  const pure = (h: number): [number, number, number] => {
    const f = (n: number) => { const k = (n + h / 60) % 6; return 1 - Math.max(0, Math.min(k, 4 - k, 1)) }
    return [f(5), f(3), f(1)]
  }
  for (let i = 0; i <= H; i++) {
    const p = pure((i % H) * (360 / H))
    for (let j = 0; j <= 2 * T; j++) {
      const t = j / T
      if (t <= 1) rgb.push(p[0] * t, p[1] * t, p[2] * t)
      else { const u = t - 1; rgb.push(p[0] + (1 - p[0]) * u, p[1] + (1 - p[1]) * u, p[2] + (1 - p[2]) * u) }
    }
  }
  const R = 2 * T + 1
  for (let i = 0; i < H; i++) for (let j = 0; j < 2 * T; j++) {
    const a = i * R + j, b = a + 1, c = a + R, d = c + 1
    index.push(a, c, b, b, c, d)
  }
  return { rgb: Float32Array.from(rgb), index: Uint32Array.from(index) }
}

/** The skin as a mesh whose vertices are colours, flown between colour models. Unlit: every pixel is its exact colour. */
export class ColourMesh {
  readonly mesh: THREE.Mesh
  readonly mat: THREE.ShaderMaterial
  readonly geo = new THREE.BufferGeometry()
  private from: Float32Array
  private to: Float32Array
  private now: Float32Array
  constructor(public grid: Grid) {
    const n = grid.rgb.length
    this.from = new Float32Array(n); this.to = new Float32Array(n); this.now = new Float32Array(n)
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.now, 3))
    this.geo.setAttribute('rgb', new THREE.BufferAttribute(grid.rgb, 3))
    this.geo.setIndex(new THREE.BufferAttribute(grid.index, 1))
    this.mat = cellMaterial(false)
    this.mesh = new THREE.Mesh(this.geo, this.mat)
    this.mesh.frustumCulled = false
  }
  aim(posOf: (rgb: Rgb) => V3, jump: boolean) {
    this.from.set(this.now)
    const c = this.grid.rgb
    for (let i = 0; i < c.length; i += 3) { const p = posOf([c[i] as number, c[i + 1] as number, c[i + 2] as number]); this.to[i] = p[0]; this.to[i + 1] = p[1]; this.to[i + 2] = p[2] }
    if (jump) { this.from.set(this.to); this.place(1) }
  }
  place(e: number) {
    for (let i = 0; i < this.now.length; i++) this.now[i] = (this.from[i] as number) + ((this.to[i] as number) - (this.from[i] as number)) * e
    ;(this.geo.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true
    this.geo.computeBoundingSphere()
  }
}

/** Sets a material's colour-vision uniforms from the engine's matrices, so the 3D view and the engine agree. */
export function setVision(m: THREE.ShaderMaterial, vision: Vision) {
  const U = (k: string) => m.uniforms[k] as THREE.IUniform
  const rows = (mat: readonly (readonly number[])[], a: string) => mat.forEach((r, i) => (U(`${a}${i}`).value as THREE.Vector3).set(r[0] ?? 0, r[1] ?? 0, r[2] ?? 0))
  const M = CVD_MATRICES
  U('uVision').value = vision === 'normal' ? 0 : vision === 'achroma' ? 3 : vision === 'tritan' ? 2 : 1
  if (vision === 'protan') rows(M.VIENOT_PROTAN, 'uVa')
  else if (vision === 'deutan') rows(M.VIENOT_DEUTAN, 'uVa')
  else if (vision === 'tritan') {
    // The engine uses TRITAN_1 where l · n >= 0 and TRITAN_2 otherwise.
    rows(M.TRITAN_1, 'uVa'); rows(M.TRITAN_2, 'uVb')
    ;(U('uVn').value as THREE.Vector3).set(...CVD_TRITAN_PLANE)
  }
}
