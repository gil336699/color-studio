// Sky: drag the sun, and the physics of light in air makes the palette. Hold to see why.
import { hasWord } from '../lib/words'
import { SPACES, oklabToOklch, rgbToOklab, type Oklch } from '../engine'
import { GAMUT, clamp } from '../modes/shared/kit'
import { mainColours, type Frame, type Knob, type Source, type Why } from '../frame'
import { noGl, spectrumSvg } from './chart'
import { bearing, sunPosition } from '../nature/sun-position'
import { clockText, type Place } from '../nature/place'
import { Birds } from './sky-birds'
import { program, type Prog } from '../modes/grow/patterns/gl'
import {
  AIR, GLARE, HILLS, HORIZON_Y, PITCH, SUN, SUN_OMEGA, SUN_R, VFOV, WL, azElOf, dirOf, discR, exposureFor, glareSpread, gradientColumn, hillLight, inscatter, limb, msSource, pixel, rayOf, refractionSquash, ridge, screenOf, slopeDist, skyIrradiance, skyShader,
  sunAtGround, sunWhite, toXyz16, type Air,
} from '../nature/sky-model'

const VS = `#version 300 es
out vec2 vUv;
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  vUv = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`
const TV = Math.tan((VFOV / 2) * Math.PI / 180)

type V3 = [number, number, number]
const fromXyzSrgb = SPACES.srgb.fromXyz as unknown as number[][]

/** The highest the sun goes: the top of the view is about 39° up, so the sun stays on screen. */
const SUN_MAX = 36
/** Exposure floor at dusk: the glow over the horizon maps to this scene brightness (after exposure). */
const GLOW_KEY = 0.5
/** The sun goes down to the end of civil twilight. Deeper, most sky light has scattered many times, which this
 * single-scattering model leaves out (it would show an olive band), so the range stops here. */
const SUN_MIN = -6

export class SkySource implements Source {
  readonly id = 'sky'
  readonly name = 'Sky'
  readonly hint = matchMedia('(pointer: coarse)').matches ? 'Drag the sun. Touch and hold anywhere to see why. Or type a time of day.' : 'Drag the sun. Scroll to add or clear haze. Press and hold anywhere to see why.'
  private frame!: Frame
  private canvas!: HTMLCanvasElement
  private gl: WebGL2RenderingContext | null = null
  private prog: Prog | null = null
  private sunAz = 6
  // The first sky: golden light with the sun clear of the ridges, so the first thing to drag can be seen.
  private sunEl = 7
  private air: Air = { ...AIR }
  private seed = 2
  private dirty = true
  private palTimer = 0
  private raf = 0
  private lightFor = ''
  private keyTimer = 0
  /** A drag that starts while an arrow-key run is still settling: the key run becomes its own undo step first. */
  private flushKeys() {
    if (!this.keyTimer) return
    clearTimeout(this.keyTimer); this.keyTimer = 0
    this.palette(true); this.say()
  }
  private active = false
  private downAt: [number, number] = [0, 0]
  private moved = false
  private ms: number[] | null = null
  private noonY = 0
  private sunG: number[] = []
  private skyE: number[] = []
  private exposure = 1
  private grad: Oklch[] = []
  private lastAirMass = 1
  private birds: Birds | null = null

  mount(host: HTMLElement, frame: Frame) {
    this.frame = frame
    this.canvas = document.createElement('canvas')
    host.append(this.canvas)
    this.gl = this.canvas.getContext('webgl2', { antialias: false, alpha: false })
    const init = () => {
      const gl = this.gl
      if (!gl) return
      try { gl.drawingBufferColorSpace = GAMUT === 'p3' ? 'display-p3' : 'srgb' } catch { /* sRGB only */ }
      // A shader that fails here must not take the app down: the palette is computed on the CPU and still works.
      try { this.prog = program(gl, skyShader(), VS) } catch { this.prog = null }
      this.dirty = true
    }
    init()
    if (!this.prog) noGl(host, 'the sky')
    this.canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.prog = null })
    this.canvas.addEventListener('webglcontextrestored', init)
    this.birds = new Birds(host, (x, y) => this.rayAt(x, y))
    let dragging = false
    // A press on the flock scares it instead of moving the sun there, and a drag from it chases the birds.
    let scaring = false
    const follow = (e: PointerEvent) => {
      const [az, el] = this.dirAt(e.clientX, e.clientY)
      this.sunAz = clamp(az, -80, 80)
      this.sunEl = clamp(el, SUN_MIN, SUN_MAX)
      this.changed()
    }
    host.addEventListener('pointerdown', (e) => {
      this.flushKeys()
      host.setPointerCapture(e.pointerId); dragging = true; this.downAt = [e.clientX, e.clientY]; this.moved = false
      const [sx, sy] = this.knob().at
      scaring = Math.hypot(e.clientX - sx, e.clientY - sy) > 30 && !!this.birds?.hit(e.clientX, e.clientY)
      if (scaring) this.birds?.scare(e.clientX, e.clientY, 1200)
    })
    host.addEventListener('pointermove', (e) => {
      // The pointer is a hawk: birds near it dart away (a mouse just hovering, or a finger dragging the sun).
      if (e.pointerType === 'mouse' || dragging) this.birds?.scare(e.clientX, e.clientY)
      if (!dragging) return
      if (!this.moved && Math.hypot(e.clientX - this.downAt[0], e.clientY - this.downAt[1]) < 6) return
      this.moved = true
      if (scaring) return
      follow(e)
    })
    host.addEventListener('pointerup', (e) => {
      if (!dragging) return
      dragging = false
      // A hold explained what is under the finger: letting go must not move the sun there.
      if (this.frame.holding) return
      if (scaring) { if (this.moved) this.frame.whisper(`${this.birds?.kind === 'murmuration' ? 'The flock flees you, as it would a falcon' : 'The birds flee you'}. Drag the open sky to move the sun.`); return }
      if (!this.moved) follow(e)
      this.palette(true); this.say()
    })
    // The system took the pointer (a scroll, a palm, an alert): keep what the drag reached, as letting go would.
    const cancel = () => {
      if (!dragging) return
      dragging = false
      if (this.moved && !scaring && !this.frame.holding) { this.palette(true); this.say() }
    }
    host.addEventListener('pointercancel', cancel)
    host.addEventListener('lostpointercapture', cancel)
    host.addEventListener('wheel', (e) => {
      if (Math.abs(e.deltaY) < Math.abs(e.deltaX)) return
      this.air.mie = clamp(this.air.mie * Math.exp(e.deltaY * 0.0025), 0.003, 0.09)
      this.changed()
      clearTimeout(this.palTimer)
      this.palTimer = window.setTimeout(() => { this.palTimer = 0; this.palette(true); this.frame.whisper(this.hazeWords()) }, 260)
    }, { passive: true })
    this.resize()
  }

  private aspect() { return innerWidth / innerHeight }
  /** Screen point to (azimuth, elevation) in degrees, through the same pinhole camera as the shader. */
  private dirAt(x: number, y: number): [number, number] { return azElOf(this.rayAt(x, y)) }
  private rayAt(x: number, y: number) { return rayOf((x / innerWidth) * 2 - 1, 1 - (y / innerHeight) * 2, this.aspect()) }
  /** How much of the Sun's disc is above the horizon and the ridges in front of it (0 to 1); its height is flattened by refraction. */
  private sunVisible(): number {
    let top = -SUN_R * 1.0
    for (let k = 0; k < HILLS.length; k++) top = Math.max(top, ridge(k, this.sunAz, this.seed))
    return clamp((this.sunEl - top) / (2 * SUN_R * refractionSquash(this.sunEl)) + 0.5, 0, 1)
  }
  private sunScreen(): [number, number] {
    const p = screenOf(this.sunDir(), this.aspect()) ?? [0, -2]
    return [((p[0] + 1) / 2) * innerWidth, ((1 - p[1]) / 2) * innerHeight]
  }

  show(on: boolean) {
    this.active = on
    if (on) { this.dirty = true; this.start(); this.palette(true) }
    else { cancelAnimationFrame(this.raf); this.raf = 0; clearTimeout(this.palTimer); this.palTimer = 0; clearTimeout(this.keyTimer); this.keyTimer = 0 }
  }
  /** One animation loop at most, however often the source is shown. */
  private start() { if (!this.raf) this.raf = requestAnimationFrame(this.loop) }
  /** Draw now, in this task, so a picture can be copied before the browser clears the canvas. */
  drawNow() { this.freshLight(); this.draw() }
  resize() {
    const dpr = Math.min(1.5, devicePixelRatio || 1)
    this.canvas.width = Math.round(innerWidth * dpr)
    this.canvas.height = Math.round(innerHeight * dpr)
    this.birds?.resize()
    this.dirty = true
  }
  renew() {
    const r = Math.random
    this.sunEl = -4 + r() * 30
    this.sunAz = (r() - 0.5) * 50
    this.air.mie = 0.004 + r() ** 2 * 0.06
    // A low sun sometimes finds mist still lying in the valleys, as on real mornings and evenings.
    this.air.mist = this.sunEl < 8 && r() < 0.4 ? 0.12 + r() * 0.25 : AIR.mist
    this.seed = Math.floor(r() * 1000)
    this.changed()
    this.palette(true)
    this.say()
  }

  /** The scene moved: redraw, and let the strip follow. A fresh palette comes at most every 160 ms while the sun
   * moves (a smooth drag never pauses, so waiting for a pause would leave the strip still until the release). */
  private changed() {
    this.dirty = true
    if (this.palTimer) return
    this.palTimer = window.setTimeout(() => { this.palTimer = 0; this.palette(false) }, 160)
  }

  private sunDir(): V3 { return dirOf(this.sunAz, this.sunEl) }

  /** CPU light for this sun: sunlight on the ground, sky light on the ground, exposure. */
  private updateLight() {
    const s = this.sunDir()
    const sg = sunAtGround(s, this.air)
    this.sunG = sg.spectrum
    this.lastAirMass = sg.airMass
    this.skyE = skyIrradiance(s, this.air)
    this.ms = msSource(this.skyE)
    if (!this.noonY) this.noonY = this.meanY(dirOf(0, 45), { ...AIR }, msSource(skyIrradiance(dirOf(0, 45), AIR)))
    // As a photographer would at dusk: once the sun is down, expose so the glow over the horizon reads clearly
    // (it never darkens a brighter scene, so day and sunset are unchanged).
    this.exposure = Math.max(exposureFor(this.meanY(s, this.air, this.ms), this.noonY), GLOW_KEY / this.glowY(s))
  }
  /** The brightest open sky low over the horizon on the sun's side, away from the disc and its glare. */
  private glowY(s: V3) {
    let y = 1e-12
    for (const az of [-30, -15, 0, 15, 30]) for (const el of [1, 2, 4, 7]) {
      const d = dirOf(this.sunAz + az, el)
      if (Math.acos(Math.min(1, d[0] * s[0] + d[1] * s[1] + d[2] * s[2])) * 180 / Math.PI < 6) continue
      y = Math.max(y, toXyz16(inscatter(d, s, this.air, Infinity, 12, this.ms).radiance)[1])
    }
    return y
  }
  /** Average brightness of the open sky in view (away from the sun's glare), for exposure. */
  private meanY(s: [number, number, number], air: Air, ms: number[]) {
    const pts: [number, number][] = [[-0.85, 0.75], [0.85, 0.75], [0, 0.95], [-0.9, 0.0], [0.9, 0.0], [-0.5, 0.4], [0.5, 0.4]]
    let y = 0
    for (const [x, yy] of pts) y += toXyz16(inscatter(rayOf(x, yy, this.aspect()), s, air, Infinity, 12, ms).radiance)[1]
    return y / pts.length
  }

  private loop = () => {
    this.raf = 0
    if (!this.active) return
    if (this.dirty) { this.dirty = false; this.freshLight(); this.draw() }
    this.birds?.frame(performance.now(), this.frame.reduced)
    this.raf = requestAnimationFrame(this.loop)
  }
  /** The light for the sun as it is now; recomputed only when the sun, the haze or the seed changed. */
  private freshLight() {
    const key = `${this.sunEl},${this.sunAz},${this.air.mie},${this.air.mist},${this.seed},${this.aspect()}`
    if (key !== this.lightFor || !this.sunG.length) { this.updateLight(); this.lightFor = key }
    this.birds?.setLight({ sun: this.sunDir(), air: this.air, sunG: this.sunG, skyE: this.skyE, ms: this.ms, exposure: this.exposure, sunAz: this.sunAz, sunEl: this.sunEl }, key)
  }

  private draw() {
    const gl = this.gl, pr = this.prog
    if (!gl || !pr) return
    gl.viewport(0, 0, this.canvas.width, this.canvas.height)
    gl.useProgram(pr.p)
    const u = (n: string) => pr.u[n] ?? null
    gl.uniform1f(u('uAspect'), this.aspect())
    gl.uniform1f(u('uPitch'), PITCH)
    gl.uniform1f(u('uTv'), TV)
    gl.uniform1fv(u('uMs'), this.ms ?? new Array(16).fill(0))
    gl.uniform3fv(u('uSun'), this.sunDir())
    gl.uniform1f(u('uMie'), this.air.mie)
    gl.uniform1f(u('uG'), this.air.g)
    gl.uniform1f(u('uOzone'), this.air.ozone)
    gl.uniform1f(u('uExposure'), this.exposure)
    gl.uniform1f(u('uSeed'), this.seed)
    gl.uniform1f(u('uMist'), this.air.mist)
    gl.uniform1f(u('uSunVis'), this.sunVisible())
    gl.uniform1f(u('uGlare'), GLARE)
    gl.uniform1f(u('uSquash'), refractionSquash(this.sunEl))
    gl.uniform1f(u('uSunWhite'), sunWhite(this.sunG))
    gl.uniform1fv(u('uCrown'), HILLS.map((h) => h.crown))
    gl.uniform2f(u('uRes'), this.canvas.width, this.canvas.height)
    const m = SPACES[GAMUT].fromXyz as unknown as number[][]
    gl.uniformMatrix3fv(u('uFromXyz'), false, [m[0]![0]!, m[1]![0]!, m[2]![0]!, m[0]![1]!, m[1]![1]!, m[2]![1]!, m[0]![2]!, m[1]![2]!, m[2]![2]!])
    gl.uniform3fv(u('uHill'), HILLS.flatMap((h) => [h.base, h.amp, h.freq]))
    gl.uniform1fv(u('uHillD'), HILLS.map((h) => h.d))
    gl.uniform1fv(u('uSunG'), this.sunG)
    gl.uniform1fv(u('uSkyE'), this.skyE)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
  }

  /** The colour (OKLab, sRGB display) the scene shows at a screen point, from the CPU twin of the shader. */
  private labAt(x: number, y: number): [number, number, number] {
    const d = this.rayAt(x, y)
    const [az, el] = azElOf(d)
    const s = this.sunDir()
    let hill = -1
    for (let k = HILLS.length - 1; k >= 0; k--) if (hill < 0 && el < ridge(k, az, this.seed)) hill = k
    const L = hill >= 0 ? hillLight(d, s, this.air, slopeDist(HILLS[hill]!.d, ridge(hill, az, this.seed), el), this.sunG, this.skyE, this.ms) : inscatter(d, s, this.air, Infinity, 16, this.ms).radiance
    const sunA = (Math.acos(Math.min(1, d[0] * s[0] + d[1] * s[1] + d[2] * s[2])) * 180) / Math.PI
    // The Sun's own light, as in the shader: the disc at its real size (flattened by refraction, with limb darkening),
    // then the lens glare around it.
    const sun: V3 = [0, 0, 0]
    if (hill < 0 && sunA < 2) {
      const hz = Math.hypot(s[0], s[2]) || 1, e: V3 = [s[2] / hz, 0, -s[0] / hz]
      const up: V3 = [s[1] * e[2] - s[2] * e[1], s[2] * e[0] - s[0] * e[2], s[0] * e[1] - s[1] * e[0]]
      const deg = 180 / Math.PI
      const r = discR((d[0] * e[0] + d[1] * e[1] + d[2] * e[2]) * deg, (d[0] * up[0] + d[1] * up[1] + d[2] * up[2]) * deg, refractionSquash(this.sunEl))
      if (r < 1) { const x = toXyz16(this.sunG.map((g, k) => (g / SUN_OMEGA) * limb(r, k))); sun[0] += x[0]; sun[1] += x[1]; sun[2] += x[2] }
    }
    const vis = this.sunVisible()
    if (vis > 0) { const g = glareSpread(sunA) * GLARE * vis, x = toXyz16(this.sunG); sun[0] += x[0] * g; sun[1] += x[1] * g; sun[2] += x[2] * g }
    const rgb = pixel(toXyz16(L), sun, this.exposure, fromXyzSrgb, sunWhite(this.sunG))
    const lab = rgbToOklab([encode(rgb[0]), encode(rgb[1]), encode(rgb[2])])
    return [lab[0], lab[1], lab[2]]
  }

  /** Main colours of the scene, with their share of the picture; the sun's glow joins as a small accent when in view. */
  again() { this.palette(true) }

  private palette(commit: boolean) {
    if (!this.active) return
    // The palette is sampled from the light for this sun, not the last frame's (Space, a word or a tap move the sun
    // between frames). A commit also cancels the quiet sample still waiting, so it cannot reopen the undo step.
    this.freshLight()
    if (commit) { clearTimeout(this.palTimer); this.palTimer = 0 }
    if (!this.sunG.length) return
    // Rows bunch toward the horizon, where a sunset's colour lives in a thin band; each sample still counts for the
    // area it stands for. Colourful samples pull harder on where the colours go (an eye goes to the glow), but the
    // shares stay true to area.
    const nx = 28, ny = 24, samples: { lab: [number, number, number]; w: number; a: number }[] = []
    const hy = ((1 - HORIZON_Y) / 2) * innerHeight
    const rowY = (u: number) => { const v = 2 * u - 1; return clamp(hy + (v < 0 ? hy : innerHeight - hy) * Math.sign(v) * Math.abs(v) ** 1.6, 0, innerHeight) }
    for (let j = 0; j < ny; j++) {
      const y0 = rowY(j / ny), y1 = rowY((j + 1) / ny), y = rowY((j + 0.5) / ny)
      for (let i = 0; i < nx; i++) {
        const lab = this.labAt(((i + 0.5) / nx) * innerWidth, y)
        const c = Math.hypot(lab[1], lab[2])
        samples.push({ lab, w: (y1 - y0) / innerHeight, a: 1 + (c / 0.03) ** 3 })
      }
    }
    // The sun's glow is one more, so the sky itself gives one fewer than the number asked for.
    const asked = this.frame.count
    const k = asked ? Math.max(1, asked - (this.sunEl > -0.5 ? 1 : 0)) : this.air.mie > 0.04 ? 4 : 5
    const main = mainColours(samples, k)
    let colors = main.map((m) => oklabToOklch(m.lab))
    let shares = main.map((m) => m.share)
    if (this.sunEl > -0.5) {
      const [sx, sy] = this.sunScreen()
      const glow = oklabToOklch(this.labAt(sx + 14, sy + 10))
      colors.push(glow); shares = shares.map((v) => v * 0.97); shares.push(0.03)
    }
    // Light to dark, the order a painter reads values in.
    const order = colors.map((_, i) => i).sort((a, b) => colors[b]!.l - colors[a]!.l)
    colors = order.map((i) => colors[i]!); shares = order.map((i) => shares[i]!)
    // The sky's own gradient: zenith to horizon, in the sun's direction.
    this.grad = this.gradNow()
    this.frame.setPalette({ colors, shares }, !commit)
  }

  /** The sky's own gradient: from the top of the view down to just above the hills, in a column beside the sun. */
  private gradNow(): Oklch[] {
    const [col, end] = gradientColumn(this.sunScreen()[0], innerWidth, innerHeight, this.seed)
    return Array.from({ length: 7 }, (_, i) => oklabToOklch(this.labAt(col, 4 + (i / 6) * (end - 4))))
  }



  gradient() { return this.grad }
  knob(): Knob {
    const e = Math.round(this.sunEl)
    return { label: 'Sun height', value: e, min: SUN_MIN, max: SUN_MAX, text: `Sun ${Math.abs(e)}° ${e < 0 ? 'below the horizon' : 'up'}`, at: this.sunScreen() }
  }
  step(dir: -1 | 1, big: boolean) {
    this.sunEl = clamp(Math.round(this.sunEl) + dir * (big ? 5 : 1), SUN_MIN, SUN_MAX)
    this.changed()
    clearTimeout(this.keyTimer)
    this.keyTimer = window.setTimeout(() => { this.keyTimer = 0; this.palette(true); this.say() }, 450)
  }

  scene() { return { el: this.sunEl, az: this.sunAz, mie: this.air.mie, mist: this.air.mist, seed: this.seed } }
  restore(k: Readonly<Record<string, number>>) {
    const ok = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
    if (ok(k.el)) this.sunEl = clamp(k.el, SUN_MIN, SUN_MAX)
    if (ok(k.az)) this.sunAz = clamp(k.az, -80, 80)
    if (ok(k.mie)) this.air.mie = clamp(k.mie, 0.003, 0.09)
    this.air.mist = ok(k.mist) ? clamp(k.mist, 0, 0.6) : AIR.mist
    if (ok(k.seed)) this.seed = Math.round(k.seed)
    clearTimeout(this.palTimer)
    this.palTimer = 0
    this.dirty = true
    if (this.active) { this.freshLight(); this.grad = this.gradNow() }
  }

  destroy() {
    this.show(false)
    if (this.gl && this.prog) this.gl.deleteProgram(this.prog.p)
    this.gl?.getExtension('WEBGL_lose_context')?.loseContext()
    this.prog = null
    this.canvas.remove()
    this.birds?.destroy()
  }

  tune(w: string): string | null {
    const set = (el: number, mie: number | null, line: string, mist = AIR.mist) => { this.sunEl = clamp(el, SUN_MIN, SUN_MAX); this.sunAz = 4; if (mie !== null) this.air.mie = mie; this.air.mist = mist; this.changed(); if (this.active) this.palette(true); return line }
    if (hasWord(w, 'mist|misty|fog|foggy')) return set(2.5, 0.012, 'Morning mist: cold air settles in the valleys overnight and its water condenses into droplets. They scatter every colour, so each valley glows pale behind the ridge in front.', 0.35)
    if (hasWord(w, 'sunrise|dawn|morning')) return set(1.2, 0.01, 'Sunrise: the sun just up behind the hills, through clean morning air, with mist in the valleys.', 0.18)
    if (hasWord(w, 'golden')) return set(6, 0.016, 'Golden hour: the sun 6° up, its light through 9× the air.')
    if (hasWord(w, 'afternoon')) return set(22, 0.016, 'Afternoon: the sun 22° up.')
    if (hasWord(w, 'noon|midday|day|summer sky|blue sky')) return set(34, 0.01, 'Midday: a short path through the air, white sun, blue sky.')
    if (hasWord(w, 'sunset|evening')) return set(0.6, 0.02, 'Sunset: the sun 0.6° up, its light through 28× the air.')
    if (hasWord(w, 'dusk|twilight|blue hour')) return set(-5, 0.012, 'Blue hour: the sun 5° below the horizon. Only the higher air is still in sunlight.')
    if (hasWord(w, 'night|midnight|nightfall|night-time|nighttime')) return set(SUN_MIN, 0.012, 'Nightfall: the sun 6° below, where civil twilight ends. The sky overhead goes dark first; the last glow stays low where the sun went down. The model stops here.')
    if (hasWord(w, 'haze|hazy|smog|dust|dusty')) return set(Math.max(this.sunEl, 8), 0.07, 'Hazy air: droplets and dust scatter all colours about equally, so the sky turns milky.')
    if (hasWord(w, 'clear|crisp|mountain air')) return set(Math.max(this.sunEl, 12), 0.004, 'Crystal-clear air: almost only molecules scatter. Deep blue.')
    if (hasWord(w, 'mountain|hill|distance|far')) return set(14, 0.02, 'Hold on a far ridge: air between you and it makes it paler; with the sun high or behind you, it also turns blue.')
    return null
  }

  now(t: Date, place: Place, air: { mie: number; mist: number } | null = null): string {
    const p = sunPosition(t, place.lat, place.lon)
    // Face the Sun: it sits just right of centre, and the words give its compass bearing.
    this.sunAz = 4
    this.sunEl = clamp(p.el, SUN_MIN, SUN_MAX)
    if (air) { this.air.mie = air.mie; this.air.mist = air.mist }
    this.changed()
    if (this.active) this.palette(true)
    const where = `${clockText(t)} ${place.label}`, dir = bearing(p.az)
    const e = Math.round(Math.abs(p.el))
    if (p.el < SUN_MIN) return `${where}: night. The sun is ${e}° below the horizon${p.el > -18 ? `, in the ${dir}` : ''}. The model stops at civil twilight (6° below), so this shows the ${p.az < 180 ? 'first light of the coming dawn' : 'last light of the evening'}.`
    if (p.el < 0) return `${where}: twilight. The sun is ${e}° below the horizon, in the ${dir}.`
    if (p.el > SUN_MAX) return `${where}: the sun is ${e}° up, in the ${dir}. The view reaches ${SUN_MAX}°, so it is drawn there; the sky changes little higher up.`
    return `${where}: the sun is ${p.el < 8 ? p.el.toFixed(1) : e}° up, in the ${dir}.`
  }

  private hazeWords() {
    const m = this.air.mie
    return m < 0.008 ? 'Very clean air: almost only molecules scatter, so the sky stays deep blue.' : m < 0.03 ? 'Clean air: a little haze whitens the sky near the sun and the horizon.' : m < 0.05 ? 'Some haze: dust and droplets scatter all colours about equally, so the sky near the horizon turns milky.' : 'Hazy air: dust and droplets scatter all colours about equally, so the whole sky turns milky.'
  }

  private say() {
    const el = this.sunEl
    if (el <= SUN_MIN + 0.5) this.frame.whisper(`Sun 6° below the horizon: civil twilight ends. The model stops here, because from now on most of the sky's light has been scattered many times over, which it leaves out.`)
    else if (el <= -0.5) this.frame.whisper(el < -4 ? `Sun ${Math.round(-el)}° below the horizon: blue hour. Only the higher air is still in sunlight, and ozone takes some orange out of it, which keeps the sky blue.` : `Sun ${Math.round(-el)}° below the horizon: twilight. Ozone takes some orange out of the light, which keeps the sky overhead blue.`)
    else if (el < 0.5) this.frame.whisper(`The sun is on the horizon: its light crosses ${Math.round(this.lastAirMass)} times as much air as from overhead, and blue is scattered away first.`)
    else if (el < 8) this.frame.whisper(`Sun ${Math.round(el)}° up: its light crosses ${Math.round(this.lastAirMass)} times as much air as from overhead, and blue is scattered away first.`)
    else if (el < 20) this.frame.whisper(`Sun ${Math.round(el)}° up: its light crosses ${Math.round(this.lastAirMass)} times as much air as from overhead, so it turns a little yellow. The sky stays blue.`)
    else this.frame.whisper(`Sun ${Math.round(el)}° up: a short path through the air, near-white sunlight, blue sky.`)
  }

  why(x: number, y: number): Why | null {
    const bird = this.frame.reduced ? null : this.birds?.hit(x, y)
    if (bird) {
      return bird.kind === 'murmuration'
        ? {
            title: `Starlings, about ${Math.round(bird.dist / 10) * 10} m away`,
            svg: bird.svg,
            text: `No bird leads. Each one keeps a little space, matches the heading of about seven nearest neighbours however far apart they are, and stays near them (Ballerini et al. 2008). The swirling shape comes from those three rules and a pull back toward the roost; right now the flock's headings line up ${Math.round(bird.order * 100)} % (100 % would be every bird flying exactly the same way). Dark waves run through it where birds bank and turn their wings toward you. Far birds look paler: each is too small to see sharply, so it blends with the sky around it, and the air in between adds a little haze, as it does for far hills. Here ${bird.n} birds are simulated, each drawn with two companions; real murmurations can hold tens of thousands, sometimes far more.`,
          }
        : {
            title: `Gulls, about ${Math.round(bird.dist / 10) * 10} m away`,
            svg: bird.svg,
            text: `White feathers, yet they look grey: you see their shaded undersides against the bright sky. With a low sun behind you, the same birds glow gold. They fly loosely together by the same three rules as a starling flock: keep a little space, match your neighbours, stay near them.`,
          }
    }
    const [az, el] = this.dirAt(x, y)
    const dv = this.rayAt(x, y)
    let hill = -1
    for (let k = HILLS.length - 1; k >= 0; k--) if (hill < 0 && el < ridge(k, az, this.seed)) hill = k
    if (hill >= 0) {
      // The land under the finger: the slope comes toward you below the ridge, so its distance is shown to the km (or 0.1 km).
      const dk = slopeDist(HILLS[hill]!.d, ridge(hill, az, this.seed), el)
      const d = dk >= 10 ? Math.round(dk) : Math.round(dk * 10) / 10
      const { transmit } = inscatter(dv, this.sunDir(), this.air, dk)
      const kept = Math.round((transmit[8]! ?? 0) * 100)
      return {
        title: `${dk < HILLS[hill]!.d * 0.9 ? 'Hillside' : 'Ridge'} ${d} km away`,
        svg: spectrumSvg([{ s: transmit, label: 'light that gets through', colour: 'currentColor' }], WL),
        text: `The trees are the same green near and far. Between you and this ridge, ${d} km of air lets ${kept} % of the green through and adds a glow of its own (blue by day, warm toward a low sun), so far hills look paler, and bluer when the sun is high or behind you. Painters call it aerial perspective.${this.air.mist > 0.1 ? ' Mist in the valleys adds a pale glow low down, so each ridge stands out against the one behind.' : ''}`,
      }
    }
    const top = unit(SUN)
    const ground = unit(this.sunG)
    return {
      title: this.sunEl < 0 ? 'The sun is below the horizon' : `Sunlight through ${Math.round(this.lastAirMass)} times as much air`,
      svg: spectrumSvg(this.sunEl < 0 ? [{ s: top, label: 'sunlight above the air', colour: 'var(--label-2)', dash: true }] : [{ s: top, label: 'above the air', colour: 'var(--label-2)', dash: true }, { s: ground, label: 'at the ground (shape)', colour: 'currentColor' }], WL),
      text: 'Air molecules scatter short (blue) waves much more than long (red) ones, about 1/λ⁴. That scattered blue is the sky. A low sun shines through so much air that most of its blue is gone before it arrives: what is left is orange.',
    }
  }
}

const encode = (v: number) => (v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055)
/** Scale a spectrum so its peak is 1 (to compare shapes). */
const unit = (s: readonly number[]) => { const m = Math.max(1e-30, ...s); return s.map((v) => v / m) }

/** A small spectrum chart: wavelength across, amount up, with a rainbow baseline so the axis reads without words. */
