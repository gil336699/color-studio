// Draws a picture in the palette's colours on the GPU: recolour.ts, pixel by pixel, so it can follow the sun while it is
// dragged. The matrices come from the engine, so the shader and the tested version cannot drift apart.
import { LMS_TO_OKLAB, LMS_TO_XYZ, OKLAB_TO_LMS, SPACES, XYZ_TO_LMS, type Oklab } from '../engine'
import type { MainColours } from './recolour'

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
uniform int uN; uniform float uReach, uKeep, uMix;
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
void main() {
  vec4 px = texture(uPic, uv);
  vec3 lin = vec3(dec(px.r), dec(px.g), dec(px.b)), lab = labOf(lin);
  float near = 1e9;
  for (int i = 0; i < uN; i++) { vec3 d = lab - uC[i]; near = min(near, dot(d, d)); }
  float W = 0.; vec3 mv = vec3(0.);
  for (int i = 0; i < uN; i++) { vec3 d = lab - uC[i]; float w = exp((near - dot(d, d)) / (2. * uReach * uReach)); W += w; mv += w * (uT[i] - uC[i]); }
  mv /= max(W, 1e-9);
  vec3 res;
  if (uKeep > .5) {
    vec3 c = linOf(vec3(lab.x, lab.yz + mv.yz));
    float y = lum(lin), now = lum(c);
    res = now > 1e-6 ? fitAt(c * (y / now), y) : vec3(y);
  } else { vec3 c = linOf(lab + mv); res = fitAt(c, lum(c)); }
  res = mix(res, lin, uMix);
  o = vec4(enc(res.r), enc(res.g), enc(res.b), 1.) * px.a;
}`

/** Row-major matrices as WebGL wants them: column by column. */
const cols = (m: readonly (readonly number[])[]): Float32Array => new Float32Array([0, 1, 2].flatMap((c) => [0, 1, 2].map((r) => m[r]?.[c] ?? 0)))

export interface PictureLook { readonly main: MainColours; readonly targets: readonly Oklab[]; readonly keep: boolean; /** 1 shows the picture as it was. */ readonly original: boolean }

export class PicturePainter {
  readonly canvas: HTMLCanvasElement
  private readonly gl: WebGL2RenderingContext
  private readonly prog: WebGLProgram
  private readonly at = new Map<string, WebGLUniformLocation | null>()
  readonly maxSide: number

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
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]] as const) gl.texParameteri(gl.TEXTURE_2D, k, v)
    for (const [name, m] of [['uToXyz', SPACES.srgb.toXyz], ['uFromXyz', SPACES.srgb.fromXyz], ['uXyzLms', XYZ_TO_LMS], ['uLmsXyz', LMS_TO_XYZ], ['uLmsLab', LMS_TO_OKLAB], ['uLabLms', OKLAB_TO_LMS]] as const) gl.uniformMatrix3fv(this.u(name), false, cols(m))
    this.maxSide = Math.min(4096, gl.getParameter(gl.MAX_TEXTURE_SIZE) as number)
  }

  private u(name: string): WebGLUniformLocation | null {
    if (!this.at.has(name)) this.at.set(name, this.gl.getUniformLocation(this.prog, name))
    return this.at.get(name) ?? null
  }

  /** Load a picture, no larger than the GPU takes. */
  load(pic: CanvasImageSource, w: number, h: number): void {
    const gl = this.gl
    const s = Math.min(1, this.maxSide / Math.max(w, h))
    this.canvas.width = Math.max(1, Math.round(w * s)); this.canvas.height = Math.max(1, Math.round(h * s))
    const c = document.createElement('canvas')
    c.width = this.canvas.width; c.height = this.canvas.height
    c.getContext('2d')?.drawImage(pic, 0, 0, c.width, c.height)
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c)
    gl.viewport(0, 0, c.width, c.height)
  }

  draw({ main, targets, keep, original }: PictureLook): void {
    const gl = this.gl
    const n = Math.min(MAXC, main.centres.length)
    const flat = (v: readonly Oklab[]) => { const f = new Float32Array(MAXC * 3); v.slice(0, n).forEach((c, i) => f.set(c, i * 3)); return f }
    gl.uniform3fv(this.u('uC'), flat(main.centres))
    gl.uniform3fv(this.u('uT'), flat(main.centres.map((c, i) => targets[i] ?? c)))
    gl.uniform1i(this.u('uN'), n)
    gl.uniform1f(this.u('uReach'), main.reach)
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
  if (!shared || shared.lost) shared = new PicturePainter()
  return shared
}
