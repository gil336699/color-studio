// Glow: drag up to heat it. Hot things glow by temperature alone (Planck's law): dull red, orange, yellow-white, white,
// then blue-white. A candle's yellow is glowing soot with the colour of a 1,900 K glow; its blue base is not heat but
// molecules (CH and C₂) giving off light in narrow bands. Every colour comes from the spectrum through the CIE observer.
import { oklabToOklch, rgbToOklab, type Oklch } from '../engine'
import { GAMUT, clamp } from '../modes/shared/kit'
import type { Frame, Knob, Source, Why } from '../frame'
import { program, type Prog } from '../modes/grow/patterns/gl'
import { LAMBDA, blackbody, planck, pbrNeutral, toXyz, xyzToLinear, PBR_NEUTRAL_GLSL } from '../nature/spectral'
import { noGl, spectrumSvg } from './chart'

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
/** The light of a flame's base: CH* emits a narrow band near 431 nm and C₂ its Swan bands near 474, 516 and 564 nm. The chart and the colour both use it. */
const BASE_SPEC = LAMBDA.map((l) => Math.exp(-0.5 * ((l - 431) / 4) ** 2) * 1.0 + Math.exp(-0.5 * ((l - 474) / 5) ** 2) * 0.25 + Math.exp(-0.5 * ((l - 516) / 5) ** 2) * 0.55 + Math.exp(-0.5 * ((l - 564) / 5) ** 2) * 0.15)
function baseXyz(): [number, number, number] {
  const s = BASE_SPEC
  const x = toXyz(s)
  return [x[0] / x[1], 1, x[2] / x[1]]
}

const PLACES: [number, string][] = [
  [1100, 'Red-hot embers'], [1500, 'Embers'], [1900, 'Candle flame: glowing soot'], [2700, 'Tungsten bulb'], [3200, 'Studio lamp'],
  [4100, 'A cool-white lamp. Moonlight is close: sunlight made a little redder by the Moon'], [5800, 'The Sun\u2019s surface'], [7500, 'A white star, like Altair'], [11000, 'A blue-white star (the hottest stars pass 30,000 K)'],
]
const placeOf = (T: number) => PLACES.reduce((b, p) => (Math.abs(Math.log(p[0] / T)) < Math.abs(Math.log(b[0] / T)) ? p : b))[1]

export class GlowSource implements Source {
  readonly id = 'glow'
  readonly name = 'Glow'
  readonly hint = 'Drag up to heat it, down to cool it. Hold to see why.'
  private frame!: Frame
  private canvas!: HTMLCanvasElement
  private gl: WebGL2RenderingContext | null = null
  private prog: Prog | null = null
  private lut: WebGLTexture | null = null
  private T = 1900
  private keyTimer = 0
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
    this.canvas.addEventListener('webglcontextrestored', init)
    let down: [number, number] | null = null
    host.addEventListener('pointerdown', (e) => { host.setPointerCapture(e.pointerId); down = [e.clientY, uOfT(this.T)] })
    host.addEventListener('pointermove', (e) => {
      if (!down || Math.abs(e.clientY - down[0]) < 4) return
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
    else { cancelAnimationFrame(this.raf); this.raf = 0; clearTimeout(this.keyTimer) }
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
    this.keyTimer = window.setTimeout(() => { this.palette(true); this.frame.whisper(`${Math.round(this.T / 10) * 10} K · ${placeOf(this.T)}`) }, 450)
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

  private loop = () => {
    this.raf = 0
    if (!this.active) return
    this.draw()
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
    gl.uniform1f(u('uCore'), uOfT(this.T))
    gl.uniform1f(u('uAspect'), innerWidth / innerHeight)
    const b = baseXyz(), lin = xyzToLinear(b, GAMUT)
    gl.uniform3f(u('uBase'), lin[0], lin[1], lin[2])
    gl.uniform1f(u('uBaseOn'), this.T < 2600 ? 1 : 0)
    gl.uniform1f(u('uLogYCore'), Math.log(bbXyz(this.T).y))
    gl.drawArrays(gl.TRIANGLES, 0, 3)
  }

  /** The flame's own colours: temperatures from the core outward, with how much of the flame each covers. */
  scene() { return { T: this.T } }
  restore(k: Readonly<Record<string, number>>) { if (typeof k.T === 'number' && Number.isFinite(k.T)) this.T = clamp(k.T, 1000, 12000) }

  private palette(commit: boolean) {
    if (!this.active) return
    const fr = [1.0, 0.93, 0.84, 0.74, 0.62]
    const shares = [0.16, 0.24, 0.26, 0.2, 0.14]
    const colors: Oklch[] = fr.map((f, i) => this.colourAt(this.T * f, i === 0 ? 1 : 0.95 - i * 0.12))
    const bg = oklabToOklch(rgbToOklab([0.02, 0.016, 0.012]))
    this.frame.setPalette({ colors: [...colors, bg], shares: [...shares.map((s) => s * 0.55), 0.45] }, !commit)
  }

  /** On-screen colour of a black body at temperature T, at relative brightness k (same exposure as the shader). */
  private colourAt(T: number, k: number): Oklch {
    const { xyz, y } = bbXyz(T)
    const yCore = bbXyz(this.T).y
    const bright = Math.min(3, Math.pow(y / yCore, 0.35)) * 0.78 * k
    const lin = xyzToLinear(xyz.map((v) => v * bright), 'srgb')
    const tm = pbrNeutral([Math.max(0, lin[0]), Math.max(0, lin[1]), Math.max(0, lin[2])])
    const enc = (v: number) => (v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055)
    return oklabToOklch(rgbToOklab([enc(tm[0]), enc(tm[1]), enc(tm[2])]))
  }

  tune(w: string): string | null {
    const set = (T: number, line: string) => { this.T = T; if (this.active) this.palette(true); return line }
    if (/candle|wax/.test(w)) return set(1900, 'Candle: glowing soot with the colour of a 1,900 K glow, and a blue base of glowing molecules.')
    if (/ember|coal|lava|forge/.test(w)) return set(1150, 'Embers at about 1,150 K glow orange-red. Hot things first glow a dull red at about 800 K.')
    if (/fire|camp|hearth|fireplace/.test(w)) return set(1500, 'Wood fire: glowing soot around 1,500 K.')
    if (/bulb|tungsten|incandescent|warm white|lamp/.test(w)) return set(2700, 'A tungsten bulb: its filament glows at about 2,700 K.')
    if (/studio|halogen/.test(w)) return set(3200, 'A studio lamp at 3,200 K.')
    if (/daylight|sun\b|white/.test(w)) return set(5800, 'The Sun\u2019s surface: about 5,800 K. Glowing things this hot look white.')
    if (/star|blue/.test(w)) return set(9500, 'A blue-white star near 9,500 K, like Vega.')
    return null
  }

  gradient(): Oklch[] {
    // The black-body line itself: from embers to blue stars, the most natural warm-to-cool gradient.
    return [1000, 1500, 2000, 3000, 4500, 6500, 10000].map((T) => {
      const { xyz } = bbXyz(T)
      const lin = xyzToLinear(xyz.map((v) => v * 0.9), 'srgb')
      const m = Math.max(lin[0], lin[1], lin[2])
      const n = lin.map((v) => Math.max(0, v / m) * 0.92)
      const enc = (v: number) => (v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055)
      return oklabToOklch(rgbToOklab([enc(n[0]!), enc(n[1]!), enc(n[2]!)]))
    })
  }

  why(_x: number, y: number): Why | null {
    const curves = [this.T * 0.7, this.T, Math.min(T_MAX, this.T * 1.4)]
    const peak = 2.898e6 / this.T
    if (this.T < 2600 && y > innerHeight * 0.62) {
      return { title: 'The blue at the base', svg: spectrumSvg([{ s: BASE_SPEC, label: 'CH and C\u2082 molecules', colour: '#5a7dff' }], LAMBDA), text: 'This blue is not glow from heat. Where the wax vapour burns, newly made CH and C\u2082 molecules give off light in narrow bands (CH near 431 nm, C\u2082 near 474, 516 and 564 nm). Above it, soot glows by heat alone.' }
    }
    return {
      title: `${Math.round(this.T / 10) * 10} K: brightest at ${peak > 1000 ? (peak / 1000).toFixed(1) + ' \u00b5m (infrared)' : Math.round(peak) + ' nm' + (peak > 750 ? ' (infrared)' : '')}`,
      svg: spectrumSvg(curves.map((T, i) => ({ s: LAMBDA.map((l) => planck(l, T)), label: `${Math.round(T / 100) * 100} K`, colour: i === 1 ? 'currentColor' : 'var(--label-3)' })), LAMBDA),
      text: 'Anything hot glows. For a perfect glower (a black body), the temperature alone sets the colour (Planck\u2019s law); soot and tungsten come close. Hotter means brighter everywhere and a peak at shorter waves (Wien: 2.9 mm\u00b7K \u00f7 T). Below about 4,000 K the peak is in the infrared, so across the colours we see, the curve climbs toward red: warm light.',
    }
  }
}

const FS = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 outColor;
uniform sampler2D uLut;
uniform float uTime, uCore, uAspect, uBaseOn, uLogYCore;
uniform vec3 uBase;
${PBR_NEUTRAL_GLSL}
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y); }
float fbm(vec2 p) { float v = 0., a = .5; for (int i = 0; i < 5; i++) { v += a * noise(p); p *= 2.03; a *= .5; } return v; }
const float T_MIN = ${T_MIN.toFixed(1)}, T_MAX = ${T_MAX.toFixed(1)};
void main() {
  vec2 p = vec2((vUv.x - .5) * uAspect, vUv.y);
  // A teardrop flame, flickering: wider low, pointed at the top.
  float y = (p.y - .18) / .62;
  float flick = (fbm(vec2(p.x * 3., p.y * 2.2 - uTime * 1.6)) - .5) * .18 * smoothstep(0., 1., y);
  float halfW = .2 * pow(max(0., 1. - y), .55) * sqrt(max(0., y + .05)) + 0.0001;
  float dx = abs(p.x + flick * (.6 + y)) / halfW;
  float inside = 1. - smoothstep(.75, 1.05, dx + max(0., -y) * 3.);
  inside *= smoothstep(-.06, .04, y) * (1. - smoothstep(.92, 1.02, y));
  // Drawn, not simulated: colour temperature falls from the core outward and upward (log scale in the table). A real
  // candle is hottest in its thin outer reaction zone; the bright yellow is soot, which is what this picture shows.
  float cool = clamp(dx * .5 + y * .45, 0., 1.);
  float u = clamp(uCore + log(mix(1., .58, cool)) / log(T_MAX / T_MIN), 0., 1.);
  vec4 bb = texture(uLut, vec2(u, .5));
  // Brightness follows the black body's visible output, compressed (an eye adapted to the flame).
  float bright = min(3., exp((bb.a - uLogYCore) * .35)) * .78;
  vec3 col = bb.rgb * bright * inside;
  // Soft glow in the room around it.
  float r = length(vec2(p.x, (p.y - .45) * .8));
  vec4 bbC = texture(uLut, vec2(uCore, .5));
  col += bbC.rgb * .22 * exp(-r * 5.5);
  // Blue base of a hydrocarbon flame (molecules, not heat).
  float base = uBaseOn * smoothstep(.22, .0, abs(y - .05)) * (1. - smoothstep(.6, 1.1, dx)) * smoothstep(-.06, .02, y);
  col += uBase * base * .55;
  col = pbrNeutral(max(col, 0.));
  col = mix(12.92 * col, 1.055 * pow(col, vec3(1. / 2.4)) - .055, step(.0031308, col));
  float n = hash(gl_FragCoord.xy + uTime);
  outColor = vec4(col + (n - .5) / 255., 1);
}`
