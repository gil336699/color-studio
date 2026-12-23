import { describe, expect, it } from 'vitest'
import { insetsFor } from './insets'

describe('insets for the Look inside views', () => {
  it('keeps the plain layout where there is no notch', () => {
    expect(insetsFor({ top: 0, right: 0, bottom: 0, left: 0 }, 160)).toEqual({ top: 76, right: 12, bottom: 160, left: 12, side: 0 })
  })
  it('moves below the top bar when a notch pushes the bar down, and in from a notch at the side', () => {
    expect(insetsFor({ top: 0, right: 0, bottom: 0, left: 0 }, 260, 348).side).toBe(348)
    expect(insetsFor({ top: 59, right: 0, bottom: 34, left: 0 }, 240).top).toBe(119)
    expect(insetsFor({ top: 0, right: 59, bottom: 21, left: 59 }, 160)).toEqual({ top: 76, right: 59, bottom: 160, left: 59, side: 0 })
  })
})
