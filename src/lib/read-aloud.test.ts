import { describe, expect, it } from 'vitest'
import { spoken, speak } from './read-aloud'

describe('read to me', () => {
  it('says symbols and units as words', () => {
    expect(spoken('Sun 12° up')).toBe('Sun 12 degrees up')
    expect(spoken('a 1,900 K glow')).toBe('a 1900 kelvin glow')
    expect(spoken('about 800 K')).toBe('about 800 kelvin')
    expect(spoken('its light through 28× the air')).toBe('its light through 28 times the air')
    expect(spoken('peaks at 662 nm')).toBe('peaks at 662 nanometres')
    expect(spoken('62 · 24 · 14')).toBe('62, 24, 14')
  })
  it('reads a hex code letter by letter', () => {
    expect(spoken('#e4572e')).toBe('hex E 4 5 7 2 E')
  })
  it('does nothing where there is no speech (tests, old browsers)', () => {
    expect(() => speak('hello')).not.toThrow()
  })
})
