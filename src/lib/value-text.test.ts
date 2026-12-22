import { describe, expect, it } from 'vitest'
import { parseHex, rgbToOklch } from '../engine'
import { valueAndLooks, valueText } from './value-text'

const lch = (h: string) => rgbToOklch(parseHex(h) ?? [0, 0, 0])

describe('value and looks side by side', () => {
  it('a grey looks as light as its value, so only the value shows', () => {
    expect(valueAndLooks(lch('#777777')).looks).toBeNull()
    expect(valueText(lch('#777777'))).toMatch(/^value \d+$/)
  })
  it('pure blue looks much lighter than its value, and says the estimate is rough', () => {
    const v = valueAndLooks(lch('#0000ff'))
    expect(v.value).toBe(32)
    expect(v.looks).toBeGreaterThan(60)
    expect(valueText(lch('#0000ff'))).toMatch(/^value 32, looks about \d+$/)
  })
})
