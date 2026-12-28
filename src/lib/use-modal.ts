// What every layer that covers the app does with the keyboard: it takes the focus, keeps Tab inside, closes on Escape, and
// gives the focus back when it goes.
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'

/**
 * `focus` is what takes the focus first (a selector), read once when the layer opens. Returns a close that never changes.
 * `escape` may answer Escape itself (and return true) before the layer closes.
 */
export function useModal(ref: RefObject<HTMLElement | null>, close: () => void, focus?: string, escape?: () => boolean): () => void {
  // Kept in a ref so a parent's new inline onClose on every render does not re-run the focus effect, which would pull
  // focus out of a text field after each key.
  const latest = useRef({ close, escape })
  useLayoutEffect(() => { latest.current = { close, escape } })
  const onClose = useCallback(() => latest.current.close(), [])
  const [focusSel] = useState(focus ?? null)

  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null
    const el = ref.current
    const focusables = () => Array.from(el?.querySelectorAll<HTMLElement>('button, [href], input, select, textarea, summary, [tabindex]') ?? []).filter((n) => !n.hasAttribute('disabled') && n.tabIndex >= 0 && n.checkVisibility())
    const first = focusables()
    // The main action takes focus, without scrolling a long dialog down to it; with no actions, Done at the top does.
    const main = (focusSel ? el?.querySelector<HTMLElement>(focusSel) : null) ?? el?.querySelector<HTMLElement>('.actions button:last-child') ?? el?.querySelector<HTMLElement>('.dialog-done')
    ;(main ?? first[first.length - 1] ?? el)?.focus({ preventScroll: true })
    if (el) el.scrollTop = 0
    // Heard on the whole page, so the keys still work if focus ends up behind the dialog. Only the top layer answers.
    const key = (e: KeyboardEvent) => {
      if (Array.from(document.querySelectorAll('[aria-modal="true"]')).at(-1) !== el) return
      if (e.key === 'Escape') {
        e.stopPropagation()
        if (!latest.current.escape?.()) onClose()
      } else if (e.key === 'Tab') {
        // Every step is made here, not only the ones past the ends: Safari's own Tab skips plain buttons, and would walk
        // out of the layer after the last control it does stop at.
        const f = focusables()
        if (!f.length) return
        const i = f.indexOf(document.activeElement as HTMLElement)
        e.preventDefault()
        f[i < 0 ? (e.shiftKey ? f.length - 1 : 0) : (i + (e.shiftKey ? -1 : 1) + f.length) % f.length]?.focus()
      }
    }
    document.addEventListener('keydown', key)
    return () => {
      document.removeEventListener('keydown', key)
      prev?.focus?.()
    }
  }, [ref, onClose, focusSel])
  return onClose
}
