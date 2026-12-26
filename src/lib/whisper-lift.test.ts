import { describe, expect, it } from 'vitest'
import { whisperLift } from './whisper-lift'

describe('whisperLift', () => {
  const dock = { top: 740, bottom: 886 }
  it('stays in its usual place when nothing sits above the dock', () => {
    expect(whisperLift(null, dock, 900)).toBe(0)
    expect(whisperLift({ top: 700, bottom: 700 }, dock, 900)).toBe(0)
  })
  it('rises to 10 px above the controls (Solid and Grow at 1440 x 900)', () => {
    for (const c of [{ top: 676, bottom: 722 }, { top: 578, bottom: 730 }]) {
      expect(dock.top - 10 - whisperLift(c, dock, 900)).toBe(c.top - 10)
    }
  })
  it('on a phone held sideways, measures from the dock’s lower edge and ignores controls near the top', () => {
    const side = { top: 172, bottom: 376 }
    expect(side.bottom - whisperLift({ top: 268, bottom: 380 }, side, 390)).toBe(258)
    expect(whisperLift({ top: 47, bottom: 162 }, side, 390)).toBe(0)
  })
  it('never moves down', () => { expect(whisperLift({ top: 760, bottom: 800 }, dock, 900)).toBe(0) })
})
