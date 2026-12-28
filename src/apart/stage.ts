// The moving part of Take it apart. Each pixel is one dot; each stop is one list of places on the graphics card. Going from
// one stop to the next only blends two lists, so the way back is the same and nothing is worked out again.
import { fitted } from '../engine'
import { EYE, type View } from './camera'
import type { Pixels } from './pixels'
import { placeOf, RING, STOPS, type Stop } from './stops'

const VERT = `#version 300 es
precision highp float;
in vec3 a, b, rgb; in float grp;
uniform float uT, uRot, uTilt, uSwirl, uLift, uFocus, uSpan, uScale, uPx, uAlone;
uniform vec2 uSolid, uDot, uRound, uView, uMid; uniform vec3 uDim;
out vec3 vC; flat out float vR;
vec3 turn(vec3 p, float s) {
  float r = uRot * s, k = uTilt * s;
  float x = cos(r) * p.x - sin(r) * p.z, z = sin(r) * p.x + cos(r) * p.z;
  return vec3(x, cos(k) * p.y - sin(k) * z, sin(k) * p.y + cos(k) * z);
}
void main() {
  // The wave runs from left to right, so neighbours leave together and the eye can follow them.
  float rnd = fract(float(gl_VertexID) * .61803399), wait = .7 * clamp(a.x / uSpan + .5, 0., 1.) + .3 * rnd;
  float e = clamp(uT * 1.7 - wait * .7, 0., 1.); e = e * e * e * (e * (e * 6. - 15.) + 10.);
  vec3 p = mix(a, b, e); vec2 d = b.xy - a.xy; float air = sin(3.14159265 * e);
  p.xy += vec2(-d.y, d.x) * air * uSwirl * (.6 + .8 * rnd); p.z += air * uLift * rnd;
  p = turn(p, mix(uSolid.x, uSolid.y, e));
  float q = ${EYE.toFixed(1)} / (${EYE.toFixed(1)} - p.z);
  vec2 at = uMid + vec2(p.x, -p.y) * uScale * q;
  bool off = uFocus > -.5 && abs(grp - uFocus) > .5 && uAlone < .5;
  // Quiet dots stand behind the ones being looked at.
  float depth = clamp(.25 - p.z / 12., 0., .5) + (off ? .45 : 0.);
  gl_Position = vec4(at.x / uView.x * 2. - 1., 1. - at.y / uView.y * 2., depth * 2. - 1., 1.);
  gl_PointSize = max(1., mix(uDot.x, uDot.y, e) * uScale * q * uPx);
  vR = mix(uRound.x, uRound.y, e); vC = off ? mix(uDim, rgb, .1) : rgb;
}`
const FRAG = `#version 300 es
precision mediump float;
in vec3 vC; flat in float vR; uniform float uAlpha; out vec4 o;
void main() { if (vR > .5 && length(gl_PointCoord - .5) > .5) discard; o = vec4(vC * uAlpha, uAlpha); }`

export interface Frame {
  /** From stop `i` to `i + 1`, `t` of the way. */
  readonly i: number
  readonly t: number
  readonly view: View
  /** The window in CSS px. */
  readonly w: number
  readonly h: number
  /** The colour group in focus, or -1. */
  readonly focus: number
  /** What a quiet dot fades to, 0 to 1 each. */
  readonly dim: readonly [number, number, number]
}
const RING_N = 720

export class PixelStage {
  private readonly gl: WebGL2RenderingContext
  private prog: WebGLProgram | null = null
  private readonly at = new Map<string, WebGLUniformLocation | null>()
  private readonly vaos = new Map<string, WebGLVertexArrayObject>()
  private buffers: (WebGLBuffer | null)[] = []
  private colour: { rgb: WebGLBuffer; grp: WebGLBuffer } | null = null
  private ring: { pos: WebGLBuffer; rgb: WebGLBuffer; grp: WebGLBuffer } | null = null
  private p: Pixels | null = null
  private stops: (Stop | null)[] = []
  /** The browser gave the graphics card back: draw again. */
  onBack: (() => void) | null = null
  private readonly lost = (e: Event) => e.preventDefault()
  private readonly back = () => { this.build(); const { p, stops } = this; if (p) { this.load(p); stops.forEach((s, i) => { if (s) this.stop(i, s) }) } this.onBack?.() }

  constructor(readonly canvas: HTMLCanvasElement) {
    const gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, preserveDrawingBuffer: true })
    if (!gl) throw new Error('WebGL 2 is not available')
    this.gl = gl
    this.build()
    canvas.addEventListener('webglcontextlost', this.lost)
    canvas.addEventListener('webglcontextrestored', this.back)
  }
  private build() {
    const gl = this.gl
    this.vaos.clear(); this.at.clear(); this.buffers = []; this.colour = null; this.ring = null
    const make = (type: number, src: string) => { const s = gl.createShader(type); if (!s) throw new Error('no shader'); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s) ?? 'shader'); return s }
    const prog = gl.createProgram()
    gl.attachShader(prog, make(gl.VERTEX_SHADER, VERT)); gl.attachShader(prog, make(gl.FRAGMENT_SHADER, FRAG))
    ;['a', 'b', 'rgb', 'grp'].forEach((n, i) => gl.bindAttribLocation(prog, i, n))
    gl.linkProgram(prog)
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(prog) ?? 'program')
    this.prog = prog
    // The ring of hues round colour space: it says which way is blue and which way is yellow.
    const pos = new Float32Array(RING_N * 3), rgb = new Uint8Array(RING_N * 3)
    for (let i = 0; i < RING_N; i++) { const h = (i * 360) / RING_N, a = (h * Math.PI) / 180; pos.set(placeOf(0.6, Math.cos(a) * RING, Math.sin(a) * RING), i * 3); rgb.set(fitted({ l: 0.72, c: 0.14, h }, 'srgb').rgb.map((v) => Math.round(255 * Math.min(1, Math.max(0, v)))), i * 3) }
    this.ring = { pos: this.buffer(pos), rgb: this.buffer(rgb), grp: this.buffer(new Uint8Array(RING_N)) }
  }
  private buffer(d: Float32Array | Uint8Array): WebGLBuffer {
    const gl = this.gl, b = gl.createBuffer()
    gl.bindVertexArray(null); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, d, gl.STATIC_DRAW)
    return b
  }
  /** A new picture. Its stops are given one by one, as they are worked out. */
  load(p: Pixels) {
    const gl = this.gl
    this.vaos.forEach((v) => gl.deleteVertexArray(v)); this.vaos.clear()
    this.buffers.forEach((b) => gl.deleteBuffer(b))
    if (this.colour) { gl.deleteBuffer(this.colour.rgb); gl.deleteBuffer(this.colour.grp) }
    this.p = p; this.buffers = STOPS.map(() => null); this.stops = STOPS.map(() => null)
    this.colour = { rgb: this.buffer(p.rgb), grp: this.buffer(p.group) }
  }
  stop(i: number, s: Stop) {
    const gl = this.gl, old = this.buffers[i]
    if (old) { gl.deleteBuffer(old); this.vaos.forEach((v, k) => { if (k.split(' ').includes(String(i))) { gl.deleteVertexArray(v); this.vaos.delete(k) } }) }
    this.buffers[i] = this.buffer(s.pos); this.stops[i] = s
  }
  private vao(key: string, a: WebGLBuffer, b: WebGLBuffer, rgb: WebGLBuffer, grp: WebGLBuffer): WebGLVertexArrayObject {
    const had = this.vaos.get(key)
    if (had) return had
    const gl = this.gl, v = gl.createVertexArray()
    gl.bindVertexArray(v)
    ;([[a, 3, gl.FLOAT, false], [b, 3, gl.FLOAT, false], [rgb, 3, gl.UNSIGNED_BYTE, true], [grp, 1, gl.UNSIGNED_BYTE, false]] as const).forEach(([buf, n, type, unit], i) => { gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, type, unit, 0, 0) })
    this.vaos.set(key, v)
    return v
  }
  private set(name: string, ...v: number[]) {
    const gl = this.gl, had = this.at.get(name), u = had !== undefined || !this.prog ? had ?? null : gl.getUniformLocation(this.prog, name)
    this.at.set(name, u)
    const [x = 0, y = 0, z = 0] = v
    if (v.length === 1) gl.uniform1f(u, x); else if (v.length === 2) gl.uniform2f(u, x, y); else gl.uniform3f(u, x, y, z)
  }
  /** False when the stops it needs are not here yet. */
  draw(f: Frame): boolean {
    const { gl, p, colour, ring } = this, j = Math.min(f.i + 1, STOPS.length - 1), A = this.stops[f.i], B = this.stops[j], a = this.buffers[f.i], b = this.buffers[j]
    if (!p || !colour || !A || !B || !a || !b || !ring || gl.isContextLost()) return false
    const dpr = Math.min(2, window.devicePixelRatio || 1), W = Math.round(f.w * dpr), H = Math.round(f.h * dpr)
    if (this.canvas.width !== W || this.canvas.height !== H) { this.canvas.width = W; this.canvas.height = H }
    gl.viewport(0, 0, W, H); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
    gl.useProgram(this.prog); gl.enable(gl.DEPTH_TEST); gl.disable(gl.BLEND)
    this.set('uT', f.t); this.set('uRot', f.view.rot); this.set('uTilt', f.view.tilt); this.set('uScale', f.view.scale); this.set('uMid', f.view.x, f.view.y); this.set('uView', f.w, f.h); this.set('uPx', dpr)
    this.set('uFocus', f.focus); this.set('uDim', ...f.dim); this.set('uSpan', A.box.w); this.set('uAlpha', 1); this.set('uAlone', 0)
    this.set('uSolid', A.solid, B.solid); this.set('uDot', A.dot, B.dot); this.set('uRound', A.round, B.round); this.set('uSwirl', B.solid > A.solid ? 0.18 : 0); this.set('uLift', B.solid > A.solid ? 0.5 : 0.25)
    gl.bindVertexArray(this.vao(`${f.i} ${j}`, a, b, colour.rgb, colour.grp)); gl.drawArrays(gl.POINTS, 0, p.n)
    // The ring comes in with the turning, never before.
    const deep = A.solid + (B.solid - A.solid) * f.t, show = Math.max(0, deep * 1.6 - 0.6)
    if (show > 0) {
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
      this.set('uAlpha', show * (f.focus < 0 ? 1 : 0.55)); this.set('uAlone', 1); this.set('uSolid', 1, 1); this.set('uDot', 3.6 / f.view.scale, 3.6 / f.view.scale); this.set('uRound', 1, 1); this.set('uSwirl', 0); this.set('uLift', 0)
      gl.bindVertexArray(this.vao('ring', ring.pos, ring.pos, ring.rgb, ring.grp)); gl.drawArrays(gl.POINTS, 0, RING_N)
    }
    return true
  }
  /** The page is done with it: give the graphics card back. */
  end() {
    this.canvas.removeEventListener('webglcontextlost', this.lost)
    this.canvas.removeEventListener('webglcontextrestored', this.back)
    this.onBack = null; this.p = null; this.stops = []
    this.gl.getExtension('WEBGL_lose_context')?.loseContext()
  }
}
