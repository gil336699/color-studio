import { describe, expect, it } from 'vitest'
import { childWidth, flowersBeside, MIN_R, NAME_GAP } from './beside'

// The room left of the dock and under Garden's bar, on phones held sideways, with the height of the tallest name there.
const phones = {
  '932 x 430': [{ left: 12, right: 592, top: 134, bottom: 420 }, 32],
  '844 x 390': [{ left: 12, right: 496, top: 134, bottom: 380 }, 32],
  '667 x 375': [{ left: 12, right: 358, top: 134, bottom: 365 }, 45],
} as const

describe('Mutate beside the dock (a phone held sideways)', () => {
  for (const [name, [room, nameH]] of Object.entries(phones)) {
    it(`${name}: eight flowers a finger can hit, with their names, inside the free room`, () => {
      const { parent, children } = flowersBeside(room, 8, nameH), cw = childWidth(room, 8)
      expect(children).toHaveLength(8)
      for (const c of children) {
        expect(c.r).toBeGreaterThanOrEqual(MIN_R)
        expect(c.x - cw / 2).toBeGreaterThanOrEqual(room.left - 0.01)
        expect(c.x + cw / 2).toBeLessThanOrEqual(room.right + 0.01)
        expect(c.y - c.r).toBeGreaterThanOrEqual(room.top - 0.01)
        expect(c.y + c.r + NAME_GAP + nameH).toBeLessThanOrEqual(room.bottom + 0.01)
        expect(c.x - cw / 2).toBeGreaterThanOrEqual(parent.x + parent.r)
      }
      // The first row's names end before the second row's flowers start.
      expect(children[0]!.y + children[0]!.r + NAME_GAP + nameH).toBeLessThan(children[4]!.y - children[4]!.r)
    })
  }
  it('keeps 44 px flowers, clear of the bar above, when the room is too low', () => {
    for (const c of flowersBeside({ left: 12, right: 300, top: 134, bottom: 200 }, 8, 45).children) { expect(c.r).toBe(MIN_R); expect(c.y - c.r).toBeGreaterThanOrEqual(134) }
  })
})
