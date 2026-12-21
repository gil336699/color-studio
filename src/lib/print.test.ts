import { describe, expect, it } from 'vitest'
import { makeSwatch, type PrintModel } from '../engine'
import { printColor } from './print'

describe('printColor', () => {
  it('separates each swatch once per model', () => {
    let calls = 0
    const model = { separate: (lch: { l: number; c: number; h: number }) => { calls++; return { cmyk: [0, 0, 0, 0] as const, printed: lch, fits: true, shift: 0 } } } as unknown as PrintModel
    const a = makeSwatch({ l: 0.6, c: 0.1, h: 30 }), b = makeSwatch({ l: 0.4, c: 0.1, h: 200 })
    printColor(model, a); printColor(model, a); printColor(model, b)
    expect(calls).toBe(2)
    const other = { ...model } as PrintModel
    printColor(other, a)
    expect(calls).toBe(3)
  })
})
