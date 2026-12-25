import { describe, expect, it } from 'vitest'
import { hasWord } from './words'

describe('hasWord', () => {
  it('finds a whole word anywhere in the text, and its plural', () => {
    expect(hasWord('a misty morning', 'mist|misty')).toBe(true)
    expect(hasWord('two stars', 'star')).toBe(true)
    expect(hasWord('warm white', 'bulb|warm white')).toBe(true)
  })
  it('does not find a word inside another word', () => {
    for (const [text, list] of [['campus', 'camp'], ['starfish', 'star'], ['industry', 'dust'], ['nuclear', 'clear'], ['december', 'ember'], ['chill', 'hill'], ['nightclub', 'night'], ['waterfall', 'fall'], ['chemist', 'mist']] as const) {
      expect(hasWord(text, list), text).toBe(false)
    }
  })
})
