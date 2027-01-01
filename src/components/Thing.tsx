// Bring a thing: the thing in your hand is the pointer. You hold it in front of the screen, slide it over the colours, and
// put the ring where its edge disappears: three times, closer each time. Then the whole picture is its colour. Your eye
// does the measuring; no camera, no sensor. One thing starts a palette, several are one.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { makeSwatch, nameOf, oklchToOklab, valueOf, type Gamut, type Oklch } from '../engine'
import { useModal } from '../lib/use-modal'
import { useStageRoom } from '../lib/stage-room'
import { colorAt, type Spot } from '../recall/recall'
import { colourOf, cutAt, CUTS, isNew, pointOf, spotAt, START, type Cut } from '../thing/thing'
import { cssOf, displayRgb, type Look } from '../views/raster'
import './apart.css'
import './hum.css'
import './thing.css'

interface Props {
  gamut: Gamut
  wall: (l: number, h: number) => number
  /** How many locked colours stay in the palette: they take room in it. */
  kept: number
  touch: boolean
  onTake: (colors: Oklch[]) => void
  onClose: () => void
}
type Phase = 'paper' | 'find' | 'held'

const OPENING_MS = 350
const MOST = 12
/** True colours, also when the app shows everything in grey or as a colour-blind eye sees it: a real thing would match nothing there. */
const TRUE: Look = { vision: 'normal', squint: false }
const clamp = (v: number) => Math.min(1, Math.max(0, v))
/** Dots across and down. The browser smooths between them, and colours this close in a smooth map leave no steps. */
const W = 96, H = 64

function Colours({ cut, from, wall, gamut }: { cut: Cut; from: Spot; wall: Props['wall']; gamut: Gamut }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useLayoutEffect(() => {
    const space = gamut === 'p3' ? 'display-p3' : 'srgb', g = ref.current?.getContext('2d', { colorSpace: space })
    if (!g) return
    const img = g.createImageData(W, H, { colorSpace: space })
    for (let j = 0, i = 0; j < H; j++) for (let k = 0; k < W; k++, i += 4) {
      const c = displayRgb(oklchToOklab(colourOf(cut, from, (k + 0.5) / W, (j + 0.5) / H, wall)), gamut, TRUE)
      img.data[i] = Math.round(c[0] * 255); img.data[i + 1] = Math.round(c[1] * 255); img.data[i + 2] = Math.round(c[2] * 255); img.data[i + 3] = 255
    }
    g.putImageData(img, 0, 0)
  }, [cut, from, wall, gamut])
  return <canvas ref={ref} width={W} height={H} aria-hidden="true" />
}

export function Thing(props: Props) {
  const { gamut, wall, kept, touch } = props
  const root = useRef<HTMLDivElement>(null), bar = useRef<HTMLDivElement>(null), panel = useRef<HTMLDivElement>(null), stage = useRef<HTMLDivElement>(null)
  const [phase, setPhase] = useState<Phase>('paper')
  /** The answers so far, the start first: the last one is the middle of the map on screen. */
  const [trail, setTrail] = useState<readonly Spot[]>([START])
  const [ring, setRing] = useState<{ x: number; y: number } | null>(null)
  const [found, setFound] = useState<readonly Oklch[]>([])
  const [note, setNote] = useState('')
  /** The colour under the ring, said aloud when a key moved it. */
  const [byKey, setByKey] = useState(false)
  const finger = useRef<number | null>(null)
  const onClose = useModal(root, props.onClose, '.thing-go')
  useStageRoom(bar, panel, stage)

  /** The Enter that opened it (typed after “thing”) may still arrive at Start, which has the focus by then. */
  const opened = useRef(Infinity)
  useEffect(() => { opened.current = performance.now() }, [])

  const full = kept >= MOST
  const step = trail.length - 1, from = trail[step] ?? START
  const cut = useMemo(() => cutAt(step), [step])
  const colour = useMemo(() => colorAt(from, wall), [from, wall])
  const css = (c: Oklch) => cssOf(makeSwatch(c, gamut), TRUE, gamut)
  const here = ring ? colourOf(cut, from, ring.x, ring.y, wall) : null
  // Going closer keeps the match there was until there is a better one.
  const matched = step >= CUTS.length
  const all = matched && isNew(colour, found) ? [...found, colour] : found

  // ---- The ring. Only the button under the map says "here", so a hand or a leaf that touches the glass decides nothing.
  const put = (e: React.PointerEvent) => {
    const r = stage.current?.getBoundingClientRect()
    if (r) { setRing({ x: clamp((e.clientX - r.left) / r.width), y: clamp((e.clientY - r.top) / r.height) }); setNote('') }
  }
  // The newest touch counts: the hand that holds the thing may be resting on the glass.
  const down = (e: React.PointerEvent) => {
    if (phase !== 'find' || e.button) return
    e.currentTarget.setPointerCapture(e.pointerId)
    finger.current = e.pointerId
    setByKey(false)
    put(e)
  }
  const move = (e: React.PointerEvent) => { if (finger.current === e.pointerId) put(e) }
  const up = (e: React.PointerEvent) => { if (finger.current === e.pointerId) finger.current = null }
  useEffect(() => {
    if (phase !== 'find') return
    const key = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return
      const dx = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0, dy = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0
      if (!dx && !dy) return
      e.preventDefault(); setNote(''); setByKey(true)
      const by = e.shiftKey ? 0.1 : 0.02
      setRing((r) => (r ? { x: clamp(r.x + dx * by), y: clamp(r.y + dy * by) } : { x: 0.5, y: 0.5 }))
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [phase])

  /** The button that was pressed may be gone on the next map: the focus goes to the main one, so Enter goes on. */
  const follow = useRef(false)
  useEffect(() => { if (follow.current) { follow.current = false; root.current?.querySelector<HTMLElement>('.thing-go')?.focus() } })
  /** The map round the last answer, with the ring on it. On the first map there is no answer yet, so there is no ring. */
  const show = useCallback((list: readonly Spot[]) => {
    follow.current = true
    setTrail(list); setNote(''); setByKey(false); setPhase('find')
    setRing(list.length > 1 ? pointOf(cutAt(list.length - 1), list.at(-1)!) : null)
  }, [])
  const go = () => {
    if (full || performance.now() - opened.current < OPENING_MS) return
    if (phase === 'paper') { show([START]); return }
    if (phase === 'held') { show(trail); return }
    if (!ring) { setNote(touch ? 'Touch the place first: a ring marks it.' : 'Press the place first, or use the arrow keys: a ring marks it.'); return }
    const next = [...trail, spotAt(cut, from, ring.x, ring.y)]
    if (next.length > CUTS.length) { setNote(''); setTrail(next); setPhase('held') } else show(next)
  }
  /** One step back: from a closer map to the match it was to better, from a match to the map it was found on. */
  const back = () => { if (phase === 'find' && matched) { follow.current = true; setNote(''); setPhase('held') } else show(trail.slice(0, -1)) }
  const another = () => {
    if (all.length >= Math.max(1, MOST - kept)) { setNote(kept ? `A palette holds ${MOST} colours, and ${kept} of them ${kept === 1 ? 'is' : 'are'} locked.` : `A palette holds ${MOST} colours at most.`); return }
    setFound(all); show([START])
  }

  const spot = touch ? 'touch' : 'press'
  const line = full ? `All ${MOST} colours of your palette are locked, so there is no room for another. Unlock one first.` : phase === 'paper' ? 'Find a real thing with a colour you like: a lemon, a cup, a leaf, your sleeve. Your eye can match it.'
    : phase === 'held' ? `${nameOf(colour)}, value ${Math.round(valueOf(colour))}. Hold your thing in front of it: its edge should be hard to see.`
      : note || (step === 0 ? `Hold your thing just in front of the screen and slide it over the colours. Find the colour that hides its edge best, and ${spot} that place.`
        : step === 1 ? 'Slide it again: some colours are greyer now, and some more vivid. Where is its edge hardest to see?'
          : step < CUTS.length ? 'Once more, closer. Where is its edge hardest to see now?' : 'Closer still. Where is its edge hardest to see now?')
  const small = full ? '' : phase === 'paper' ? `${touch ? 'Lay the screen on a table, so that your hands are free. Make it' : 'First make the screen'} as bright as white paper beside it, and turn Night Shift or Night Light off. No camera is used.`
    : phase === 'held' ? note || 'If not, go back, or take the closest. In other light your thing can look different.'
      : touch ? '' : 'Or move the ring with the arrow keys.'
  const sides = phase !== 'find' ? null : { top: cut.up === 'y' ? 'light' : 'vivid', low: cut.up === 'y' ? 'dark' : 'grey', right: cut.across === 'vivid' ? 'more vivid →' : '' }

  return (
    <div ref={root} className="apart hum thing" role="dialog" aria-modal="true" aria-label="Bring a thing" tabIndex={-1}>
      <div ref={bar} className="apart-bar">
        <div className="glass pill apart-name hum-name"><span>{phase === 'find' && step < CUTS.length ? `Bring a thing: ${step + 1} of ${CUTS.length}` : 'Bring a thing'}</span></div>
        <button type="button" className="glass pill apart-done" onClick={onClose} data-tip="Back to the scene, with the palette you had" data-key={touch ? undefined : 'Esc'}>{all.length ? 'Cancel' : 'Done'}</button>
      </div>
      <div ref={stage} className={`thing-stage ${phase}`} style={phase === 'held' ? { background: css(colour) } : undefined} onMouseDown={(e) => e.preventDefault() /* the button below keeps the focus, and Enter */} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
        role="img" aria-label={phase === 'paper' ? 'Plain white, to compare with paper' : phase === 'held' ? `Plain ${nameOf(colour)}` : here ? `A map of colours. The ring is on ${nameOf(here)}, value ${Math.round(valueOf(here))}` : 'A map of colours'}>
        {phase === 'find' ? <Colours cut={cut} from={from} wall={wall} gamut={gamut} /> : null}
        {sides ? <><span className="hum-axis top" aria-hidden="true">{sides.top}</span><span className="hum-axis low" aria-hidden="true">{sides.low}</span>{sides.right ? <span className="hum-axis thing-right" aria-hidden="true">{sides.right}</span> : null}</> : null}
        {phase === 'find' && ring ? <i className="thing-ring" style={{ left: `${ring.x * 100}%`, top: `${ring.y * 100}%` }} /> : null}
      </div>
      <div ref={panel} className="apart-panel glass hum-panel">
        <p className="apart-say" aria-live="polite"><span>{line}</span></p>
        {small ? <p className="hum-note" aria-live="polite">{small}</p> : null}
        <span className="visually-hidden" aria-live="polite">{byKey && here ? `${nameOf(here)}, value ${Math.round(valueOf(here))}` : ''}</span>
        {found.length ? <div className="thing-found" role="img" aria-label={`Your things so far: ${all.map(nameOf).join(', ')}`}>{all.map((c, i) => <i key={i} style={{ background: css(c) }} />)}</div> : null}
        <div className="hum-row">
          {step > 0 ? <button type="button" className="hum-hear thing-back" onClick={back}>Back</button> : null}
          <button type="button" className={phase === 'held' ? 'hum-go thing-go again' : 'hum-go thing-go'} aria-disabled={full} onKeyDown={(e) => { if (e.repeat) e.preventDefault() }} onClick={go}>
            {phase === 'paper' ? 'Start' : phase === 'held' ? 'Closer still' : 'It is here'}</button>
          {phase === 'held' ? <button type="button" className="hum-go again" onClick={another}>Another thing</button> : null}
          {all.length ? <button type="button" className={phase === 'held' ? 'apart-take' : 'hum-go again'} onClick={() => props.onTake([...all])}>{all.length > 1 ? `Take these ${all.length} colours` : matched ? 'Build a palette around it' : 'Use only the first'}</button> : null}
        </div>
      </div>
    </div>
  )
}
