import { describe, expect, it } from 'vitest'
import { parseShare, shareHash, toDoc, makeSwatch } from '../engine'
import { MAX_COLORS } from '../state'
import { cutNote, fitDoc } from './open-doc'

const doc = (n: number) => toDoc(Array.from({ length: n }, (_, i) => makeSwatch({ l: 0.3 + (0.5 * i) / Math.max(1, n), c: 0.08, h: (i * 137.5) % 360 }, 'srgb')), { name: 'Test', gamut: 'srgb' })

describe('fitDoc: one limit for files, pastes and links', () => {
  it('refuses one colour, from a shared link too', () => {
    const shared = parseShare(`#${shareHash(doc(1))}`)!
    expect(shared.colors).toHaveLength(1)
    const f = fitDoc(shared, 'This link')
    expect(f.ok).toBe(false)
    if (!f.ok) expect(f.error).toMatch(/^This link has only one colour/)
  })
  it(`keeps the first ${MAX_COLORS} of a longer link and says so`, () => {
    const shared = parseShare(`#${shareHash(doc(20))}`)!
    expect(shared.colors).toHaveLength(20)
    const f = fitDoc(shared, 'This link')
    expect(f.ok && f.doc.colors).toHaveLength(MAX_COLORS)
    expect(f.ok && f.doc.colors[0]).toEqual(shared.colors[0])
    expect(f.ok && cutNote(f.cut)).toBe(` (the first ${MAX_COLORS} of 20; a palette holds ${MAX_COLORS})`)
  })
  it('passes a palette inside the limits unchanged', () => {
    const d = doc(5)
    const f = fitDoc(d, 'x')
    expect(f.ok && f.doc).toBe(d)
    expect(f.ok && cutNote(f.cut)).toBe('')
  })
})
