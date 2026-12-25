// Look inside: the places 0.2 opened on, now visited with a reason. The bar names each one in plain words; Done (or
// Escape) goes back to the scene. The palette strip stays at the bottom, so every view works on the same colours.
import { useEffect, useRef } from 'react'
import { arrowTo } from '../lib/keys'

export type InsideId = 'explore' | 'garden' | 'room' | 'grow' | 'previews' | 'bench'

const INSIDE: readonly { id: InsideId; label: string; tip: string }[] = [
  { id: 'explore', label: 'Solid', tip: 'Every colour as a solid in seven colour models. Your colours are beads inside it; drag one, cut the solid, hover to read any colour.' },
  { id: 'garden', label: 'Garden', tip: 'Grow palettes: tap the child you like, or split one colour into two, four, eight (the I Ching split).' },
  { id: 'room', label: 'Room', tip: 'The screen becomes one colour. Try the experiments your own eyes run: afterimages, simultaneous contrast.' },
  { id: 'grow', label: 'Grow', tip: 'Six growth patterns paint with your palette at its shares: reaction–diffusion, line growth, slime mould and more.' },
  { id: 'previews', label: 'In use', tip: 'Your palette on a gradient, a painting, an interface, a chart and print, with what each check measures.' },
  { id: 'bench', label: 'Values', tip: 'Each colour as a value series from light to dark, the way a painter mixes it.' },
]

/** The order of the bar, which the number keys 1 to 6 follow. */
export const INSIDE_IDS: readonly InsideId[] = INSIDE.map((x) => x.id)

export function InsideBar(props: { view: InsideId; onView: (v: InsideId) => void; onDone: () => void }) {
  const bar = useRef<HTMLDivElement>(null)
  // Opening Look inside moves focus to its tabs, so the keyboard lands where the eye does.
  useEffect(() => { bar.current?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"], select')?.focus({ preventScroll: true }) }, [])
  // The number keys change the view from anywhere: when the bar has the focus, it moves to the new tab with the ring.
  useEffect(() => {
    if (bar.current?.querySelector('[role="tablist"]')?.contains(document.activeElement)) bar.current.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')?.focus({ preventScroll: true })
  }, [props.view])
  return (
    <div className="f-inside-bar glass pill" ref={bar}>
      <div className="seg" role="tablist" aria-label="Look inside" onKeyDown={(e) => { if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') arrowTo(e, (i) => { const x = INSIDE[i]; if (x) props.onView(x.id) }) }}>
        {INSIDE.map((x, i) => (
          <button key={x.id} type="button" role="tab" aria-selected={props.view === x.id} tabIndex={props.view === x.id ? 0 : -1} data-tip={x.tip} data-key={String(i + 1)} onClick={() => props.onView(x.id)}>{x.label}</button>
        ))}
      </div>
      {/* Phones: the system picker shows all six at once instead of a strip cut off at the edge. */}
      <label className="f-inside-pick">
        <span className="visually-hidden">Look inside</span>
        <select value={props.view} onChange={(e) => props.onView(e.target.value as InsideId)}>
          {INSIDE.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
        </select>
      </label>
      <button type="button" className="f-done" onClick={props.onDone} data-tip="Back to the scene" data-key="Esc">Done</button>
    </div>
  )
}
