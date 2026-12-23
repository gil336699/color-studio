// A living coat that fills the screen, grown on the GPU by Gray–Scott reaction–diffusion. Two chemicals spread: V feeds
// on U (U + 2V → 3V), U is refilled at the feed rate F and V removed at F + k. Du 0.2097 and Dv 0.105 per step are
// Pearson's 1993 grid exactly, so the published F–k maps apply here (note 27, §1.2). The edges wrap round (a torus),
// so the coat has no border and can be tiled without seams.
//
// Every cell reads one number, its place s along the path of animals, and takes F, k, mark size, stripe pull and skin
// from there. A slow wave moves s across the coat, and a slow pulse nudges F and k, so the coat never quite stops.
// Colour is the chemistry: the palette's colours are laid along the amount of V, cut so each covers its share.
import type { Oklab } from '../engine'
import { filledState, type Stop } from './coat-path'

export interface Look {
  /** Place along the path (0 … stops − 1). */
  readonly s: number
  /** How far the slow wave moves s each way. */
  readonly wave: number
  /** Seconds, for the wave and the pulse. Frozen (0) with reduced motion. */
  readonly t: number
  /** The chemistry's slow pulse is on. */
  readonly pulse: boolean
  /** The palette from the ground (least V) to the mark (most V), OKLab, at most 12. */
  readonly colours: readonly Oklab[]
  /** The amounts of V where each colour gives way to the next (one fewer than the colours). */
  readonly cuts: readonly number[]
  /** How many copies of the coat fit across the screen (1 = as grown; more = smaller, toward feather scale). */
  readonly tiles: number
  /** Linear sRGB of what the pattern looks like once it is too fine to see, and how much of it shows. */
  readonly nano: readonly [number, number, number]
  readonly nanoMix: number
  /** Show only the chemistry, as greys (more V is darker). */
  readonly grey: boolean
  /** A generated animal's extra rules (plates, stripe direction, colour shift, speckles), or none. */
  readonly genome?: GenomeLook | null
}

/** What a generated animal adds to the chemistry and the colours. */
export interface GenomeLook {
  /** Stripes run at this angle (radians) instead of along the gently curving field; null keeps the curve. */
  readonly angle: number | null
  /** 0–1: how much of the set angle to use (1 if left out); a walk eases it in and out. */
  readonly angleW?: number
  /** 0–1: how far stripes turn to run along the nearest plate edge, ring inside ring (needs plates). */
  readonly follow: number
  /** Width in cells of a net of ground between the plates (0 = none). */
  readonly net: number
  /** 0–1: how much marks differ in size: from plate to plate, or (without plates) from place to place. */
  readonly vary: number
  /** 0–1: how far the ring round each mark is broken into pieces (a leopard's rosettes). */
  readonly breaks?: number
  /** 0–1: how much each plate's colours differ. */
  readonly tint: number
  /** The other end of a colour shift across the body (same count and order as the colours), or null. */
  readonly colours2: readonly Oklab[] | null
  /** The shift's direction (radians), or out from the middle. */
  readonly shiftAngle: number
  readonly shiftRadial: boolean
  /** 0–1: a finer copy of the pattern laid on top as speckles of the mark colour. */
  readonly fine: number
}

const MAXC = 12
/** The most stops (animals) the shaders hold. Each takes 5 of the 224 uniform vectors every WebGL 2 device has. */
export const MAX_STOPS = 32

const VS = `#version 300 es
in vec2 p; void main() { gl_Position = vec4(p, 0.0, 1.0); }`

// Shared by both shaders: where each cell sits on the path.
const PATH = `
uniform float uF[${MAX_STOPS}], uK[${MAX_STOPS}], uSc[${MAX_STOPS}], uAn[${MAX_STOPS}];
uniform int uN;
uniform float uPos, uAmp, uT;
uniform vec2 uGrid;
float sAt(vec2 g) {
  // A slow wave across the coat (40 s), plus a second, slower one at an angle, so no two minutes look alike. Whole
  // cycles across the coat, so the wave meets itself where the coat wraps (no seam at the edge or between copies).
  vec2 q = g / uGrid;
  float w = sin(6.2832 * (q.x - uT / 40.0)) * 0.7 + sin(6.2832 * (q.y - q.x - uT / 67.0) + 1.3) * 0.3;
  return clamp(uPos + uAmp * w, 0.0, float(uN - 1));
}
// A slow, uneven field from -0.5 to 0.5: patches about 60 cells across, whole cycles so it wraps with the coat.
float uneven(vec2 g) {
  vec2 q = g / uGrid * 6.2832, n = max(vec2(1.0), floor(uGrid / 62.0 + 0.5));
  float a = sin(n.x * q.x + 1.7 * sin(q.y * n.y + 0.6)) * cos(n.y * q.y + 1.3 * sin(q.x * (n.x + 1.0) + 2.1));
  float b = sin((n.x + 2.0) * q.x - (n.y + 1.0) * q.y + 0.9) * 0.6;
  return clamp((a + b) * 0.42, -0.5, 0.5);
}
// Between two stops: each animal holds its own values for a stretch round its stop, and only the middle blends.
float blendAt(float sp) { return smoothstep(0.22, 0.78, sp - floor(sp)); }
`

const STEP = `#version 300 es
precision highp float;
uniform sampler2D uS;
uniform vec4 uSeg;      // brush segment in cells
uniform float uR;       // brush radius in cells (0 = none)
uniform float uInk;     // what the brush lays down: 0.25 = pigment (a mark), 0 = a hole (the ground)
uniform vec3 uSprinkle; // chance per 3×3 block of a new pigment seed, of a hole; a random number for this step
uniform float uPulse;   // 1 = the slow pulse is on
uniform sampler2D uPl;  // plates: distance to the nearest edge (cells), plate id, edge direction
uniform int uPlOn;
uniform float uFollow, uNet, uVary, uAng, uAngW;
${PATH}
out vec4 o;
vec2 at(ivec2 q, ivec2 s) { return texelFetch(uS, (q + s) % s, 0).xy; }
float seg(vec2 p, vec2 a, vec2 b) { vec2 ab = b - a; float t = clamp(dot(p - a, ab) / max(dot(ab, ab), 1e-6), 0.0, 1.0); return length(p - a - ab * t); }
void main() {
  ivec2 s = textureSize(uS, 0), p = ivec2(gl_FragCoord.xy);
  vec2 g = vec2(p) + 0.5;
  float sp = sAt(g);
  int i = int(floor(sp)); int j = min(i + 1, uN - 1); float f = blendAt(sp);
  // The pulse stays inside what every coat on the path survives (k ± 0.0015 for spots and mazes, ± 0.001 for holes).
  float F = mix(uF[i], uF[j], f) + uPulse * 0.0004 * sin(6.2832 * uT / 23.0);
  float K = mix(uK[i], uK[j], f) + uPulse * 0.0003 * sin(6.2832 * uT / 37.0 + 1.0);
  float sc = mix(uSc[i], uSc[j], f), an = mix(uAn[i], uAn[j], f);
  vec4 pl = uPlOn == 1 ? texelFetch(uPl, p, 0) : vec4(99.0, 0.5, 1.0, 0.0);
  // Plates that differ: each grows its marks a little larger or smaller, and sits a little elsewhere on the map.
  // Without plates, the same difference runs from place to place, so spots come large here and small there.
  float own = uPlOn == 1 ? pl.y - 0.5 : uneven(g);
  sc *= 1.0 + own * uVary * (uPlOn == 1 ? 0.8 : 1.1);
  K += own * uVary * (uPlOn == 1 ? 0.002 : -0.0022);
  // Smaller than half size the reactions would outrun the grid (they speed up as marks shrink), so it stops there.
  sc = clamp(sc, 0.5, 2.7);
  // Mark size: the pattern's spacing grows with √(D / reaction rate). Smaller marks: slow diffusion first (stable), then
  // speed up reactions. Bigger marks (a generated animal's scale above 1): diffusion is already at the grid's limit
  // (0.2097 × 1.19 = 0.25), so slow the reactions instead.
  float sc2 = sc * sc, ds = clamp(sc2, 0.5, 1.0), rr = ds / sc2;
  vec4 cell = texelFetch(uS, p, 0);
  vec2 c0 = cell.xy;
  // z: how firmly a drawn stroke is still held (1 when drawn, fading over about 10 s); w: what it holds.
  vec2 e = at(p + ivec2(1, 0), s), w = at(p - ivec2(1, 0), s), n = at(p + ivec2(0, 1), s), so = at(p - ivec2(0, 1), s);
  vec2 ne = at(p + ivec2(1, 1), s), nw = at(p + ivec2(-1, 1), s), se = at(p + ivec2(1, -1), s), sw = at(p + ivec2(-1, -1), s);
  vec2 uxx = e + w - 2.0 * c0, uyy = n + so - 2.0 * c0, uxy = (ne - nw - se + sw) * 0.25;
  // Stripe direction: a gently curving field, so stripes sweep like a zebra's flank instead of running ruler-straight.
  vec2 q = g / uGrid;
  // Whole cycles across the coat, so stripes run on across the wrap instead of snapping at a seam.
  // A set direction still wavers a little (real stripes bend and fork), periodic so the tile has no seam.
  float a = 1.35 + 0.55 * sin(6.2832 * (q.x + q.y) + uT * 0.02) + 0.3 * sin(6.2832 * (q.y - q.x) - uT * 0.015);
  if (uAngW > 0.0) {
    // A set direction (blended in by weight, so a walk between animals turns the stripes instead of snapping them).
    // Doubled angles, since a direction and its opposite stretch alike.
    float b = uAng + 0.16 * sin(6.2832 * (q.x + 2.0 * q.y) + uT * 0.01) + 0.1 * sin(6.2832 * (3.0 * q.x - q.y));
    vec2 m = mix(vec2(cos(2.0 * a), sin(2.0 * a)), vec2(cos(2.0 * b), sin(2.0 * b)), uAngW);
    a = 0.5 * atan(m.y, m.x);
  }
  vec2 d = vec2(cos(a), sin(a));
  if (uPlOn == 1 && uFollow > 0.0) {
    // Turn toward the nearest plate edge. A direction and its opposite stretch alike, so blend the doubled angles.
    vec2 d2 = vec2(d.x * d.x - d.y * d.y, 2.0 * d.x * d.y), t2 = vec2(pl.z * pl.z - pl.w * pl.w, 2.0 * pl.z * pl.w);
    vec2 m = mix(d2, t2, uFollow);
    float h = 0.5 * atan(m.y, m.x);
    d = vec2(cos(h), sin(h));
  }
  // U spreads the same way in every direction; V spreads faster along d than across it (normalised so the fastest
  // direction keeps the plain rate, stable at dt 1). Stretching only V gives stripes along d.
  float Lu = uxx.x + uyy.x;
  float Lv = (uxx.y + uyy.y + an * (d.x * d.x * uxx.y + 2.0 * d.x * d.y * uxy.y + d.y * d.y * uyy.y)) / (1.0 + an);
  float r = c0.x * c0.y * c0.y;
  vec2 c = c0 + vec2(0.2097 * ds * Lu + rr * (-r + F * (1.0 - c0.x)), 0.105 * ds * Lv + rr * (r - (F + K) * c0.y));
  // A net of ground between the plates: nothing grows within uNet cells of an edge.
  if (uPlOn == 1 && uNet > 0.0) c.y *= smoothstep(uNet * 0.5, uNet, pl.x);
  if (uR > 0.0) {
    vec2 sz = vec2(s);
    vec2 gp = g;
    // The brush wraps with the coat.
    vec2 m = (uSeg.xy + uSeg.zw) * 0.5;
    gp += sz * floor((m - gp) / sz + 0.5);
    if (seg(gp, uSeg.xy, uSeg.zw) < uR) cell.zw = vec2(1.0, uInk);
  }
  // A stroke stays while it is held, then lets go and heals into the pattern, as skin does.
  if (cell.z > 0.0) c = mix(c, vec2(1.0 - 2.0 * cell.w, cell.w), smoothstep(0.0, 0.3, cell.z));
  float hold = max(0.0, cell.z - 1.0 / 7000.0);
  // New cells now and then, so a coat that has drifted (died out, or filled in) finds its way back to its pattern.
  if (uSprinkle.x + uSprinkle.y > 0.0) {
    // Round drops, one chance per 6 x 6 block (4 x the old 3 x 3 chance, so as many drops land), each at a random
    // place in its block: no square holes.
    vec2 b = floor(g / 6.0) + uSprinkle.z;
    float h = fract(sin(dot(b, vec2(12.9898, 78.233))) * 43758.5453);
    vec2 at = (floor(g / 6.0) + 0.25 + 0.5 * fract(sin(vec2(dot(b, vec2(39.3, 11.7)), dot(b, vec2(73.1, 52.9)))) * 43758.5453)) * 6.0;
    // Bigger marks need bigger seeds to take hold (a generated animal's scale above 1).
    if (distance(g, at) < (sc > 1.0 ? 2.6 * sc : 1.8)) {
      if (h < 4.0 * uSprinkle.x) c = vec2(0.5, 0.25);
      else if (h > 1.0 - 4.0 * uSprinkle.y) c = vec2(1.0, 0.0);
    }
  }
  o = vec4(clamp(c, 0.0, 1.0), hold, cell.w);
}`

const SHOW = `#version 300 es
precision highp float;
uniform sampler2D uS;
uniform vec2 uView;      // canvas size in px
uniform float uCellPx;   // px per cell at one tile
uniform float uTiles;
uniform vec4 uSkin[${MAX_STOPS}];
uniform int uPalN;
uniform vec3 uPal[${MAXC}];    // OKLab, ground first
uniform float uCut[${MAXC - 1}];
uniform vec3 uNano;      // linear sRGB
uniform float uNanoMix;
uniform int uGrey;
uniform float uBreath;
uniform sampler2D uPl;
uniform int uPlOn, uShiftOn, uShiftRadial;
uniform float uTint, uFine, uBreaks;
uniform vec2 uShiftDir;
uniform vec3 uPal2[${MAXC}];
${PATH}
out vec4 o;
vec2 bil(vec2 g) {
  vec2 f = g - 0.5; vec2 fl = floor(f); vec2 w = f - fl; ivec2 i = ivec2(fl); ivec2 s = textureSize(uS, 0);
  vec2 a = texelFetch(uS, (i + s * 64) % s, 0).xy, b = texelFetch(uS, (i + ivec2(1, 0) + s * 64) % s, 0).xy;
  vec2 c = texelFetch(uS, (i + ivec2(0, 1) + s * 64) % s, 0).xy, d = texelFetch(uS, (i + ivec2(1, 1) + s * 64) % s, 0).xy;
  return mix(mix(a, b, w.x), mix(c, d, w.x), w.y);
}
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
vec3 labLin(vec3 c) {
  float l = c.x + 0.3963377774 * c.y + 0.2158037573 * c.z, m = c.x - 0.1055613458 * c.y - 0.0638541728 * c.z, s = c.x - 0.0894841775 * c.y - 1.291485548 * c.z;
  l = l * l * l; m = m * m * m; s = s * s * s;
  return vec3(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s);
}
vec3 toSrgb(vec3 c) { c = clamp(c, 0.0, 1.0); return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
void main() {
  vec2 px = vec2(gl_FragCoord.x, uView.y - gl_FragCoord.y);
  vec2 g = px / uCellPx * uTiles;           // grid position; the torus repeats
  vec2 gw = mod(g, uGrid);
  // Shrunk, one pixel covers several cells: average four samples so the marks don't shimmer.
  float v = bil(gw).y;
  if (uTiles > 1.3) {
    float h = 0.25 * uTiles / uCellPx;
    v = 0.25 * (bil(mod(g + vec2(h, h), uGrid)).y + bil(mod(g + vec2(-h, h), uGrid)).y + bil(mod(g + vec2(h, -h), uGrid)).y + bil(mod(g + vec2(-h, -h), uGrid)).y);
  }
  float sp = sAt(gw);
  int i = int(floor(sp)); int j = min(i + 1, uN - 1); float f = blendAt(sp);
  float aa = max(fwidth(v) * 0.75, 0.003);
  if (uBreaks > 0.0 && uPalN > 2) {
    // Broken rings: in places the ring round a mark sinks to the ground, so it reads as a few blotches round a centre.
    float gap = smoothstep(0.5, 0.62, noise(gw / 3.1 + 40.0));
    float ring = 1.0 - smoothstep(uCut[1] - 0.012, uCut[1] + 0.012, v);
    v = mix(v, min(v, uCut[0] - 0.02), gap * ring * uBreaks);
  }
  vec3 lab = uPal[0];
  for (int k = 0; k < ${MAXC - 1}; k++) { if (k >= uPalN - 1) break; lab = mix(lab, uPal[k + 1], smoothstep(uCut[k] - aa, uCut[k] + aa, v)); }
  if (uShiftOn == 1) {
    // A colour shift across the body (a shield bug's rainbow): the same bands, coloured from a second palette.
    vec3 lab2 = uPal2[0];
    for (int k = 0; k < ${MAXC - 1}; k++) { if (k >= uPalN - 1) break; lab2 = mix(lab2, uPal2[k + 1], smoothstep(uCut[k] - aa, uCut[k] + aa, v)); }
    vec2 uv = px / uView - 0.5;
    float t = uShiftRadial == 1 ? clamp(length(uv) * 1.6, 0.0, 1.0) : clamp(dot(uv, uShiftDir) + 0.5, 0.0, 1.0);
    lab = mix(lab, lab2, smoothstep(0.0, 1.0, t));
  }
  if (uPlOn == 1 && uTint > 0.0) {
    // Each plate a little different: its hue turned and its value nudged by its own number.
    float id = texelFetch(uPl, ivec2(gw) % textureSize(uPl, 0), 0).y;
    float ang = (id - 0.5) * uTint * 1.2;
    lab.yz = mat2(cos(ang), sin(ang), -sin(ang), cos(ang)) * lab.yz;
    lab.x += (fract(id * 7.31) - 0.5) * uTint * 0.08;
  }
  if (uFine > 0.0 && uPalN > 1) {
    // The same coat nearly five times finer and turned, laid on top as speckles of the mark colour (a crab's dots): well
    // under a third of a mark, so they never merge with it into cogs.
    vec2 g2 = mat2(0.8, 0.6, -0.6, 0.8) * g * 4.6;
    float v2 = bil(mod(g2, uGrid)).y;
    float c2 = uCut[uPalN - 2];
    lab = mix(lab, uPal[uPalN - 1], smoothstep(c2 - aa * 3.0, c2 + aa * 3.0, v2) * uFine);
  }
  // A breath: the colours lean a touch lighter and back, in time with the chemistry's pulse.
  lab.x += uBreath * 0.01 * sin(6.2832 * uT / 23.0);
  if (uGrey == 1) lab = vec3(0.25 + 0.7 * (1.0 - clamp(v / 0.4, 0.0, 1.0)), 0.0, 0.0);
  vec3 col = labLin(lab);
  vec4 sk = mix(uSkin[i], uSkin[j], f) * (1.0 - smoothstep(1.5, 4.0, uTiles));
  if (uGrey == 1) sk = vec4(0.0);
  // Light from the upper left on a low relief: the marks stand a little proud of the ground. Flat ground keeps its exact colour.
  vec2 hv = vec2(dFdx(v), dFdy(v)) * (4.0 + 26.0 * sk.x) / max(1.0, uTiles * 0.5);
  vec3 nrm = normalize(vec3(-hv, 1.0));
  vec3 Ld = normalize(vec3(-0.45, 0.6, 0.75));
  float dif = 0.8 + 0.2 * dot(nrm, Ld) / 0.75;
  vec3 lit = col * dif;
  if (sk.z > 0.0) { // fur: fine strands that follow the coat
    float fr = noise(px * vec2(0.85, 0.17)) * 0.6 + noise(px * 0.45) * 0.4;
    lit *= 1.0 + sk.z * (0.2 * fr - 0.1);
  }
  if (sk.w > 0.0) { // fuzz: a sea bunny's tiny bumps, each catching the light
    float b = noise(px * 0.6);
    lit *= 1.0 + sk.w * (0.22 * b - 0.11);
    lit += sk.w * 0.05 * smoothstep(0.62, 0.9, b);
  }
  if (sk.y > 0.0) { // wet or glossy: a highlight where the relief faces the light
    vec3 hh = normalize(Ld + vec3(0.0, 0.0, 1.0));
    lit += sk.y * 0.35 * pow(max(dot(nrm, hh), 0.0), 50.0) * (0.6 + 0.4 * noise(px * 0.25));
  }
  // Too fine to see: the pattern stops being marks and becomes one colour.
  vec3 outc = mix(lit, uNano, uNanoMix);
  o = vec4(toSrgb(outc), 1.0);
}`

// V of every 3rd cell each way, for measuring shares without reading the whole coat back.
const PROBE = `#version 300 es
precision highp float;
uniform sampler2D uS;
out vec4 o;
void main() { ivec2 s = textureSize(uS, 0); ivec2 p = min(ivec2(gl_FragCoord.xy) * 3, s - 1); o = vec4(texelFetch(uS, p, 0).y, 0.0, 0.0, 1.0); }`

type GL = WebGL2RenderingContext
interface Tgt { tex: WebGLTexture; fbo: WebGLFramebuffer }

export class Coat {
  readonly gl: GL
  private step!: WebGLProgram
  private show!: WebGLProgram
  private probeP!: WebGLProgram
  private buf!: WebGLBuffer
  private a: Tgt | null = null
  private b: Tgt | null = null
  private probeT: Tgt | null = null
  private pw = 0
  private ph = 0
  w = 0
  h = 0
  private stops: readonly Stop[] = []
  private look: Look | null = null
  private brushes: [number, number, number, number, number, number][] = []
  private sprinkle: [number, number] = [0, 0]
  private locs = new Map<WebGLProgram, Map<string, WebGLUniformLocation | null>>()
  private plateT: WebGLTexture | null = null
  private plateW = 0
  private plateH = 0

  /** Throws when the browser can't run it (no WebGL2, or no float render targets); the caller falls back. */
  constructor(readonly canvas: HTMLCanvasElement) {
    const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, preserveDrawingBuffer: false })
    if (!gl) throw new Error('WebGL2 is needed')
    this.gl = gl
    // A browser that can't run the coat gets its context back at once, for the flow lines that take over.
    try { this.init() } catch (e) { gl.getExtension('WEBGL_lose_context')?.loseContext(); throw e }
  }

  /** Build the GPU side: at the start, and again when a lost context comes back (then call setup() for a new coat). */
  init() {
    const gl = this.gl
    if (!gl.getExtension('EXT_color_buffer_float')) throw new Error('Float textures are needed')
    this.locs.clear()
    this.a = this.b = this.probeT = null
    this.plateT = null; this.plateW = this.plateH = 0
    this.w = this.h = 0
    this.buf = gl.createBuffer()!
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf)
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
    this.step = this.prog(STEP)
    this.show = this.prog(SHOW)
    this.probeP = this.prog(PROBE)
  }

  private prog(fs: string): WebGLProgram {
    const gl = this.gl
    const sh = (t: number, src: string) => { const s = gl.createShader(t)!; gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? 'shader'); return s }
    const p = gl.createProgram()!
    gl.attachShader(p, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs))
    gl.bindAttribLocation(p, 0, 'p'); gl.linkProgram(p)
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) ?? 'link')
    // The program keeps what it needs; the shaders can go.
    for (const s of gl.getAttachedShaders(p) ?? []) { gl.detachShader(p, s); gl.deleteShader(s) }
    return p
  }
  private u(p: WebGLProgram, n: string) {
    let m = this.locs.get(p)
    if (!m) { m = new Map(); this.locs.set(p, m) }
    if (!m.has(n)) m.set(n, this.gl.getUniformLocation(p, n))
    return m.get(n)!
  }

  private tgt(w: number, h: number, data: Float32Array | null): Tgt {
    const gl = this.gl
    const tex = gl.createTexture()!
    gl.bindTexture(gl.TEXTURE_2D, tex)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, w, h, 0, gl.RGBA, gl.FLOAT, data)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    const fbo = gl.createFramebuffer()!
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo)
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0)
    return { tex, fbo }
  }
  private free(t: Tgt | null) { if (t) { this.gl.deleteTexture(t.tex); this.gl.deleteFramebuffer(t.fbo) } }

  /** A fresh w × h coat: plain U with a scatter of V seeds everywhere, so every regime can grow from it. */
  /** A fresh coat of w × h cells: plain ground with scattered round seeds of radius r (bigger marks need bigger seeds). */
  /**
   * A new coat, w × h cells, from a scatter of round seeds. `filled`: the chemistry of a coat of pale dots. Its marks
   * fill the skin, which from a few seeds takes a minute; so it starts filled (its own steady state), with the dots open.
   */
  setup(w: number, h: number, seed: number, r = 2, filled: { f: number; k: number } | null = null) {
    for (const t of [this.a, this.b, this.probeT]) this.free(t)
    this.w = w; this.h = h
    const n = w * h
    const S = new Float32Array(n * 4)
    let rnd = seed >>> 0
    const rand = () => { rnd = (rnd + 0x6d2b79f5) >>> 0; let t = rnd; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
    const [u0, v0] = filled ? filledState(filled.f, filled.k) : [1, 0]
    for (let k = 0; k < n; k++) { S[k * 4] = u0; S[k * 4 + 1] = v0 }
    const seeds = Math.round(n / 260)
    for (let s = 0; s < seeds; s++) {
      const cx = Math.floor(rand() * w), cy = Math.floor(rand() * h)
      const R = Math.max(2, Math.round(r))
      for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) {
        if (i * i + j * j > R * R + 1) continue // round seeds, not squares
        const k = ((cy + j + h) % h) * w + ((cx + i + w) % w)
        if (filled) { S[k * 4] = 1; S[k * 4 + 1] = 0 } else { S[k * 4] = 0.5; S[k * 4 + 1] = 0.25 + rand() * 0.05 }
      }
    }
    this.a = this.tgt(w, h, S); this.b = this.tgt(w, h, S.slice())
    this.pw = Math.ceil(w / 3); this.ph = Math.ceil(h / 3)
    this.probeT = this.tgt(this.pw, this.ph, null)
  }

  setStops(stops: readonly Stop[]) {
    // Never cut a longer walk silently: every animal past the end would grow as the last one that fits.
    if (stops.length > MAX_STOPS) throw new Error(`The coat holds ${MAX_STOPS} stops, not ${stops.length}.`)
    this.stops = stops.slice()
  }

  /** Lay plates on the coat (a field from plates(), made for this coat's w × h), or take them off (null). */
  setPlates(field: Float32Array | null, w = this.w, h = this.h) {
    const gl = this.gl
    if (this.plateT) { gl.deleteTexture(this.plateT); this.plateT = null; this.plateW = this.plateH = 0 }
    if (!field || field.length !== w * h * 4) return
    const tex = gl.createTexture()!
    gl.bindTexture(gl.TEXTURE_2D, tex)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, w, h, 0, gl.RGBA, gl.FLOAT, field)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST)
    this.plateT = tex; this.plateW = w; this.plateH = h
  }
  /** Start a mark at each of these points (cells, x y pairs), so every plate grows its own patch. */
  seedAt(points: ArrayLike<number>) {
    const gl = this.gl
    if (!this.a) return
    const r = 2, n = (2 * r + 1) ** 2
    const block = new Float32Array(n * 4)
    for (let i = 0; i < n; i++) { block[i * 4] = 0.5; block[i * 4 + 1] = 0.25 }
    gl.bindTexture(gl.TEXTURE_2D, this.a.tex)
    for (let i = 0; i + 1 < points.length; i += 2) {
      // A point at the coat's rim moves in by a cell or two (skipping it left the plates along the rim empty).
      const x = Math.max(0, Math.min(this.w - 2 * r - 1, Math.round(points[i]!) - r)), y = Math.max(0, Math.min(this.h - 2 * r - 1, Math.round(points[i + 1]!) - r))
      gl.texSubImage2D(gl.TEXTURE_2D, 0, x, y, 2 * r + 1, 2 * r + 1, gl.RGBA, gl.FLOAT, block)
    }
  }
  /** Plates are on only while they fit the coat (a resize waits for new ones). */
  private platesOn() { return !!this.plateT && this.plateW === this.w && this.plateH === this.h }
  private genome(p: WebGLProgram, look: Look, show: boolean) {
    const gl = this.gl, g = look.genome ?? null
    const on = !!g && this.platesOn()
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, on ? this.plateT : null)
    gl.uniform1i(this.u(p, 'uPl'), 1)
    gl.uniform1i(this.u(p, 'uPlOn'), on ? 1 : 0)
    if (!show) {
      gl.uniform1f(this.u(p, 'uAngW'), g && g.angle !== null ? Math.max(0, Math.min(1, g.angleW ?? 1)) : 0)
      gl.uniform1f(this.u(p, 'uAng'), g?.angle ?? 0)
      gl.uniform1f(this.u(p, 'uFollow'), g?.follow ?? 0)
      gl.uniform1f(this.u(p, 'uNet'), g?.net ?? 0)
      gl.uniform1f(this.u(p, 'uVary'), g?.vary ?? 0)
      return
    }
    gl.uniform1f(this.u(p, 'uTint'), g?.tint ?? 0)
    gl.uniform1f(this.u(p, 'uFine'), g?.fine ?? 0)
    gl.uniform1f(this.u(p, 'uBreaks'), g?.breaks ?? 0)
    const c2 = g?.colours2 && g.colours2.length === look.colours.length ? g.colours2.slice(0, MAXC) : null
    gl.uniform1i(this.u(p, 'uShiftOn'), c2 ? 1 : 0)
    gl.uniform1i(this.u(p, 'uShiftRadial'), g?.shiftRadial ? 1 : 0)
    gl.uniform2f(this.u(p, 'uShiftDir'), Math.cos(g?.shiftAngle ?? 0), Math.sin(g?.shiftAngle ?? 0))
    const pal2 = (c2 ?? look.colours.slice(0, MAXC)).map((c) => [c[0], c[1], c[2]])
    while (pal2.length < MAXC) pal2.push(pal2[pal2.length - 1] ?? [0.5, 0, 0])
    gl.uniform3fv(this.u(p, 'uPal2'), new Float32Array(pal2.flat()))
  }

  /** Draw along a segment (cells) on the next step: pigment (ink 0.25) or a hole (ink 0), held for about 10 s. */
  paint(x0: number, y0: number, x1: number, y1: number, r: number, ink = 0.25) {
    // Every segment is kept until a step draws it, so a fast stroke between two frames arrives whole.
    if (this.brushes.length < 64) this.brushes.push([x0, y0, x1, y1, r, ink])
  }

  /** Forget strokes not yet drawn. */
  clearPaint() { this.brushes.length = 0 }

  /** On the next step, scatter new pigment seeds (chance per block) and holes (chance per block). */
  scatter(seeds: number, holes: number) { this.sprinkle = [seeds, holes] }

  private path(p: WebGLProgram, look: Look) {
    const gl = this.gl
    const st = this.stops
    const pad = (xs: number[]) => new Float32Array([...xs, ...new Array<number>(MAX_STOPS - xs.length).fill(xs[xs.length - 1] ?? 0)])
    gl.uniform1fv(this.u(p, 'uF'), pad(st.map((s) => s.f)))
    gl.uniform1fv(this.u(p, 'uK'), pad(st.map((s) => s.k)))
    gl.uniform1fv(this.u(p, 'uSc'), pad(st.map((s) => s.scale)))
    gl.uniform1fv(this.u(p, 'uAn'), pad(st.map((s) => s.aniso)))
    gl.uniform1i(this.u(p, 'uN'), st.length)
    gl.uniform1f(this.u(p, 'uPos'), look.s)
    gl.uniform1f(this.u(p, 'uAmp'), look.wave)
    gl.uniform1f(this.u(p, 'uT'), look.t)
    gl.uniform2f(this.u(p, 'uGrid'), this.w, this.h)
  }

  private quad() { const gl = this.gl; gl.bindBuffer(gl.ARRAY_BUFFER, this.buf); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0) }

  run(steps: number, look: Look) {
    const gl = this.gl
    if (!this.a || !this.b || !this.stops.length) return
    this.look = look
    gl.viewport(0, 0, this.w, this.h)
    gl.useProgram(this.step)
    this.quad()
    this.path(this.step, look)
    const p = this.step
    gl.uniform1i(this.u(p, 'uS'), 0)
    gl.uniform1f(this.u(p, 'uPulse'), look.pulse ? 1 : 0)
    this.genome(p, look, false)
    let src: Tgt = this.a, dst: Tgt = this.b
    for (let i = 0; i < steps; i++) {
      const br = this.brushes.shift() ?? null
      gl.uniform4f(this.u(p, 'uSeg'), br?.[0] ?? 0, br?.[1] ?? 0, br?.[2] ?? 0, br?.[3] ?? 0)
      gl.uniform1f(this.u(p, 'uR'), br?.[4] ?? 0)
      gl.uniform1f(this.u(p, 'uInk'), br?.[5] ?? 0.25)
      const sp = i === 0 ? this.sprinkle : [0, 0]
      gl.uniform3f(this.u(p, 'uSprinkle'), sp[0]!, sp[1]!, Math.random() * 100)
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, src.tex)
      gl.bindFramebuffer(gl.FRAMEBUFFER, dst.fbo)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
      const t: Tgt = src; src = dst; dst = t
    }
    this.a = src; this.b = dst
    this.sprinkle = [0, 0]
  }

  draw(look: Look | null = this.look) {
    const gl = this.gl
    if (!this.a || !look) return
    this.look = look
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    gl.viewport(0, 0, this.canvas.width, this.canvas.height)
    const p = this.show
    gl.useProgram(p)
    this.quad()
    this.path(p, look)
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.a.tex)
    gl.uniform1i(this.u(p, 'uS'), 0)
    gl.uniform2f(this.u(p, 'uView'), this.canvas.width, this.canvas.height)
    gl.uniform1f(this.u(p, 'uCellPx'), this.canvas.width / Math.max(1, this.w))
    gl.uniform1f(this.u(p, 'uTiles'), look.tiles)
    const skins = this.stops.flatMap((s) => [...s.skin]); while (skins.length < 48) skins.push(...skins.slice(-4))
    gl.uniform4fv(this.u(p, 'uSkin'), new Float32Array(skins))
    const cols = look.colours.slice(0, MAXC)
    const pal = cols.map((c) => [c[0], c[1], c[2]])
    while (pal.length < MAXC) pal.push(pal[pal.length - 1] ?? [0.5, 0, 0])
    gl.uniform1i(this.u(p, 'uPalN'), Math.max(1, cols.length))
    gl.uniform3fv(this.u(p, 'uPal'), new Float32Array(pal.flat()))
    const cuts = [...look.cuts.slice(0, MAXC - 1)]
    while (cuts.length < MAXC - 1) cuts.push(9)
    gl.uniform1fv(this.u(p, 'uCut'), new Float32Array(cuts))
    gl.uniform3f(this.u(p, 'uNano'), look.nano[0], look.nano[1], look.nano[2])
    gl.uniform1f(this.u(p, 'uNanoMix'), look.nanoMix)
    gl.uniform1i(this.u(p, 'uGrey'), look.grey ? 1 : 0)
    gl.uniform1f(this.u(p, 'uBreath'), look.pulse ? 1 : 0)
    this.genome(p, look, true)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
  }

  /** V on every 3rd cell each way, for measuring each colour's share. */
  probe(): Float32Array {
    const gl = this.gl
    if (!this.a || !this.probeT) return new Float32Array(0)
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.probeT.fbo)
    gl.viewport(0, 0, this.pw, this.ph)
    gl.useProgram(this.probeP)
    this.quad()
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.a.tex)
    gl.uniform1i(this.u(this.probeP, 'uS'), 0)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
    // The same two buffers every time (a new pair four times a second was about 2 MB/s of garbage).
    const n = this.pw * this.ph
    if (this.px.length !== n * 4) { this.px = new Float32Array(n * 4); this.pv = new Float32Array(n) }
    gl.readPixels(0, 0, this.pw, this.ph, gl.RGBA, gl.FLOAT, this.px)
    for (let i = 0; i < n; i++) this.pv[i] = this.px[i * 4]!
    return this.pv
  }
  private px = new Float32Array(0)
  private pv = new Float32Array(0)

  /** V along one row of the coat (grid row y, wrapped), for the chart a hold shows. */
  row(y: number): Float32Array {
    const gl = this.gl
    if (!this.a) return new Float32Array(0)
    const yy = ((Math.floor(y) % this.h) + this.h) % this.h
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.a.fbo)
    const px = new Float32Array(this.w * 4)
    gl.readPixels(0, yy, this.w, 1, gl.RGBA, gl.FLOAT, px)
    const v = new Float32Array(this.w)
    for (let i = 0; i < this.w; i++) v[i] = px[i * 4 + 1]!
    return v
  }

  dispose() {
    for (const t of [this.a, this.b, this.probeT]) this.free(t)
    this.a = this.b = this.probeT = null
    this.setPlates(null)
    const gl = this.gl
    for (const p of [this.step, this.show, this.probeP]) gl.deleteProgram(p)
    gl.deleteBuffer(this.buf)
    gl.getExtension('WEBGL_lose_context')?.loseContext()
  }
}
