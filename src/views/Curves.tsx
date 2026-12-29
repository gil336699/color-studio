// Shape: the palette as four curves. Pick a property, then how its steps grow; the strip, the picture and every other view
// follow. The colours it starts from are kept, so "As it was" is always one click away.
import { curveOrder, curvePlaces, curveSteps, curveValues, CURVE_CHANNELS, CURVE_LAWS, NO_CURVES, normalShares, PHI, roundShares, smallestValueStep, valueOf, wheelAngle, wheelHue, type Curve, type CurveChannel, type CurveLaw, type Curves as Set, type Gamut, type Oklch, type Swatch, type WheelKind, type WheelScheme } from '../engine'
import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { arrowTo } from '../lib/keys'
import type { PaletteCurves } from '../state'
import { Painting, Pattern } from './Arts'
import { labelEvery, plotScale, textUnits } from './plot-text'
import { cssOf, type Look } from './raster'

const CHANNEL: Record<CurveChannel, { label: string; ask: string }> = {
  value: { label: 'Value', ask: 'How light or dark each colour is.' },
  hue: { label: 'Hue', ask: 'Which colour family each one belongs to.' },
  chroma: { label: 'Chroma', ask: 'How colourful each one is, against the most it could be.' },
  share: { label: 'Share', ask: 'How much of the picture each one gets.' },
}
const LAW: Record<CurveLaw, { label: string; say: string }> = {
  own: { label: 'As it was', say: 'The palette you started with. It is always kept.' },
  same: { label: 'Same', say: 'All at one place.' },
  even: { label: 'Even', say: 'Equal steps, like a ladder.' },
  light: { label: 'Water depth', say: 'Each step keeps the same share of the light, as each metre of clear water does for one colour of light.' },
  grow: { label: 'Growth', say: 'Small steps, then large, then small: the S-curve of a population growing until its space is full.' },
  exp: { label: 'Exponential', say: 'Each step is a fixed number of times the last.' },
  fib: { label: 'Fibonacci', say: 'Each step is the sum of the two before: 1, 1, 2, 3, 5. The steps settle at 1.618 times the last, the golden ratio.' },
  wave: { label: 'Wave', say: 'Up and down, like day and night.' },
  golden: { label: 'Golden angle', say: 'Each hue turns about 137.5° from the last, as seeds do in most sunflower heads. The hues spread out instead of clumping.' },
  scheme: { label: 'Wheel', say: 'Hues from a colour wheel’s scheme. Schemes are a tradition: in lab studies, similar hues with a clear light–dark step were rated most harmonious (Ou et al. 2018).' },
}
const SAME: Record<CurveChannel, string> = {
  value: 'Every colour at one value. In grey they are all one grey, so shapes melt together.', hue: 'One hue for every colour: a monochrome palette.', chroma: 'Every colour equally colourful, for its value and hue.', share: 'Every colour gets the same room.',
}
const SCHEMES: readonly [WheelScheme, string][] = [['opposite', 'Opposite'], ['neighbours', 'Neighbours'], ['triad', 'Triad'], ['split', 'Split'], ['tetrad', 'Tetrad'], ['square', 'Square']]
const WHEELS: readonly [WheelKind, string][] = [['painter', 'Painter’s'], ['screen', 'Screen'], ['oklch', 'OKLCH']]

/** The smallest step as a number: one decimal below 1, and where rounding would say a step passes that does not. */
const stepText = (step: number, reads: boolean) => (step < 1 ? step.toFixed(1) : reads || Math.round(step) < 8 ? String(Math.round(step)) : (Math.floor(step * 10) / 10).toFixed(1))

interface Props {
  colors: readonly Swatch[]; shares: readonly number[]; curves: PaletteCurves | null; locked: readonly boolean[]; look: Look; gamut: Gamut
  wall: (l: number, h: number) => number; reads: boolean; phone: boolean
  /** The property being shaped; the app keeps it, so coming back finds it. */
  channel: CurveChannel; onChannel: (k: CurveChannel) => void
  onCurves: (set: Set, text: string, group?: string) => void; onSelect: (i: number) => void
}
/** Where each part of a bar starts, for widths and the gap between them. */
const starts = (w: readonly number[], gap: number): number[] => w.map((_, i) => w.slice(0, i).reduce((a, b) => a + b + gap, 0))

/** A law starts from the palette's own range, widened when that is too narrow to see the curve. */
function startOf(k: CurveChannel, law: CurveLaw, base: readonly Oklch[], wall: Props['wall'], was: Curve): Pick<Curve, 'from' | 'to' | 'k'> {
  const kk = law === 'wave' ? 1 : law === 'exp' ? (was.law === 'fib' ? PHI : was.law === 'exp' ? was.k : 1.6) : 1.6
  if (was.law !== 'own' && was.law !== 'same' && law !== 'same') return { from: was.from, to: was.to, k: kk }
  if (k === 'value') {
    const v = base.map(valueOf), hi = Math.max(...v), lo = Math.min(...v)
    if (law === 'same') { const m = Math.round(v.reduce((a, b) => a + b, 0) / v.length); return { from: m, to: m, k: kk } }
    return hi - lo >= 45 ? { from: Math.round(hi), to: Math.round(lo), k: kk } : { from: 92, to: 18, k: kk }
  }
  if (k === 'chroma') {
    const f = curveOrder(base).map((i) => { const p = base[i]!, w = wall(p.l, Number.isFinite(p.h) ? p.h : 0); return w > 0 ? Math.min(1, p.c / w) : 0 })
    if (law === 'same') { const m = Math.round((f.reduce((a, b) => a + b, 0) / f.length) * 100) / 100; return { from: m, to: m, k: kk } }
    return { from: 0.9, to: 0.3, k: kk }
  }
  return { from: 0, to: k === 'hue' ? 90 : 1, k: kk }
}
function Icon({ k, law, base, shares }: { k: CurveChannel; law: CurveLaw; base: readonly Oklch[]; shares: readonly number[] }) {
  const n = 6
  if (k === 'share') {
    const g = law === 'own' ? [...shares].sort((a, b) => a - b) : law === 'even' ? [1, 2, 3, 4, 5, 6] : curveSteps(law, n, 1.8), sum = g.reduce((a, b) => a + b, 0)
    const w = g.map((v) => (v / sum) * (70 - g.length * 2)), x = starts(w, 2)
    return <svg viewBox="0 0 72 26" aria-hidden="true">{w.map((v, i) => <rect key={i} x={1 + (x[i] ?? 0)} y="7" width={Math.max(1, v)} height="13" rx="1.5" />)}</svg>
  }
  const own = () => { const v = curveOrder(base).map((i) => { const p = base[i]!; return k === 'value' ? 1 - valueOf(p) / 100 : k === 'hue' ? (Number.isFinite(p.h) ? p.h : 0) / 360 : 1 - p.c / 0.3 }); return v }
  const p = law === 'own' ? own() : law === 'light' ? curveValues({ ...NO_CURVES.value, law }, n).map((v) => (92 - v) / 74) : law === 'same' ? Array.from({ length: n }, () => 0.5)
    : law === 'golden' ? Array.from({ length: n }, (_, i) => (i * 0.382) % 1) : law === 'scheme' ? [0.1, 0.9, 0.1, 0.9, 0.1, 0.9] : curvePlaces(law, n, law === 'wave' ? 1 : 1.8)
  return <svg viewBox="0 0 72 26" aria-hidden="true">{p.map((y, i) => <circle key={i} cx={6 + (i * 60) / Math.max(1, p.length - 1)} cy={4 + Math.min(1, Math.max(0, y)) * 18} r="2.6" />)}</svg>
}

export function CurvesView(props: Props) {
  const { colors, look, gamut, onCurves } = props
  const k = props.channel, setK = props.onChannel
  const base = (props.curves?.base ?? colors).map((s) => s.lch)
  const set: Set = props.curves?.set ?? NO_CURVES
  const c = set[k]
  const baseShares = props.curves ? normalShares(props.curves.shares ?? base.map(() => 1)) : props.shares
  const shown: CurveLaw = c.law === 'fib' ? 'exp' : c.law
  const laws = CURVE_LAWS[k].filter((l) => l !== 'fib')
  const put = (patch: Partial<Set['hue']>, text: string, group?: string) => onCurves({ ...set, [k]: { ...c, ...patch } }, text, group)
  const pick = (law: CurveLaw) => { if (law !== c.law) put({ law, amt: 1, flip: false, ...startOf(k, law, base, props.wall, c) }, law === 'own' ? `${CHANNEL[k].label}: as it was` : `${CHANNEL[k].label}: ${LAW[law].label.toLowerCase()}`) }
  const slide = (label: string, v: number, min: number, max: number, step: number, text: string, on: (v: number) => void) => (
    <label className="cv-row"><span>{label}</span><input type="range" min={min} max={max} step={step} value={v} aria-valuetext={text} style={{ ['--fill' as string]: `${((v - min) / (max - min)) * 100}%` }} onChange={(e) => on(Number(e.target.value))} /><output className="num">{text}</output></label>
  )
  const what = `${CHANNEL[k].label}: ${LAW[c.law].label.toLowerCase()}`
  const ranged = c.law !== 'own' && k !== 'share' && c.law !== 'golden' && c.law !== 'scheme' && !(k === 'hue' && c.law === 'same')
  const word = (v: number) => (k === 'value' ? String(Math.round(v)) : k === 'hue' ? `${Math.round(v)}°` : `${Math.round(v * 100)} %`)
  const lim: [number, number, number] = k === 'value' ? [4, 98, 1] : k === 'hue' ? [-360, 360, 1] : [0, 1, 0.01]
  const step = smallestValueStep(colors.map((s) => s.lch))
  const active = CURVE_CHANNELS.filter((x) => set[x].law !== 'own')
  return (
    <div className="cv">
      <section className="cv-tools glass" aria-label="Curves">
        <div className="seg full" role="radiogroup" aria-label="Property" onKeyDown={(e) => arrowTo(e, (i) => { const x = CURVE_CHANNELS[i]; if (x) setK(x) })}>
          {CURVE_CHANNELS.map((x) => <button key={x} type="button" role="radio" aria-checked={k === x} tabIndex={k === x ? 0 : -1} data-tip={CHANNEL[x].ask} onClick={() => setK(x)}>{CHANNEL[x].label}{set[x].law !== 'own' ? <i className="cv-dot" aria-label=", has a curve" /> : null}</button>)}
        </div>
        <div className="cv-laws" role="radiogroup" aria-label={`How ${CHANNEL[k].label.toLowerCase()} changes`} onKeyDown={(e) => arrowTo(e, (i) => { const x = laws[i]; if (x) pick(x) })}>
          {laws.map((l) => <button key={l} type="button" role="radio" aria-checked={shown === l} tabIndex={shown === l ? 0 : -1} onClick={() => pick(l)}><Icon k={k} law={l} base={base} shares={baseShares} /><span>{LAW[l].label}</span></button>)}
        </div>
        <p className="cv-say">{c.law === 'same' ? SAME[k] : LAW[c.law].say}</p>
        {k === 'hue' && c.law === 'scheme' ? (
          <>
            <div className="cv-chips" role="group" aria-label="Scheme">{SCHEMES.map(([id, label]) => <button key={id} type="button" aria-pressed={set.hue.scheme === id} onClick={() => put({ scheme: id }, `Hue: ${label.toLowerCase()} on the wheel`)}>{label}</button>)}</div>
            <div className="seg full" role="radiogroup" aria-label="Which wheel" onKeyDown={(e) => arrowTo(e, (i) => { const x = WHEELS[i]; if (x) put({ wheel: x[0] }, `Hue: the ${x[1]} wheel`) })}>{WHEELS.map(([id, label]) => <button key={id} type="button" role="radio" aria-checked={set.hue.wheel === id} tabIndex={set.hue.wheel === id ? 0 : -1} onClick={() => put({ wheel: id }, `Hue: the ${label} wheel`)}>{label}</button>)}</div>
            <p className="cv-say">The opposite of a colour depends on the wheel. None of the three is the eye’s own.</p>
          </>
        ) : null}
        {c.law !== 'own' ? slide('Strength', c.amt, 0, 1, 0.01, `${Math.round(c.amt * 100)} %`, (v) => put({ amt: v }, `${what}, strength ${Math.round(v * 100)} %`, `cv-${k}-amt`)) : null}
        {ranged && c.law === 'same' ? slide('At', c.from, ...lim, word(c.from), (v) => put({ from: v, to: v }, `${what}, at ${word(v)}`, `cv-${k}-from`)) : null}
        {ranged && c.law !== 'same' ? (
          <>
            {slide(k === 'hue' ? 'Turn from' : 'Lightest', c.from, ...lim, word(c.from), (v) => put({ from: v }, `${what}, from ${word(v)}`, `cv-${k}-from`))}
            {slide(k === 'hue' ? 'Turn to' : 'Darkest', c.to, ...lim, word(c.to), (v) => put({ to: v }, `${what}, to ${word(v)}`, `cv-${k}-to`))}
          </>
        ) : null}
        {shown === 'exp' ? (
          <>
            {slide('Each step', c.law === 'fib' ? PHI : c.k, 1.05, 3, 0.01, c.law === 'fib' ? '1, 1, 2, 3, 5' : `× ${c.k.toFixed(2)}`, (v) => put({ law: 'exp', k: v }, `${CHANNEL[k].label}: each step ${v.toFixed(2)} times the last`, `cv-${k}-k`))}
            <div className="cv-chips" role="group" aria-label="Well-known steps">
              <button type="button" aria-pressed={c.law === 'fib'} onClick={() => put({ law: 'fib' }, `${CHANNEL[k].label}: Fibonacci`)}>Fibonacci</button>
              <button type="button" aria-pressed={c.law === 'exp' && Math.abs(c.k - PHI) < 0.006} onClick={() => put({ law: 'exp', k: PHI }, `${CHANNEL[k].label}: golden steps`)}>Golden × 1.618</button>
              <button type="button" aria-pressed={c.law === 'exp' && Math.abs(c.k - 2) < 0.006} onClick={() => put({ law: 'exp', k: 2 }, `${CHANNEL[k].label}: doubling`)}>Doubling × 2</button>
            </div>
          </>
        ) : null}
        {c.law === 'wave' ? slide('Speed', c.k, 0.2, 1.8, 0.05, `${c.k.toFixed(2)}`, (v) => put({ k: v }, `${what}, speed ${v.toFixed(2)}`, `cv-${k}-k`)) : null}
        <div className="cv-foot">
          {(shown === 'exp' || c.law === 'wave') && k !== 'share' ? <button type="button" aria-pressed={c.flip} onClick={() => put({ flip: !c.flip }, `${what}, turned round`)} data-tip="Put the small steps at the other end">Turn round</button> : null}
          {active.length ? <button type="button" onClick={() => onCurves(NO_CURVES, 'All curves off: the palette as it was')} data-tip="Take every curve off. Your starting colours come back exactly.">Back to the start</button> : null}
        </div>
      </section>
      <section className="cv-stage" aria-label="Your palette on this curve">
        <Plot k={k} c={c} colors={colors} base={base} shares={props.shares} baseShares={baseShares} look={look} gamut={gamut} hue={set.hue} onSelect={props.onSelect} />
        <p className={props.reads ? 'cv-read' : 'cv-read weak'}>Smallest value step: <b className="num">{stepText(step, props.reads)}</b>. {props.reads ? 'Every shape reads in grey.' : 'Two shapes may melt together in grey.'}{props.locked.some(Boolean) ? ' Locked colours stay where they are.' : ''}</p>
        {props.phone ? null : (
          <div className="cv-uses">
            <figure className="tile"><div className="tile-art"><Painting colors={colors} look={look} gamut={gamut} /></div><figcaption><b>Painting</b> <span>Value carries depth.</span></figcaption></figure>
            <figure className="tile"><div className="tile-art"><Pattern colors={colors} look={look} gamut={gamut} /></div><figcaption><b>Pattern</b> <span>Seeds on the golden angle.</span></figcaption></figure>
          </div>
        )}
      </section>
    </div>
  )
}

function Plot({ k, colors, base, shares, baseShares, look, gamut, hue, onSelect }: { k: CurveChannel; c: Curve; colors: readonly Swatch[]; base: readonly Oklch[]; shares: readonly number[]; baseShares: readonly number[]; look: Look; gamut: Gamut; hue: Set['hue']; onSelect: (i: number) => void }) {
  const o = curveOrder(base), n = o.length, W = 640, H = 300
  // The size it is drawn at, so its numbers can be read on a phone too.
  const svg = useRef<SVGSVGElement>(null)
  const [scale, setScale] = useState(1)
  useLayoutEffect(() => {
    const el = svg.current
    if (!el) return
    const watch = new ResizeObserver(([e]) => { if (e) setScale(plotScale(e.contentRect.width, e.contentRect.height, W, H)) })
    watch.observe(el)
    return () => watch.disconnect()
  }, [k])
  const fs = textUnits(scale), size = { ['--fs' as string]: `${fs}px` } as CSSProperties
  const fill = (i: number) => cssOf(colors[i]!, look, gamut)
  const name = `${CHANNEL[k].label} of each colour, from the lightest to the darkest`
  if (k === 'share') {
    const wide = (s: readonly number[]) => s.map((v) => v * (W - 4 * (n - 1)))
    const row = (s: readonly number[], y: number, h: number, soft: boolean) => { const w = wide(s), x = starts(w, 4); return w.map((v, i) => <rect key={i} x={x[i]} y={y} width={Math.max(2, v)} height={h} rx={Math.min(10, v / 2)} fill={fill(i)} opacity={soft ? 0.45 : 1} onClick={() => onSelect(i)} />) }
    const pct = roundShares(shares)
    const nowW = wide(shares), nowX = starts(nowW, 4)
    return (
      <svg ref={svg} style={size} className="cv-plot" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Share of each colour: ${colors.map((s, i) => `${s.name} ${pct[i]} percent`).join(', ')}`}>
        <text x="0" y="18">Now</text>{row(shares, 28, 130, false)}
        {nowW.map((w, i) => { const x = (nowX[i] ?? 0) + w / 2; return w > fs * 2.8 ? <text key={i} x={x} y={Math.max(178, 160 + fs)} textAnchor="middle" className="num">{pct[i]} %</text> : null })}
        <text x="0" y="214">As it was</text>{row(baseShares, 224, 60, true)}
      </svg>
    )
  }
  if (k === 'hue') {
    // The wheel itself, turned to the wheel in use, so the scheme's shape can be seen.
    const R = 138, cx = W / 2, cy = H / 2, wheel = hue.law === 'scheme' ? hue.wheel : 'oklch'
    const at = (p: Oklch, r: number): [number, number] => { const a = ((wheelAngle(Number.isFinite(p.h) ? p.h : 0, wheel) - 90) * Math.PI) / 180; return [cx + Math.cos(a) * r, cy + Math.sin(a) * r] }
    const rad = (p: Oklch) => 34 + Math.min(1, p.c / 0.26) * 72
    const seg = 72
    return (
      <svg ref={svg} style={size} className="cv-plot" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={name}>
        {Array.from({ length: seg }, (_, i) => { const a0 = ((i * 360) / seg - 90) * (Math.PI / 180), a1 = (((i + 1.06) * 360) / seg - 90) * (Math.PI / 180), h = wheelHue(((i + 0.5) * 360) / seg, wheel); const q = (r: number, a: number) => `${(cx + Math.cos(a) * r).toFixed(2)},${(cy + Math.sin(a) * r).toFixed(2)}`; return <path key={i} d={`M${q(R, a0)}A${R},${R} 0 0 1 ${q(R, a1)}L${q(R - 16, a1)}A${R - 16},${R - 16} 0 0 0 ${q(R - 16, a0)}Z`} fill={`oklch(0.72 0.12 ${h.toFixed(1)})`} /> })}
        <polyline points={o.map((i) => at(colors[i]!.lch, rad(colors[i]!.lch)).map((v) => v.toFixed(1)).join(',')).join(' ')} className="cv-line" />
        {o.map((i) => { const [x, y] = at(colors[i]!.lch, rad(colors[i]!.lch)); return <circle key={i} cx={x} cy={y} r="11" fill={fill(i)} className="cv-pt" onClick={() => onSelect(i)}><title>{colors[i]!.name}</title></circle> })}
        <text x="4" y={H - 6}>{wheel === 'oklch' ? 'OKLCH wheel' : wheel === 'painter' ? 'Painter’s wheel' : 'Screen wheel'}</text>
      </svg>
    )
  }
  const max = k === 'value' ? 100 : Math.max(0.2, ...base.map((p) => p.c), ...colors.map((s) => s.lch.c))
  // Room for the numbers: left of the axis, and under the dots.
  const left = Math.max(24, fs * (k === 'value' ? 2 : 2.25)), low = H - Math.max(34, fs * 1.7), tall = low - 30
  const gap = (W - 64 - left) / Math.max(1, n - 1), every = labelEvery(gap, fs, k === 'value' ? 2 : 4)
  const y = (p: Oklch) => low - ((k === 'value' ? valueOf(p) : p.c) / max) * tall, x = (j: number) => left + 20 + (n < 2 ? 0 : j * gap)
  const line = (f: (i: number) => Oklch) => o.map((i, j) => `${x(j).toFixed(1)},${y(f(i)).toFixed(1)}`).join(' ')
  return (
    <svg ref={svg} style={size} className="cv-plot" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${name}: ${o.map((i) => (k === 'value' ? Math.round(valueOf(colors[i]!.lch)) : colors[i]!.lch.c.toFixed(2))).join(', ')}`}>
      {[0, 0.25, 0.5, 0.75, 1].map((t) => <g key={t}><line x1={left + 6} x2={W - 14} y1={low - t * tall} y2={low - t * tall} className="cv-grid" /><text x={left} y={low + fs / 3 - t * tall} textAnchor="end" className="num">{k === 'value' ? Math.round(t * 100) : (t * max).toFixed(2)}</text></g>)}
      <polyline points={line((i) => base[i]!)} className="cv-was" />
      <polyline points={line((i) => colors[i]!.lch)} className="cv-line" />
      {o.map((i, j) => <g key={i}><circle cx={x(j)} cy={y(colors[i]!.lch)} r="13" fill={fill(i)} className="cv-pt" onClick={() => onSelect(i)}><title>{colors[i]!.name}</title></circle>{j % every === 0 ? <text x={x(j)} y={H - 8} textAnchor="middle" className="num">{k === 'value' ? Math.round(valueOf(colors[i]!.lch)) : colors[i]!.lch.c.toFixed(2)}</text> : null}</g>)}
    </svg>
  )
}
