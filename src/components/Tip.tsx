// One small tip at a time, next to the thing it names (the first-use sequence). It points at an element (found by a
// selector) or at a point on the scene (the sun), sits above or below it, stays inside the window, and follows the
// target if the layout moves. A breathing ring can mark a point on the scene ("Drag the sun"), and a ghost fingertip can
// show the gesture before any words, for children who don't read yet (the words follow a few seconds later).
import { useLayoutEffect, useRef, useState } from 'react'

export interface TipSpec {
  readonly text: string
  /** What it points at: CSS selectors (the first one on screen is used), or a point in window pixels. */
  readonly at: string | readonly [number, number]
  /** Where it would rather sit. If that covers a control (or leaves the window) it tries the other side, then left and right. */
  readonly side: 'above' | 'below'
  /** A soft ring at the point, breathing twice (for something on the scene that has no outline of its own). */
  readonly ring?: boolean
  /** A ghost fingertip shows the drag first (this far, in px), and the words come after it. */
  readonly ghost?: readonly [number, number]
}

type Side = 'above' | 'below' | 'left' | 'right'
const GAP = 12, MARGIN = 10
/** The controls a tip must not cover. The whisper is not one: a tip stacks beyond it instead. */
const KEEP_CLEAR = '.f-nav, .f-top-right, .f-dock, .f-rules, .f-mood, .f-now-card, .f-bubble, .coatwalk, .cg-gene, .cg-dice'

export function Tip({ spec, onClose }: { spec: TipSpec; onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState<{ x: number; y: number; ax: number; side: Side } | null>(null)
  const { at, side } = spec

  useLayoutEffect(() => {
    const place = () => {
      const el = box.current
      if (!el) return
      let t: { l: number; t: number; r: number; b: number }
      if (typeof at === 'string') {
        // The first of the matching elements that is on screen (a phone shows the picker, a desktop the tabs).
        const r = [...document.querySelectorAll(at)].map((e) => e.getBoundingClientRect()).find((q) => q.width > 0 && q.height > 0)
        if (!r) { setPos(null); return }
        t = { l: r.left, t: r.top, r: r.right, b: r.bottom }
      } else t = { l: at[0] - 14, t: at[1] - 14, r: at[0] + 14, b: at[1] + 14 }
      const w = el.offsetWidth, h = el.offsetHeight
      const cx = (t.l + t.r) / 2, cy = (t.t + t.b) / 2
      // The animals and the genes are one stack of controls: a tip for either sits past the whole stack.
      const walk = document.querySelector('.coatwalk')?.getBoundingClientRect(), genes = document.querySelector('.coatgenes')?.getBoundingClientRect()
      const inStack = !!walk && !!genes && genes.height > 0 && cy > walk.top && cy < genes.bottom && cx > walk.left && cx < walk.right
      const under = inStack ? Math.max(t.b, genes.bottom) : t.b
      const clampX = (x: number) => Math.min(innerWidth - MARGIN - w, Math.max(MARGIN, x))
      const wr = document.querySelector('.f-whisper.show')?.getBoundingClientRect()
      const hits = (x: number, y: number) => {
        const a = { l: x, t: y, r: x + w, b: y + h }
        if (a.t < MARGIN - 1 || a.b > innerHeight - MARGIN + 1 || a.l < MARGIN - 1 || a.r > innerWidth - MARGIN + 1) return Infinity
        let area = 0
        for (const e of document.querySelectorAll(KEEP_CLEAR)) {
          const r = e.getBoundingClientRect()
          const ow = Math.min(a.r, r.right) - Math.max(a.l, r.left), oh = Math.min(a.b, r.bottom) - Math.max(a.t, r.top)
          if (ow > 0 && oh > 0) area += ow * oh
        }
        return area
      }
      const at2 = (s: Side): [number, number] => {
        if (s === 'left') return [t.l - GAP - w, cy - h / 2]
        if (s === 'right') return [t.r + GAP, cy - h / 2]
        const x = clampX(cx - w / 2)
        let y = s === 'above' ? t.t - GAP - h : (under > t.b ? under + 8 : t.b + GAP)
        // Stack beyond the whisper rather than cover it.
        if (wr && wr.width > 0 && x < wr.right && x + w > wr.left && y < wr.bottom && y + h > wr.top) y = s === 'above' ? wr.top - 6 - h : wr.bottom + 6
        return [x, y]
      }
      const order: Side[] = side === 'above' ? ['above', 'below', 'left', 'right'] : ['below', 'above', 'left', 'right']
      let best: { s: Side; x: number; y: number; cost: number } | null = null
      for (const s of order) {
        const [x, y] = at2(s)
        const cost = hits(x, y)
        if (!best || cost < best.cost) best = { s, x, y, cost }
        if (cost === 0) break
      }
      // Nowhere beside it is clear: the open part of the scene just above the dock (or above the whisper).
      if (!best || best.cost > 0) {
        const dock = document.querySelector('.f-dock')?.getBoundingClientRect()
        const floor = wr && wr.width > 0 ? Math.min(wr.top, dock?.top ?? innerHeight) : dock?.top ?? innerHeight
        const x = clampX(cx - w / 2), y = floor - 16 - h, cost = hits(x, y)
        if (!best || cost < best.cost) best = { s: 'above', x, y, cost }
        // On a phone held sideways, what is left is a gap beside another control: slide along until it fits, nearest first.
        const row = under > t.b ? under + 8 : t.b + GAP
        for (let d = 0; best.cost > 0 && d < innerWidth; d += 8) for (const sx of [clampX(x + d), clampX(x - d)]) {
          const c = hits(sx, row)
          if (c < best.cost) best = { s: 'below', x: sx, y: row, cost: c }
        }
      }
      if (!best || best.cost === Infinity) { const [x, y] = at2(side); best = { s: side, x, y: Math.min(innerHeight - MARGIN - h, Math.max(MARGIN, y)), cost: 0 } }
      const b = best
      const ax = b.s === 'left' || b.s === 'right' ? h / 2 : Math.min(w - 16, Math.max(16, cx - b.x))
      setPos((p) => (p && Math.abs(p.x - b.x) < 0.5 && Math.abs(p.y - b.y) < 0.5 && p.side === b.s && Math.abs(p.ax - ax) < 0.5 ? p : { x: b.x, y: b.y, ax, side: b.s }))
    }
    place()
    // Targets move (the dock grows, a font loads, the sun is dragged by someone else): look again now and then.
    const timer = window.setInterval(place, 400)
    addEventListener('resize', place)
    return () => { clearInterval(timer); removeEventListener('resize', place) }
  }, [at, side, spec.text])

  return (
    <>
      {spec.ring && pos && typeof at !== 'string' ? <span className="f-tip-ring" style={{ left: at[0], top: at[1] }} aria-hidden="true" /> : null}
      {spec.ghost && pos && typeof at !== 'string' ? <span className="f-tip-ghost" style={{ left: at[0], top: at[1], ['--gx' as string]: `${spec.ghost[0]}px`, ['--gy' as string]: `${spec.ghost[1]}px` }} aria-hidden="true" /> : null}
      <div ref={box} className={`f-tip glass ${pos?.side ?? side}${spec.ghost ? ' late' : ''}`} role="status" aria-live="polite"
        style={pos ? { left: pos.x, top: pos.y, ['--ax' as string]: `${pos.ax}px` } : { left: -9999, top: -9999 }}>
        <span>{spec.text}</span>
        <button type="button" className="f-tip-x" aria-label="Hide this tip" onClick={onClose}>×</button>
      </div>
    </>
  )
}
