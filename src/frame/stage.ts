// The stage that hosts the sources, full screen behind the glass. One source shows at a time; the others sleep. It owns
// the two gestures every source shares: hold (450 ms without moving) to explain what is under the finger, and a sideways
// two-finger swipe on a trackpad for the next source. Plain TypeScript, so the React shell only tells it where to go.
import type { Frame, Source, Why } from './types'

export interface StageEvents {
  /** A source came on screen. `quiet`: no arrival hint (a typed word already said what happened). */
  onGo(index: number, quiet: boolean): void
  /** A hold opened (with what to show and where) or closed (null). */
  onHold(why: Why | null, x: number, y: number): void
  /** A finger or button went down on the scene: whatever it drags is a new undo step. */
  onDown?(): void
  /** A sideways trackpad swipe asks for another source. Without this the stage switches by itself. */
  onSwipe?(index: number): void
}

const HOLD_MS = 450
const SLOP = 6

export class SourceStage {
  private hosts: HTMLElement[] = []
  /** Each source's own controls sit here, beside the stage: the stage is a slider, and a slider's children are read as
   *  decoration, so buttons inside it could go unheard. */
  private uis: HTMLElement[] = []
  private cur = -1
  private holdTimer = 0
  private downAt: [number, number] | null = null
  private swipeAcc = 0
  private swipeLock = 0
  /** True from the moment a hold opens until the finger lifts. */
  holding = false
  private off: (() => void)[] = []
  /** The window size each source last laid itself out for. A source asleep during a resize lays out again on waking. */
  private sized: string[] = []
  private stamp() { return `${innerWidth}x${innerHeight}@${devicePixelRatio}` }

  constructor(el: HTMLElement, readonly sources: readonly Source[], frame: Frame, private ev: StageEvents, uiEl: HTMLElement = el) {
    this.hosts = sources.map((s) => {
      const h = document.createElement('div')
      h.className = 'source'
      h.dataset.id = s.id
      // A sleeping source is faded out, not removed: inert keeps its controls out of Tab and screen readers.
      h.inert = true
      el.append(h)
      return h
    })
    this.uis = sources.map((s) => {
      const u = document.createElement('div')
      u.className = 'source-ui'
      u.dataset.id = s.id
      u.inert = true
      uiEl.append(u)
      return u
    })
    sources.forEach((s, i) => s.mount(this.hosts[i]!, frame, this.uis[i]!))
    this.sized = sources.map(() => this.stamp())
    const on = <K extends keyof WindowEventMap>(t: EventTarget, type: K, fn: (e: WindowEventMap[K]) => void, opts?: AddEventListenerOptions) => {
      t.addEventListener(type, fn as EventListener, opts)
      this.off.push(() => t.removeEventListener(type, fn as EventListener, opts))
    }
    const resized = () => { const s = this.sources[this.cur]; if (s) { s.resize(); this.sized[this.cur] = this.stamp() } }
    on(window, 'resize', resized)
    // Moving the window to a screen with another pixel density need not fire 'resize'; this query does.
    let dpr: MediaQueryList | null = null
    const watchDpr = () => {
      dpr = matchMedia(`(resolution: ${devicePixelRatio}dppx)`)
      dpr.addEventListener('change', onDpr, { once: true })
    }
    const onDpr = () => { resized(); watchDpr() }
    watchDpr()
    this.off.push(() => dpr?.removeEventListener('change', onDpr))
    on(el, 'pointerdown', (e) => {
      if (!e.isPrimary) { this.cancelHold(); return }
      this.ev.onDown?.()
      this.downAt = [e.clientX, e.clientY]
      clearTimeout(this.holdTimer)
      this.holdTimer = window.setTimeout(() => {
        if (!this.downAt) return
        const w = this.sources[this.cur]?.why(this.downAt[0], this.downAt[1]) ?? null
        if (!w) return
        this.holding = true
        this.ev.onHold(w, this.downAt[0], this.downAt[1])
      }, HOLD_MS)
    })
    // A press on a source's own controls is the person moving the scene too (its own undo step); it never explains.
    if (uiEl !== el) on(uiEl, 'pointerdown', (e) => { if (e.isPrimary) this.ev.onDown?.() })
    on(el, 'pointermove', (e) => {
      if (!this.downAt || Math.hypot(e.clientX - this.downAt[0], e.clientY - this.downAt[1]) <= SLOP) return
      this.cancelHold()
      // Moving after a hold turns it into a drag: the bubble closes and letting go commits as usual.
      if (this.holding) { this.holding = false; this.ev.onHold(null, 0, 0) }
    })
    // On the window, so it runs after the source's own pointerup (which reads `holding` to skip its tap).
    const end = () => {
      this.downAt = null
      clearTimeout(this.holdTimer)
      if (this.holding) { this.holding = false; this.ev.onHold(null, 0, 0) }
    }
    on(window, 'pointerup', end)
    on(window, 'pointercancel', end)
    on(el, 'wheel', (e) => {
      if (Math.abs(e.deltaX) <= Math.abs(e.deltaY) * 1.5 || performance.now() < this.swipeLock) return
      this.swipeAcc += e.deltaX
      if (Math.abs(this.swipeAcc) > 160) {
        const to = this.cur + Math.sign(this.swipeAcc)
        if (this.ev.onSwipe) this.ev.onSwipe(to)
        else this.go(to)
        this.swipeAcc = 0; this.swipeLock = performance.now() + 700
      }
    }, { passive: true })
  }

  private cancelHold() { this.downAt = null; clearTimeout(this.holdTimer) }

  private asleep = false
  /** Look inside covers the scene: it stops drawing, and its controls leave Tab order until it comes back. */
  sleep(on: boolean) {
    if (on === this.asleep) return
    this.asleep = on
    this.quiet(this.cur, on)
    if (on) this.sources[this.cur]?.show(false)
    else this.wake(this.cur)
  }

  /** Take a source's scene and controls out of Tab order and screen readers, or put them back. */
  private quiet(i: number, on: boolean) {
    const h = this.hosts[i], u = this.uis[i]
    if (h) h.inert = on
    if (u) { u.inert = on; u.classList.toggle('on', !on) }
  }

  /** Show a source, laying it out first if the window changed while it slept. */
  private wake(i: number) {
    const s = this.sources[i]!
    s.show(true)
    if (this.sized[i] !== this.stamp()) { s.resize(); this.sized[i] = this.stamp() }
  }

  get index() { return this.cur }
  get source(): Source | undefined { return this.sources[this.cur] }

  go(i: number, quiet = false) {
    const n = this.sources.length
    const next = ((i % n) + n) % n
    if (next === this.cur) return
    if (this.cur >= 0) { if (!this.asleep) this.sources[this.cur]!.show(false); this.hosts[this.cur]!.classList.remove('on'); this.quiet(this.cur, true) }
    this.cur = next
    this.hosts[next]!.classList.add('on')
    this.quiet(next, this.asleep)
    // A file opened while Look inside covers the scene switches source but leaves it asleep until Done.
    if (!this.asleep) this.wake(next)
    this.ev.onGo(next, quiet)
  }

  destroy() {
    clearTimeout(this.holdTimer)
    for (const f of this.off) f()
    this.off = []
    this.sources.forEach((s, i) => { if (i === this.cur) s.show(false); s.destroy?.() })
    for (const h of [...this.hosts, ...this.uis]) h.remove()
  }
}
