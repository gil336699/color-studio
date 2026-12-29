// Mounts a mode into the stage and keeps it in step with the app's state. The mode's code loads only when it is first
// shown, so three.js and the pattern engines stay out of the first download.
import { useEffect, useRef, useState } from 'react'
import type { ModeHost, ModeId, ModeInfo, ModeState, ModeView, MountMode } from './types'
import { MODE_LOADERS } from './registry'

export function ModeStage(props: { mode: ModeId; state: ModeState; host: ModeHost; onView?: (view: ModeView | null, info: ModeInfo | null) => void }) {
  const box = useRef<HTMLDivElement>(null)
  const view = useRef<ModeView | null>(null)
  const latest = useRef(props)
  useEffect(() => { latest.current = props })
  const [mount, setMount] = useState<{ id: ModeId; fn: MountMode; info: ModeInfo } | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    let live = true
    MODE_LOADERS[props.mode]().then((m) => { if (live) { setMount({ id: props.mode, fn: m.mount, info: m.info }); setError('') } }).catch((e: unknown) => {
      // The browser's own words name files; they go to the console, and the page says what to do.
      console.warn(e)
      if (live) setError('This view could not load. Check the connection, then reload the page. Your palette is kept.')
    })
    return () => { live = false }
  }, [props.mode])

  useEffect(() => {
    const el = box.current
    if (!el || !mount || mount.id !== props.mode) return
    // Host calls go through the latest props, so the mode never holds a stale callback.
    const host: ModeHost = {
      select: (i) => latest.current.host.select(i),
      begin: () => latest.current.host.begin(),
      move: (i, lch) => latest.current.host.move(i, lch),
      end: (i, t) => latest.current.host.end(i, t),
      setColor: (i, lch, t) => latest.current.host.setColor(i, lch, t),
      setPalette: (c, s, t, g) => latest.current.host.setPalette(c, s, t, g),
      setShares: (s, t, g) => latest.current.host.setShares(s, t, g),
      keep: (lch, t) => latest.current.host.keep(lch, t),
      achieved: (s, l) => latest.current.host.achieved(s, l),
      status: (t) => latest.current.host.status(t),
    }
    // A view that cannot start (no WebGL, say) shows its reason here; the other views still work.
    let v: ModeView
    try { v = mount.fn(el, host, latest.current.state) } catch (e) {
      el.replaceChildren()
      const why = `${mount.info.label} could not start here${e instanceof Error && e.message ? ` (${e.message})` : ''}. Try another view.`
      let live = true
      queueMicrotask(() => { if (live) setError(why) })
      return () => { live = false; setError('') }
    }
    view.current = v
    latest.current.onView?.(v, mount.info)
    arrive(el)
    return () => {
      latest.current.host.achieved(null)
      latest.current.onView?.(null, null)
      view.current = null
      v.destroy()
      el.replaceChildren()
    }
  }, [mount, props.mode])

  useEffect(() => { view.current?.update(props.state) }, [props.state])

  return (
    <div className={`mode-stage mode-${props.mode}`} id="stage" role="tabpanel" aria-label={`${props.mode} view`}>
      {/* The view owns this box; React's own messages sit beside it, so clearing the view never touches them. */}
      <div className="mode-box" ref={box} />
      {error ? <p className="mode-error glass">{error}</p> : null}
      {!mount && !error ? <p className="mode-loading">Loading…</p> : null}
    </div>
  )
}

/** A view arrives by settling into place (0.56 s), or by a short fade when the reader asks for less motion. */
function arrive(el: HTMLElement) {
  if (typeof el.animate !== 'function') return
  const still = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
  el.animate(still ? [{ opacity: 0 }, { opacity: 1 }] : [{ opacity: 0, transform: 'scale(1.025)' }, { opacity: 1, transform: 'none' }],
    { duration: still ? 150 : 560, easing: 'cubic-bezier(.2, .7, .2, 1)' })
}
