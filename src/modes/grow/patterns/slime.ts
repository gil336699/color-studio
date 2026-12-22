// Slime mould (Physarum), after Jeff Jones's 2010 agent model: each agent smells the trail ahead, to the left and to
// the right, turns toward the strongest, steps forward and leaves a little trail; the trail spreads and fades. Many
// thousands of agents draw networks like a real slime mould's. Agents live in a float texture (x, y, heading), are
// splatted as points into a half-float trail with additive blending, and the trail is blurred and faded each step.
import { mulberry32 } from '../../../engine'
import { COPY_FS, U, bindTex, drop, dropProg, into, program, target, tri, type GL, type Prog, type Target } from './gl'
import { FieldLut, LUT_GLSL } from './field'
import type { Pattern, Preset, Stage } from './types'

const CELL = 1.25 // CSS px per trail cell
const DENSITY = 0.22 // agents per trail cell
const AW = 512 // agent texture width
const PER_FRAME = 2

const MOVE_FS = `#version 300 es
precision highp float;
uniform sampler2D uA;
uniform sampler2D uT;
uniform vec2 uTS;
uniform vec4 uP; // sensor angle, turn angle (radians), sensor distance, step (cells)
uniform float uSeed;
out vec4 o;
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float smell(vec2 at, float a) { return texture(uT, (at + vec2(cos(a), sin(a)) * uP.z) / uTS).x; }
void main() {
  vec4 a = texelFetch(uA, ivec2(gl_FragCoord.xy), 0);
  float F = smell(a.xy, a.z), L = smell(a.xy, a.z + uP.x), R = smell(a.xy, a.z - uP.x);
  float r = hash(gl_FragCoord.xy + uSeed);
  if (F > L && F > R) {}
  else if (F < L && F < R) a.z += (r < 0.5 ? 1.0 : -1.0) * uP.y;
  else if (L > R) a.z += uP.y;
  else if (R > L) a.z -= uP.y;
  a.z += (r - 0.5) * 0.12;
  a.xy = mod(a.xy + vec2(cos(a.z), sin(a.z)) * uP.w, uTS);
  o = a;
}`

const DEPOSIT_VS = `#version 300 es
uniform sampler2D uA;
uniform vec2 uTS;
uniform int uAW;
void main() {
  vec4 a = texelFetch(uA, ivec2(gl_VertexID % uAW, gl_VertexID / uAW), 0);
  gl_Position = vec4(a.xy / uTS * 2.0 - 1.0, 0.0, 1.0);
  gl_PointSize = 1.0;
}`
const DEPOSIT_FS = `#version 300 es
precision highp float;
uniform float uDep;
out vec4 o;
void main() { o = vec4(uDep, 0.0, 0.0, 0.0); }`

const SPREAD_FS = `#version 300 es
precision highp float;
uniform sampler2D uT;
uniform float uKeep;
uniform vec4 uSeg;
uniform float uR;
uniform float uFood;
out vec4 o;
float seg(vec2 p, vec2 a, vec2 b) { vec2 ab = b - a; float t = clamp(dot(p - a, ab) / max(dot(ab, ab), 1e-6), 0.0, 1.0); return length(p - a - ab * t); }
void main() {
  ivec2 s = textureSize(uT, 0);
  ivec2 p = ivec2(gl_FragCoord.xy);
  float sum = 0.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) sum += texelFetch(uT, (p + ivec2(x, y) + s) % s, 0).x;
  float v = sum / 9.0 * uKeep;
  if (uR > 0.0) v += uFood * smoothstep(uR, 0.0, seg(vec2(p) + 0.5, uSeg.xy, uSeg.zw));
  o = vec4(v, 0.0, 0.0, 1.0);
}`

const SHOW_FS = `#version 300 es
precision highp float;
uniform sampler2D uT;
uniform vec2 uScale;
uniform int uProbe;
${LUT_GLSL}
out vec4 o;
void main() {
  vec2 ts = vec2(textureSize(uT, 0));
  float v = floored(texture(uT, gl_FragCoord.xy * uScale / ts).x);
  if (uProbe == 1) { o = vec4(v, 0.0, 0.0, 1.0); return; }
  o = vec4(lut(v), 1.0);
}`

interface SlimeSet { sa: number; ra: number; so: number; ss: number; keep: number }
const DEG = Math.PI / 180
const SETS: Record<string, SlimeSet> = {
  network: { sa: 22.5 * DEG, ra: 45 * DEG, so: 9, ss: 1, keep: 0.9 },
  coarse: { sa: 30 * DEG, ra: 30 * DEG, so: 22, ss: 1.4, keep: 0.94 },
  fine: { sa: 45 * DEG, ra: 22.5 * DEG, so: 5, ss: 0.8, keep: 0.86 },
}

export class Slime implements Pattern {
  readonly id = 'slime'
  readonly label = 'Slime mould'
  readonly caption = 'Agents follow each other\u2019s trails into networks. Busy paths take the far end of the value ramp, quiet ground the near end; the shares set how thick the paths look.'
  readonly hint = 'Drag to lay food'
  readonly kind = 'gl' as const
  readonly picture = 'area' as const
  readonly presets: readonly Preset[] = [{ id: 'network', label: 'Network' }, { id: 'coarse', label: 'Coarse' }, { id: 'fine', label: 'Fine' }]
  preset = 'network'
  steps = 0
  private gl: GL
  private readonly moveP: Prog
  private readonly depP: Prog
  private readonly spreadP: Prog
  private readonly showP: Prog
  private readonly copyP: Prog
  private readonly lut: FieldLut
  private agA: Target | null = null
  private agB: Target | null = null
  private trA: Target | null = null
  private trB: Target | null = null
  private count = 0
  private tw = 0
  private th = 0
  private brush: [number, number, number, number, number][] = []
  private last: [number, number] | null = null
  private rand = mulberry32(5)

  constructor(private s: Stage) {
    if (!s.gl) throw new Error('No WebGL2')
    this.gl = s.gl
    this.moveP = program(this.gl, MOVE_FS)
    this.depP = program(this.gl, DEPOSIT_FS, DEPOSIT_VS)
    this.spreadP = program(this.gl, SPREAD_FS)
    this.showP = program(this.gl, SHOW_FS)
    this.copyP = program(this.gl, COPY_FS)
    this.lut = new FieldLut(this.gl)
  }

  show() { /* the mode shows and hides the canvas */ }

  resize() {
    const gl = this.gl
    const tw = Math.max(32, Math.ceil(this.s.w / CELL)), th = Math.max(32, Math.ceil(this.s.h / CELL))
    if (tw === this.tw && th === this.th && this.trA) return
    const old = this.trA
    const na = target(gl, tw, th, 'f16', { linear: true, repeat: true }), nb = target(gl, tw, th, 'f16', { linear: true, repeat: true })
    if (old) {
      gl.useProgram(this.copyP.p)
      bindTex(gl, 0, old.tex)
      gl.uniform1i(U(this.copyP, 'uOld'), 0)
      gl.uniform2i(U(this.copyP, 'uOff'), 0, old.h - th)
      gl.uniform4f(U(this.copyP, 'uFill'), 0, 0, 0, 1)
      into(gl, na)
      tri(gl)
      drop(gl, old)
      drop(gl, this.trB)
    } else {
      into(gl, na); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT)
    }
    this.trA = na
    this.trB = nb
    this.tw = tw
    this.th = th
    this.lut.size(tw, th)
    const want = Math.min(AW * 1024, Math.max(AW * 16, Math.round(tw * th * DENSITY)))
    if (!this.agA || Math.abs(want - this.count) > want * 0.25) this.agents(want)
  }

  /** Agents in a ring near the middle, facing out, so the first moments grow like a mould from a crumb. */
  private agents(want: number) {
    const gl = this.gl
    const ah = Math.ceil(want / AW)
    this.count = AW * ah
    const d = new Float32Array(this.count * 4)
    const cx = this.tw / 2, cy = this.th / 2, R = Math.min(this.tw, this.th) * 0.3
    for (let i = 0; i < this.count; i++) {
      const a = this.rand() * Math.PI * 2, r = R * Math.sqrt(this.rand())
      d[i * 4] = cx + Math.cos(a) * r
      d[i * 4 + 1] = cy + Math.sin(a) * r
      d[i * 4 + 2] = a + (this.rand() - 0.5) * 0.6
      d[i * 4 + 3] = 1
    }
    drop(gl, this.agA)
    drop(gl, this.agB)
    this.agA = target(gl, AW, ah, 'f32', { data: d })
    this.agB = target(gl, AW, ah, 'f32')
  }

  tick(boost: number) {
    const gl = this.gl
    if (!this.agA || !this.agB || !this.trA || !this.trB) return
    const set = SETS[this.preset] ?? (SETS.network as SlimeSet)
    const n = Math.round(PER_FRAME * boost)
    let agA: Target = this.agA, agB: Target = this.agB, trA: Target = this.trA, trB: Target = this.trB
    for (let i = 0; i < n; i++) {
      // 1. Agents smell and move.
      gl.useProgram(this.moveP.p)
      bindTex(gl, 0, agA.tex)
      bindTex(gl, 1, trA.tex)
      gl.uniform1i(U(this.moveP, 'uA'), 0)
      gl.uniform1i(U(this.moveP, 'uT'), 1)
      gl.uniform2f(U(this.moveP, 'uTS'), this.tw, this.th)
      gl.uniform4f(U(this.moveP, 'uP'), set.sa, set.ra, set.so, set.ss)
      gl.uniform1f(U(this.moveP, 'uSeed'), (this.steps % 997) * 1.37)
      into(gl, agB)
      tri(gl)
      let t: Target = agA; agA = agB; agB = t
      // 2. Each leaves a little trail.
      gl.useProgram(this.depP.p)
      bindTex(gl, 0, agA.tex)
      gl.uniform1i(U(this.depP, 'uA'), 0)
      gl.uniform2f(U(this.depP, 'uTS'), this.tw, this.th)
      gl.uniform1i(U(this.depP, 'uAW'), AW)
      gl.uniform1f(U(this.depP, 'uDep'), 1)
      into(gl, trA)
      gl.enable(gl.BLEND)
      gl.blendFunc(gl.ONE, gl.ONE)
      gl.drawArrays(gl.POINTS, 0, this.count)
      gl.disable(gl.BLEND)
      // 3. The trail spreads and fades; food from the brush.
      gl.useProgram(this.spreadP.p)
      bindTex(gl, 0, trA.tex)
      gl.uniform1i(U(this.spreadP, 'uT'), 0)
      gl.uniform1f(U(this.spreadP, 'uKeep'), set.keep)
      const br = this.brush.shift()
      if (br) { gl.uniform4f(U(this.spreadP, 'uSeg'), br[0], br[1], br[2], br[3]); gl.uniform1f(U(this.spreadP, 'uR'), br[4]); gl.uniform1f(U(this.spreadP, 'uFood'), 6) }
      else gl.uniform1f(U(this.spreadP, 'uR'), 0)
      into(gl, trB)
      tri(gl)
      t = trA; trA = trB; trB = t
      this.steps++
    }
    this.agA = agA; this.agB = agB; this.trA = trA; this.trB = trB
  }

  draw() {
    const gl = this.gl
    if (!this.trA) return
    const paint = this.s.paint
    this.lut.poll(paint)
    gl.useProgram(this.showP.p)
    bindTex(gl, 0, this.trA.tex)
    gl.uniform1i(U(this.showP, 'uT'), 0)
    gl.uniform1i(U(this.showP, 'uLut'), 1)
    if (this.lut.wantProbe() && this.lut.probe) {
      const p = this.lut.probe
      gl.uniform1i(U(this.showP, 'uProbe'), 1)
      gl.uniform2f(U(this.showP, 'uScale'), this.tw / p.w, this.th / p.h)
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

  private cell(x: number, y: number): [number, number] { return [x / CELL, (this.s.h - y) / CELL] }

  pointer(kind: 'down' | 'move' | 'up', x: number, y: number) {
    if (kind === 'up') { this.last = null; return }
    const p = this.cell(x, y)
    const from = this.last ?? p
    this.brush.push([from[0], from[1], p[0], p[1], 7])
    if (this.brush.length > 30) this.brush.splice(0, this.brush.length - 30)
    this.last = p
  }

  seed() {
    const x = this.tw * (0.1 + 0.8 * this.rand()), y = this.th * (0.1 + 0.8 * this.rand())
    for (let i = 0; i < 6; i++) this.brush.push([x, y, x, y, 10])
  }

  clear() {
    const gl = this.gl
    if (this.trA) { into(gl, this.trA); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT) }
    this.agents(this.count || AW * 64)
    this.lut.reset()
  }

  setPreset(id: string) { if (SETS[id]) this.preset = id }
  recolour() { this.lut.reset() }
  achieved() { return this.lut.achieved() }

  dispose() {
    const gl = this.gl
    for (const t of [this.agA, this.agB, this.trA, this.trB]) drop(gl, t)
    this.agA = null; this.agB = null; this.trA = null; this.trB = null
    for (const pr of [this.moveP, this.depP, this.spreadP, this.showP, this.copyP]) dropProg(gl, pr)
    this.lut.dispose()
  }
}
