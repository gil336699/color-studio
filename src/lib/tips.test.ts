import { describe, expect, it } from 'vitest'
import { freshMemory, markDone, nextTip, noteShown, readMemory, splitWhisper, whisperMs, type TipContext, type TipId, type TipMemory } from './tips'

const ctx = (over: Partial<TipContext> = {}): TipContext => ({
  source: 'sky', busy: false, returning: false, today: '2026-12-22', sinceDrag: null, idle: 0, drags: 0, snoozed: new Set(), showing: null, ...over,
})
const doneWith = (...ids: TipId[]): TipMemory => ids.reduce(markDone, freshMemory())

describe('tips: one gesture at a time', () => {
  it('opens with "drag" on a scene, and with the walk along the animals on the Picture', () => {
    expect(nextTip(freshMemory(), ctx())).toBe('drag')
    expect(nextTip(freshMemory(), ctx({ source: 'picture' }))).toBe('walk')
  })
  it('on the Picture: walk first, then shrink; neither shows on a scene', () => {
    let m = freshMemory()
    expect(nextTip(m, ctx({ source: 'picture' }))).toBe('walk')
    m = markDone(m, 'walk')
    expect(nextTip(m, ctx({ source: 'picture' }))).toBe('gene')
    m = markDone(m, 'gene')
    expect(nextTip(m, ctx({ source: 'picture' }))).toBe('shrink')
    m = markDone(m, 'shrink')
    expect(nextTip(m, ctx({ source: 'picture' }))).toBe(null)
    expect(nextTip(markDone(freshMemory(), 'drag'), ctx({ source: 'sky' }))).not.toBe('walk')
  })
  it('goes drag → hold → variations → grey → other light, each after the one before is done', () => {
    let m = freshMemory()
    const seen: (TipId | null)[] = []
    for (const id of ['drag', 'hold', 'vary', 'grey', 'sources'] as TipId[]) {
      const t = nextTip(m, ctx({ sinceDrag: 1 }))
      seen.push(t)
      m = markDone(m, id)
    }
    expect(seen).toEqual(['drag', 'hold', 'vary', 'grey', 'sources'])
  })
  it('the variations wake 20 s after the first drag even without a hold, once the hold tip steps aside', () => {
    const m = doneWith('drag')
    expect(nextTip(m, ctx({ sinceDrag: 25 }))).toBe('hold')
    expect(nextTip(m, ctx({ sinceDrag: 10, snoozed: new Set<TipId>(['hold']) }))).toBe(null)
    expect(nextTip(m, ctx({ sinceDrag: 25, snoozed: new Set<TipId>(['hold']) }))).toBe('vary')
  })
  it('other light comes after three drags even if the grey check was never tried', () => {
    const m = doneWith('drag', 'hold', 'vary')
    expect(nextTip(m, ctx({ drags: 1, snoozed: new Set<TipId>(['grey']) }))).toBe(null)
    expect(nextTip(m, ctx({ drags: 3, snoozed: new Set<TipId>(['grey']) }))).toBe('sources')
  })
  it('typed words are offered only when the person hesitates', () => {
    const m = doneWith('drag', 'hold', 'vary', 'grey', 'sources')
    expect(nextTip(m, ctx({ idle: 2 }))).toBe('card')
    expect(nextTip(m, ctx({ idle: 9 }))).toBe('type')
  })
  it('offers a drawing to try once the palette has been grown on Skin, before Make', () => {
    const m = doneWith('drag', 'hold', 'vary', 'grey', 'sources', 'card', 'seam')
    expect(nextTip(m, ctx())).toBe('picture')
    expect(nextTip(markDone(m, 'picture'), ctx())).toBe('yours')
    expect(nextTip(markDone(markDone(m, 'picture'), 'yours'), ctx())).toBe('keep')
    expect(nextTip(markDone(markDone(markDone(m, 'picture'), 'yours'), 'keep'), ctx())).toBe('make')
  })
  it('never shows a tip while something covers the screen', () => {
    expect(nextTip(freshMemory(), ctx({ busy: true }))).toBe(null)
  })
  it('a returning visit gets at most one new tip a day', () => {
    let m = doneWith('drag', 'hold')
    const c = ctx({ returning: true, sinceDrag: 30 })
    expect(nextTip(m, c)).toBe('vary')
    m = noteShown(m, true, c.today)
    // The one on screen may stay; no second one today.
    expect(nextTip(m, { ...c, showing: 'vary' })).toBe('vary')
    m = markDone(m, 'vary')
    expect(nextTip(m, { ...c, showing: null })).toBe(null)
    expect(nextTip(m, { ...c, today: '2026-12-23', showing: null })).toBe('grey')
    // A first visit has no daily limit.
    expect(nextTip(m, ctx({ sinceDrag: 30 }))).toBe('grey')
  })
  it('reads old saves: the 0.4 quick start taught drag, hold and other light', () => {
    expect(readMemory(null, true).done).toEqual(['drag', 'hold', 'sources'])
    expect(readMemory(null, false).done).toEqual([])
    expect(readMemory('{"done":["drag","nonsense","card"],"day":"2026-12-21","shownToday":1}', false)).toEqual({ done: ['drag', 'card'], day: '2026-12-21', shownToday: 1 })
    expect(readMemory('{broken', false).done).toEqual([])
  })
})

describe('whispers a reader can finish', () => {
  it('stay about 2 s plus 0.35 s a word, from 5.2 to 20 s', () => {
    expect(whisperMs('Copied.')).toBe(5200)
    expect(whisperMs(Array(30).fill('word').join(' '))).toBe(12500)
    expect(whisperMs(Array(80).fill('word').join(' '))).toBe(20000)
    // A reader at 3 words a second finishes every whisper up to 54 words.
    for (const n of [10, 20, 40, 54]) expect(whisperMs(Array(n).fill('w').join(' '))).toBeGreaterThanOrEqual((n / 3) * 1000)
  })
  it('show the first sentence and keep the rest behind "Why?"', () => {
    const long = 'Sun 3° up: its light crosses 13 times as much air as from overhead. Blue is scattered away first, so the light that is left is orange, and the hills catch it.'
    expect(splitWhisper(long)).toEqual(['Sun 3° up: its light crosses 13 times as much air as from overhead.', 'Blue is scattered away first, so the light that is left is orange, and the hills catch it.'])
    expect(splitWhisper('Copied the hex #E4572E. Paste it anywhere.')).toEqual(['Copied the hex #E4572E. Paste it anywhere.', ''])
  })
})

describe('splitWhisper with a line break', () => {
  it('keeps everything before the break on screen, however long, and puts the rest behind Why?', () => {
    const kid = 'This frog has no blue paint in its skin. Tiny shiny crystals bounce blue light back to you, every single time you look.'
    expect(splitWhisper(`${kid}\nThe grown-up part.`)).toEqual([kid, 'The grown-up part.'])
  })
})
