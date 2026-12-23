import { describe, expect, it } from 'vitest'
import { GENES, type Edits } from './genome'
import { PATH, placeOf, savedNumber } from './coat-path'
import { GENE_KEY, readAnimal, writeAnimal } from './saved-animal'

describe('an animal in a saved scene', () => {
  it('keeps every animal’s number for good (saves and links depend on this list)', () => {
    const saved = Object.fromEntries(PATH.map((a, k) => [a.id, savedNumber(k)]))
    expect(saved).toEqual({
      bunny: 0, azureus: 1, leopard: 2, boxfish: 3, zebra: 4, mappa: 5, leucomelas: 6, giraffe: 7, meleagris: 8,
      bug: 9, crab: 10, mandarin: 11, turtle: 12, chromodorid: 13, beetle: 14, leafhopper: 15, mackerel: 16, discus: 17, moray: 18, trigger: 19,
    })
    for (const [id, n] of Object.entries(saved)) expect(PATH[placeOf(n)]!.id).toBe(id)
  })
  it('writes an animal with changed genes and reads back the same one, each gene under its own key', () => {
    const edits: Edits = { pattern: 11, plates: -12, size: 13, colours: 14, shift: 15, speckles: -16 }
    // These names are in saved palettes and shared links: they may never change.
    expect(GENE_KEY).toEqual({ pattern: 'gp', size: 'gs', plates: 'gl', colours: 'gc', shift: 'gh', speckles: 'gf' })
    expect(Object.keys(GENE_KEY).sort()).toEqual([...GENES].sort())
    for (const base of [3, 17, -1]) {
      const inv = { base, dice: base < 0 ? 99 : 0, edits }
      expect(readAnimal(writeAnimal(5, inv))).toEqual({ place: base < 0 ? 5 : base, invented: inv })
    }
    expect(readAnimal(writeAnimal(5, null))).toEqual({ place: 5, invented: null })
  })
  it('drops numbers it can’t trust, and falls back to the plain animal', () => {
    const plain = { place: placeOf(4), invented: null }
    expect(readAnimal({ animal: 4, inv: 1, base: 999, dice: 5 })).toEqual(plain)
    expect(readAnimal({ animal: 4, inv: 1, base: -1, dice: 0 })).toEqual(plain)
    expect(readAnimal({ animal: 4, inv: 1, base: 4, dice: 0, gp: 1.5, gs: 2 ** 40, gc: NaN, gh: 7 })).toEqual({ place: placeOf(4), invented: { base: placeOf(4), dice: 0, edits: { shift: 7 } } })
    expect(readAnimal({ animal: 999 })).toBeNull()
    expect(readAnimal({ animal: NaN })).toBeNull()
    expect(readAnimal({})).toBeNull()
  })
})
