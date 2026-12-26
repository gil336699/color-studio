import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { BackSteps, layersIn, STEP_MS, type HistoryLike, type Layer } from './back'

/** A browser tab: its entries, and steps that arrive later, as real ones do. */
class Tab implements HistoryLike {
  entries: unknown[] = [null]
  at = 0
  left = false
  onpop: (state: unknown) => void = () => {}
  private queue: number[] = []
  get state() { return this.entries[this.at] }
  pushState(s: unknown) { this.entries = [...this.entries.slice(0, this.at + 1), s]; this.at++ }
  replaceState(s: unknown) { this.entries[this.at] = s }
  go(n = 0) { this.queue.push(n) }
  /** Let the steps asked for so far arrive. */
  settle() {
    while (this.queue.length) {
      const to = this.at + this.queue.shift()!
      if (to < 0) { this.left = true; continue }
      if (to >= this.entries.length) continue
      this.at = to
      this.onpop(this.state)
    }
  }
  /** The person's own buttons. */
  back() { this.go(-1); this.settle() }
  forward() { this.go(1); this.settle() }
}
/** The page: it shows what it is told, and reports what is on screen after each change, as the app does. */
function page(tab = new Tab()) {
  let on: Layer[] = []
  const shown: Layer[][] = []
  const steps: BackSteps = new BackSteps(tab, (l) => { shown.push([...l]); on = [...l]; steps.now(on) })
  tab.onpop = (s) => steps.moved(s)
  steps.start()
  return { tab, steps, shown, get on() { return on }, set(...l: Layer[]) { on = l; steps.now(on) } }
}

beforeEach(() => { vi.useFakeTimers() })
afterEach(() => { vi.useRealTimers() })

describe('Back closes what covers the scene', () => {
  it('closes Look inside, then leaves', () => {
    const p = page()
    p.set('inside')
    p.tab.back()
    expect(p.on).toEqual([])
    expect(p.tab.left).toBe(false)
    p.tab.back()
    expect(p.tab.left).toBe(true)
  })
  it('closes one thing at a time: Make first, then Look inside under it', () => {
    const p = page()
    p.set('inside')
    p.set('inside', 'make')
    p.tab.back()
    expect(p.on).toEqual(['inside'])
    p.tab.back()
    expect(p.on).toEqual([])
    expect(p.tab.left).toBe(false)
  })
  it('two layers opened at once are two steps', () => {
    const p = page()
    p.set('inside', 'shelf')
    p.tab.back()
    expect(p.on).toEqual(['inside'])
  })
  it('Forward opens it again', () => {
    const p = page()
    p.set('inside')
    p.tab.back()
    p.tab.forward()
    expect(p.on).toEqual(['inside'])
    p.tab.back()
    expect(p.on).toEqual([])
  })
})

describe('closing on the page takes its step away', () => {
  it('after Done, the next Back leaves: no empty step', () => {
    const p = page()
    p.set('inside')
    p.set()
    p.tab.settle()
    expect(p.shown).toEqual([])
    p.tab.back()
    expect(p.tab.left).toBe(true)
  })
  it('opening and closing many times leaves no steps behind', () => {
    const p = page()
    for (let i = 0; i < 20; i++) { p.set('inside'); p.tab.settle(); p.set(); p.tab.settle() }
    expect(p.tab.at).toBe(0)
    expect(p.tab.entries.length).toBeLessThanOrEqual(2)
  })
  it('closing two at once steps back past both', () => {
    const p = page()
    p.set('inside', 'shelf')
    p.set()
    p.tab.settle()
    expect(p.tab.at).toBe(0)
    expect(p.shown).toEqual([])
  })
  it('closing one, then the other, before the first step arrived never leaves the app', () => {
    const p = page()
    p.set('inside')
    p.set('inside', 'make')
    p.set('inside')
    p.set()
    p.tab.settle()
    expect(p.tab.left).toBe(false)
    expect(p.tab.at).toBe(0)
    expect(p.on).toEqual([])
  })
  it('something else opened before the step back arrived: it stays open, with its own step', () => {
    const p = page()
    p.set('inside')
    p.set()
    p.set('make')
    p.tab.settle()
    expect(p.on).toEqual(['make'])
    expect(p.shown).toEqual([])
    expect(layersIn(p.tab.state)).toEqual(['make'])
    p.tab.back()
    expect(p.on).toEqual([])
    expect(p.tab.left).toBe(false)
  })
  it('one dialog replacing another keeps one step', () => {
    const p = page()
    p.set('help')
    p.set('make')
    p.tab.settle()
    expect(p.tab.at).toBe(1)
    p.tab.back()
    expect(p.on).toEqual([])
  })
})

describe('what it must live with', () => {
  it('a reload inside a layer opens on the scene, and Back is not wasted', () => {
    const tab = new Tab()
    page(tab).set('inside', 'make')
    const again = page(tab)
    tab.settle()
    expect(again.on).toEqual([])
    expect(tab.at).toBe(0)
    tab.back()
    expect(tab.left).toBe(true)
  })
  it('a step back that never arrives does not jam it', () => {
    const tab = new Tab()
    tab.entries = [{ layers: ['inside'] }] // a copied tab, with nothing below
    const p = page(tab)
    tab.settle()
    vi.advanceTimersByTime(STEP_MS + 1)
    p.set('make')
    tab.back()
    expect(p.on).toEqual([])
  })
  it('a browser that refuses a new entry leaves the page working', () => {
    const tab = new Tab()
    tab.pushState = () => { throw new DOMException('too many', 'SecurityError') }
    const p = page(tab)
    expect(() => { p.set('inside'); p.set(); p.set('make') }).not.toThrow()
    expect(p.on).toEqual(['make'])
  })
  it('reads only its own entries', () => {
    for (const s of [null, undefined, 7, 'x', {}, { layers: 'inside' }, { other: 1 }]) expect(layersIn(s)).toEqual([])
    expect(layersIn({ layers: ['inside', 'nonsense', 'make'] })).toEqual(['inside', 'make'])
  })
})
