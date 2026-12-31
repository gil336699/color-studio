// Mood flow's pad: a map of feeling, cool to warm across and light (top) to heavy (bottom) down, painted with the colour
// each feeling gives. Grey cells are feelings no screen can show at this activity. Drag the numbered stations to bend
// the path; the palette's colours sit along it where they really read (Ou et al. 2018's scales).
import { useMemo, useRef } from 'react'
import { colourEmotion, colourForFeeling, DEFAULT_PATH, valueOf, oklabToLabD65, oklchToOklab, toHex, fit, type Gamut, type Station, type Swatch } from '../engine'
import { Menu } from './controls'

/** One name per drag, so a drag is one undo step however long it takes. */
let drags = 0

const W = 300, H = 210, PAD = 16, MAXV = 3, GAP = 2
const X = (warm: number) => PAD + ((edge(warm) + MAXV) / (2 * MAXV)) * (W - 2 * PAD)
const Y = (heavy: number) => PAD + ((edge(heavy) + MAXV) / (2 * MAXV)) * (H - 2 * PAD)
const toWarm = (x: number) => ((x - PAD) / (W - 2 * PAD)) * 2 * MAXV - MAXV
const toHeavy = (y: number) => ((y - PAD) / (H - 2 * PAD)) * 2 * MAXV - MAXV
// The pad shows ±3, so stations stay on it (files may hold ±3.5; those are drawn at the edge).
const r1 = (v: number) => Math.round(Math.min(MAXV, Math.max(-MAXV, v)) * 10) / 10
const edge = (v: number) => Math.min(MAXV, Math.max(-MAXV, v))

const PRESETS: { id: string; label: string; path: Station[]; tip: string }[] = [
  { id: 'calm-bold', label: 'Pale to bold', path: DEFAULT_PATH.map((s) => [...s] as unknown as Station), tip: 'Cool, light and passive, opening into warm, heavy and active.' },
  { id: 'warm-cool', label: 'Warm to cool', path: [[1.8, 0.3, 0.6], [-1.6, -0.8, -0.4]], tip: 'From a warm, active colour to a cool, passive one.' },
  { id: 'dusk', label: 'Dusk', path: [[1, -1.6, 0.2], [-0.2, 0.2, 0.4], [-1.4, 1.6, -0.2]], tip: 'Light and warm, through the middle, to heavy and cool: a day ending.' },
]
const samePath = (a: readonly Station[], b: readonly Station[]) => a.length === b.length && a.every((s, i) => s.every((v, k) => Math.abs(v - (b[i]?.[k] ?? NaN)) < 1e-9))

export function MoodPad(props: { path: readonly Station[]; colors: readonly Swatch[]; gamut: Gamut; onPath: (path: Station[], text: string, group?: string) => void }) {
  const svg = useRef<SVGSVGElement>(null)
  const path = props.path.length ? props.path : DEFAULT_PATH
  const active = Math.round((path.reduce((s, p) => s + p[2], 0) / path.length) * 10) / 10
  // The field: the colour every feeling gives at the path's mean activity, or nothing where none can be shown.
  // Where each palette colour reads, and its a*b*, rounded so a drag does not repaint the field on every move. Each chip
  // takes the answer nearest the palette colour that reads closest to it, so the field shows the same family as the
  // palette (a feeling can have two answers on opposite sides of the wheel).
  const reads = props.colors.map((c) => { const lab = oklabToLabD65(oklchToOklab(c.lch)); const f = colourEmotion(lab); return { w: Math.round(f.warm * 2) / 2, h: Math.round(f.heavy * 2) / 2, a: Math.round(lab[1] / 10) * 10, b: Math.round(lab[2] / 10) * 10 } })
  const readsKey = JSON.stringify(reads)
  const nearFor = useMemo(() => {
    const rs = JSON.parse(readsKey) as typeof reads
    return (warm: number, heavy: number): [number, number] => {
      let best = rs[0], bd = Infinity
      for (const r of rs) { const d = (r.w - warm) ** 2 + (r.h - heavy) ** 2; if (d < bd) { bd = d; best = r } }
      return best ? [best.a, best.b] : [20, -10]
    }
  }, [readsKey])
  const field = useMemo(() => {
    const cells: { x: number; y: number; w: number; h: number; fill: string | null }[] = []
    const nx = 16, ny = 11, cw = (W - 2 * PAD) / nx, ch = (H - 2 * PAD) / ny
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const warm = toWarm(PAD + (i + 0.5) * cw), heavy = toHeavy(PAD + (j + 0.5) * ch)
      const c = colourForFeeling({ warm, heavy, active }, props.gamut, nearFor(warm, heavy))
      cells.push({ x: PAD + i * cw + GAP / 2, y: PAD + j * ch + GAP / 2, w: cw - GAP, h: ch - GAP, fill: c.reached ? toHex(fit(c.lch, 'srgb')) : null })
    }
    return cells
  }, [active, props.gamut, nearFor])
  // Each station painted with the colour its own feeling gives (its own activity, not the field's average); a dashed
  // ring when no screen colour reads that way.
  const stationFill = path.map((st) => { const c = colourForFeeling({ warm: st[0], heavy: st[1], active: st[2] }, props.gamut, nearFor(st[0], st[1])); return { fill: toHex(fit(c.lch, 'srgb')), ink: valueOf(c.lch) < 55 ? '#fff' : '#1d1d1f', reached: c.reached } })
  const dots = props.colors.map((c) => { const f = colourEmotion(oklabToLabD65(oklchToOklab(c.lch))); return { x: X(f.warm), y: Y(f.heavy), fill: c.hex } })
  const drag = (i: number, e: React.PointerEvent<SVGCircleElement>) => {
    const el = svg.current
    if (!el) return
    e.preventDefault()
    const target = e.currentTarget
    target.setPointerCapture(e.pointerId)
    const r0 = el.getBoundingClientRect()
    const st = path[i] as Station
    const group = `drag-${++drags}`
    // Where on the station it was grabbed, so it moves with the pointer instead of jumping its centre to it.
    const dx = ((e.clientX - r0.left) / r0.width) * W - X(st[0]), dy = ((e.clientY - r0.top) / r0.height) * H - Y(st[1])
    const move = (ev: PointerEvent) => {
      const r = el.getBoundingClientRect()
      const x = ((ev.clientX - r.left) / r.width) * W - dx, y = ((ev.clientY - r.top) / r.height) * H - dy
      const next = path.map((s, k) => (k === i ? [r1(toWarm(x)), r1(toHeavy(y)), s[2]] as Station : s))
      props.onPath(next, `Mood: moved station ${i + 1}`, group)
    }
    const up = () => { target.removeEventListener('pointermove', move); target.removeEventListener('pointerup', up); target.removeEventListener('pointercancel', up) }
    target.addEventListener('pointermove', move)
    target.addEventListener('pointerup', up)
    target.addEventListener('pointercancel', up)
  }
  const nudge = (i: number, dw: number, dh: number) => props.onPath(path.map((s, k) => (k === i ? [r1(s[0] + dw), r1(s[1] + dh), s[2]] as Station : s)), `Mood: moved station ${i + 1}`, `mood-key-${i}`)
  const preset = PRESETS.find((p) => samePath(p.path, path))?.id ?? 'custom'
  return (
    <div className="moodpad">
      <svg ref={svg} viewBox={`0 0 ${W} ${H}`} role="group" aria-label="Mood path: cool to warm across, light to heavy down">
        {field.map((c, k) => <rect key={k} x={c.x} y={c.y} width={c.w} height={c.h} rx={2.5} {...(c.fill ? { fill: c.fill } : { className: 'mood-none' })} />)}
        <polyline points={path.map((s) => `${X(s[0])},${Y(s[1])}`).join(' ')} className="mood-line" />
        {dots.map((d, k) => <circle key={`d${k}`} cx={d.x} cy={d.y} r={5} fill={d.fill} className="mood-dot" />)}
        {path.map((s, i) => (
          <g key={`s${i}`} data-tip="Drag, or use the arrow keys (Shift for bigger steps)">
            {/* A wider, invisible grab area, so a finger or mouse need not land on the small dot. */}
            <circle cx={X(s[0])} cy={Y(s[1])} r={18} className="mood-hit" onPointerDown={(e) => drag(i, e)} aria-hidden="true" />
            <circle cx={X(s[0])} cy={Y(s[1])} r={11} className={stationFill[i]?.reached === false ? 'mood-station far' : 'mood-station'} style={{ fill: stationFill[i]?.fill }} tabIndex={0} role="slider"
              aria-label={`Station ${i + 1}. Left and right: cool to warm. Up and down: light to heavy.`} aria-valuenow={s[0]} aria-valuemin={-MAXV} aria-valuemax={MAXV} aria-valuetext={`warm ${s[0]}, heavy ${s[1]}`}
              onPointerDown={(e) => drag(i, e)}
              onKeyDown={(e) => {
                const step = e.shiftKey ? 0.5 : 0.1
                if (e.key === 'ArrowLeft') { e.preventDefault(); e.stopPropagation(); nudge(i, -step, 0) }
                else if (e.key === 'ArrowRight') { e.preventDefault(); e.stopPropagation(); nudge(i, step, 0) }
                else if (e.key === 'ArrowUp') { e.preventDefault(); e.stopPropagation(); nudge(i, 0, -step) }
                else if (e.key === 'ArrowDown') { e.preventDefault(); e.stopPropagation(); nudge(i, 0, step) }
              }} />
            <text x={X(s[0])} y={Y(s[1]) + 4} className="mood-num" style={{ fill: stationFill[i]?.ink }} aria-hidden="true">{i + 1}</text>
          </g>
        ))}
        <text x={PAD + 4} y={PAD + 12} className="mood-axis">light</text>
        <text x={PAD + 4} y={H - PAD - 5} className="mood-axis">heavy</text>
        <text x={PAD + 4} y={H - 3} className="mood-axis">cool</text>
        <text x={W - PAD - 4} y={H - 3} className="mood-axis end">warm</text>
      </svg>
      <p className="note">Each chip is the colour that reads that way, at the path’s average activity. Grey: no colour reads that way here. Very light and very dark colours can never read very passive; other chips need more chroma than the screen has. Dots are your colours, where they really read.</p>
      <div className="mood-lanes">
        {path.map((s, i) => (
          <label key={i} className="mood-lane" data-tip="Passive (left) to active (right), as people label colours (Ou et al. 2018). Mostly set by chroma; a grey of middle value reads most passive.">
            <span>{i + 1}</span>
            <input type="range" min={-3} max={3} step={0.1} value={s[2]} style={{ ['--fill' as string]: `${((s[2] + 3) / 6) * 100}%` }} aria-label={`Station ${i + 1}: passive to active`}
              onChange={(e) => props.onPath(path.map((p, k) => (k === i ? [p[0], p[1], r1(Number(e.target.value))] as Station : p)), `Mood: station ${i + 1} ${Number(e.target.value) > 0 ? 'more active' : 'more passive'}`, `mood-lane-${i}`)} />
            <small>{s[2] > 0.5 ? 'active' : s[2] < -0.5 ? 'passive' : 'between'}</small>
          </label>
        ))}
      </div>
      <div className="mood-row">
        <Menu<string> label="Mood preset" tip="Start from a ready-made path; drag a station to make it yours" value={preset}
          options={[...PRESETS.map((p) => ({ value: p.id, label: p.label })), ...(preset === 'custom' ? [{ value: 'custom', label: 'Your own path' }] : [])]}
          onChange={(v) => { const p = PRESETS.find((x) => x.id === v); if (p) props.onPath(p.path.map((s) => [...s] as unknown as Station), `Mood: ${p.label}`) }} />
        <button type="button" disabled={path.length >= 4} onClick={() => { const a = path[path.length - 1] as Station; props.onPath([...path, [r1(a[0] * 0.5), r1(-a[1] * 0.5), a[2]]], 'Mood: added a station') }} data-tip={path.length >= 4 ? 'A path holds four stations' : 'Add a station at the end of the path'}>Add</button>
        <button type="button" disabled={path.length <= 2} onClick={() => props.onPath(path.slice(0, -1), 'Mood: removed a station')} data-tip={path.length <= 2 ? 'A path needs two stations' : 'Remove the last station'}>Remove</button>
      </div>
    </div>
  )
}
