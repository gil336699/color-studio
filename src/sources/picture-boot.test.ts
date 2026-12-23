import { describe, expect, it } from 'vitest'
import { PictureSource } from './picture'

// The app asks every source for its knob during its first render, before any source is mounted. Opening the app on
// Picture (a reload there, or any shared link) crashed in 0.5 builds until knob() and why() checked for this.
describe('Picture before it is mounted', () => {
  it('has no knob yet, and nothing to explain', () => {
    const p = new PictureSource()
    expect(p.knob()).toBeNull()
    expect(p.why(10, 10)).toBeNull()
  })
  it('keeps a typed animal for when it is shown', () => {
    const p = new PictureSource()
    expect(p.tune('zebra')).toMatch(/^Zebra: /)
    expect(p.scene()).toEqual({ animal: 4 })
  })
})
