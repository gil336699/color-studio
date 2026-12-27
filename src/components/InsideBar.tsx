// Look inside: four steps in order (See, Shape, Feel, Use), each a question about the same palette. A step with more than
// one view shows them beside it. Done (or Escape) goes back to the scene. The palette strip stays at the bottom.
import { useEffect, useRef } from 'react'
import { arrowTo } from '../lib/keys'
import { PATH_STEPS, stepOf, type InsideId, type StepId } from '../lib/path'

export type { InsideId } from '../lib/path'

export function InsideBar(props: { view: InsideId; onStep: (s: StepId) => void; onView: (v: InsideId) => void; onDone: () => void }) {
  const bar = useRef<HTMLDivElement>(null)
  const step = stepOf(props.view)
  // Opening Look inside moves focus to its tabs, so the keyboard lands where the eye does.
  useEffect(() => { bar.current?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"], select')?.focus({ preventScroll: true }) }, [])
  // The number keys change the step from anywhere: when the steps have the focus, it moves to the new one with the ring.
  useEffect(() => {
    if (bar.current?.querySelector('[role="tablist"]')?.contains(document.activeElement)) bar.current.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')?.focus({ preventScroll: true })
  }, [step.id])
  return (
    <div className="f-inside-bar glass pill" ref={bar}>
      <div className="seg f-steps" role="tablist" aria-label="Look inside, four steps" onKeyDown={(e) => { if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') arrowTo(e, (i) => { const x = PATH_STEPS[i]; if (x) props.onStep(x.id) }) }}>
        {PATH_STEPS.map((x, i) => (
          <button key={x.id} type="button" role="tab" aria-selected={step.id === x.id} tabIndex={step.id === x.id ? 0 : -1} data-tip={x.tip} data-key={String(i + 1)} onClick={() => props.onStep(x.id)}>{x.label}</button>
        ))}
      </div>
      {step.views.length > 1 ? (
        <div className="seg f-views" role="radiogroup" aria-label={`Views of ${step.label}`} onKeyDown={(e) => { if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') arrowTo(e, (i) => { const x = step.views[i]; if (x) props.onView(x.id) }) }}>
          {step.views.map((x) => (
            <button key={x.id} type="button" role="radio" aria-checked={props.view === x.id} tabIndex={props.view === x.id ? 0 : -1} data-tip={x.tip} onClick={() => props.onView(x.id)}>{x.label}</button>
          ))}
        </div>
      ) : null}
      {/* Phones: the system picker shows every view at once instead of a strip cut off at the edge. */}
      <label className="f-inside-pick">
        <span className="visually-hidden">Look inside</span>
        <select value={props.view} onChange={(e) => props.onView(e.target.value as InsideId)}>
          {PATH_STEPS.map((s) => (s.views.length === 1 ? <option key={s.id} value={s.views[0]!.id}>{s.label}</option>
            : <optgroup key={s.id} label={s.label}>{s.views.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}</optgroup>))}
        </select>
      </label>
      <button type="button" className="f-done" onClick={props.onDone} data-tip="Back to the scene" data-key="Esc">Done</button>
    </div>
  )
}
