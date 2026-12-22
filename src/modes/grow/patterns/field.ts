// Colour for a continuous field (reaction–diffusion, slime trails). The field is cut at quantiles, so colour i covers
// share i of the picture: every few frames a small copy of the field is read back (without stalling the GPU), sorted,
// and cut into runs by the shares, along the value ramp. The cuts become a 1024-entry colour table the display shader
// looks up. Entry j is the field value (j / 1023)² of the way to the top: fields are heavy-tailed (a few busy paths,
// much quiet ground), so the square root gives the low values, where most cuts fall, most of the table. Equal values stay together (a
// flat, empty ground can't be split), so the real shares can differ from the targets; achieved() says by how much.
import { oklabToRgb } from '../../../engine'
import { GAMUT, clamp } from '../../shared/kit'
import { countRuns, easeCuts, fieldCuts, tableMix, tableValue } from './fieldmap'
import { drop, target, type GL, type Target } from './gl'
import type { Lab, Paint } from './types'

const LUT = 1024
const PROBE_W = 160
const EVERY = 6 // frames between reads
const SCRATCH_UNIT = 7 // texture unit used only for uploads

/** GLSL for the display shaders: the colour for field value f, with a little smoothing across one screen pixel. */
export const LUT_GLSL = `
uniform sampler2D uLut;
uniform float uNorm;
// Values this small are invisible; counted as zero, the probe and the screen agree about what is empty ground.
float floored(float f) { return f < 1e-5 ? 0.0 : f; }
vec3 lut1(float x) { return texture(uLut, vec2((clamp(x, 0.0, 1.0) * 1023.0 + 0.5) / 1024.0, 0.5)).rgb; }
vec3 lut(float f) {
  float x = sqrt(clamp(f * uNorm, 0.0, 1.0));
  float w = fwidth(x) * 0.5;
  return (lut1(x - w) + lut1(x) + lut1(x + w)) / 3.0;
}`

const mixLab = (a: Lab, b: Lab, t: number): Lab => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]

export class FieldLut {
  readonly tex: WebGLTexture
  probe: Target | null = null
  private readonly bytes = new Uint8Array(LUT * 4)
  private readonly pbo: WebGLBuffer
  private fence: WebGLSync | null = null
  private raw = new Float32Array(0)
  private vals = new Float32Array(0)
  /** Field values where each colour's run ends, in ramp order (n − 1 of them; Infinity: nothing after). */
  private cuts: number[] = []
  private fmin = 0
  fmax = 1
  private got: number[] | null = null
  private frame = 0
  private builtFor = ''
  private version = -1

  constructor(private gl: GL) {
    const t = gl.createTexture(), b = gl.createBuffer()
    if (!t || !b) throw new Error('WebGL: no texture')
    this.tex = t
    this.pbo = b
    gl.activeTexture(gl.TEXTURE0 + SCRATCH_UNIT)
    gl.bindTexture(gl.TEXTURE_2D, t)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, LUT, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, this.bytes)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
  }

  /** Size the probe to the field's aspect. */
  size(w: number, h: number) {
    const pw = PROBE_W, ph = Math.max(8, Math.round((PROBE_W * h) / Math.max(1, w)))
    if (this.probe && this.probe.w === pw && this.probe.h === ph) return
    if (this.fence) { this.gl.deleteSync(this.fence); this.fence = null }
    drop(this.gl, this.probe)
    this.probe = target(this.gl, pw, ph, 'f32')
    this.raw = new Float32Array(pw * ph * 4)
    this.vals = new Float32Array(pw * ph)
  }

  /** Read again at the next frame (the field was cleared or the shares changed); old cuts stay until then. */
  reset() { this.frame = 0 }

  /** True when the caller should draw the field into `probe` this frame (and then call read()). */
  wantProbe(): boolean { return !!this.probe && !this.fence && (this.frame++ % EVERY === 0 || !this.cuts.length) }

  read() {
    const gl = this.gl, p = this.probe
    if (!p) return
    gl.bindFramebuffer(gl.FRAMEBUFFER, p.fbo)
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, this.pbo)
    gl.bufferData(gl.PIXEL_PACK_BUFFER, this.raw.byteLength, gl.STREAM_READ)
    gl.readPixels(0, 0, p.w, p.h, gl.RGBA, gl.FLOAT, 0)
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null)
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    this.fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)
    gl.flush()
  }

  /** Pick up a finished read, if any, and recut. */
  poll(paint: Paint) {
    const gl = this.gl
    if (!this.fence) return
    const st = gl.clientWaitSync(this.fence, 0, 0)
    if (st !== gl.ALREADY_SIGNALED && st !== gl.CONDITION_SATISFIED) return
    gl.deleteSync(this.fence)
    this.fence = null
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, this.pbo)
    gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, this.raw)
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null)
    this.cut(paint)
  }

  private cut(paint: Paint) {
    const m = this.vals.length
    for (let i = 0; i < m; i++) this.vals[i] = this.raw[i * 4] as number
    this.vals.sort()
    const { cuts, lo, hi } = fieldCuts(this.vals, paint.order, paint.shares)
    // Ease toward the new cuts, so a growing pattern changes colour gently, never in jumps.
    const same = this.cuts.length === cuts.length && this.version === paint.version
    const a = 0.45
    this.cuts = same ? easeCuts(this.cuts, cuts, a) : cuts
    this.fmin = same ? this.fmin + (lo - this.fmin) * a : lo
    this.fmax = same ? this.fmax + (hi - this.fmax) * a : hi
    this.version = paint.version
    // What each colour really covers now, with the cuts in use.
    this.got = countRuns(this.vals, this.cuts, paint.order, paint.n)
    this.builtFor = ''
  }

  achieved(): number[] | null { return this.got }

  /** Rebuild the colour table when the cuts or the colours on screen changed. */
  build(paint: Paint) {
    const key = `${paint.shownVersion}|${paint.version}`
    if (key === this.builtFor || !this.cuts.length) {
      if (!this.cuts.length) this.flat(paint)
      return
    }
    this.builtFor = key
    const n = paint.order.length
    const shown = paint.order.map((i) => paint.shown[i] ?? ([0.5, 0, 0] as Lab))
    for (let j = 0; j < LUT; j++) {
      const [a, b, t] = tableMix(tableValue(j, LUT, this.fmax), this.cuts, this.fmin, this.fmax, n, paint.steps)
      const A = shown[a] ?? ([0.5, 0, 0] as Lab)
      this.put(j, t > 0 ? mixLab(A, shown[b] ?? A, t) : A)
    }
    this.upload()
  }

  /** Before the first read: the whole table is the ground end's colour. */
  private flat(paint: Paint) {
    const lab = paint.shown[paint.order[0] ?? 0] ?? ([0.9, 0, 0] as Lab)
    for (let j = 0; j < LUT; j++) this.put(j, lab)
    this.upload()
  }

  private put(j: number, lab: Lab) {
    const rgb = oklabToRgb(lab, GAMUT)
    this.bytes[j * 4] = Math.round(clamp(rgb[0], 0, 1) * 255)
    this.bytes[j * 4 + 1] = Math.round(clamp(rgb[1], 0, 1) * 255)
    this.bytes[j * 4 + 2] = Math.round(clamp(rgb[2], 0, 1) * 255)
    this.bytes[j * 4 + 3] = 255
  }

  /** Free the table, the probe and the read-back buffer. */
  dispose() {
    const gl = this.gl
    if (this.fence) { gl.deleteSync(this.fence); this.fence = null }
    drop(gl, this.probe)
    this.probe = null
    gl.deleteTexture(this.tex)
    gl.deleteBuffer(this.pbo)
  }

  private upload() {
    const gl = this.gl
    // On a unit of its own, so an upload never replaces the field a pattern has bound for drawing.
    gl.activeTexture(gl.TEXTURE0 + SCRATCH_UNIT)
    gl.bindTexture(gl.TEXTURE_2D, this.tex)
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, LUT, 1, gl.RGBA, gl.UNSIGNED_BYTE, this.bytes)
  }
}
