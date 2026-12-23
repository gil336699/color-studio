import { describe, expect, it } from 'vitest'
import { bareSeeds } from './bare-plates'

describe('plates with no mark', () => {
  it('finds the bare ones only, also where the coat wraps round', () => {
    const vw = 20, vh = 20, v = new Float32Array(vw * vh)
    v[5 * vw + 5] = 0.3 // a mark near seed A (cell 15, 15)
    v[0 * vw + 19] = 0.3 // a mark just over the wrap from seed C (cell 0, 0)
    v[19 * vw + 10] = 0.3 // … and just over the top edge from seed D (cell 30, 0)
    const seeds = [15, 15, 45, 45, 0, 0, 30, 0]
    expect(bareSeeds(v, vw, vh, seeds, 3)).toEqual([45, 45])
    expect(bareSeeds(new Float32Array(vw * vh), vw, vh, seeds, 3)).toEqual(seeds)
  })
})
