// Take it apart: a picture's own pixels sort themselves, stack into a chart and fly to their places in colour space, and
// back. One line runs from the picture to the last stop; the person drags it, or lets it play. It covers the app while it
// is open, like Make, and ends with the picture's colours as a palette.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { fit, project, spread, type Room, type View } from '../apart/camera'
import { gridFor, readPixels, type Pixels } from '../apart/pixels'
import { lineOf, pairsOf, percent } from '../apart/say'
import { PixelStage } from '../apart/stage'
import { RING, stopOf, STOPS, TALL_OF_SPACE, WIDE, type Stop, type StopId } from '../apart/stops'
import type { Oklab } from '../engine'
import { arrowTo } from '../lib/keys'
import { safeArea } from '../lib/insets'
import { useModal } from '../lib/use-modal'
import { openPicture, pixelGrid, SAMPLE, unreadable } from '../picture/open'

const LAST = STOPS.length - 1
/** Seconds to move between two stops, and to look at each before the next move. */
const MOVE = 1.5
const LOOK = [1, 2.2, 2.2, 3, 0] as const
/** Room kept free above and below a stop, for its names. */
const PAD: Readonly<Record<StopId, readonly [number, number]>> = { picture: [4, 4], sort: [4, 4], tidy: [4, 44], measure: [54, 6], relate: [2, 2] }
const smooth = (x: number) => x * x * (3 - 2 * x)

interface Props {
  /** The picture in Your picture, or null for the sample. */
  file: File | null
  dark: boolean
  touch: boolean
  reducedMotion: boolean
  onFile: (f: File) => void
  /** The picture's colours, light to dark, as a palette. */
  onTake: (colours: Oklab[], shares: number[], from: string) => void
  onClose: () => void
}

export function Apart(props: Props) {
  const { file, dark, reducedMotion } = props
  const root = useRef<HTMLDivElement>(null), host = useRef<HTMLDivElement>(null), panel = useRef<HTMLDivElement>(null), bar = useRef<HTMLDivElement>(null)
  const line = useRef<HTMLInputElement>(null), tags = useRef<HTMLDivElement>(null), wires = useRef<SVGSVGElement>(null), mini = useRef<HTMLCanvasElement>(null), pick = useRef<HTMLInputElement>(null)
  const stage = useRef<PixelStage | null>(null)
  const [noCard, setNoCard] = useState(false)
  const [pic, setPic] = useState<{ px: Pixels; name: string; mine: boolean; from: File | null } | null>(null)
  /** What went wrong, and with which picture: the next one starts clean. */
  const [bad, setBad] = useState<{ from: File | null; text: string } | null>(null)
  const trouble = bad && bad.from === file ? bad.text : null, reading = !trouble && pic?.from !== file
  const [near, setNear] = useState(0)
  const [playing, setPlaying] = useState(false)
  /** The colour being looked at. `held` stays until it is let go; without it, the pointer decides. */
  const [focus, setFocus] = useState(-1)
  const [held, setHeld] = useState(false)
  // What moves with every frame stays out of React's state.
  const now = useRef({ t: 0, rot: -0.55, tilt: 0.24, dirty: true, glide: null as { a: number; b: number; from: number; d: number } | null, play: null as { stop: number; from: number } | null, spin: 0, drag: null as { x: number; y: number; r: number; k: number; moved: boolean } | null, stops: [] as (Stop | null)[], tall: false })
  /** The first showing, before it starts. Whatever the person does first wins over it. */
  const showing = useRef(0)
  const touchIt = useCallback(() => { now.current.dirty = true }, [])

  const letGo = useCallback((): boolean => { if (focus < 0 || !held) return false; setHeld(false); setFocus(-1); return true }, [focus, held])
  const onClose = useModal(root, props.onClose, '.apart-play', letGo)

  // ---- The picture.
  useEffect(() => {
    let live = true
    openPicture(file ?? SAMPLE.src).then((o) => {
      if (!live) return
      const g = gridFor(o.w, o.h), px = readPixels(pixelGrid(o, g.w, g.h), g.w, g.h)
      if (!px) { setBad({ from: file, text: 'This picture is empty: there is no colour to sort.' }); return }
      const s = now.current
      s.t = 0; s.glide = null; s.play = null; s.stops = STOPS.map(() => null); s.dirty = true
      setFocus(-1); setHeld(false); setNear(0)
      setPic({ px, name: file ? file.name : SAMPLE.name, mine: !!file, from: file })
    }).catch(() => { if (live) setBad({ from: file, text: file ? unreadable(file) : 'The picture could not be shown in this browser.' }) })
    return () => { live = false }
  }, [file])

  // ---- The graphics card.
  useEffect(() => {
    const at = host.current
    if (!at) return
    const c = document.createElement('canvas')
    c.setAttribute('aria-hidden', 'true')
    let s: PixelStage
    try { s = new PixelStage(c) } catch { const late = window.setTimeout(() => setNoCard(true), 0); return () => clearTimeout(late) }
    at.append(c); s.onBack = touchIt; stage.current = s
    return () => { stage.current = null; s.end(); c.remove() }
  }, [touchIt])

  /** A stop is worked out when it is first needed, or in a quiet moment before that. */
  const need = useCallback((i: number) => {
    const s = now.current, id = STOPS[i]?.id
    if (!pic || !id || !stage.current || s.stops[i]) return
    const made = stopOf(id, pic.px, s.tall)
    s.stops[i] = made; stage.current.stop(i, made); s.dirty = true
  }, [pic])
  const start = useCallback(() => {
    const s = now.current
    clearTimeout(showing.current)
    s.glide = null; s.play = { stop: s.t >= 0.999 ? 0 : Math.floor(s.t * LAST + 1e-6), from: performance.now() }
    s.t = s.play.stop / LAST; s.dirty = true
    setPlaying(true)
  }, [])
  const pause = useCallback(() => { clearTimeout(showing.current); now.current.play = null; setPlaying(false) }, [])
  useEffect(() => {
    if (!pic || !stage.current) return
    stage.current.load(pic.px)
    now.current.stops = STOPS.map(() => null)
    need(0)
    const timers = [1, 2, 3, 4].map((i) => window.setTimeout(() => need(i), 60 * i))
    // It plays by itself once, so nothing has to be read first. With Reduce motion the person steps through.
    if (!reducedMotion) showing.current = window.setTimeout(start, 350)
    return () => { timers.forEach(clearTimeout); clearTimeout(showing.current) }
  }, [pic, need, start, reducedMotion])

  // ---- Layout: the free room beside or above the panel.
  const room = useRef<Room & { W: number; H: number }>({ x: 0, y: 0, w: 1, h: 1, W: 1, H: 1 })
  useLayoutEffect(() => {
    const measure = () => {
      const W = window.innerWidth, H = window.innerHeight, p = panel.current?.getBoundingClientRect(), b = bar.current?.getBoundingClientRect(), sa = safeArea()
      if (!p || !b) return
      const side = H <= 500, left = Math.max(12, sa.left), top = b.bottom + 10
      room.current = side ? { x: left, y: top, w: Math.max(60, p.left - left - 12), h: Math.max(60, H - top - Math.max(10, sa.bottom)), W, H } : { x: left, y: top, w: W - left - Math.max(12, sa.right), h: Math.max(60, p.top - top - 12), W, H }
      const s = now.current, tall = room.current.h > room.current.w * 1.05
      if (tall !== s.tall) { s.tall = tall; s.stops[3] = null; need(3) }
      s.dirty = true
    }
    measure()
    // In the next frame: measuring inside the observer's own turn makes Safari report a loop.
    let raf = 0
    const ro = new ResizeObserver(() => { cancelAnimationFrame(raf); raf = requestAnimationFrame(measure) })
    if (panel.current) ro.observe(panel.current)
    if (bar.current) ro.observe(bar.current)
    window.addEventListener('resize', measure)
    return () => { cancelAnimationFrame(raf); ro.disconnect(); window.removeEventListener('resize', measure) }
  }, [need])

  // ---- Where things are on screen at stop position `t`.
  const viewAt = useCallback((t: number): View | null => {
    const s = now.current, at = Math.min(LAST - 1, Math.floor(t * LAST)), f = t * LAST - at, A = s.stops[at], B = s.stops[at + 1] ?? A, r = room.current
    if (!A || !B) return null
    const free = (i: number): Room => { const [up, low] = PAD[STOPS[i]?.id ?? 'picture'], h = Math.max(40, r.h - up - low); return { ...r, y: r.y + up, h } }
    const ra = free(at), rb = free(at + 1), a = fit(A.box, ra), b = fit(B.box, rb), e = smooth(f), mid = (q: Room) => q.y + q.h / 2
    return { scale: a * (b / a) ** e, x: r.x + r.w / 2, y: mid(ra) + (mid(rb) - mid(ra)) * e, rot: s.rot, tilt: s.tilt }
  }, [])
  const px = pic?.px ?? null
  const pairs = useMemo(() => (px ? pairsOf(px.colours) : null), [px])
  const labelled = STOPS[near]?.id
  /** How wide each name is, whole and in its longest word, for the labels that must fit a column. */
  const wide = useMemo(() => {
    const x = document.createElement('canvas').getContext('2d')
    if (!px || !x) return []
    x.font = '600 13px -apple-system, system-ui, sans-serif'
    return px.colours.map((c) => ({ all: x.measureText(c.name).width, word: Math.max(...c.name.split(' ').map((w) => x.measureText(w).width)) }))
  }, [px])

  const paint = useCallback(() => {
    const s = now.current, v = viewAt(s.t), r = room.current, st = stage.current
    if (!v || !st || !px) return
    const i = Math.min(LAST - 1, Math.floor(s.t * LAST)), t = s.t * LAST - i
    if (!st.draw({ i, t, view: v, w: r.W, h: r.H, focus, dim: dark ? [0.2, 0.2, 0.2] : [0.87, 0.87, 0.87] })) return
    if (line.current) { line.current.value = String(s.t); line.current.style.setProperty('--fill', `${s.t * 100}%`) }
    const k = Math.round(s.t * LAST), still = Math.abs(s.t * LAST - k) < 0.04, stop = s.stops[k], box = tags.current, svg = wires.current
    if (!box || !svg) return
    const show = still && !!stop?.at.length && k === near
    box.style.opacity = show ? '1' : '0'; svg.style.opacity = show && STOPS[k]?.id === 'relate' ? '1' : '0'
    if (!show || !stop) return
    const spots = stop.at.map((p) => project(p, v, stop.solid)), els = [...box.children] as HTMLElement[]
    if (STOPS[k]?.id === 'relate') {
      const R = RING * WIDE * TALL_OF_SPACE * v.scale + 74
      const sides = spots.map((q) => (q[0] < v.x ? -1 : 1)), ys = [...spots.map((q) => q[1])]
      for (const side of [-1, 1]) { const g = sides.map((_, n) => n).filter((n) => sides[n] === side); spread(g.map((n) => ys[n] ?? 0), 32, r.y + 14, r.y + r.h - 14).forEach((y, n) => { ys[g[n] ?? 0] = y }) }
      // Beside the ring where there is room, and never past the edge.
      els.forEach((el, n) => { const half = ((wide[n]?.all ?? 60) + (r.w < 480 ? 46 : 84)) / 2, x = Math.min(r.x + r.w - half, Math.max(r.x + half, v.x + (sides[n] ?? 1) * R)); el.className = r.w < 480 ? 'apart-chip slim' : 'apart-chip'; el.style.transform = `translate(-50%, -50%) translate(${x.toFixed(1)}px, ${(ys[n] ?? 0).toFixed(1)}px)`; el.style.maxWidth = '' })
      const dots = [...svg.querySelectorAll('circle')]
      spots.forEach((q, n) => { dots[n]?.setAttribute('cx', q[0].toFixed(1)); dots[n]?.setAttribute('cy', q[1].toFixed(1)) })
      const l = svg.querySelector('line'), far = pairs?.far, a = far && spots[far[0]], b = far && spots[far[1]]
      if (l && a && b) { l.setAttribute('x1', a[0].toFixed(1)); l.setAttribute('y1', a[1].toFixed(1)); l.setAttribute('x2', b[0].toFixed(1)); l.setAttribute('y2', b[1].toFixed(1)) }
      return
    }
    const under = STOPS[k]?.id === 'tidy'
    els.forEach((el, n) => {
      const q = spots[n], w = (stop.wide[n] ?? 0) * v.scale, name = wide[n]
      if (!q || !name) return
      // A name that does not fit its column goes; then the number goes. Both are in the strip below, and in the line when picked.
      const whole = under ? name.all <= w - 4 : name.word <= w - 2
      el.className = whole ? '' : w >= 33 || (!under && w >= 27) ? 'bare' : 'none'
      el.style.maxWidth = under ? '' : `${Math.max(30, w)}px`
      el.style.transform = `translate(-50%, ${under ? '0' : '-100%'}) translate(${q[0].toFixed(1)}px, ${(q[1] + (under ? 7 : -6)).toFixed(1)}px)`
    })
  }, [viewAt, px, focus, dark, near, pairs, wide])

  // ---- Time. Nothing is drawn while nothing moves.
  useEffect(() => {
    let raf = 0, last = performance.now()
    const tick = (time: number) => {
      const s = now.current, dt = Math.min(0.05, (time - last) / 1000)
      last = time
      if (s.glide) { const e = Math.min(1, (time - s.glide.from) / s.glide.d); s.t = s.glide.a + (s.glide.b - s.glide.a) * e; s.dirty = true; if (e >= 1) s.glide = null }
      if (s.play) {
        const look = LOOK[s.play.stop] ?? 2, gone = (time - s.play.from) / 1000
        if (gone >= look + MOVE) { s.play = { stop: s.play.stop + 1, from: time }; s.t = s.play.stop / LAST; if (s.play.stop >= LAST) { s.play = null; setPlaying(false) } s.dirty = true }
        else if (gone > look) { s.t = (s.play.stop + (gone - look) / MOVE) / LAST; s.dirty = true }
      }
      // Colour space turns a little when it arrives, to show that it is deep, and comes to rest.
      if (s.t < 0.999) s.spin = reducedMotion ? 0 : 5
      else if (s.spin > 0 && !s.drag && focus < 0) { s.rot += 0.42 * dt * smooth(Math.min(1, s.spin / 2)); s.spin -= dt; s.dirty = true }
      const at = Math.min(LAST - 1, Math.floor(s.t * LAST)); need(at); need(at + 1)
      const k = Math.round(s.t * LAST)
      if (k !== near) setNear(k)
      if (s.dirty) { s.dirty = false; paint() }
      raf = requestAnimationFrame(tick)
    }
    now.current.dirty = true
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [paint, need, near, focus, reducedMotion])

  const goTo = useCallback((i: number) => {
    const s = now.current, b = Math.min(LAST, Math.max(0, i)) / LAST
    pause()
    if (reducedMotion) { s.t = b; s.glide = null; s.dirty = true } else s.glide = { a: s.t, b, from: performance.now(), d: 1000 * MOVE * Math.max(0.5, Math.min(2.4, Math.abs(b - s.t) * LAST)) }
  }, [pause, reducedMotion])
  const play = useCallback(() => {
    if (!pic) return
    if (playing) { pause(); return }
    if (reducedMotion) { const k = Math.round(now.current.t * LAST); goTo(k >= LAST ? 0 : k + 1); return }
    start()
  }, [pic, playing, pause, start, goTo, reducedMotion])
  const choose = useCallback((g: number) => { pause(); const on = g >= 0 && !(held && g === focus); setHeld(on); setFocus(on ? g : -1) }, [pause, held, focus])

  // ---- Keys: Space plays, 1 to 5 and the arrows go to a stop.
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const t = e.target instanceof Element ? e.target : null
      if (e.metaKey || e.ctrlKey || e.altKey || Array.from(document.querySelectorAll('[aria-modal="true"]')).at(-1) !== root.current) return
      if (/^[1-5]$/.test(e.key)) { goTo(Number(e.key) - 1); return }
      if (e.key === ' ' && !t?.closest('button')) { e.preventDefault(); play(); return }
      if ((e.key === 'ArrowRight' || e.key === 'ArrowLeft') && !t?.closest('input, [role="radiogroup"], [role="toolbar"]')) { e.preventDefault(); goTo(Math.round(now.current.t * LAST) + (e.key === 'ArrowRight' ? 1 : -1)) }
    }
    document.addEventListener('keydown', key)
    return () => document.removeEventListener('keydown', key)
  }, [goTo, play])

  // ---- Touch and mouse: turn colour space, or pick the colour under the finger.
  const under = useCallback((x: number, y: number): number => {
    const s = now.current, k = Math.round(s.t * LAST), stop = s.stops[k], v = viewAt(s.t)
    if (!px || !stop || !v || Math.abs(s.t * LAST - k) > 0.04) return -1
    let best = -1, bd = 14 * 14, front = -Infinity
    const p = [0, 0, 0]
    for (let i = 0; i < px.n; i++) {
      p[0] = stop.pos[i * 3] ?? 0; p[1] = stop.pos[i * 3 + 1] ?? 0; p[2] = stop.pos[i * 3 + 2] ?? 0
      const q = project(p, v, stop.solid), d = (q[0] - x) ** 2 + (q[1] - y) ** 2
      // Of the dots right under the finger, the front one; otherwise the closest.
      if (d < 16 ? q[2] > front || bd > 16 : d < bd && bd > 16) { bd = d; front = q[2]; best = px.group[i] ?? -1 }
    }
    return best
  }, [px, viewAt])
  const hover = useRef(0)
  const down = (e: React.PointerEvent) => { if (e.button) return; clearTimeout(showing.current); const s = now.current; s.drag = { x: e.clientX, y: e.clientY, r: s.rot, k: s.tilt, moved: false }; e.currentTarget.setPointerCapture(e.pointerId) }
  const move = (e: React.PointerEvent) => {
    const s = now.current, x = e.clientX, y = e.clientY
    if (s.drag) {
      if (Math.hypot(x - s.drag.x, y - s.drag.y) > 6) { s.drag.moved = true; s.spin = 0 }
      if (s.drag.moved && s.t > 0.8) { s.rot = s.drag.r + (x - s.drag.x) * 0.008; s.tilt = Math.min(1.5, Math.max(-0.6, s.drag.k + (y - s.drag.y) * 0.006)); s.dirty = true }
    } else if (e.pointerType === 'mouse' && !held && !s.play && !s.glide) { cancelAnimationFrame(hover.current); hover.current = requestAnimationFrame(() => setFocus(under(x, y))) }
  }
  const up = (e: React.PointerEvent) => { const s = now.current; if (s.drag && !s.drag.moved) choose(under(e.clientX, e.clientY)); s.drag = null }
  const leave = () => { cancelAnimationFrame(hover.current); if (!held) setFocus(-1) }

  // ---- The picture in the corner, with only the chosen colour lit.
  const inset = !!px && focus >= 0 && near > 0
  useEffect(() => {
    const c = mini.current, x = c?.getContext('2d')
    if (!inset || !px || !c || !x) return
    c.width = px.w; c.height = px.h
    const im = x.createImageData(px.w, px.h), base = dark ? 46 : 232
    px.at.forEach((g, i) => { const on = px.group[i] === focus; for (let k = 0; k < 3; k++) { const v = px.rgb[i * 3 + k] ?? 0; im.data[g * 4 + k] = on ? v : base + 0.07 * (v - 128) } im.data[g * 4 + 3] = 255 })
    x.putImageData(im, 0, 0)
  }, [inset, focus, px, dark])

  const c = px && focus >= 0 ? px.colours[focus] : null
  const say = noCard ? { head: '', rest: 'Take it apart needs WebGL 2, which this browser has turned off.' } : trouble ? { head: '', rest: trouble } : reading ? { head: '', rest: 'Reading the picture…' } : px && labelled ? (c && held ? { head: `${c.name} takes ${percent(c.share)}.`, rest: near ? 'Its pixels are lit in the picture.' : 'The other colours step back.' } : lineOf(labelled, px, pairs ?? undefined)) : { head: '', rest: '' }
  const take = () => { if (px && pic) props.onTake(px.colours.map((q) => q.lab), px.colours.map((q) => q.share), pic.mine ? 'your picture' : 'the Great Wave') }
  const count = px?.colours.length ?? 0

  return (
    <div ref={root} className="apart" role="dialog" aria-modal="true" aria-label="Take it apart" tabIndex={-1}>
      <div ref={host} className="apart-stage" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => { now.current.drag = null }} onPointerLeave={leave} />
      <svg ref={wires} className="apart-wires" aria-hidden="true">
        {pairs?.far ? <line /> : null}
        {px?.colours.map((q, i) => <circle key={i} r={4.5 + 13 * Math.sqrt(q.share)} fill={q.hex} opacity={focus >= 0 && focus !== i ? 0.25 : 1} />)}
      </svg>
      <div ref={tags} className="apart-tags" aria-hidden="true">
        {px?.colours.map((q, i) => <div key={i} style={{ opacity: focus >= 0 && focus !== i ? 0.3 : 1 }}><i style={{ background: q.hex }} /><b>{q.name}</b> <span className="num">{percent(q.share)}</span></div>)}
      </div>

      <div ref={bar} className="apart-bar">
        <div className="glass pill apart-name">
          <span title={undefined}>{pic?.name ?? 'Take it apart'}</span>
          <button type="button" onClick={() => { pause(); pick.current?.click() }} data-tip="Your own drawing or photo. It stays on this device.">{pic?.mine ? 'Open another' : 'Use mine'}</button>
        </div>
        <button type="button" className="glass pill apart-done" onClick={onClose} data-tip="Back to the scene" data-key={props.touch ? undefined : 'Esc'}>Done</button>
      </div>
      {inset && c ? (
        <figure className="apart-inset glass">
          <canvas ref={mini} aria-hidden="true" />
          <figcaption><b>{c.name}</b> <span className="num">{percent(c.share)}</span></figcaption>
        </figure>
      ) : null}

      <div ref={panel} className="apart-panel glass">
        <p className="apart-say" aria-live="polite"><span><b>{say.head}</b> {say.rest}</span></p>
        <div className="apart-strip" role="toolbar" aria-label="The picture’s colours" onKeyDown={(e) => { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') arrowTo(e, () => undefined) }}>
          {px?.colours.map((q, i) => (
            <button key={i} type="button" style={{ flexGrow: q.share, background: q.hex }} aria-pressed={focus === i} tabIndex={i === Math.max(0, focus) ? 0 : -1} aria-label={`${q.name}, ${percent(q.share).replace(' %', ' percent')} of the picture`} data-tip={`${q.name}, ${percent(q.share)}`} onClick={() => choose(i)} />
          ))}
        </div>
        <div className="apart-run">
          <button type="button" className="apart-play" onClick={play} aria-disabled={!px} aria-label={playing ? 'Pause' : reducedMotion ? 'Next stop' : 'Play'} data-tip={reducedMotion ? 'Go to the next stop' : playing ? 'Pause' : 'Watch it from picture to colour space'} data-key={props.touch ? undefined : 'Space'}>
            <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true">{playing ? <path d="M6 4.5h2.8v11H6zM11.2 4.5H14v11h-2.8z" fill="currentColor" /> : <path d="M6.5 4.2v11.6L16 10z" fill="currentColor" />}</svg>
          </button>
          <div className="apart-track">
            <input ref={line} type="range" min={0} max={1} step={0.005} defaultValue={0} disabled={!px} aria-label="From the picture to colour space" aria-valuetext={STOPS[near]?.name}
              onChange={(e) => { pause(); const s = now.current, v = Number(e.target.value); s.glide = null; s.t = reducedMotion ? Math.round(v * LAST) / LAST : v; s.dirty = true }} />
            <div className="apart-stops" role="radiogroup" aria-label="Stops" onKeyDown={(e) => arrowTo(e, (i) => goTo(i))}>
              {STOPS.map((s, i) => <button key={s.id} type="button" role="radio" aria-checked={near === i} tabIndex={near === i ? 0 : -1} disabled={!px} data-tip={s.tip} data-key={props.touch ? undefined : String(i + 1)} onClick={() => goTo(i)}>{s.name}</button>)}
            </div>
          </div>
          <button type="button" className="apart-take" onClick={take} disabled={count < 2} data-tip={count === 1 ? 'This picture has only one colour, and a palette needs two' : 'Make them your palette, each with the room it takes'}>{count > 1 ? `Take these ${count} colours` : 'Take these colours'}</button>
        </div>
      </div>
      <input ref={pick} type="file" accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) props.onFile(f); e.target.value = '' }} />
    </div>
  )
}
