// What stays: the app shows your palette for five seconds, then takes it away. You put back the colours you remember,
// where up is light and sideways turns the hue, and nothing on the screen gives a hint. Then the old palette comes back
// beside yours. What stayed, as you remember it, can be your palette.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { makeSwatch, nameOf, valueOf, type Gamut, type Oklch, type Swatch } from '../engine'
import { useModal } from '../lib/use-modal'
import { useStageRoom } from '../lib/stage-room'
import { colorsWith, matchUp, paletteOf, tell, type Spot } from '../recall/recall'
import { cssOf, type Look } from '../views/raster'
import './apart.css'
import './hum.css'
import './recall.css'

interface Props {
  colors: readonly Swatch[]
  shares: readonly number[]
  gamut: Gamut
  wall: (l: number, h: number) => number
  locked: readonly boolean[]
  /** The press's range, when For print is on: a colour put back is shown as it will land. */
  fit: ((c: Oklch) => Oklch) | undefined
  touch: boolean
  onTake: (colors: Oklch[], shares: number[]) => void
  onClose: () => void
}
type Phase = 'ready' | 'look' | 'gone' | 'put' | 'done'
interface Put extends Spot { readonly id: number }

const LOOK_S = 5
/** Long enough for the colours to fade from the eye, so that only memory is left. */
const GONE_MS = 3000
const OPENING_MS = 350
const MOST = 12
/** True colours, also when the app shows everything in grey or as a colour-blind eye sees it: nobody can put back a hue that is not shown. */
const TRUE: Look = { vision: 'normal', squint: false }
const clamp = (v: number) => Math.min(1, Math.max(0, v))

export function Recall(props: Props) {
  const { colors, shares, locked, gamut, wall, fit, touch } = props
  const root = useRef<HTMLDivElement>(null), bar = useRef<HTMLDivElement>(null), panel = useRef<HTMLDivElement>(null), stage = useRef<HTMLDivElement>(null)
  const [phase, setPhase] = useState<Phase>('ready')
  const [left, setLeft] = useState(LOOK_S)
  const [put, setPut] = useState<readonly Put[]>([])
  const [on, setOn] = useState<number | null>(null)
  const [held, setHeld] = useState(false)
  const [note, setNote] = useState('')
  const nextId = useRef(1), grip = useRef<{ id: number; dx: number; dy: number; finger: number } | null>(null)
  const onClose = useModal(root, props.onClose, '.recall-go')
  useStageRoom(bar, panel, stage)

  /** The Enter that opened it (typed after “memory”) may still arrive at Start, which has the focus by then. */
  const opened = useRef(Infinity)
  useEffect(() => { opened.current = performance.now() }, [])

  // ---- Five seconds to look, a moment of nothing, then the empty picture.
  useEffect(() => {
    if (phase === 'look') {
      const t = window.setInterval(() => setLeft((n) => n - 1), 1000), end = window.setTimeout(() => setPhase('gone'), LOOK_S * 1000)
      return () => { clearInterval(t); clearTimeout(end) }
    }
    if (phase === 'gone') { const t = window.setTimeout(() => setPhase('put'), GONE_MS); return () => clearTimeout(t) }
    return undefined
  }, [phase])
  // Looking away from the window is not looking at the palette: it waits at the start.
  useEffect(() => {
    const f = () => { if (document.hidden) setPhase((p) => (p === 'look' || p === 'gone' ? 'ready' : p)) }
    document.addEventListener('visibilitychange', f)
    return () => document.removeEventListener('visibilitychange', f)
  }, [])

  const from = useMemo(() => colors.map((c) => c.lch), [colors])
  const colorOf = useMemo(() => colorsWith(wall, fit), [wall, fit])
  const back = useMemo(() => put.map(colorOf), [put, colorOf])
  const css = (c: Oklch) => cssOf(makeSwatch(c, gamut), TRUE, gamut)
  const memory = useMemo(() => (phase === 'done' ? matchUp(from, back) : null), [phase, from, back])
  const made = useMemo(() => (memory ? paletteOf(back, shares, memory, colors.map((c, i) => (locked[i] ? c.lch : null))) : null), [memory, back, shares, colors, locked])
  const current = put.find((s) => s.id === on)

  // ---- Putting colours back.
  const change = useCallback((id: number, f: (s: Put) => Partial<Spot>) => setPut((list) => list.map((s) => (s.id === id ? { ...s, ...f(s) } : s))), [])
  const add = useCallback((x: number, y: number): number | null => {
    // The locked ones stay in any case, so they count from the start.
    const kept = locked.filter(Boolean).length
    if (put.length >= Math.max(1, MOST - kept)) { setNote(kept ? `A palette holds ${MOST} colours, and ${kept} of them ${kept === 1 ? 'is' : 'are'} locked.` : `A palette holds ${MOST} colours at most.`); return null }
    const id = nextId.current++
    setPut((list) => [...list, { id, x, y, vivid: current?.vivid ?? 0.5 }])
    setOn(id); setNote('')
    return id
  }, [put.length, current, locked])
  /** After a key added or took one away, the focus goes to the colour that is chosen now, so it is said aloud and never lost. */
  const follow = useRef(false)
  useEffect(() => {
    if (!follow.current) return
    follow.current = false
    ;(root.current?.querySelector<HTMLElement>('.recall-spot.on') ?? root.current?.querySelector<HTMLElement>('.recall-go'))?.focus()
  })
  const addByKey = useCallback(() => {
    // In the middle, or beside what is there already.
    let x = 0.5
    while (x < 1 && put.some((s) => Math.abs(s.x - x) < 0.05 && Math.abs(s.y - 0.5) < 0.05)) x += 0.07
    follow.current = add(Math.min(1, x), 0.5) !== null
  }, [put, add])
  const remove = useCallback(() => {
    if (on === null) return
    const rest = put.filter((s) => s.id !== on)
    setPut(rest); setOn(rest.at(-1)?.id ?? null); setNote('')
  }, [on, put])
  /** Where a pointer is on the picture, 0 to 1 each way: a spot's middle never leaves it. */
  const at = (e: React.PointerEvent) => {
    const r = stage.current?.getBoundingClientRect()
    return r ? { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height } : { x: 0.5, y: 0.5 }
  }
  const down = (e: React.PointerEvent) => {
    if (phase !== 'put' || e.button || grip.current) return
    const p = at(e), s = put.find((q) => String(q.id) === (e.target as HTMLElement).dataset.spot)
    e.currentTarget.setPointerCapture(e.pointerId)
    if (s) { grip.current = { id: s.id, dx: s.x - p.x, dy: s.y - p.y, finger: e.pointerId }; setOn(s.id) } else {
      const id = add(clamp(p.x), clamp(p.y))
      if (id !== null) grip.current = { id, dx: 0, dy: 0, finger: e.pointerId }
    }
    setHeld(!!grip.current)
  }
  const move = (e: React.PointerEvent) => {
    const g = grip.current
    if (!g || g.finger !== e.pointerId) return
    const p = at(e)
    change(g.id, () => ({ x: clamp(p.x + g.dx), y: clamp(p.y + g.dy) }))
  }
  const up = (e: React.PointerEvent) => { if (grip.current?.finger === e.pointerId) { grip.current = null; setHeld(false) } }
  useEffect(() => {
    if (phase !== 'put') return
    const key = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || (e.target as HTMLElement).tagName === 'INPUT') return
      if (e.key === 'n' || e.key === 'N') { e.preventDefault(); if (!e.repeat) addByKey(); return }
      if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); follow.current = on !== null; remove(); return }
      const dx = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0, dy = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0
      if (!dx && !dy) return
      e.preventDefault()
      if (on === null) addByKey()
      else if (e.shiftKey && dy) change(on, (s) => ({ vivid: clamp(s.vivid - dy * 0.05) }))
      else change(on, (s) => ({ x: clamp(s.x + dx / 72), y: clamp(s.y + dy / 45) }))
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [phase, on, addByKey, remove, change])

  const busy = phase === 'look' || phase === 'gone'
  const go = () => {
    if (busy || performance.now() - opened.current < OPENING_MS) return
    if (phase === 'put') {
      if (!put.length) { setNote('Nothing is back yet. Put back at least one colour.'); return }
      setNote(''); setPhase('done'); return
    }
    setPut([]); setOn(null); setNote(''); setLeft(LOOK_S); setPhase('look')
  }

  const enough = (made?.colors.length ?? 0) > 1
  const line = phase === 'ready' ? 'Look at your palette for five seconds. Then it goes, and you put back what you remember.'
    : phase === 'look' ? 'Look.'
      : phase === 'gone' ? 'Gone. Let it fade.'
        : phase === 'put' ? note || (put.length ? 'Move it until it feels right. Press somewhere empty for the next one.' : `${touch ? 'Touch' : 'Press'} the empty space and slide. Up is light, left and right change the hue.`)
          : memory ? `${tell(from, back, memory, locked)}${enough ? '' : ' A palette needs two, so try again.'}` : ''
  const small = phase === 'ready' ? 'There is no score.'
    : phase === 'put' && !touch ? 'Or with keys: N for a colour, the arrows to move it, ⇧ ↑ ↓ for how vivid.' : phase === 'done' && locked.some(Boolean) ? 'A locked colour stays as it is, also when you forgot it.' : ''

  return (
    <div ref={root} className="apart hum recall" role="dialog" aria-modal="true" aria-label="What stays" tabIndex={-1}>
      <div ref={bar} className="apart-bar">
        <div className="glass pill apart-name hum-name"><span>{phase === 'done' ? 'What stayed' : phase === 'put' ? 'From memory' : phase === 'gone' ? 'Gone' : 'Your palette'}</span></div>
        <button type="button" className="glass pill apart-done" onClick={onClose} data-tip="Back to the scene, with the palette you had" data-key={touch ? undefined : 'Esc'}>{put.length ? 'Cancel' : 'Done'}</button>
      </div>
      <div ref={stage} className={`recall-stage ${phase}`} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
        {phase === 'ready' || phase === 'look' ? (
          <div className="recall-row" role="img" aria-label={`Your palette: ${colors.map((c) => c.name).join(', ')}`}>
            {colors.map((c, i) => <i key={i} style={{ flexGrow: shares[i] ?? 0, background: cssOf(c, TRUE, gamut) }} />)}
          </div>
        ) : null}
        {phase === 'put' ? <>
          <span className="hum-axis top" aria-hidden="true">light</span><span className="hum-axis low" aria-hidden="true">dark</span>
          {put.map((s, i) => {
            const c = back[i]
            return c ? <button key={s.id} type="button" data-spot={s.id} className={`recall-spot${s.id === on ? ' on' : ''}${held && s.id === on ? ' held' : ''}`} aria-pressed={s.id === on} onFocus={() => setOn(s.id)}
              aria-label={`${nameOf(c)}, value ${Math.round(valueOf(c))}`} style={{ left: `${s.x * 100}%`, top: `${s.y * 100}%`, background: css(c) }} /> : null
          })}
        </> : null}
        {memory ? (
          <div className="recall-pair" role="img" aria-label={tell(from, back, memory, locked)}>
            <span className="hum-axis" aria-hidden="true">as it was</span>
            <div className="recall-row">
              {colors.map((c, i) => <i key={i} style={{ flexGrow: shares[i] ?? 0, background: cssOf(c, TRUE, gamut) }} />)}
              {memory.extra.map((k) => <i key={`x${k}`} className="none" style={{ flexGrow: 1 / Math.max(6, colors.length) }} />)}
            </div>
            <div className="recall-row">
              {colors.map((_, i) => { const k = memory.of[i], c = locked[i] ? colors[i]?.lch : typeof k === 'number' ? back[k] : undefined; return <i key={i} className={!c ? 'none' : locked[i] ? 'kept' : ''} style={{ flexGrow: shares[i] ?? 0, ...(c ? { background: css(c) } : {}) }} /> })}
              {memory.extra.map((k) => { const c = back[k]; return c ? <i key={`x${k}`} style={{ flexGrow: 1 / Math.max(6, colors.length), background: css(c) }} /> : null })}
            </div>
            <span className="hum-axis" aria-hidden="true">as you remember it</span>
          </div>
        ) : null}
      </div>
      <div ref={panel} className="apart-panel glass hum-panel">
        <p className="apart-say" aria-live="polite"><span>{line}{phase === 'look' ? <b className="recall-left" aria-hidden="true"> {Math.max(1, left)}</b> : null}</span></p>
        {small ? <p className="hum-note">{small}</p> : null}
        {/* There from the start, so the picture keeps its size when the first colour comes. */}
        {phase === 'put' ? (
          <div className="recall-vivid">
            <label><span>Grey</span><input type="range" min={0} max={100} value={Math.round((current?.vivid ?? 0.5) * 100)} disabled={!current} style={{ ['--fill' as string]: `${(current?.vivid ?? 0.5) * 100}%` }} aria-label="How vivid" onChange={(e) => { const v = Number(e.target.value) / 100; if (current) change(current.id, () => ({ vivid: v })) }} /><span aria-hidden="true">Vivid</span></label>
            <button type="button" className="hum-hear recall-off" aria-disabled={!current} onClick={remove}>Remove</button>
          </div>
        ) : null}
        <div className="hum-row">
          <button type="button" className={phase === 'done' && enough ? 'hum-go recall-go again' : 'hum-go recall-go'} aria-disabled={busy} onKeyDown={(e) => { if (e.repeat) e.preventDefault() }} onClick={go}>
            {phase === 'put' ? 'That is all I remember' : phase === 'done' ? 'Look again' : 'Start'}</button>
          {made && enough ? <button type="button" className="apart-take" onClick={() => props.onTake(made.colors, made.shares)}>{`Take these ${made.colors.length} colours`}</button> : null}
        </div>
      </div>
    </div>
  )
}
