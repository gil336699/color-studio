import { describe, expect, it } from 'vitest'
import { PATH, placeOf, savedNumber } from '../nature/coat-path'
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
  it('opens palettes saved by 0.5 on the animal they were saved with, wherever it now stands on the walk', () => {
    const was = ['Sea bunny', 'Blue poison frog', 'Leopard', 'Yellow boxfish', 'Zebra', 'Map pufferfish', 'Yellow-banded poison frog', 'Giraffe', 'Guineafowl puffer']
    was.forEach((name, animal) => {
      expect(PATH[placeOf(animal)]!.name).toBe(name)
      const p = new PictureSource()
      p.restore({ animal })
      expect(p.scene()).toEqual({ animal })
    })
  })
  it('gives every animal its own number, and ignores one it does not know', () => {
    PATH.forEach((_, k) => { expect(savedNumber(k)).toBeGreaterThanOrEqual(0); expect(placeOf(savedNumber(k))).toBe(k) })
    const p = new PictureSource()
    p.tune('zebra'); p.restore({ animal: 999 })
    expect(p.scene()).toEqual({ animal: 4 })
  })
})
