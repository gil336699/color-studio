// Helpers every mode shares: colour to CSS, springs, sound (off until asked) and haptics. Toasts and help belong to the
// app (ModeHost.status and each mode's info card).
import { fitted, nameOf, oklchToRgb, toHex, valueOf, type Gamut, type Oklch } from '../../engine'

export const P3 = typeof matchMedia !== 'undefined' && matchMedia('(color-gamut: p3)').matches
export const REDUCED = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches
export const GAMUT: Gamut = P3 ? 'p3' : 'srgb'

/** CSS for an OKLCH colour, fitted into the screen's gamut. */
export function css(p: Oklch, gamut: Gamut = GAMUT): string {
  const f = fitted(p, gamut)
  if (gamut === 'p3') {
    const [r, g, b] = f.rgb
    return `color(display-p3 ${r.toFixed(4)} ${g.toFixed(4)} ${b.toFixed(4)})`
  }
  return toHex(f.rgb)
}
export const hexOf = (p: Oklch): string => toHex(fitted(p, 'srgb').rgb)
export const rgbOf = (p: Oklch, gamut: Gamut = 'srgb') => fitted(p, gamut).rgb
export const isLight = (p: Oklch): boolean => valueOf(p) > 60
export const ink = (p: Oklch): string => (isLight(p) ? 'rgba(0,0,0,.82)' : 'rgba(255,255,255,.92)')
export { nameOf, oklchToRgb }

export const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))
export const wrap = (h: number) => ((h % 360) + 360) % 360
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t
/** Shortest way round the hue circle. */
export const lerpHue = (a: number, b: number, t: number) => a + ((((b - a) % 360) + 540) % 360 - 180) * t

/** A critically damped spring toward a target, frame by frame. */
export class Spring {
  v = 0
  constructor(public x: number, public k = 120) {}
  step(target: number, dt: number) {
    if (REDUCED) { this.x = target; this.v = 0; return this.x }
    const c = 2 * Math.sqrt(this.k)
    const a = this.k * (target - this.x) - c * this.v
    this.v += a * dt
    this.x += this.v * dt
    return this.x
  }
}

/** Short vibration where the device supports it (Android); silently nothing elsewhere. */
export const buzz = (ms: number | number[]) => { try { navigator.vibrate?.(ms) } catch { /* not supported */ } }

/**
 * Sound, off until asked. Lightness sets pitch (light = high), a pairing people agree on across cultures
 * (Spence 2011, crossmodal correspondences); chroma sets loudness. Hue has no agreed sound, so it gets none.
 */
export class Tone {
  private ctx: AudioContext | null = null
  private osc: OscillatorNode | null = null
  private gain: GainNode | null = null
  on = false
  toggle(): boolean {
    this.on = !this.on
    if (this.on && !this.ctx) {
      this.ctx = new AudioContext()
      this.osc = this.ctx.createOscillator()
      this.osc.type = 'sine'
      const filter = this.ctx.createBiquadFilter()
      filter.type = 'lowpass'
      filter.frequency.value = 1800
      this.gain = this.ctx.createGain()
      this.gain.gain.value = 0
      this.osc.connect(filter).connect(this.gain).connect(this.ctx.destination)
      this.osc.start()
    }
    if (this.ctx) void (this.on ? this.ctx.resume() : this.ctx.suspend())
    return this.on
  }
  set(p: Oklch) {
    if (!this.on || !this.ctx || !this.osc || !this.gain) return
    const t = this.ctx.currentTime
    this.osc.frequency.setTargetAtTime(160 * 2 ** (p.l * 2.6), t, 0.05)
    this.gain.gain.setTargetAtTime(0.025 + Math.min(0.3, p.c) * 0.18, t, 0.08)
  }
  thud() {
    if (!this.on || !this.ctx) return
    const t = this.ctx.currentTime
    const o = this.ctx.createOscillator(), g = this.ctx.createGain()
    o.type = 'triangle'
    o.frequency.setValueAtTime(110, t)
    o.frequency.exponentialRampToValueAtTime(48, t + 0.18)
    g.gain.setValueAtTime(0.25, t)
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.22)
    o.connect(g).connect(this.ctx.destination)
    o.start(t)
    o.stop(t + 0.25)
  }
  chime(p?: Oklch) {
    if (!this.on || !this.ctx || !p) return
    const t = this.ctx.currentTime
    const o = this.ctx.createOscillator(), g = this.ctx.createGain()
    o.frequency.value = 220 * 2 ** (p.l * 2.6)
    g.gain.setValueAtTime(0.12, t)
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.6)
    o.connect(g).connect(this.ctx.destination)
    o.start(t)
    o.stop(t + 0.65)
  }
  /** Stop and close the AudioContext, so a mode that leaves leaves no sound running. */
  close() {
    const ctx = this.ctx
    this.ctx = null
    this.osc = null
    this.gain = null
    this.on = false
    if (ctx && ctx.state !== 'closed') ctx.close().catch(() => { /* already closing */ })
  }
}

export function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', html = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag)
  if (cls) e.className = cls
  if (html) e.innerHTML = html
  return e
}
