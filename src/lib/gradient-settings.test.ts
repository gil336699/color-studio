import { describe, expect, it } from 'vitest'
import { gradientStops } from './gradient-settings'
import { makeSwatch } from '../engine'

const s = (l: number, name: string) => makeSwatch({ l, c: 0.05, h: 200 }, 'srgb', name)

describe('gradientStops', () => {
  const list = [s(0.5, 'mid'), s(0.9, 'light'), s(0.2, 'dark'), s(0.5, 'mid 2')]
  it('light to dark sorts by value and keeps ties in dock order', () => {
    expect(gradientStops(list, 'value').map((x) => x.name)).toEqual(['light', 'mid', 'mid 2', 'dark'])
  })
  it('dock order keeps the dock’s order and does not change the list it was given', () => {
    const out = gradientStops(list, 'palette')
    expect(out.map((x) => x.name)).toEqual(['mid', 'light', 'dark', 'mid 2'])
    expect(out).not.toBe(list)
  })
})
