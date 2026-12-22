import { describe, expect, it } from 'vitest'
import { undoTarget } from './undo-name'

const log = (...t: string[]) => t.map((text) => ({ text }))

describe('undoTarget', () => {
  it('names the step Undo would take back, and the one Redo would bring back', () => {
    // Newest first: A, then B, then Undo (which took back B).
    expect(undoTarget(log('Undo', 'B', 'A'), false)).toBe('A')
    expect(undoTarget(log('Undo', 'B', 'A'), true)).toBe('B')
  })
  it('a new step after an undo clears what Redo could bring back', () => {
    expect(undoTarget(log('C', 'Undo', 'B', 'A'), true)).toBeNull()
    expect(undoTarget(log('C', 'Undo', 'B', 'A'), false)).toBe('C')
  })
  it('Undo, Undo, Redo lands on the right names', () => {
    expect(undoTarget(log('Redo', 'Undo', 'Undo', 'C', 'B', 'A'), false)).toBe('B')
    expect(undoTarget(log('Redo', 'Undo', 'Undo', 'C', 'B', 'A'), true)).toBe('C')
  })
})
