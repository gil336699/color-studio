// The tooltip layer and in-app dialogs. Native title tooltips are slow or missing in some
// browsers, and the Code tab blocks confirm(), so both are drawn by the app.

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'

interface Tip {
  text: string
  key?: string
  x: number
  /** The control's top and bottom edges: the tip sits above it, or below when there is no room above. */
  top: number
  bottom: number
  below: boolean
}

export function TooltipLayer() {
  const [tip, setTip] = useState<Tip | null>(null)
  const timer = useRef<number | undefined>(undefined)
  const box = useRef<HTMLDivElement>(null)
  // A long tip can still run off the window: measure it once drawn and flip it to the other side of its control.
  useLayoutEffect(() => {
    const el = box.current
    if (!el || !tip) return
    const r = el.getBoundingClientRect()
    if (!tip.below && r.top < 8) { el.style.bottom = ''; el.style.top = `${tip.bottom + 8}px` }
    else if (tip.below && r.bottom > window.innerHeight - 8) { el.style.top = ''; el.style.bottom = `${window.innerHeight - tip.top + 8}px` }
  }, [tip])

  useEffect(() => {
    const find = (t: EventTarget | null): HTMLElement | null => (t instanceof Element ? (t.closest('[data-tip]') as HTMLElement | null) : null)
    const show = (el: HTMLElement, delay: number) => {
      window.clearTimeout(timer.current)
      const text = el.dataset.tip
      if (!text) return
      timer.current = window.setTimeout(() => {
        if (!el.isConnected) return
        const r = el.getBoundingClientRect()
        const below = r.top < 90
        // A control with a row of its own controls right under it puts its tip below that row, not on it.
        const row = el.dataset.tipUnder ? document.querySelector(el.dataset.tipUnder)?.getBoundingClientRect() : null
        setTip({ text, key: el.dataset.key, x: r.left + r.width / 2, top: r.top, bottom: below && row?.height ? Math.max(r.bottom, row.bottom) : r.bottom, below })
      }, delay)
    }
    const hide = () => {
      window.clearTimeout(timer.current)
      setTip(null)
    }
    const over = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return
      const el = find(e.target)
      if (el) show(el, 450)
      else hide()
    }
    const focus = (e: FocusEvent) => {
      const el = find(e.target)
      // Screen readers get the tip too, as the control's description.
      // Refreshed on every focus, so a tip that changed (a control that became unavailable) is read as it is now.
      if (el && el === e.target && el.dataset.tip) el.setAttribute('aria-description', el.dataset.tip)
      if (el && (e.target as HTMLElement).matches(':focus-visible')) show(el, 150)
    }
    // Touch has no hover: press and hold a control to see its tip, which stays a moment after the finger lifts.
    let held = false, x0 = 0, y0 = 0
    const down = (e: PointerEvent) => {
      hide()
      held = false; x0 = e.clientX; y0 = e.clientY
      if (e.pointerType !== 'touch') return
      const el = find(e.target)
      if (el) { show(el, 550); window.setTimeout(() => { held = true }, 560) }
    }
    // A finger that moves is dragging, not asking: its tip would name a control it has left.
    const move = (e: PointerEvent) => {
      if (e.pointerType === 'touch' && e.buttons && Math.hypot(e.clientX - x0, e.clientY - y0) > 10) { hide(); held = false }
    }
    const up = (e: PointerEvent) => {
      if (e.pointerType !== 'touch') return
      if (held) timer.current = window.setTimeout(() => setTip(null), 2500)
      else window.clearTimeout(timer.current)
    }
    document.addEventListener('pointerover', over)
    document.addEventListener('focusin', focus)
    document.addEventListener('focusout', hide)
    document.addEventListener('pointerdown', down)
    document.addEventListener('pointermove', move)
    document.addEventListener('pointerup', up)
    document.addEventListener('pointercancel', hide)
    document.addEventListener('keydown', hide)
    window.addEventListener('scroll', hide, true)
    return () => {
      document.removeEventListener('pointerover', over)
      document.removeEventListener('focusin', focus)
      document.removeEventListener('focusout', hide)
      document.removeEventListener('pointerdown', down)
      document.removeEventListener('pointermove', move)
      document.removeEventListener('pointerup', up)
      document.removeEventListener('pointercancel', hide)
      document.removeEventListener('keydown', hide)
      window.removeEventListener('scroll', hide, true)
      window.clearTimeout(timer.current)
    }
  }, [])

  if (!tip) return null
  const w = 280
  const left = Math.max(8, Math.min(window.innerWidth - w - 8, tip.x - w / 2))
  return (
    <div
      // A fresh element per tip, so a flip made for the last tip never carries over.
      key={`${tip.x},${tip.top},${tip.text}`}
      ref={box}
      className="tooltip"
      role="tooltip"
      style={{ left, width: 'max-content', maxWidth: w, top: tip.below ? tip.bottom + 8 : undefined, bottom: tip.below ? undefined : window.innerHeight - (tip.top - 8) }}
    >
      {tip.text}
      {tip.key ? <kbd>{tip.key}</kbd> : null}
    </div>
  )
}

/** A modal dialog that traps focus and closes on Escape. */
export function Dialog(props: { title: string; onClose: () => void; children: ReactNode; actions?: ReactNode; wide?: boolean; focus?: string; className?: string }) {
  const ref = useRef<HTMLDivElement>(null)
  // Kept in a ref so a parent's new inline onClose on every render does not re-run the focus effect, which would pull
  // focus out of a text field after each key.
  const onCloseRef = useRef(props.onClose)
  useLayoutEffect(() => { onCloseRef.current = props.onClose })
  const onClose = useCallback(() => onCloseRef.current(), [])
  // What takes focus first (a selector); read once, when the dialog opens.
  const [focusSel] = useState(props.focus ?? null)

  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null
    const el = ref.current
    const focusables = () => Array.from(el?.querySelectorAll<HTMLElement>('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])') ?? []).filter((n) => !n.hasAttribute('disabled'))
    const first = focusables()
    // The main action takes focus, without scrolling a long dialog down to it; with no actions, Done at the top does.
    const main = (focusSel ? el?.querySelector<HTMLElement>(focusSel) : null) ?? el?.querySelector<HTMLElement>('.actions button:last-child') ?? el?.querySelector<HTMLElement>('.dialog-done')
    ;(main ?? first[first.length - 1] ?? el)?.focus({ preventScroll: true })
    if (el) el.scrollTop = 0
    // Heard on the whole page, so the keys still work if focus ends up behind the dialog. Only the top dialog answers.
    const key = (e: KeyboardEvent) => {
      if (Array.from(document.querySelectorAll('.dialog')).at(-1) !== el) return
      if (e.key === 'Escape') {
        e.stopPropagation()
        onClose()
      } else if (e.key === 'Tab') {
        const f = focusables()
        if (!f.length) return
        const i = f.indexOf(document.activeElement as HTMLElement)
        if (e.shiftKey && i <= 0) {
          e.preventDefault()
          f[f.length - 1].focus()
        } else if (!e.shiftKey && (i < 0 || i === f.length - 1)) {
          e.preventDefault()
          f[0].focus()
        }
      }
    }
    document.addEventListener('keydown', key)
    return () => {
      document.removeEventListener('keydown', key)
      prev?.focus?.()
    }
  }, [onClose, focusSel])

  return (
    <div className="scrim" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={ref} className={props.className ? `dialog glass ${props.className}` : 'dialog glass'} role="dialog" aria-modal="true" aria-label={props.title} tabIndex={-1} style={props.wide ? { width: 'min(720px, 100%)' } : undefined}>
        <div className="dialog-head">
          <h2>{props.title}</h2>
          <button type="button" className="dialog-done" onClick={onClose} data-tip="Close" data-key="Esc">Done</button>
        </div>
        {props.children}
        {props.actions ? <div className="actions">{props.actions}</div> : null}
      </div>
    </div>
  )
}

export interface Confirm {
  title: string
  body: string
  confirm: string
  onConfirm: () => void
}

export function ConfirmDialog(props: { c: Confirm; onClose: () => void }) {
  const { c, onClose } = props
  return (
    <Dialog
      title={c.title}
      onClose={onClose}
      actions={
        <>
          <button type="button" onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className="primary"
            onClick={() => {
              onClose()
              c.onConfirm()
            }}
          >
            {c.confirm}
          </button>
        </>
      }
    >
      <p>{c.body}</p>
    </Dialog>
  )
}
