import { describe, expect, it } from 'vitest'
import { nextStep, PATH_STEPS, stepOf, type InsideId } from './path'

describe('the path through Look inside', () => {
  it('leads from any view to Make, one step at a time, whatever the checks say', () => {
    const order = PATH_STEPS.map((s) => s.id)
    for (const v of PATH_STEPS.flatMap((s) => s.views.map((x) => x.id))) for (const grey of [true, false]) for (const redGreen of [true, false]) {
      let at: InsideId = v
      for (let i = 0; i < 6; i++) {
        const n = nextStep(at, { grey, redGreen, count: 5 })
        if (n.to === 'make') { expect(stepOf(at).id).toBe('use'); at = 'explore'; break }
        expect(order.indexOf(stepOf(n.to).id)).toBe(order.indexOf(stepOf(at).id) + 1)
        at = n.to
      }
      expect(at, `${v} reached Make`).toBe('explore')
    }
  })
  it('says what the checks say', () => {
    expect(nextStep('explore', { grey: false, redGreen: true, count: 5 }).line).toContain('close in value')
    expect(nextStep('previews', { grey: true, redGreen: false, count: 5 }).line).toContain('weak for red–green')
    expect(nextStep('previews', { grey: true, redGreen: true, count: 5 }).line).not.toContain('weak')
  })
  it('does not advise even steps to a palette that has them', () => {
    expect(nextStep('curves', { grey: false, redGreen: true, count: 12 }).line).toContain('Even steps would part them')
    expect(nextStep('curves', { grey: false, redGreen: true, count: 12, even: true }).line).toMatch(/Fewer colours/)
  })
})
