import { describe, expect, it } from 'vitest'
import { countIn, hueIn, ideaFor, plainWord } from './idea-words'

const rule = (t: string) => { const i = ideaFor(t); return i && 'rule' in i ? i.rule : i ? 'room' : null }

describe('job words', () => {
  it('knows the words three people typed and got nothing for on 24 December', () => {
    const typed: [string, string][] = [
      ['festival', 'festival'], ['party', 'festival'], ['protein', 'diagram'], ['cell', 'diagram'], ['medical', 'diagram'], ['colour blind', 'diagram'],
      ['diagram', 'diagram'], ['chart', 'data'], ['complementary', 'complementary'], ['triad', 'triad'], ['hue', 'hue'], ['value', 'value-series'], ['primary colors', 'primary'],
    ]
    for (const [w, r] of typed) expect(rule(w), w).toBe(r)
  })
  it('finds a job inside a longer line; the event comes before the thing made for it', () => {
    expect(rule('music festival branding')).toBe('festival')
    expect(rule('festival poster')).toBe('festival')
    expect(rule('molecular mechanism diagram')).toBe('diagram')
    expect(rule('a poster for my band')).toBe('poster')
    expect(rule('company website')).toBe('accent')
    expect(rule('heat map')).toBe('heatmap')
    expect(rule('heatmap of expression data')).toBe('heatmap')
    expect(rule('colorblind safe chart')).toBe('diagram')
    expect(rule('before and after')).toBe('twoway')
  })
  it('tells split complementary from complementary, and both spellings of colour', () => {
    expect(rule('split complementary')).toBe('split')
    expect(rule('split-complementary colors')).toBe('split')
    expect(rule('complementary colours')).toBe('complementary')
    expect(rule('color wheel')).toBe('hue')
    expect(rule('afterimage')).toBe('room')
  })
  it('leaves the scenes, the animals and the variations their own words', () => {
    for (const w of ['sunset', 'dusk', 'night', 'summer', 'autumn', 'ginkgo', 'candle', 'star', 'campfire', 'zebra', 'leopard', 'warm', 'soft', 'pastel', 'contrast', 'dark', 'pink', 'ocean', 'rainbow', 'mist', 'shoes']) expect(rule(w), w).toBeNull()
  })
  it('matches whole words only', () => {
    for (const w of ['graphite', 'webbed', 'mapping', 'cellar', 'signal', 'planted', 'department', 'evaluate']) expect(rule(w), w).toBeNull()
  })
})

describe('a number in the line', () => {
  it('is taken out, with what is left as the word', () => {
    expect(countIn('6 colours')).toEqual({ count: 6, asked: 6, rest: '' })
    expect(countIn('six colors')).toEqual({ count: 6, asked: 6, rest: '' })
    expect(countIn('7 colours for a molecular diagram')).toEqual({ count: 7, asked: 7, rest: 'molecular diagram' })
    expect(countIn('sunset in 5 colours')).toEqual({ count: 5, asked: 5, rest: 'sunset' })
    expect(countIn('a palette with three colours')?.rest).toBe('')
  })
  it('keeps to what a palette holds and remembers what was asked', () => {
    expect(countIn('40 colours')).toEqual({ count: 12, asked: 40, rest: '' })
    expect(countIn('1 colour')).toMatchObject({ count: 2, asked: 1 })
  })
  it('is only a number of colours', () => {
    for (const w of ['60 30 10', '1900 kelvin', 'candle', 'two stars', '#663399']) expect(countIn(w), w).toBeNull()
  })
})

describe('the words around a word', () => {
  it('reads a colour word used with a job', () => {
    expect(hueIn('blue app')).toBe(260)
    expect(hueIn('pink festival')).toBe(355)
    expect(hueIn('festival')).toBeNull()
  })
  it('finds the word inside "autumn palette" and "warm colours"', () => {
    expect(plainWord('autumn palette')).toBe('autumn')
    expect(plainWord('warm colours')).toBe('warm')
    expect(plainWord('colours of the sunset')).toBe('sunset')
    expect(plainWord('palette')).toBe('')
  })
})
