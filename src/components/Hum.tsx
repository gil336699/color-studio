// Hum a palette: close your eyes, hum a tune, and it is your palette. Each note is a colour: high is light, long takes more
// room, loud is more colourful, and the hues are the ones you had. When you stop, it hums the palette back, which is how
// you know to look. Without a microphone the picture itself is the instrument, by finger, mouse or keys.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { makeSwatch, valueOf, type Gamut, type Oklch, type Swatch } from '../engine'
import { MAX_NOTES, NoteTaker, stOf, type Note } from '../hum/listen'
import { Sound } from '../hum/sound'
import { tuneFrom, tuneOf } from '../hum/tune'
import { safeArea } from '../lib/insets'
import { useModal } from '../lib/use-modal'
import { cssOf, type Look } from '../views/raster'
import './apart.css'
import './hum.css'

interface Props {
  colors: readonly Swatch[]
  shares: readonly number[]
  look: Look
  gamut: Gamut
  wall: (l: number, h: number) => number
  touch: boolean
  onTake: (colors: Oklch[], shares: number[]) => void
  onClose: () => void
}
type Phase = 'ready' | 'asking' | 'listening' | 'back' | 'done'

/** Quiet for this long after a note, and the tune is over. By hand it waits a little longer. */
const OVER_MS = 2000, OVER_HAND_MS = 2600
/** Nothing heard for this long: it says so; and for this long: it lets the microphone go. */
const NOTHING_MS = 7000, GIVE_UP_MS = 25_000
/** The picture as an instrument: two octaves from A2 at the bottom to A4 at the top, in whole tones. */
const LOW_ST = stOf(110), STEPS = 12
/** A to K on a keyboard are the notes of a major scale from A3. */
const KEYS: Readonly<Record<string, number>> = { a: 0, s: 2, d: 4, f: 5, g: 7, h: 9, j: 11, k: 12 }
const HAND_LOUD = 0.08
const NUMBERS = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve']

export function Hum(props: Props) {
  const { colors, shares, look, gamut, wall, touch } = props
  const root = useRef<HTMLDivElement>(null), bar = useRef<HTMLDivElement>(null), panel = useRef<HTMLDivElement>(null), stage = useRef<HTMLDivElement>(null)
  const sound = useRef<Sound | null>(null), taker = useRef(new NoteTaker()), timer = useRef<number | undefined>(undefined), echo = useRef<number | undefined>(undefined)
  /** What the hand is playing now, and when the tune began. */
  const hand = useRef<{ st: number; loud: number; key?: string } | null>(null), began = useRef({ at: 0, byHand: false })
  const [phase, setPhase] = useState<Phase>('ready')
  const [notes, setNotes] = useState<readonly Note[]>([])
  const [lit, setLit] = useState(-1)
  const [trouble, setTrouble] = useState('')
  const [nothing, setNothing] = useState(false)
  const onClose = useModal(root, props.onClose, '.hum-go')

  useEffect(() => {
    const s = new Sound()
    sound.current = s
    return () => { clearInterval(timer.current); clearTimeout(echo.current); s.end(); sound.current = null }
  }, [])

  const from = useMemo(() => colors.map((c) => c.lch), [colors])
  const tune = useMemo(() => tuneOf(notes, from, wall), [notes, from, wall])
  const own = phase === 'ready' || !tune.colors.length
  const bands = useMemo(() => (own ? { colors: from, shares, notes: tuneFrom(from, shares) } : tune), [own, from, shares, tune])

  // ---- Heard and hummed back.
  const playBack = useCallback((list: readonly Note[], then: () => void) => {
    clearTimeout(echo.current)
    // At most about five seconds, however long the tune was.
    const k = Math.min(1, 5000 / Math.max(1, list.reduce((a, n) => a + n.ms, 0)))
    const step = (i: number) => {
      const n = list[i]
      if (!n || !sound.current) { sound.current?.quiet(); setLit(-1); then(); return }
      setLit(i)
      sound.current.tone(n.st, n.loud)
      echo.current = window.setTimeout(() => step(i + 1), Math.max(130, n.ms * k))
    }
    step(0)
  }, [])
  const finish = useCallback(() => {
    clearInterval(timer.current); timer.current = undefined
    sound.current?.letGo()
    sound.current?.quiet()
    hand.current = null
    const t = taker.current
    t.end(t.lastSound ?? performance.now())
    const all = [...t.done]
    setNotes(all)
    setNothing(false)
    if (!all.length) { setPhase('ready'); return }
    const made = tuneOf(all, from, wall)
    // By hand every note was heard as it was played; a hum is answered.
    if (began.current.byHand || made.notes.length < 2) { setPhase('done'); return }
    setPhase('back')
    echo.current = window.setTimeout(() => playBack(made.notes, () => setPhase('done')), 250)
  }, [from, wall, playBack])
  /** Starts taking notes: every 35 ms, one piece of sound from the microphone or one from the hand. */
  const begin = useCallback((byHand: boolean) => {
    clearTimeout(echo.current); clearInterval(timer.current)
    taker.current = new NoteTaker()
    began.current = { at: performance.now(), byHand }
    setNotes([]); setLit(-1); setTrouble(''); setNothing(false); setPhase('listening')
    let seen = 0
    timer.current = window.setInterval(() => {
      const t = taker.current, at = performance.now(), h = hand.current
      if (h) t.push(at, h, true); else t.push(at, sound.current?.listening ? sound.current.now() : { st: null, loud: 0 })
      if (at - seen > 90) { seen = at; setNotes(t.notes(at)) }
      const last = t.lastSound
      if (h) return
      if (last === null) {
        if (at - began.current.at > NOTHING_MS) setNothing(true)
        if (at - began.current.at > GIVE_UP_MS) { finish(); setTrouble('Nothing was heard, so the microphone is off again.') }
      } else if (at - last > (began.current.byHand ? OVER_HAND_MS : OVER_MS) || t.done.length >= MAX_NOTES) finish()
    }, 35)
  }, [finish])
  const start = useCallback(async () => {
    clearTimeout(echo.current); sound.current?.quiet(); setLit(-1)
    setPhase('asking'); setTrouble('')
    const wrong = await sound.current?.listen()
    if (!sound.current) return
    if (wrong) { setNotes([]); setPhase('ready'); setTrouble(`${wrong} You can still play a tune here with ${touch ? 'your finger' : 'the mouse or the keys A to K'}.`); return }
    begin(false)
  }, [begin, touch])
  // Out of sight, it does not go on listening.
  useEffect(() => {
    const f = () => { if (document.hidden && timer.current !== undefined) finish() }
    document.addEventListener('visibilitychange', f)
    return () => document.removeEventListener('visibilitychange', f)
  }, [finish])

  // ---- The picture is an instrument: higher is higher, and to the right is louder.
  const press = useCallback((st: number, loud: number, key?: string) => {
    if (phase === 'asking') return
    if (timer.current === undefined) begin(true)
    if (!hand.current || hand.current.key !== key) taker.current.end(performance.now())
    hand.current = { st, loud, ...(key ? { key } : {}) }
    sound.current?.tone(st, loud)
  }, [phase, begin])
  const release = useCallback(() => {
    if (!hand.current) return
    hand.current = null
    taker.current.end(performance.now())
    sound.current?.quiet()
  }, [])
  const under = (e: React.PointerEvent) => {
    const r = stage.current?.getBoundingClientRect()
    if (!r) return
    const up = Math.min(1, Math.max(0, 1 - (e.clientY - r.top) / r.height)), right = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width))
    press(LOW_ST + Math.round(up * STEPS) * 2, 0.03 + right * 0.1)
  }
  useEffect(() => {
    const at = (e: KeyboardEvent) => (e.metaKey || e.ctrlKey || e.altKey ? undefined : KEYS[e.key.toLowerCase()])
    const down = (e: KeyboardEvent) => { const k = at(e); if (k === undefined) return; e.preventDefault(); if (!e.repeat) press(stOf(220) + k, HAND_LOUD, e.key.toLowerCase()) }
    const up = (e: KeyboardEvent) => { if (hand.current?.key === e.key.toLowerCase()) release() }
    window.addEventListener('keydown', down); window.addEventListener('keyup', up); window.addEventListener('blur', release)
    return () => { window.removeEventListener('keydown', down); window.removeEventListener('keyup', up); window.removeEventListener('blur', release) }
  }, [press, release])

  // ---- Layout: the picture has the room between the bar and the panel (beside it, on a phone held sideways).
  useLayoutEffect(() => {
    const measure = () => {
      const p = panel.current?.getBoundingClientRect(), b = bar.current?.getBoundingClientRect(), s = stage.current, sa = safeArea()
      if (!p || !b || !s) return
      const side = window.innerHeight <= 500, left = Math.max(16, sa.left)
      s.style.left = `${left}px`; s.style.top = `${b.bottom + 14}px`
      s.style.width = `${Math.max(60, (side ? p.left - 12 : window.innerWidth - Math.max(16, sa.right)) - left)}px`
      s.style.height = `${Math.max(60, (side ? window.innerHeight - Math.max(10, sa.bottom) : p.top - 14) - b.bottom - 14)}px`
    }
    measure()
    let raf = 0
    const ro = new ResizeObserver(() => { cancelAnimationFrame(raf); raf = requestAnimationFrame(measure) })
    if (panel.current) ro.observe(panel.current)
    window.addEventListener('resize', measure)
    return () => { cancelAnimationFrame(raf); ro.disconnect(); window.removeEventListener('resize', measure) }
  }, [])

  const n = tune.colors.length, heard = notes.length, ready = n > 1 && (phase === 'done' || phase === 'back')
  const byHand = touch ? 'press and slide on the picture' : 'press and slide on the picture, or hold the keys A to K'
  const line = trouble || (phase === 'asking' ? 'Your browser asks for the microphone. The sound stays on this device and is not kept.'
    : phase === 'listening' ? (nothing ? 'Nothing heard yet. Hum a little closer.' : 'Listening. When you stop, it hums your palette back: then look.')
      : phase === 'back' ? 'Here it is.'
        : phase === 'done' ? (n < 2 ? 'One note is one colour, and a palette needs two. Hum again, and go higher or lower.'
          : `${NUMBERS[n]} colours, in the order they came. ${heard > n ? 'A note that came back gave its colour more room.' : 'The hues are the ones you had.'}`)
          : 'Close your eyes and hum. High notes are light, long notes take more room, loud notes are more colourful.')
  const note = phase === 'ready' ? `No microphone? ${byHand.charAt(0).toUpperCase()}${byHand.slice(1)}.` : ''

  return (
    <div ref={root} className="apart hum" role="dialog" aria-modal="true" aria-label="Hum a palette" tabIndex={-1}>
      <div ref={bar} className="apart-bar">
        <div className="glass pill apart-name hum-name"><span>{own ? 'Your palette, as a tune' : 'Your tune, as a palette'}</span></div>
        <button type="button" className="glass pill apart-done" onClick={onClose} data-tip="Back to the scene" data-key={touch ? undefined : 'Esc'}>Done</button>
      </div>
      <div ref={stage} className={`hum-stage${own ? ' own' : ''}`} aria-hidden="true"
        onPointerDown={(e) => { if (e.button) return; e.currentTarget.setPointerCapture(e.pointerId); under(e) }} onPointerMove={(e) => { if (hand.current && !hand.current.key) under(e) }} onPointerUp={release} onPointerCancel={release}>
        {bands.colors.map((c, i) => (
          <i key={i} className={lit === i ? 'lit' : ''} style={{ flexGrow: bands.shares[i] ?? 0, height: `${10 + valueOf(c) * 0.88}%`, background: cssOf(makeSwatch(c, gamut), look, gamut) }} />
        ))}
        <span className="hum-axis top">high, light</span><span className="hum-axis low">low, dark</span>
      </div>
      <div ref={panel} className="apart-panel glass hum-panel">
        <p className="apart-say" aria-live="polite"><span>{phase === 'listening' ? <em className="hum-dot" aria-hidden="true" /> : null}{line}</span></p>
        {note ? <p className="hum-note">{note}</p> : null}
        <div className="hum-row">
          <button type="button" className="apart-play" disabled={phase === 'listening' || phase === 'asking' || phase === 'back'} aria-label={own ? 'Hear the palette you have' : 'Hear it again'} data-tip={own ? 'Hear the palette you have: light is high, wide is long' : 'Hear it again'} onClick={() => playBack(bands.notes, () => { /* it rests */ })}>
            <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true"><path d="M6.5 4.2v11.6L16 10z" fill="currentColor" /></svg>
          </button>
          <button type="button" className={ready ? 'hum-go again' : 'hum-go'} disabled={phase === 'asking' || phase === 'back'} onClick={() => (phase === 'listening' ? finish() : void start())}>{phase === 'listening' ? 'Stop' : phase === 'done' ? 'Hum again' : 'Start humming'}</button>
          {ready ? <button type="button" className="apart-take" onClick={() => props.onTake(tune.colors, tune.shares)} data-tip="Make them your palette, each with the room its note took">{`Take these ${n} colours`}</button> : null}
        </div>
      </div>
    </div>
  )
}
