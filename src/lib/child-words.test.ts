import { describe, expect, it } from 'vitest'
import { childWord, PICTURE_WORDS } from './child-words'

describe('child words', () => {
  it('lands a child’s first words on the nearest real scene', () => {
    expect(childWord('pink')?.to).toBe('sunset')
    expect(childWord('Ocean')?.to).toBe('midday')
    expect(childWord('beach')?.to).toBe('midday')
    expect(childWord('purple')?.to).toBe('dusk')
    expect(childWord('brown')?.to).toBe('late autumn')
    expect(childWord('yellow')?.to).toBe('ginkgo autumn')
  })
  it('never promises a colour the scene can’t show: pink and purple grow as a palette, a rainbow as every hue', () => {
    expect(childWord('pink')?.colour).toMatch(/^#[0-9A-F]{6}$/)
    expect(childWord('purple')?.colour).toMatch(/^#[0-9A-F]{6}$/)
    expect(childWord('rainbow')?.rule).toBe('sunflower')
    expect(childWord('rainbow')?.line).not.toMatch(/like this one/)
  })
  it('says that a colour it locks stays, since later scenes keep it', () => {
    for (const w of ['pink', 'purple']) expect(childWord(w)?.line).toMatch(/until you unlock it/)
  })
  it('opens the animal coats for animal words', () => {
    expect(childWord('animals')?.to).toBe('leopard')
    expect(childWord('pattern')?.to).toBe('leopard')
    expect(childWord('camouflage')?.to).toBe('leopard')
  })
  it('answers the question the sky is there for', () => {
    expect(childWord('Why is the sky blue?')?.to).toBe('midday')
    expect(childWord('why is the ocean cold')).toBeNull()
  })
  it('forgives capitals, spaces and an excited ending', () => {
    expect(childWord('  RAINBOW!! ')?.to).toBe('golden hour')
    expect(childWord('blue?')?.to).toBe('midday')
  })
  it('leaves words the scenes already know, and nonsense, to the rest of the search', () => {
    expect(childWord('dusk')).toBeNull()
    expect(childWord('candle')).toBeNull()
    expect(childWord('xyzzy')).toBeNull()
    expect(childWord('blueberry')).toBeNull()
  })
  it('speaks in the first layer: short lines, no symbols or units', () => {
    const words = ['red', 'pink', 'orange', 'yellow', 'gold', 'green', 'blue', 'sea', 'purple', 'brown', 'black', 'white', 'grey', 'rainbow', 'fire', 'snow', 'animals', 'camouflage']
    for (const w of words) {
      const cw = childWord(w)
      expect(cw, w).not.toBeNull()
      expect(cw!.line.split(/\s+/).length, w).toBeLessThanOrEqual(18)
      expect(cw!.line, w).not.toMatch(/[°×λ]|\bnm\b|\d+\s*K\b|\d/)
    }
  })
  it('offers six picture buttons, each a different scene, each with a plain line', () => {
    expect(PICTURE_WORDS).toHaveLength(6)
    expect(new Set(PICTURE_WORDS.map((p) => p.word.to)).size).toBe(6)
    for (const p of PICTURE_WORDS) expect(p.word.line, p.label).not.toMatch(/[°×λ]|\bnm\b|\d/)
  })
})
