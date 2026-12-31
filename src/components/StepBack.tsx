// Step back: the person's legs are the control. Pairs of the palette's colours stand on the screen as fine stripes. From
// across the room each pair melts into one plain colour, those close in value first. Back at the screen, the person
// touches the one that went first, and the app says why and can part the two. Nothing measures the distance.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { makeSwatch, nameOf, scorePalette, valueOf, type Gamut, type Oklch, type Swatch } from '../engine'
import { useModal } from '../lib/use-modal'
import { useStageRoom } from '../lib/stage-room'
import { CHECKS, passes } from '../lib/checks'
import { duosOf, gapOf, part, PARTED, passedBy, startAt, stripe, tellDuo, type Duo } from '../far/far'
import { cssOf, type Look } from '../views/raster'
import './apart.css'
import './hum.css'
import './stepback.css'

interface Props {
  colors: readonly Swatch[]
  locked: readonly boolean[]
  gamut: Gamut
  /** The press's range, when For print is on: a parted colour is shown as it will land. */
  fit: ((c: Oklch) => Oklch) | undefined
  touch: boolean
  onTake: (colors: Oklch[]) => void
  onClose: () => void
}
/** True colours, also when the app shows everything in grey: in grey the lesson would be over before it starts. */
const TRUE: Look = { vision: 'normal', squint: false }
const GREY: Look = { vision: 'normal', squint: true }

function Stripes({ a, b, wide, gamut }: { a: string; b: string; wide: number; gamut: Gamut }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useLayoutEffect(() => {
    const c = ref.current, box = c?.parentElement
    if (!c || !box) return
    const draw = () => {
      const dpr = window.devicePixelRatio || 1, r = box.getBoundingClientRect()
      const rows = Math.ceil(box.offsetHeight * dpr) + 4
      // One dot wide is enough: every row is one colour. The canvas starts on a whole dot of the screen, so no row is blurred.
      c.width = 1; c.height = rows
      c.style.height = `${rows / dpr}px`
      c.style.top = `${Math.floor(r.top * dpr) / dpr - r.top}px`
      const g = c.getContext('2d', { colorSpace: gamut === 'p3' ? 'display-p3' : 'srgb' })
      if (!g) return
      for (let y = 0, k = 0; y < rows; y += wide, k++) { g.fillStyle = k % 2 ? b : a; g.fillRect(0, y, 1, wide) }
    }
    draw()
    const ro = new ResizeObserver(draw)
    ro.observe(box)
    window.addEventListener('resize', draw)
    return () => { ro.disconnect(); window.removeEventListener('resize', draw) }
  }, [a, b, wide, gamut])
  return <canvas ref={ref} aria-hidden="true" />
}

/** The checks these colours do not pass. */
const failing = (list: readonly Oklch[], gamut: Gamut): string[] => {
  const r = scorePalette(list.map((c) => makeSwatch(c, gamut)), 'any')
  return CHECKS.filter((c) => !passes(c.id, r.find((x) => x.id === c.id)?.verdict)).map((c) => c.label)
}
const shuffled = (list: readonly Duo[]): Duo[] => {
  const out = [...list]
  for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [out[i], out[j]] = [out[j]!, out[i]!] }
  return out
}

export function StepBack(props: Props) {
  const { locked, gamut, fit, touch } = props
  const root = useRef<HTMLDivElement>(null), bar = useRef<HTMLDivElement>(null), panel = useRef<HTMLDivElement>(null), stage = useRef<HTMLDivElement>(null)
  const [list, setList] = useState<readonly Oklch[]>(() => props.colors.map((c) => c.lch))
  // The places are mixed, so where a pair stands says nothing about how long it holds.
  const [duos, setDuos] = useState<readonly Duo[]>(() => shuffled(duosOf(list)))
  const [on, setOn] = useState<Duo | null>(null)
  const [parted, setParted] = useState<Duo | null>(null)
  /** Said once they moved: a colour that is now on the other side of another one. */
  const [passed, setPassed] = useState('')
  const [fine, setFine] = useState(() => startAt(window.devicePixelRatio || 1))
  const onClose = useModal(root, props.onClose, '.far-stage')
  useStageRoom(bar, panel, stage)

  const shown = useMemo(() => list.map((c, i) => (c === props.colors[i]?.lch ? cssOf(props.colors[i], TRUE, gamut) : cssOf(makeSwatch(c, gamut), TRUE, gamut))), [list, props.colors, gamut])
  const names = useMemo(() => list.map((c, i) => (c === props.colors[i]?.lch ? props.colors[i].name : nameOf(c))), [list, props.colors])
  const greyOf = (k: number) => cssOf(makeSwatch(list[k]!, gamut), GREY, gamut)
  const wide = stripe(fine, window.devicePixelRatio || 1)
  const next = useMemo(() => {
    if (!on) return null
    const was = failing(list, gamut)
    return part(list, on, { locked, gamut, fit, loses: (p) => failing(p, gamut).filter((x) => !was.includes(x)) })
  }, [on, list, locked, gamut, fit])

  // The button that moved them goes away: the focus moves on to the one that takes the colours.
  const follow = useRef(false)
  useEffect(() => { if (follow.current) { follow.current = false; root.current?.querySelector<HTMLElement>('.apart-take')?.focus() } })
  const partThem = () => {
    if (!on || !next) return
    follow.current = true
    // The pair stays in its place, so it can be found again from across the room; the others are chosen and mixed anew.
    const place = duos.indexOf(on), rest = shuffled(duosOf(next.colors, on).filter((d) => d.join() !== on.join()))
    const by = passedBy(list, next.colors, on)
    setPassed(by ? `, and ${names[by[0]]} is now ${by[2] ? 'lighter' : 'darker'} than ${names[by[1]]}` : '')
    setList(next.colors); setDuos([...rest.slice(0, place), on, ...rest.slice(place)]); setParted(on); setOn(null)
  }

  const [i, j] = on ?? parted ?? [0, 1]
  const v = (k: number) => Math.round(valueOf(list[k]!))
  const only = duos.length === 1, pairs = (list.length * (list.length - 1)) / 2
  const least = useMemo(() => Math.min(...duos.map((d) => gapOf(list, d))), [duos, list])
  const away = touch ? 'Stand the screen up, walk away and look back.' : 'Walk away from the screen and look back.'
  const line = on ? tellDuo(list, names, on, least, only)
    : parted ? `Moved apart: now values ${v(i)} and ${v(j)}${passed}. Walk away again: ${only ? 'it' : 'the marked pair'} should stay striped for longer.`
      : only ? `${away} When do the stripes melt into one plain colour?`
        : `${away} One by one, the stripes melt into plain colours. Which patch melts first?`
  const small = on ? next?.loses.length ? `Moving them makes this check weak: ${next.loses.join(', ')}.`
    : locked[i] && locked[j] ? 'Both are locked, so they stay as they are.'
      : !next && fit && gapOf(list, on) < PARTED ? 'The press cannot print these two farther apart.' : ''
    : parted ? '' : `${pairs > duos.length ? `These are ${duos.length} of your ${pairs} pairs. ` : ''}Then come back and ${touch ? 'touch' : 'click'} ${only ? 'it' : 'the one that melted first'}.`

  const slider = (
    <div className="far-fine"><label><span>{touch ? 'No room? Make the stripes finer' : 'No room to walk? Make the stripes finer'}</span><input type="range" min={0} max={100} value={Math.round(fine * 100)} style={{ ['--fill' as string]: `${fine * 100}%` }} aria-label="How fine the stripes are" aria-valuetext={`${(wide / (window.devicePixelRatio || 1)).toFixed(1)} pixels wide`} onChange={(e) => setFine(Number(e.target.value) / 100)} /></label></div>
  )

  return (
    <div ref={root} className="apart hum far" role="dialog" aria-modal="true" aria-label="Step back" tabIndex={-1}>
      <div ref={bar} className="apart-bar">
        <div className="glass pill apart-name hum-name"><span>Step back</span></div>
        <button type="button" className="glass pill apart-done" onClick={onClose} data-tip="Back to the scene, with the palette you had" data-key={touch ? undefined : 'Esc'}>{parted ? 'Cancel' : 'Done'}</button>
      </div>
      <div ref={stage} className={`far-stage n${duos.length}`} role="group" tabIndex={-1} aria-label="Pairs of your colours, as fine stripes">
        {duos.map((d) => (
          <button key={d.join()} type="button" className={d === parted ? 'far-duo parted' : 'far-duo'} aria-pressed={on === d} aria-label={`Stripes of ${names[d[0]]} and ${names[d[1]]}`} onClick={() => setOn(on === d ? null : d)}>
            <Stripes a={shown[d[0]]!} b={shown[d[1]]!} wide={wide} gamut={gamut} />
          </button>
        ))}
      </div>
      <div ref={panel} className="apart-panel glass hum-panel">
        <p className="apart-say" aria-live="polite"><span>{line}</span></p>
        {/* Two places, each with one thing at a time, so the patches keep their size: a pair looks the same before and after. */}
        <div className="far-mid">
          {/* The two, plain, and the greys of their values: what is left of them from far away. */}
          {on ? (
            <div className="far-proof" role="img" aria-label={`In grey: value ${v(i)} beside value ${v(j)}`}>
              <span><i style={{ background: shown[i] }} /><i style={{ background: shown[j] }} /></span><b>in grey</b>
              <span><i style={{ background: greyOf(i) }} /><i style={{ background: greyOf(j) }} /></span>
            </div>
          ) : parted ? slider : null}
          {small ? <p className="hum-note">{small}</p> : null}
        </div>
        {next || parted ? (
          <div className="hum-row">
            {next ? <button type="button" className={parted ? 'hum-go again' : 'hum-go'} onClick={partThem}>Move them apart</button> : null}
            {parted ? <button type="button" className="apart-take" onClick={() => props.onTake([...list])}>{`Take these ${list.length} colours`}</button> : null}
          </div>
        ) : slider}
      </div>
    </div>
  )
}
