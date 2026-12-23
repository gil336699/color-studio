import { describe, expect, it } from 'vitest'
import { MIN_SLOT, STRIP_SLOT, dragPlace, placeAt, restPlace, rowShift, walkLayout } from './walk-strip'

const wide = walkLayout(564, 20), phone = walkLayout(349, 20)

describe('the walk along the animals', () => {
  it('shows every animal when each gets a slot you can hit, and becomes a strip when they do not', () => {
    expect(wide.strip).toBe(false)
    expect(wide.slot).toBeGreaterThanOrEqual(MIN_SLOT)
    expect(phone.strip).toBe(true)
    expect(phone.slot).toBe(STRIP_SLOT)
    // A sideways phone's 414 px box doesn't fit twenty either.
    expect(walkLayout(414, 20).strip).toBe(true)
  })
  it('keeps the animal you are on in the middle of the strip', () => {
    for (const at of [0, 7, 19]) expect(rowShift(phone, at) + (at + 0.5) * phone.slot).toBeCloseTo(phone.inner / 2)
    expect(rowShift(wide, 7)).toBe(0)
  })
  it('finds the animal under a tap, wherever the strip has moved', () => {
    expect(Math.round(placeAt(phone, phone.inner / 2, 7))).toBe(7)
    expect(Math.round(placeAt(phone, phone.inner / 2 + 2 * phone.slot, 7))).toBe(9)
    expect(Math.round(placeAt(wide, 5.5 * wide.slot, 0))).toBe(5)
    // Past either end is the end.
    expect(placeAt(phone, 0, 0)).toBe(0)
    expect(placeAt(wide, 9999, 0)).toBe(19)
  })
  it('pulls the strip with the finger, and moves the ring to the finger when all fit', () => {
    expect(dragPlace(phone, 100, 100 + 3 * phone.slot, 7)).toBeCloseTo(10)
    expect(dragPlace(phone, 100 + 3 * phone.slot, 100, 7)).toBeCloseTo(4)
    expect(dragPlace(wide, 5.5 * wide.slot, 0, 12)).toBeCloseTo(5)
  })
  it('lets a flick carry on, at most four animals, and only on the strip', () => {
    expect(restPlace(phone, 7, 0)).toBe(7)
    expect(restPlace(phone, 7, -1)).toBe(10)
    expect(restPlace(phone, 7, -50)).toBe(11)
    expect(restPlace(phone, 1, 50)).toBe(0)
    expect(restPlace(wide, 7, -50)).toBe(7)
  })
})
