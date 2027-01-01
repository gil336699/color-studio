import { describe, expect, it } from 'vitest'
import { clearSave, readSave, writeSave, type Stores } from './autosave'

const store = (full = false) => {
  const m = new Map<string, string>()
  return { m, getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { if (full) throw new Error('full'); m.set(k, v) }, removeItem: (k: string) => { m.delete(k) } }
}
const tabOf = (all: ReturnType<typeof store>, tab = store()): Stores => ({ tab: () => tab, all: () => all })
const text = (t: string) => t

describe('the palette kept between visits', () => {
  it('gives each of two tabs its own palette back', () => {
    const all = store(), one = tabOf(all), two = tabOf(all)
    writeSave('one', one); writeSave('two', two); writeSave('one again', one)
    expect(readSave(text, two)).toBe('two')
    expect(readSave(text, one)).toBe('one again')
  })
  it('starts a new tab from the last one saved', () => {
    const all = store()
    writeSave('one', tabOf(all))
    expect(readSave(text, tabOf(all))).toBe('one')
  })
  it('passes over a damaged save', () => {
    const all = store(), tab = store(), s = tabOf(all, tab)
    writeSave('{"a":1}', s); tab.setItem([...tab.m.keys()][0]!, '{"a"')
    expect(readSave((t) => JSON.parse(t) as unknown, s)).toEqual({ a: 1 })
  })
  it('says when the browser is full, and works with storage blocked', () => {
    expect(writeSave('x', tabOf(store(true)))).toBe('tab')
    expect(writeSave('x', tabOf(store(true), store(true)))).toBe('lost')
    const blocked: Stores = { tab: () => { throw new Error('blocked') }, all: () => { throw new Error('blocked') } }
    expect(writeSave('x', blocked)).toBe('lost')
    expect(readSave(text, blocked)).toBeNull()
    expect(() => clearSave(blocked)).not.toThrow()
  })
  it('starts fresh in both places', () => {
    const s = tabOf(store())
    writeSave('x', s); clearSave(s)
    expect(readSave(text, s)).toBeNull()
  })
})
