// Glow: drag up to heat it. Hot things glow by temperature alone (Planck's law): dull red, orange, yellow-white, white,
// then blue-white. The thing that glows changes with the heat, as it does in the world: a bed of coals, then a candle
// (its yellow is glowing soot near 1,900 K; its blue base is not heat but CH and C₂ molecules giving off light in narrow
// bands), then a tungsten filament, then a star. Every colour comes from the spectrum through the CIE observer, and the
// display keeps each colour's hue: bright light is compressed in brightness, not washed toward pink or white.
import { oklabToOklch, rgbToOklab, type Oklch } from '../engine'
import { GAMUT, clamp } from '../modes/shared/kit'
import type { Frame, Knob, Source, Why } from '../frame'
import { program, type Prog } from '../modes/grow/patterns/gl'
import { LAMBDA, blackbody, planck, toXyz, xyzToLinear } from '../nature/spectral'
import { noGl, spectrumSvg } from './chart'
import { hasWord } from '../lib/words'

const VS = `#version 300 es
out vec2 vUv;
void main() { vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)); vUv = p; gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`

/** Temperatures the glow can reach, kelvin. */
const T_MIN = 1000, T_MAX = 12000
const LUT_N = 256
const tOfU = (u: number) => T_MIN * Math.pow(T_MAX / T_MIN, u)
const uOfT = (T: number) => Math.log(T / T_MIN) / Math.log(T_MAX / T_MIN)

/** Chromaticity-preserving colour of a black body (XYZ with Y = 1) and its relative brightness (∝ visible output). */
function bbXyz(T: number): { xyz: [number, number, number]; y: number } {
  const xyz = toXyz(blackbody(T))
  return { xyz: [xyz[0] / xyz[1], 1, xyz[2] / xyz[1]], y: xyz[1] }
}
const enc = (v: number) => (v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055)
/** A display-linear sRGB colour, shown with its hue kept, as OKLCH. */
const show = (lin: readonly number[]): Oklch => { const c = keepHue(lin); return oklabToOklch(rgbToOklab([enc(c[0]), enc(c[1]), enc(c[2])])) }
/** The light of a flame's base: CH* emits a narrow band near 431 nm and C₂ its Swan bands near 474, 516 and 564 nm. The chart and the colour both use it. */
const BASE_SPEC = LAMBDA.map((l) => Math.exp(-0.5 * ((l - 431) / 4) ** 2) * 1.0 + Math.exp(-0.5 * ((l - 474) / 5) ** 2) * 0.25 + Math.exp(-0.5 * ((l - 516) / 5) ** 2) * 0.55 + Math.exp(-0.5 * ((l - 564) / 5) ** 2) * 0.15)
function baseXyz(): [number, number, number] {
  const s = BASE_SPEC
  const x = toXyz(s)
  return [x[0] / x[1], 1, x[2] / x[1]]
}

const PLACES: [number, string][] = [
  [1100, 'Red-hot embers'], [1500, 'Hot coals, with a draught'], [1900, 'Candle flame: glowing soot'], [2700, 'Tungsten bulb'], [3200, 'Studio lamp'],
  [4100, 'A cool-white lamp. Moonlight is close: sunlight made a little redder by the Moon'], [5800, 'The Sun\u2019s surface'], [7500, 'A white star, like Altair'], [11000, 'A blue-white star (the hottest stars pass 30,000 K)'],
]
const placeOf = (T: number) => PLACES.reduce((b, p) => (Math.abs(Math.log(p[0] / T)) < Math.abs(Math.log(b[0] / T)) ? p : b))[1]

/** Which thing glows at this temperature, and where one hands over to the next (kelvin). */
export type GlowThing = 'coals' | 'candle' | 'filament' | 'star'
const HAND = { coals: [1550, 1750], candle: [2350, 2550], filament: [3900, 4300] } as const
export function thingAt(T: number): GlowThing { return T < (HAND.coals[0] + HAND.coals[1]) / 2 ? 'coals' : T < (HAND.candle[0] + HAND.candle[1]) / 2 ? 'candle' : T < (HAND.filament[0] + HAND.filament[1]) / 2 ? 'filament' : 'star' }
/** Brightness of a glow at T against a 1,900 K candle, compressed as an eye adapting to the light would: embers stay dim. */
export const brightAt = (logY: number, logYRef: number) => Math.min(1.6, Math.max(0.06, Math.exp((logY - logYRef) * 0.2))) * 1.1
/**
 * Display a linear colour keeping its hue: the brightest channel is compressed toward 1 (soft knee at 0.8), and only
 * very bright light (a flame's core, a filament, a star's face) runs toward white, as it does to the eye. GLSL twin in
 * the shader.
 */
export function keepHue(lin: readonly number[]): [number, number, number] {
  const r = Math.max(0, lin[0]!), g = Math.max(0, lin[1]!), b = Math.max(0, lin[2]!)
  const m = Math.max(r, g, b)
  if (m <= 0) return [0, 0, 0]
  const mc = m <= 0.8 ? m : 0.8 + 0.2 * (1 - Math.exp(-(m - 0.8) / 0.2))
  // Very bright light saturates channel by channel (red first), so orange goes to yellow, then white: not to pink.
  // Each channel also catches a little of the others' light (an eye's cones and a camera's channels overlap), so
  // only light far brighter than the screen, as a candle's core, runs all the way to white.
  const k = mc / m, w = 0.7 * smooth(1.2, 4, m), x = 0.08 * smooth(4, 16, m) * m, sat = (v: number) => 1 - Math.exp(-(v + x) * 1.2)
  return [r * k + (sat(r) - r * k) * w, g * k + (sat(g) - g * k) * w, b * k + (sat(b) - b * k) * w]
}
const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }
const LOG_Y_REF = Math.log(toXyz(blackbody(1900))[1])
/**
 * The brightness a star's face is drawn at (as k in glow()): its brightest channel at about 0.95 in the middle, inside
 * the screen's range, so the darker, redder edge (limb darkening) shows instead of being pressed into white. Twin of
 * the shader's star().
 */
export function starFaceK(T: number): number {
  const { xyz, y } = bbXyz(T)
  return 0.95 / (Math.max(...xyzToLinear(xyz, 'srgb')) * brightAt(Math.log(y), LOG_Y_REF))
}

export class GlowSource implements Source {
  readonly id = 'glow'
  readonly name = 'Glow'
  readonly hint = matchMedia('(pointer: coarse)').matches ? 'Drag up to heat it, down to cool it. Touch and hold to see why.' : 'Drag up to heat it, down to cool it. Press and hold to see why.'
  private frame!: Frame
  private canvas!: HTMLCanvasElement
  private gl: WebGL2RenderingContext | null = null
  private prog: Prog | null = null
  private lut: WebGLTexture | null = null
  private T = 1900
  private keyTimer = 0
  /** A drag that starts while an arrow-key run is still settling: the key run becomes its own undo step first. */
  private flushKeys() {
    if (!this.keyTimer) return
    clearTimeout(this.keyTimer); this.keyTimer = 0
    this.palette(true); this.frame.whisper(`${Math.round(this.T / 10) * 10} K · ${placeOf(this.T)}`)
  }
  private raf = 0
  private active = false
  private t0 = performance.now()

  mount(host: HTMLElement, frame: Frame) {
    this.frame = frame
    host.style.background = '#050403'
    this.canvas = document.createElement('canvas')
    host.append(this.canvas)
    this.gl = this.canvas.getContext('webgl2', { antialias: false, alpha: false })
    const init = () => {
      const gl = this.gl
      if (!gl) return
      try { gl.drawingBufferColorSpace = GAMUT === 'p3' ? 'display-p3' : 'srgb' } catch { /* sRGB */ }
      // A shader that fails here must not take the app down: the palette is computed on the CPU and still works.
      try { this.prog = program(gl, FS, VS); this.makeLut() } catch { this.prog = null }
    }
    init()
    if (!this.prog) noGl(host, 'the glow')
    this.canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.prog = null; this.lut = null })
    // After a restore, draw again even with less motion (where the loop only draws when the heat or size changes).
    this.canvas.addEventListener('webglcontextrestored', () => { init(); this.drawnFor = '' })
    let down: [number, number] | null = null
    let turned = false
    host.addEventListener('pointerdown', (e) => { this.flushKeys(); host.setPointerCapture(e.pointerId); down = [e.clientY, uOfT(this.T)]; turned = false })
    host.addEventListener('pointermove', (e) => {
      if (!down || Math.abs(e.clientY - down[0]) < 4) return
      turned = true
      this.T = tOfU(clamp(down[1] - (e.clientY - down[0]) / (innerHeight * 0.9), 0, 1))
      this.palette(false)
    })
    host.addEventListener('pointerup', (e) => {
      if (!down) return
      // A tap that did not change the heat changes nothing (it may only be closing a card).
      const moved = Math.abs(e.clientY - down[0]) >= 4
      down = null
      if (this.frame.holding || !moved) return
      this.palette(true); this.frame.whisper(`${Math.round(this.T / 10) * 10} K · ${placeOf(this.T)}`)
    })
    // The system took the pointer: keep the heat the drag reached, as letting go would.
    const cancel = () => {
      if (!down) return
      down = null
      if (turned && !this.frame.holding) { this.palette(true); this.frame.whisper(`${Math.round(this.T / 10) * 10} K · ${placeOf(this.T)}`) }
    }
    host.addEventListener('pointercancel', cancel)
    host.addEventListener('lostpointercapture', cancel)
    this.resize()
  }

  /** Display-linear colour (unit luminance) for each temperature, in the screen's gamut, as a texture. */
  private makeLut() {
    const gl = this.gl!
    const data = new Float32Array(LUT_N * 4)
    const m = GAMUT
    for (let i = 0; i < LUT_N; i++) {
      const T = tOfU(i / (LUT_N - 1))
      const { xyz, y } = bbXyz(T)
      const lin = xyzToLinear(xyz, m)
      data.set([lin[0], lin[1], lin[2], Math.log(y)], i * 4)
    }
    this.lut = gl.createTexture()
    gl.bindTexture(gl.TEXTURE_2D, this.lut)
    gl.getExtension('OES_texture_float_linear')
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, LUT_N, 1, 0, gl.RGBA, gl.FLOAT, data)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
  }

  show(on: boolean) {
    this.active = on
    if (on) { if (!this.raf) this.raf = requestAnimationFrame(this.loop); this.palette(true) }
    else { cancelAnimationFrame(this.raf); this.raf = 0; clearTimeout(this.keyTimer); this.keyTimer = 0 }
  }
  /** Draw now, in this task, so a picture can be copied before the browser clears the canvas. */
  drawNow() { this.draw() }
  resize() {
    const dpr = Math.min(1.5, devicePixelRatio || 1)
    this.canvas.width = Math.round(innerWidth * dpr)
    this.canvas.height = Math.round(innerHeight * dpr)
  }
  knob(): Knob {
    const t = Math.round(this.T / 10) * 10
    return { label: 'Temperature', value: t, min: 1000, max: 12000, text: `${t} kelvin, ${placeOf(this.T)}`, at: [innerWidth / 2, innerHeight * 0.45] }
  }
  step(dir: -1 | 1, big: boolean) {
    this.T = tOfU(clamp(uOfT(this.T) + dir * (big ? 0.05 : 0.01), 0, 1))
    this.palette(false)
    clearTimeout(this.keyTimer)
    this.keyTimer = window.setTimeout(() => { this.keyTimer = 0; this.palette(true); this.frame.whisper(`${Math.round(this.T / 10) * 10} K · ${placeOf(this.T)}`) }, 450)
  }
  destroy() {
    this.show(false)
    const gl = this.gl
    if (gl) { if (this.prog) gl.deleteProgram(this.prog.p); if (this.lut) gl.deleteTexture(this.lut); gl.getExtension('WEBGL_lose_context')?.loseContext() }
    this.prog = null
    this.lut = null
    this.canvas.remove()
  }
  renew() {
    const pick = PLACES[Math.floor(Math.random() * PLACES.length)]!
    this.T = pick[0]
    this.palette(true)
    this.frame.whisper(`${pick[0]} K · ${pick[1]}`)
  }

  private drawnFor = ''
  private loop = () => {
    this.raf = 0
    if (!this.active) return
    // Less motion: the picture holds still, so draw only when the heat or the size changed.
    const key = `${this.T},${this.canvas.width},${this.canvas.height}`
    if (!this.frame.reduced || key !== this.drawnFor) { this.draw(); this.drawnFor = key }
    this.raf = requestAnimationFrame(this.loop)
  }

  private draw() {
    const gl = this.gl, pr = this.prog
    if (!gl || !pr || !this.lut) return
    gl.viewport(0, 0, this.canvas.width, this.canvas.height)
    gl.useProgram(pr.p)
    const u = (n: string) => pr.u[n] ?? null
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, this.lut)
    gl.uniform1i(u('uLut'), 0)
    // Less motion: the flame holds still (no flicker, no moving grain).
    gl.uniform1f(u('uTime'), this.frame.reduced ? 0 : (performance.now() - this.t0) / 1000)
    gl.uniform1f(u('uAspect'), innerWidth / innerHeight)
    const b = baseXyz(), lin = xyzToLinear(b, GAMUT)
    gl.uniform3f(u('uBase'), lin[0], lin[1], lin[2])
    gl.uniform1f(u('uT'), this.T)
    gl.uniform1f(u('uLogYRef'), LOG_Y_REF)
    gl.uniform1f(u('uPx'), 1 / this.canvas.height)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
  }

  /** The flame's own colours: temperatures from the core outward, with how much of the flame each covers. */
  scene() { return { T: this.T } }
  restore(k: Readonly<Record<string, number>>) { if (typeof k.T === 'number' && Number.isFinite(k.T)) this.T = clamp(k.T, 1000, 12000) }

  again() { this.palette(true) }

  private palette(commit: boolean) {
    if (!this.active) return
    const T = this.T, thing = thingAt(T)
    const glow = (f: number, k: number) => this.colourAt(T * f, k)
    const lit = (refl: readonly number[], f: number, k: number) => {
      // A surface lit by the glow: its reflectance times the glow's colour, at that light's brightness.
      const { xyz, y } = bbXyz(T * f), lin = xyzToLinear(xyz, 'srgb'), br = brightAt(Math.log(y), LOG_Y_REF) * k
      return show([lin[0] * refl[0]! * br, lin[1] * refl[1]! * br, lin[2] * refl[2]! * br])
    }
    const dark = show([0.006, 0.005, 0.004])
    const face = starFaceK(T)
    // The thing's own colours, with about the share of the picture each covers.
    const sets: Record<GlowThing, [Oklch, number][]> = {
      coals: [[glow(1, 1), 0.1], [glow(0.86, 0.4), 0.16], [glow(0.76, 0.16), 0.16], [lit([0.5, 0.5, 0.5], 0.9, 0.12), 0.1], [dark, 0.48]],
      candle: [[glow(1, 6), 0.04], [glow(0.92, 1.6), 0.08], [glow(0.74, 0.6), 0.08], [lit([0.86, 0.8, 0.7], 0.95, 0.42), 0.22], [lit([0.86, 0.8, 0.7], 0.95, 0.12), 0.12], [dark, 0.46]],
      filament: [[glow(1, 2.4), 0.04], [glow(0.97, 0.45), 0.12], [lit([0.8, 0.82, 0.85], 1, 0.12), 0.12], [lit([0.55, 0.55, 0.55], 1, 0.3), 0.1], [dark, 0.62]],
      star: [[glow(1, face), 0.12], [glow(0.93, face * 0.72), 0.12], [glow(0.88, face * 0.5), 0.08], [glow(0.9, 0.05), 0.12], [show([0.004, 0.005, 0.008]), 0.56]],
    }
    const set = sets[thing]
    this.frame.setPalette({ colors: set.map((c) => c[0]), shares: set.map((c) => c[1]) }, !commit)
  }

  /** On-screen colour of a black body at temperature T, at relative brightness k (same display as the shader). */
  private colourAt(T: number, k: number): Oklch {
    const { xyz, y } = bbXyz(T)
    const br = brightAt(Math.log(y), LOG_Y_REF) * k
    return show(xyzToLinear(xyz.map((v) => v * br), 'srgb'))
  }

  tune(w: string): string | null {
    const set = (T: number, line: string) => { this.T = T; if (this.active) this.palette(true); return line }
    if (hasWord(w, 'candle|candlelight|wax')) return set(1900, 'Candle: glowing soot with the colour of a 1,900 K glow, and a blue base of glowing molecules.')
    if (hasWord(w, 'ember|coal|lava|forge')) return set(1150, 'Embers at about 1,150 K glow orange-red. Hot things first glow a dull red at about 800 K.')
    if (hasWord(w, 'fire|campfire|bonfire|wildfire|camp|hearth|fireplace')) return set(1500, 'A wood fire: its coals and flames glow around 1,500 K.')
    if (hasWord(w, 'bulb|light ?bulb|tungsten|incandescent|warm white|lamp|lamplight')) return set(2700, 'A tungsten bulb: its filament glows at about 2,700 K.')
    if (hasWord(w, 'studio|halogen')) return set(3200, 'A studio lamp at 3,200 K.')
    if (hasWord(w, 'daylight|sun|sunlight|white hot|white light')) return set(5800, 'The Sun\u2019s surface: about 5,800 K. Glowing things this hot look white.')
    if (hasWord(w, 'star|starry|starlight|blue[- ]white')) return set(9500, 'A blue-white star near 9,500 K, like Vega.')
    return null
  }

  gradient(): Oklch[] {
    // The black-body line itself: from embers to blue stars, the most natural warm-to-cool gradient.
    return [1000, 1500, 2000, 3000, 4500, 6500, 10000].map((T) => {
      const { xyz } = bbXyz(T)
      const lin = xyzToLinear(xyz.map((v) => v * 0.9), 'srgb')
      const m = Math.max(lin[0], lin[1], lin[2])
      const n = lin.map((v) => Math.max(0, v / m) * 0.92)
      return oklabToOklch(rgbToOklab([enc(n[0]!), enc(n[1]!), enc(n[2]!)]))
    })
  }

  why(_x: number, y: number): Why | null {
    const curves = [this.T * 0.7, this.T, Math.min(T_MAX, this.T * 1.4)]
    const peak = 2.898e6 / this.T
    if (thingAt(this.T) === 'candle' && y > innerHeight * 0.54 && y < innerHeight * 0.68 && Math.abs(_x - innerWidth / 2) < innerHeight * 0.06) {
      return { title: 'The blue at the base', svg: spectrumSvg([{ s: BASE_SPEC, label: 'CH and C\u2082 molecules', colour: '#5a7dff' }], LAMBDA), text: 'This blue is not glow from heat. Where the wax vapour burns, newly made CH and C\u2082 molecules give off light in narrow bands (CH near 431 nm, C\u2082 near 474, 516 and 564 nm). Above it, soot glows by heat alone.' }
    }
    return {
      title: `${Math.round(this.T / 10) * 10} K: brightest at ${peak > 1000 ? (peak / 1000).toFixed(1) + ' \u00b5m (infrared)' : Math.round(peak) + ' nm' + (peak > 750 ? ' (infrared)' : '')}`,
      svg: spectrumSvg(curves.map((T, i) => ({ s: LAMBDA.map((l) => planck(l, T)), label: `${Math.round(T / 100) * 100} K`, colour: i === 1 ? 'currentColor' : 'var(--label-2)', dash: i !== 1 })), LAMBDA),
      text: `Anything hot glows. For a perfect glower (a black body), the temperature alone sets the colour (Planck\u2019s law); soot and tungsten come close. Hotter means brighter everywhere and a peak at shorter waves (Wien: 2.9 mm\u00b7K \u00f7 T). Below about 4,000 K the peak is in the infrared, so across the colours we see, the curve climbs toward red: warm light. ${THING_WORDS[thingAt(this.T)]}`,
    }
  }
}

/** One line about the thing on screen, for the hold bubble. */
const THING_WORDS: Record<GlowThing, string> = {
  coals: 'Coals glow brightest in the cracks between them, where heat is trapped; the surfaces facing the cool air are darker and grey with ash.',
  candle: 'In a candle the yellow is glowing soot; the wax below catches its light and glows a little through its own surface.',
  filament: 'A tungsten filament runs near 2,700 K for a household bulb; hotter would be whiter but would burn out sooner.',
  star: 'A star\u2019s edge looks darker and redder than its middle (limb darkening): at the edge you see only its cooler outer layers.',
}

export const FS = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 outColor;
uniform sampler2D uLut;
uniform float uTime, uAspect, uT, uLogYRef, uPx;
uniform vec3 uBase;
const float T_MIN = ${T_MIN.toFixed(1)}, T_MAX = ${T_MAX.toFixed(1)};
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
vec2 hash22(vec2 p) { p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3))); return fract(sin(p) * 43758.5453); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y); }
float fbm(vec2 p) { float v = 0., a = .5; for (int i = 0; i < 5; i++) { v += a * noise(p); p *= 2.03; a *= .5; } return v; }
// Cells: nearest and second-nearest distances, and the nearest cell's id.
vec3 cells(vec2 x) {
  vec2 n = floor(x), f = fract(x); float f1 = 8., f2 = 8., id = 0.;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 g = vec2(i, j), r = g + hash22(n + g) - f; float d = dot(r, r);
    if (d < f1) { f2 = f1; f1 = d; id = hash(n + g); } else if (d < f2) f2 = d;
  }
  return vec3(sqrt(f1), sqrt(f2), id);
}
// The glow at temperature T, at brightness k: display-linear, unit luminance times the eye-adapted brightness.
vec3 glow(float T, float k) {
  vec4 bb = texture(uLut, vec2(clamp(log(T / T_MIN) / log(T_MAX / T_MIN), 0., 1.), .5));
  return bb.rgb * min(1.6, max(.06, exp((bb.a - uLogYRef) * .2))) * 1.1 * k;
}
vec3 keepHue(vec3 c) {
  c = max(c, 0.); float m = max(max(c.r, c.g), c.b);
  if (m <= 0.) return vec3(0);
  float mc = m <= .8 ? m : .8 + .2 * (1. - exp(-(m - .8) / .2));
  vec3 k = c * (mc / m);
  return mix(k, 1. - exp(-(c + .08 * smoothstep(4., 16., m) * m) * 1.2), .7 * smoothstep(1.2, 4., m));
}
float aa(float d) { return clamp(.5 - d / (1.5 * uPx), 0., 1.); }

// A heap of coals: lumps glowing brightest in the cracks between them, where heat is trapped; their faces, cooled by
// the air, are dimmer and grey with ash. Each lump breathes slowly as air reaches it.
vec3 coals(vec2 p) {
  float top = .6 + .04 * (noise(vec2(p.x * 5., 1.)) - .5) - .55 * p.x * p.x;
  float inHeap = aa(p.y - top);
  vec2 q = p * vec2(9., 10.5) + vec2(0., noise(p * 3.) * .4);
  vec3 c = cells(q);
  float h = .5 + .5 * noise(vec2(c.z * 37., uTime * .22 + c.z * 9.));
  float gap = c.y - c.x;
  float crack = 1. - smoothstep(.0, .12, gap);
  // A lump is rounded: its middle faces the cool air (darker), its sides face the hot cracks (brighter).
  float face = smoothstep(.0, .5, gap);
  float depth = (1. - smoothstep(top - .25, top, p.y));
  float k = mix(.95 * (.7 + .3 * h), .1 + .22 * h * (.5 + .5 * depth), face);
  vec3 col = glow(uT * mix(1., .8, face), k * (.65 + .35 * depth));
  float ash = smoothstep(.55, .78, fbm(q * 5. + c.z * 7.)) * face * (1. - .6 * depth);
  col = mix(col, vec3(.045, .043, .04) + glow(uT * .9, .025), ash * .85);
  float above = exp(-max(0., p.y - top) * 7.) * (1. - smoothstep(.35, .85, abs(p.x)));
  // The heap runs on below the frame, darker toward the bottom edge (no cut).
  return col * inHeap * (.4 + .6 * smoothstep(0., .32, p.y)) + glow(uT, .06) * above * (1. - inHeap);
}

// A candle: wax lit by its flame and glowing through its own top, a wick, and the flame of glowing soot.
vec3 candle(vec2 p) {
  float rim = .36, wW = .07;
  vec3 col = vec3(0);
  // Wax: round (lit across the cylinder), warm light falling off below the flame, light glowing through near the top.
  float inWax = aa(abs(p.x) - wW) * aa(p.y - rim - .012 * sqrt(max(0., 1. - (p.x / wW) * (p.x / wW))));
  float round = sqrt(max(0., 1. - (p.x / wW) * (p.x / wW)));
  vec3 wax = vec3(.86, .8, .7);
  col += wax * glow(uT * .95, .34) * (.25 + .75 * round) * exp(-(rim - p.y) * 3.5) * inWax;
  col += glow(uT * .9, .3) * exp(-(rim - p.y) * 22.) * inWax;
  // The flame, flickering and swaying as a whole.
  float sway = (noise(vec2(uTime * .7, 2.)) - .5) * .02;
  float y = (p.y - rim - .025) / .34;
  float flick = (fbm(vec2(p.x * 6., p.y * 4. - uTime * 1.6)) - .5) * .05 * smoothstep(0., 1., y);
  float halfW = .085 * pow(max(0., 1. - y), .7) * sqrt(max(0., y + .06)) + .0001;
  // Distance from the flame's axis, rounded at the axis (a plain abs() left a bright crease down from the tip).
  float ax = p.x - sway * y * 2. + flick * (.5 + y), ae = .2 * halfW;
  float dx = (sqrt(ax * ax + ae * ae) - ae) / halfW;
  // The flame's outline (1 at its edge, rounded at the bottom): a sharp edge, as a flame has, over about a pixel.
  float rr = dx + max(0., -y) * 3., edge = min(.5, 1.5 * uPx / halfW);
  float inside = (1. - smoothstep(1. - edge, 1., rr)) * smoothstep(-.06, .03, y) * (1. - smoothstep(.97, 1.01, y));
  // Hottest soot low and in the middle; cooler and dimmer outward and up. The dark cone just above the wick has
  // little soot yet, and the blue base (molecules, not heat) replaces the glow there instead of adding to it.
  float cool = clamp(dx * .5 + y * .45, 0., 1.);
  float soot = smoothstep(.03, .22, y);
  // The luminous core, low in the middle, is bright enough to look white-hot (pale yellow-white); the edges and tip
  // stay orange.
  float core = (1. - smoothstep(.12, .5, dx)) * smoothstep(.1, .22, y) * (1. - smoothstep(.32, .62, y));
  vec3 flame = glow(uT * mix(1., .62, cool), mix(2.4, .45, cool) + 3.6 * core) * soot;
  // The blue base: one thin cup of glowing molecules (CH, C₂) around the bottom of the flame, faint across the
  // middle, brightest along its rim where you look through more of it.
  float rimB = smoothstep(.72, .98, rr) * (1. - smoothstep(.03, .17, y)), cup = .22 * (1. - smoothstep(0., .1, y));
  flame = mix(flame, uBase * .26, (cup + rimB * (1. - cup)) * (1. - soot));
  // Light from the flame: a tight halo just outside its edge (scattered in the eye), and a wide soft glow.
  float out_ = max(0., rr - 1.) * max(halfW, .02);
  vec3 halo = glow(uT * .92, .22) * exp(-out_ / .008) * smoothstep(-.1, .1, y) * (1. - smoothstep(.9, 1.15, y));
  col = mix(col, flame, inside) + (halo + glow(uT, .12) * exp(-length(vec2(p.x, (p.y - rim - .14) * .8)) * 6.)) * (1. - inside);
  // The wick, dark in the flame's dark middle, its tip glowing orange-red.
  // It bends a little as it burns.
  float wy = max(0., p.y - rim), wick = aa(abs(p.x + wy * wy * 9.) - .0028) * step(rim - .01, p.y) * aa(p.y - rim - .045);
  col = mix(col, vec3(.012), wick);
  vec2 tip = p - vec2(-.042 * .042 * 9., rim + .042);
  col += glow(uT * .72, 1.2) * exp(-dot(tip, tip) / (.0042 * .0042));
  return col;
}

// A tungsten filament in a glass bulb: a glowing coil, its supports, the glass catching the light, the screw base.
vec3 filament(vec2 p) {
  vec2 c = vec2(0., .56);
  float dSph = length(p - c) - .19;
  float nw = mix(.06, .11, smoothstep(.3, .46, p.y));
  float dNeck = max(abs(p.x) - nw, max(.3 - p.y, p.y - .5));
  float k = .05, hh = clamp(.5 + .5 * (dNeck - dSph) / k, 0., 1.);
  float dBulb = mix(dNeck, dSph, hh) - k * hh * (1. - hh);
  vec3 col = vec3(0);
  float inGlass = aa(dBulb);
  // The coil: a tight wave across the middle of the bulb.
  float fx = clamp(p.x, -.065, .065);
  float wave = c.y + .011 * sin(fx * 300.);
  float dc = length(vec2(p.x - fx, (p.y - wave) / sqrt(1. + pow(.011 * 300. * cos(fx * 300.), 2.))));
  float coil = exp(-pow(dc / .0032, 2.));
  col += glow(uT, 5.) * coil;
  col += glow(uT, .5) * exp(-length((p - c) * vec2(1., 1.6)) * 14.);
  // Supports: two wires down to the glass stem.
  for (int s = -1; s <= 1; s += 2) {
    vec2 a = vec2(float(s) * .065, c.y), b = vec2(float(s) * .02, .34);
    vec2 pa = p - a, ba = b - a; float t = clamp(dot(pa, ba) / dot(ba, ba), 0., 1.);
    col += glow(uT, .06) * aa(length(pa - ba * t) - .0018) * .8;
  }
  // Glass: a faint rim that catches the light, and a highlight on the upper left.
  col += glow(uT, .12) * exp(-abs(dBulb) * 260.) * .8 + glow(uT, .02) * inGlass;
  float ang = atan(p.y - c.y, p.x - c.x);
  col += glow(uT, .5) * (1. - smoothstep(0., .04, abs(dBulb + .025))) * (1. - smoothstep(0., .5, abs(ang - 2.3))) * step(.45, p.y) * .6;
  // Screw base: metal bands lit a little by the bulb.
  float inBase = aa(abs(p.x) - .062) * step(.2, p.y) * aa(p.y - .3);
  col += vec3(.3 + .14 * sin(p.y * 230.)) * glow(uT, .18) * inBase * (.4 + .6 * sqrt(max(0., 1. - pow(p.x / .062, 2.))));
  return col;
}

// A star: a bright face, darker and redder at its edge (limb darkening), seething cells on cooler stars, a soft glow.
vec3 star(vec2 p) {
  vec2 c = vec2(0., .55); float R = .19;
  float r = length(p - c);
  float mu = sqrt(max(0., 1. - (r / R) * (r / R)));
  float u = mix(.62, .4, smoothstep(5000., 11000., uT));
  // Granulation on cooler stars: bright cells with soft darker lanes, foreshortened away toward the edge.
  vec3 g = cells((p - c) * 46. + vec2(uTime * .03, 0.));
  float gran = mix(1., .95 + .05 * smoothstep(.0, .3, g.y - g.x), (1. - smoothstep(6000., 8000., uT)) * mu);
  // The face just bright enough to fill the screen's range in the middle (its brightest channel at about 1), so its
  // darker, redder edge still shows instead of being pressed into white.
  vec3 g0 = glow(uT, 1.);
  vec3 face = glow(uT * (.86 + .14 * mu), .95 / max(g0.r, max(g0.g, g0.b)) * (1. - u * (1. - mu)) * gran);
  vec3 col = face * aa(r - R);
  // Its light scattered in the eye: a halo in the colour of its edge, falling about as 1/r² away from it, over the
  // face as well (so the edge never looks darker than the glow beside it).
  float h = R / max(r, R);
  col += glow(uT * .9, .05) * h * h * h;
  // A few faint background stars.
  vec2 q = floor(p * 40.), o = hash22(q) * .8 + .1;
  float s = step(.985, hash(q + 7.)) * (1. - aa(r - R - .05)) * aa(length(fract(p * 40.) - o) * .025 - .0012);
  col += vec3(.55, .6, .75) * s * .35;
  return col;
}

void main() {
  vec2 p = vec2((vUv.x - .5) * uAspect, vUv.y);
  float wC = smoothstep(${HAND.coals[0].toFixed(1)}, ${HAND.coals[1].toFixed(1)}, uT);
  float wF = smoothstep(${HAND.candle[0].toFixed(1)}, ${HAND.candle[1].toFixed(1)}, uT);
  float wS = smoothstep(${HAND.filament[0].toFixed(1)}, ${HAND.filament[1].toFixed(1)}, uT);
  vec3 col = vec3(0);
  if (wC < 1.) col += coals(p) * (1. - wC);
  if (wC > 0. && wF < 1.) col += candle(p) * wC * (1. - wF);
  if (wF > 0. && wS < 1.) col += filament(p) * wF * (1. - wS);
  if (wS > 0.) col += star(p) * wS;
  col = keepHue(col);
  col = mix(12.92 * col, 1.055 * pow(col, vec3(1. / 2.4)) - .055, step(.0031308, col));
  // Dither (triangular, two hashes) so the dark glows have no 8-bit bands.
  float n = hash(gl_FragCoord.xy + uTime) + hash(gl_FragCoord.yx * 1.31 - uTime) - 1.;
  outColor = vec4(col + n / 255., 1);
}`
