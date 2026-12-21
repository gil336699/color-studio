// Keyboard helpers shared by the controls.
import type { KeyboardEvent } from 'react'

/**
 * Arrow keys in a radio group or tab list: one Tab stop for the group, arrows move between its enabled options and
 * pick the one they land on (the pattern screen readers expect).
 */
export function arrowTo(e: KeyboardEvent<HTMLElement>, pick: (i: number) => void) {
  const step = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0
  const edge = e.key === 'Home' ? 'first' : e.key === 'End' ? 'last' : null
  if (!step && !edge) return
  const items = Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>(':scope > button'))
  const from = items.indexOf(document.activeElement as HTMLButtonElement)
  if (from < 0) return
  e.preventDefault()
  e.stopPropagation()
  const ok = (i: number) => !items[i]?.disabled
  let i = edge === 'first' ? -1 : edge === 'last' ? items.length : from
  const dir = edge === 'last' ? -1 : edge === 'first' ? 1 : step
  for (let n = 0; n < items.length; n++) {
    i = (i + dir + items.length) % items.length
    if (ok(i)) break
  }
  items[i]?.focus()
  pick(i)
}
