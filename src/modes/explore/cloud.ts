// The cloud: colours packed evenly through the space, each dot its exact colour, so you can see through to the middle.
// Dots near the palette swell and the rest step back, so what lies round your colours stands out.
import * as THREE from 'three'
import { oklabToOklch, oklchToRgb, type Rgb } from '../../engine'
import { labOf, packed, spacingFor } from './cloud-math'
import { unroll, UNROLL_GLSL } from './unroll'

type V3 = [number, number, number]
export class Cloud {
  readonly points: THREE.Points
  readonly mat: THREE.ShaderMaterial
  private geo = new THREE.BufferGeometry()
  private lab: V3[] = []
  rgb: Rgb[] = []
  private from = new Float32Array(0)
  private to = new Float32Array(0)
  now = new Float32Array(0)
  private size = new Float32Array(0)
  private made = 0
  private d = 0.05
  constructor() {
    this.mat = new THREE.ShaderMaterial({
      alphaToCoverage: true,
      uniforms: { uUnroll: { value: 0 }, uCut: { value: 0 }, uPlane: { value: new THREE.Vector4(0, 1, 0, 2) }, uPx: { value: 1 }, uR: { value: 0.03 } },
      vertexShader: `attribute vec3 rgb; attribute float size; varying vec3 vRgb; varying float vR; varying float vGone; uniform float uPx, uR, uCut; uniform vec4 uPlane; ${UNROLL_GLSL}
void main() { vRgb = rgb; vGone = uCut > 0.5 && dot(position, uPlane.xyz) > uPlane.w ? 1.0 : 0.0; vec4 p = viewMatrix * vec4(unroll(position), 1.0); gl_Position = projectionMatrix * p; vR = max(0.6, uR * size * uPx / -p.z); gl_PointSize = 2.0 * vR + 2.0; }`,
      fragmentShader: `varying vec3 vRgb; varying float vR; varying float vGone;
void main() { if (vGone > 0.5) discard; float a = clamp(vR - length(gl_PointCoord - 0.5) * (2.0 * vR + 2.0) + 0.5, 0.0, 1.0); if (a < 0.02) discard; gl_FragColor = vec4(vRgb, a); }`,
    })
    this.points = new THREE.Points(this.geo, this.mat)
    this.points.frustumCulled = false
  }
  get count() { return this.rgb.length }
  /** About n colours, placed by the model. Does nothing when it already has them. */
  fill(n: number, posOf: (c: Rgb) => V3): boolean {
    if (n === this.made) return false
    this.made = n
    this.d = spacingFor(n)
    this.lab = packed(this.d)
    this.rgb = this.lab.map((l) => oklchToRgb(oklabToOklch(l)).map((v) => Math.min(1, Math.max(0, v))) as unknown as Rgb)
    const m = this.rgb.length
    this.from = new Float32Array(m * 3); this.to = new Float32Array(m * 3); this.now = new Float32Array(m * 3); this.size = new Float32Array(m).fill(1)
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.now, 3))
    this.geo.setAttribute('rgb', new THREE.BufferAttribute(new Float32Array(m * 3), 3))
    this.geo.setAttribute('size', new THREE.BufferAttribute(this.size, 1))
    ;(this.mat.uniforms.uR as THREE.IUniform).value = 0.62 * this.d
    this.aim(posOf, true)
    return true
  }
  aim(posOf: (c: Rgb) => V3, jump: boolean) {
    this.from.set(this.now)
    this.rgb.forEach((c, i) => { const p = posOf(c); this.to.set(p, i * 3) })
    if (jump) { this.from.set(this.to); this.place(1) }
  }
  place(e: number) {
    for (let i = 0; i < this.now.length; i++) this.now[i] = (this.from[i] ?? 0) + ((this.to[i] ?? 0) - (this.from[i] ?? 0)) * e
    const a = this.geo.getAttribute('position'); if (a) a.needsUpdate = true
  }
  /** Colours as the user is looking at them (colour-blind views, squint). */
  paint(look: (c: Rgb) => Rgb) {
    const a = this.geo.getAttribute('rgb') as THREE.BufferAttribute | undefined
    if (!a) return
    this.rgb.forEach((c, i) => (a.array as Float32Array).set(look(c), i * 3))
    a.needsUpdate = true
  }
  /** Swell the dots near these colours by `amount` (0: all one size). Near is judged in OKLab, by eye, not in the model. */
  near(colours: readonly Rgb[], amount: number) {
    const L = colours.map(labOf), a = this.geo.getAttribute('size')
    if (!a) return
    this.lab.forEach((p, i) => {
      let m = 9
      for (const q of L) m = Math.min(m, (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2)
      this.size[i] = 1 + (0.18 + 1.1 * Math.exp(-m / 0.0105) - 1) * amount
    })
    a.needsUpdate = true
  }
  /** The front dot under a screen point, or null. */
  hit(x: number, y: number, w: number, h: number, camera: THREE.Camera, flat: number, cut: THREE.Vector4 | null): { p: V3; rgb: Rgb } | null {
    const v = new THREE.Vector3(), px = Number((this.mat.uniforms.uPx as THREE.IUniform).value) / (window.devicePixelRatio || 1), R = 0.62 * this.d
    let best = -1, near = Infinity
    for (let i = 0; i < this.rgb.length; i++) {
      const p: V3 = [this.now[i * 3] ?? 0, this.now[i * 3 + 1] ?? 0, this.now[i * 3 + 2] ?? 0]
      if (cut && p[0] * cut.x + p[1] * cut.y + p[2] * cut.z > cut.w) continue
      v.set(...unroll(p, flat)).applyMatrix4(camera.matrixWorldInverse)
      const depth = -v.z
      if (depth <= 0 || depth > near) continue
      const r = Math.max(4, (R * (this.size[i] ?? 1) * px) / depth)
      v.applyMatrix4(camera.projectionMatrix)
      if (Math.hypot((v.x * 0.5 + 0.5) * w - x, (0.5 - v.y * 0.5) * h - y) <= r) { near = depth; best = i }
    }
    return best < 0 ? null : { p: [this.now[best * 3] ?? 0, this.now[best * 3 + 1] ?? 0, this.now[best * 3 + 2] ?? 0], rgb: this.rgb[best]! }
  }
  dispose() { this.geo.dispose(); this.mat.dispose() }
}
