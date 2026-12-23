// Draws a picture in the palette's colours on the GPU: recolour.ts, pixel by pixel, so it can follow the sun while it is
// dragged. The matrices come from the engine, so the shader and the tested version cannot drift apart.
import { LMS_TO_OKLAB, LMS_TO_XYZ, OKLAB_TO_LMS, SPACES, XYZ_TO_LMS, type Oklab } from '../engine'
import type { Match } from './recolour'

const MAXC = 12
const VERT = `#version 300 es
in vec2 p; out vec2 uv;
void main() { uv = vec2(p.x * .5 + .5, .5 - p.y * .5); gl_Position = vec4(p, 0., 1.); }`
const FRAG = `#version 300 es
precision highp float;
in vec2 uv; out vec4 o;
uniform sampler2D uPic;
uniform mat3 uToXyz, uFromXyz, uXyzLms, uLmsXyz, uLmsLab, uLabLms;
uniform vec3 uC[${MAXC}], uT[${MAXC}];
uniform float uFrom[${MAXC}], uTo[${MAXC}];
uniform int uN, uK; uniform float uReach, uKeep, uMix, uBeyond;
float dec(float v) { return v <= .04045 ? v / 12.92 : pow((v + .055) / 1.055, 2.4); }
float enc(float v) { return v <= .0031308 ? v * 12.92 : 1.055 * pow(v, 1. / 2.4) - .055; }
vec3 cbrt3(vec3 v) { return sign(v) * pow(abs(v), vec3(1. / 3.)); }
vec3 labOf(vec3 lin) { return uLmsLab * cbrt3(uXyzLms * (uToXyz * lin)); }
vec3 linOf(vec3 lab) { vec3 l = uLabLms * lab; return uFromXyz * (uLmsXyz * (l * l * l)); }
float lum(vec3 c) { return (uToXyz * c).y; }
vec3 fitAt(vec3 c, float y) {
  float g = clamp(y, 0., 1.), s = 1.;
  for (int i = 0; i < 3; i++) { float v = c[i]; if (v > 1.) s = min(s, (1. - g) / (v - g)); else if (v < 0.) s = min(s, g / (g - v)); }
  return vec3(g) + s * (c - vec3(g));
}
float valueAt(float y) { return y > 216. / 24389. ? 116. * pow(y, 1. / 3.) - 16. : y * 24389. / 27.; }
float lightAt(float v) { float f = (v + 16.) / 116.; return v > 8. ? f * f * f : v * 27. / 24389.; }
float curveAt(float v) {
  if (uK < 1) return v;
  float y = v <= uFrom[0] ? uTo[0] + uBeyond * (v - uFrom[0]) : uTo[uK - 1] + uBeyond * (v - uFrom[uK - 1]);
  for (int i = 1; i < uK; i++) if (v > uFrom[i - 1] && v <= uFrom[i]) y = uTo[i - 1] + (uTo[i] - uTo[i - 1]) * (v - uFrom[i - 1]) / max(1e-6, uFrom[i] - uFrom[i - 1]);
  return clamp(y, 0., 100.);
}
void main() {
  vec4 px = texture(uPic, uv, -.5); // smaller copies when shown small, a touch sharper than their average
  vec3 lin = vec3(dec(px.r), dec(px.g), dec(px.b)), lab = labOf(lin);
  float near = 1e9;
  for (int i = 0; i < uN; i++) { vec3 d = lab - uC[i]; near = min(near, dot(d, d)); }
  float W = 0.; vec3 mv = vec3(0.);
  for (int i = 0; i < uN; i++) { vec3 d = lab - uC[i]; float w = exp((near - dot(d, d)) / (2. * uReach * uReach)); W += w; mv += w * (uT[i] - uC[i]); }
  mv /= max(W, 1e-9);
  vec3 c = linOf(lab + mv);
  float own = lum(lin), y = uKeep > .5 ? own : lightAt(curveAt(valueAt(own))), now = lum(c);
  vec3 res = now > 1e-6 ? fitAt(c * (y / now), y) : vec3(y);
  res = mix(res, lin, uMix);
  o = vec4(enc(res.r), enc(res.g), enc(res.b), 1.) * px.a;
}`

/** Row-major matrices as WebGL wants them: column by column. */
const cols = (m: readonly (readonly number[])[]): Float32Array => new Float32Array([0, 1, 2].flatMap((c) => [0, 1, 2].map((r) => m[r]?.[c] ?? 0)))

export interface PictureLook { readonly match: Match; readonly keep: boolean; /** 1 shows the picture as it was. */ readonly original: boolean }

export class PicturePainter {
  readonly canvas: HTMLCanvasElement
  private readonly gl: WebGL2RenderingContext
  private readonly prog: WebGLProgram
  private readonly at = new Map<string, WebGLUniformLocation | null>()
  readonly maxSide: number
  onLost: (() => void) | null = null

  constructor() {
    const canvas = document.createElement('canvas')
    const gl = canvas.getContext('webgl2', { premultipliedAlpha: true, preserveDrawingBuffer: true, antialias: false })
    if (!gl) throw new Error('WebGL 2 is not available')
    this.canvas = canvas; this.gl = gl
    const make = (type: number, src: string): WebGLShader => {
      const s = gl.createShader(type)
      if (!s) throw new Error('no shader')
      gl.shaderSource(s, src); gl.compileShader(s)
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s) ?? 'shader')
      return s
    }
    const prog = gl.createProgram()
    gl.attachShader(prog, make(gl.VERTEX_SHADER, VERT)); gl.attachShader(prog, make(gl.FRAGMENT_SHADER, FRAG)); gl.linkProgram(prog)
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(prog) ?? 'link')
    this.prog = prog
    gl.useProgram(prog)
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
    const p = gl.getAttribLocation(prog, 'p')
    gl.enableVertexAttribArray(p); gl.vertexAttribPointer(p, 2, gl.FLOAT, false, 0, 0)
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture())
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]] as const) gl.texParameteri(gl.TEXTURE_2D, k, v)
    for (const [name, m] of [['uToXyz', SPACES.srgb.toXyz], ['uFromXyz', SPACES.srgb.fromXyz], ['uXyzLms', XYZ_TO_LMS], ['uLmsXyz', LMS_TO_XYZ], ['uLmsLab', LMS_TO_OKLAB], ['uLabLms', OKLAB_TO_LMS]] as const) gl.uniformMatrix3fv(this.u(name), false, cols(m))
    this.maxSide = Math.min(4096, gl.getParameter(gl.MAX_TEXTURE_SIZE) as number)
  }

  private u(name: string): WebGLUniformLocation | null {
    if (!this.at.has(name)) this.at.set(name, this.gl.getUniformLocation(this.prog, name))
    return this.at.get(name) ?? null
  }

  /** The picture's own size, no larger than the GPU takes: the size Save writes. */
  size = { w: 1, h: 1 }

  /** Load a picture. Gives back its pixels, to find its main colours from. */
  load(pic: CanvasImageSource, w: number, h: number): Uint8ClampedArray {
    const s = Math.min(1, this.maxSide / Math.max(w, h))
    const c = document.createElement('canvas')
    c.width = Math.max(1, Math.round(w * s)); c.height = Math.max(1, Math.round(h * s))
    const g = c.getContext('2d', { willReadFrequently: true })
    if (!g) throw new Error('no canvas')
    g.drawImage(pic, 0, 0, c.width, c.height)
    this.size = { w: c.width, h: c.height }
    this.texture(c)
    this.fit()
    return g.getImageData(0, 0, c.width, c.height).data
  }

  private texture(c: HTMLCanvasElement): void {
    const gl = this.gl
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c)
    gl.generateMipmap(gl.TEXTURE_2D)
  }

  private look: PictureLook | null = null

  /**
   * Draw at the size it shows on screen, in device pixels. Left at 4,000 px, the browser would shrink the canvas by
   * skipping pixels, and thin lines would break into dashes.
   */
  fit(): void {
    const { w, h } = this.size, c = this.canvas
    if (Math.abs((c.width * h) / (c.height * w) - 1) > 0.02) { c.width = w; c.height = h } // its shape first, so the page can lay it out
    const r = c.getBoundingClientRect()
    const s = r.width && r.height ? Math.min(1, (Math.min(r.width / w, r.height / h)) * (window.devicePixelRatio || 1)) : 1
    this.paint(Math.max(1, Math.round(w * s)), Math.max(1, Math.round(h * s)))
  }

  private paint(w: number, h: number): void {
    if (this.canvas.width !== w || this.canvas.height !== h) { this.canvas.width = w; this.canvas.height = h }
    this.gl.viewport(0, 0, w, h)
    if (this.look) this.gl.drawArrays(this.gl.TRIANGLES, 0, 3)
  }

  /** The recoloured picture as a PNG at its own size. The canvas grows and shrinks back before the page can show it. */
  save(done: (b: Blob | null) => void): void {
    this.paint(this.size.w, this.size.h)
    this.canvas.toBlob(done, 'image/png')
    this.fit()
  }

  /** Forget the picture, keeping the painter for the next one. */
  forget(): void {
    this.look = null; this.size = { w: 1, h: 1 }
    const c = document.createElement('canvas'); c.width = 1; c.height = 1
    c.getContext('2d')
    this.texture(c); this.paint(1, 1)
    this.canvas.remove()
  }

  draw(look: PictureLook): void {
    const gl = this.gl, { match, keep, original } = look, { main, targets } = match
    this.look = look
    const n = Math.min(MAXC, main.centres.length)
    const flat = (v: readonly Oklab[]) => { const f = new Float32Array(MAXC * 3); v.slice(0, n).forEach((c, i) => f.set(c, i * 3)); return f }
    gl.uniform3fv(this.u('uC'), flat(main.centres))
    gl.uniform3fv(this.u('uT'), flat(main.centres.map((c, i) => targets[i] ?? c)))
    gl.uniform1i(this.u('uN'), n)
    gl.uniform1f(this.u('uReach'), main.reach)
    const knots = Math.min(MAXC, match.from.length)
    const line = (v: readonly number[]) => { const f = new Float32Array(MAXC); f.set(v.slice(0, knots)); return f }
    gl.uniform1fv(this.u('uFrom'), line(match.from))
    gl.uniform1fv(this.u('uTo'), line(match.to))
    gl.uniform1i(this.u('uK'), knots)
    gl.uniform1f(this.u('uBeyond'), match.beyond)
    gl.uniform1f(this.u('uKeep'), keep ? 1 : 0)
    gl.uniform1f(this.u('uMix'), original ? 1 : 0)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
  }

  get lost(): boolean { return this.gl.isContextLost() }
}

let shared: PicturePainter | null = null
/**
 * The one painter, kept for the life of the page. Browsers hold about 16 WebGL canvases and drop the oldest when there
 * are more, and the oldest here is the sky: a new canvas for every opening would end up blanking it.
 */
export function sharedPainter(): PicturePainter {
  if (shared && !shared.lost) return shared
  shared?.canvas.remove()
  const p = new PicturePainter()
  shared = p
  // The browser can take the GPU away (a driver restart, too many canvases): whoever shows the picture loads it again.
  p.canvas.addEventListener('webglcontextlost', () => { p.canvas.remove(); if (shared === p) shared = null; p.onLost?.() })
  return p
}
