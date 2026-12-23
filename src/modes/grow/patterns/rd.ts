// Reaction–diffusion (Gray–Scott) on the GPU. Two chemicals, U and V, spread at different rates; V feeds on U
// (U + 2V → 3V), U is refilled at the feed rate F and V removed at F + k. The same two lines make spots, mazes,
// coral and dividing cells, depending only on F and k. Ping-pong float textures, a 5-point Laplacian, torus edges.
import { mulberry32 } from '../../../engine'
import { COPY_FS, U, bindTex, drop, dropProg, into, program, target, tri, type GL, type Prog, type Target } from './gl'
import { FieldLut, LUT_GLSL } from './field'
import type { Pattern, Preset, Stage } from './types'

const CELL = 2 // CSS px per grid cell
const PER_FRAME = 14 // simulation steps per frame (capped; the Step button does more)

const STEP_FS = `#version 300 es
precision highp float;
uniform sampler2D uS;
uniform vec2 uFK;
uniform vec4 uSeg;   // brush: segment from xy to zw, in grid cells
uniform float uR;    // brush radius in cells; 0 = no brush
out vec4 o;
float seg(vec2 p, vec2 a, vec2 b) { vec2 ab = b - a; float t = clamp(dot(p - a, ab) / max(dot(ab, ab), 1e-6), 0.0, 1.0); return length(p - a - ab * t); }
void main() {
  ivec2 s = textureSize(uS, 0);
  ivec2 p = ivec2(gl_FragCoord.xy);
  vec2 c = texelFetch(uS, p, 0).xy;
  vec2 lap = texelFetch(uS, ivec2((p.x + 1) % s.x, p.y), 0).xy
           + texelFetch(uS, ivec2((p.x + s.x - 1) % s.x, p.y), 0).xy
           + texelFetch(uS, ivec2(p.x, (p.y + 1) % s.y), 0).xy
           + texelFetch(uS, ivec2(p.x, (p.y + s.y - 1) % s.y), 0).xy - 4.0 * c;
  float r = c.x * c.y * c.y;
  c += vec2(0.2097 * lap.x - r + uFK.x * (1.0 - c.x), 0.105 * lap.y + r - (uFK.x + uFK.y) * c.y);
  if (uR > 0.0 && seg(vec2(p) + 0.5, uSeg.xy, uSeg.zw) < uR) c = vec2(0.5, 0.25);
  o = vec4(clamp(c, 0.0, 1.0), 0.0, 1.0);
}`

const SHOW_FS = `#version 300 es
precision highp float;
uniform sampler2D uS;
uniform vec2 uScale;  // grid cells per output pixel
uniform int uProbe;   // 1: write the raw field (for the share cuts) instead of colour
${LUT_GLSL}
out vec4 o;
vec2 at(ivec2 q, ivec2 s) { return texelFetch(uS, (q + s) % s, 0).xy; }
void main() {
  ivec2 s = textureSize(uS, 0);
  vec2 g = gl_FragCoord.xy * uScale - 0.5;
  ivec2 i = ivec2(floor(g));
  vec2 f = g - floor(g);
  vec2 a = mix(mix(at(i, s), at(i + ivec2(1, 0), s), f.x), mix(at(i + ivec2(0, 1), s), at(i + ivec2(1, 1), s), f.x), f.y);
  float v = floored(a.y);
  if (uProbe == 1) { o = vec4(v, 0.0, 0.0, 1.0); return; }
  o = vec4(lut(v), 1.0);
}`

const PRESETS: Record<string, [number, number]> = {
  spots: [0.03, 0.062], maze: [0.029, 0.057], coral: [0.0545, 0.062], mitosis: [0.0367, 0.0649],
  // Worms: F 0.078, k 0.061 died out on this grid with these seeds (note 27, §2.2); 0.042, 0.0645 grows worms and spots.
  worms: [0.042, 0.0645],
}

export class ReactionDiffusion implements Pattern {
  readonly id = 'rd'
  readonly label = 'Reaction–diffusion'
  readonly caption = 'One chemical feeds on the other as both spread at different speeds, and they settle into spots and stripes. Colours follow the field by value and each covers its share; squint, and two colours with the same value melt into one shape.'
  readonly hint = 'Drag to seed'
  readonly kind = 'gl' as const
  readonly picture = 'area' as const
  readonly presets: readonly Preset[] = [
    { id: 'coral', label: 'Coral' }, { id: 'spots', label: 'Spots' }, { id: 'maze', label: 'Maze' }, { id: 'mitosis', label: 'Mitosis' }, { id: 'worms', label: 'Worms' },
  ]
  preset = 'coral'
  steps = 0
  private gl: GL
  private a: Target | null = null
  private b: Target | null = null
  private readonly stepP: Prog
  private readonly showP: Prog
  private readonly copyP: Prog
  private readonly lut: FieldLut
  private gw = 0
  private gh = 0
  private brush: [number, number, number, number, number][] = []
  private last: [number, number] | null = null
  private rand = mulberry32(11)

  constructor(private s: Stage) {
    if (!s.gl) throw new Error('No WebGL2')
    this.gl = s.gl
    this.stepP = program(this.gl, STEP_FS)
    this.showP = program(this.gl, SHOW_FS)
    this.copyP = program(this.gl, COPY_FS)
    this.lut = new FieldLut(this.gl)
  }

  show() { /* the mode shows and hides the canvas */ }

  resize() {
    const gl = this.gl
    const gw = Math.max(16, Math.ceil(this.s.w / CELL)), gh = Math.max(16, Math.ceil(this.s.h / CELL))
    if (gw === this.gw && gh === this.gh && this.a) return
    const old = this.a
    const na = target(gl, gw, gh, 'f32'), nb = target(gl, gw, gh, 'f32')
    if (old) {
      // Keep the pattern where it is on screen: copy, anchored at the top.
      gl.useProgram(this.copyP.p)
      bindTex(gl, 0, old.tex)
      gl.uniform1i(U(this.copyP, 'uOld'), 0)
      gl.uniform2i(U(this.copyP, 'uOff'), 0, old.h - gh)
      gl.uniform4f(U(this.copyP, 'uFill'), 1, 0, 0, 1)
      into(gl, na)
      tri(gl)
      drop(gl, old)
      drop(gl, this.b)
    }
    this.a = na
    this.b = nb
    this.gw = gw
    this.gh = gh
    this.lut.size(gw, gh)
    if (!old) this.fill()
  }

  /** A fresh dish: all U, no V, a few seeds. */
  private fill() {
    const gl = this.gl, gw = this.gw, gh = this.gh
    const d = new Float32Array(gw * gh * 4)
    for (let i = 0; i < gw * gh; i++) { d[i * 4] = 1; d[i * 4 + 3] = 1 }
    const seeds = 7
    for (let k = 0; k < seeds; k++) {
      const cx = gw * (0.15 + 0.7 * this.rand()), cy = gh * (0.15 + 0.7 * this.rand()), r = 3 + this.rand() * 5
      for (let y = Math.floor(cy - r); y <= cy + r; y++) for (let x = Math.floor(cx - r); x <= cx + r; x++) {
        if ((x - cx) ** 2 + (y - cy) ** 2 > r * r) continue
        const i = ((y + gh) % gh) * gw + ((x + gw) % gw)
        d[i * 4] = 0.5 + (this.rand() - 0.5) * 0.1
        d[i * 4 + 1] = 0.25 + (this.rand() - 0.5) * 0.1
      }
    }
    if (!this.a) return
    gl.bindTexture(gl.TEXTURE_2D, this.a.tex)
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gw, gh, gl.RGBA, gl.FLOAT, d)
    this.lut.reset()
  }

  tick(boost: number) {
    const gl = this.gl
    if (!this.a || !this.b) return
    const [F, k] = PRESETS[this.preset] ?? [0.0545, 0.062]
    gl.useProgram(this.stepP.p)
    gl.uniform1i(U(this.stepP, 'uS'), 0)
    gl.uniform2f(U(this.stepP, 'uFK'), F, k)
    const n = Math.round(PER_FRAME * boost)
    let a: Target = this.a, b: Target = this.b
    for (let i = 0; i < n; i++) {
      const br = this.brush.shift()
      if (br) { gl.uniform4f(U(this.stepP, 'uSeg'), br[0], br[1], br[2], br[3]); gl.uniform1f(U(this.stepP, 'uR'), br[4]) }
      else gl.uniform1f(U(this.stepP, 'uR'), 0)
      bindTex(gl, 0, a.tex)
      into(gl, b)
      tri(gl)
      const t = a; a = b; b = t
    }
    this.a = a
    this.b = b
    this.steps += n
  }

  draw() {
    const gl = this.gl
    if (!this.a) return
    const paint = this.s.paint
    this.lut.poll(paint)
    gl.useProgram(this.showP.p)
    bindTex(gl, 0, this.a.tex)
    bindTex(gl, 1, this.lut.tex)
    gl.uniform1i(U(this.showP, 'uS'), 0)
    gl.uniform1i(U(this.showP, 'uLut'), 1)
    if (this.lut.wantProbe() && this.lut.probe) {
      const p = this.lut.probe
      gl.uniform1i(U(this.showP, 'uProbe'), 1)
      gl.uniform2f(U(this.showP, 'uScale'), this.gw / p.w, this.gh / p.h)
      into(gl, p)
      tri(gl)
      this.lut.read()
    }
    this.lut.build(paint)
    bindTex(gl, 1, this.lut.tex)
    gl.uniform1i(U(this.showP, 'uProbe'), 0)
    gl.uniform1f(U(this.showP, 'uNorm'), 1 / this.lut.fmax)
    const k = 1 / (CELL * (gl.drawingBufferWidth / this.s.w))
    gl.uniform2f(U(this.showP, 'uScale'), k, k)
    into(gl, null)
    tri(gl)
  }

  /** CSS px (top-left origin) to grid cells (bottom-up). */
  private cell(x: number, y: number): [number, number] { return [x / CELL, (this.s.h - y) / CELL] }

  pointer(kind: 'down' | 'move' | 'up', x: number, y: number) {
    if (kind === 'up') { this.last = null; return }
    const p = this.cell(x, y)
    const from = this.last ?? p
    this.brush.push([from[0], from[1], p[0], p[1], 4])
    if (this.brush.length > 40) this.brush.splice(0, this.brush.length - 40)
    this.last = p
  }

  seed() {
    const x = this.gw * (0.1 + 0.8 * this.rand()), y = this.gh * (0.1 + 0.8 * this.rand())
    this.brush.push([x, y, x, y, 5 + this.rand() * 4])
  }

  clear() { this.fill() }
  setPreset(id: string) { if (PRESETS[id]) this.preset = id }
  recolour() { this.lut.reset() }
  achieved() { return this.lut.achieved() }

  dispose() {
    const gl = this.gl
    drop(gl, this.a); drop(gl, this.b)
    this.a = null; this.b = null
    for (const pr of [this.stepP, this.showP, this.copyP]) dropProg(gl, pr)
    this.lut.dispose()
  }
}
