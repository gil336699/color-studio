// The gradient tile: the palette blended four ways, side by side, with what each blend does in numbers, and two small
// plots that show why. From above, OKLab runs straight between the colours, OKLCH arcs round the grey axis and the RGB
// blends bow; along the way, sRGB sags dark between hues and linear light bulges light. Pick a row to export that blend.
import { useEffect, useMemo, useRef } from 'react'
import { blueDrift, gradient, gradientCheck, MIX_ORDER, MIX_SPACES, oklchToOklab, valueOf, type Gamut, type MixSpace, type Oklch, type Swatch } from '../engine'
import { Seg } from '../components/controls'
import { arrowTo } from '../lib/keys'
import { cssOf, displayRgb, screenP3, type Look } from './raster'
import { gradientStops, type GradientOrder, type GradientSettings } from '../lib/gradient-settings'

const DASH: Record<MixSpace, string | undefined> = { srgb: '4 3', linear: '1 2.5', oklab: undefined, oklch: '7 2 1.5 2' }
const ORDERS: { value: GradientOrder; label: string; tip: string }[] = [
  { value: 'value', label: 'Light to dark', tip: 'The colours sorted by value, lightest first: usually the smoothest gradient.' },
  { value: 'palette', label: 'Dock order', tip: 'The colours in the order they sit in the dock.' },
]

function Strip(props: { stops: readonly Oklch[]; space: MixSpace; gamut: Gamut; look: Look }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const cv = ref.current
    if (!cv) return
    const W = 256
    cv.width = W
    cv.height = 1
    const space: Gamut = props.gamut === 'p3' && screenP3() && props.look.vision === 'normal' && !props.look.squint ? 'p3' : 'srgb'
    const ctx = cv.getContext('2d', space === 'p3' ? { colorSpace: 'display-p3' } : undefined) as CanvasRenderingContext2D | null
    if (!ctx) return
    const img = ctx.createImageData(W, 1, space === 'p3' ? { colorSpace: 'display-p3' } : undefined)
    gradient(props.stops, W, props.space, props.gamut).forEach((p, x) => {
      const rgb = displayRgb(oklchToOklab(p), space, props.look)
      img.data[x * 4] = Math.round(rgb[0] * 255)
      img.data[x * 4 + 1] = Math.round(rgb[1] * 255)
      img.data[x * 4 + 2] = Math.round(rgb[2] * 255)
      img.data[x * 4 + 3] = 255
    })
    ctx.putImageData(img, 0, 0)
  }, [props.stops, props.space, props.gamut, props.look])
  return <canvas ref={ref} className="grad-strip" aria-hidden="true" />
}

const Dash = ({ space }: { space: MixSpace }) => (
  <svg width="22" height="6" aria-hidden="true"><line x1="1" y1="3" x2="21" y2="3" stroke="currentColor" strokeWidth="1.6" strokeDasharray={DASH[space]} /></svg>
)

export function GradientTile(props: { colors: readonly Swatch[]; look: Look; gamut: Gamut; settings: GradientSettings; fixedOrder?: string | undefined; onSettings: (s: GradientSettings) => void }) {
  const { settings, gamut, look } = props
  const ordered = useMemo(() => gradientStops(props.colors, settings.order), [props.colors, settings.order])
  const stops = useMemo(() => ordered.map((s) => s.lch), [ordered])
  const drift = useMemo(() => blueDrift(stops), [stops])
  const checks = useMemo(() => Object.fromEntries(MIX_ORDER.map((s) => [s, gradientCheck(stops, s, gamut)])) as Record<MixSpace, ReturnType<typeof gradientCheck>>, [stops, gamut])
  const paths = useMemo(() => Object.fromEntries(MIX_ORDER.map((s) => [s, gradient(stops, Math.max(2, 32 * (stops.length - 1) + 1), s, gamut)])) as Record<MixSpace, Oklch[]>, [stops, gamut])
  const best = {
    bend: Math.min(...MIX_ORDER.map((s) => Math.abs(checks[s].bend))),
    dip: Math.min(...MIX_ORDER.map((s) => checks[s].dip)),
    uneven: Math.min(...MIX_ORDER.map((s) => checks[s].uneven)),
  }
  if (stops.length < 2) {
    return (
      <figure className="tile wide"><div className="print-empty">A gradient needs two colours or more.</div><figcaption><b>Gradient</b></figcaption></figure>
    )
  }

  // From above: a (right) and b (up) on one scale; the cross is the grey axis.
  const maxC = Math.max(0.08, ...MIX_ORDER.flatMap((s) => paths[s].map((p) => p.c))) * 1.12
  const top = (p: Oklch): [number, number] => {
    const lab = oklchToOklab(p)
    return [60 + (lab[1] / maxC) * 52, 60 - (lab[2] / maxC) * 52]
  }
  // Along the way: value up (0 to 100), position across.
  const vs = MIX_ORDER.flatMap((s) => paths[s].map(valueOf))
  const vLo = Math.max(0, Math.floor(Math.min(...vs) / 10) * 10), vHi = Math.min(100, Math.ceil(Math.max(...vs) / 10) * 10)
  const along = (i: number, n: number, v: number): [number, number] => [20 + (i / (n - 1)) * 144, 104 - ((v - vLo) / Math.max(1, vHi - vLo)) * 92]
  const line = (pts: [number, number][]) => pts.map((p) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ')
  const ink = '#1d1d1f'

  // Words and bold use the same cut-offs, so two rows that read the same are marked the same.
  const bendText = (b: number) => (Math.abs(b) < 0.5 ? 'even' : `${Math.max(1, Math.round(Math.abs(b)))} ${b < 0 ? 'darker' : 'lighter'}`)
  return (
    <figure className="tile wide">
      <div className="grad-body">
        <div className="grad-rows" role="radiogroup" aria-label="Blend space" onKeyDown={(e) => arrowTo(e, (i) => { const s = MIX_ORDER[i]; if (s) props.onSettings({ ...settings, space: s }) })}>
          <div className="grad-head" aria-hidden="true">
            <span>Blend</span><span>Gradient</span>
            <span data-tip="The biggest gap, anywhere along the gradient, between its value and a straight walk between its colours: how much darker or lighter it comes out.">Middle</span>
            <span data-tip="How far chroma falls below a straight walk between the colours (OKLCH chroma; 0.05 is visibly duller).">Grey dip</span>
            <span data-tip="How much the step sizes vary, measured in CIEDE2000, which no blend space is built on. 0 % is perfectly even.">Uneven</span>
          </div>
          {MIX_ORDER.map((s) => {
            const c = checks[s]
            const on = settings.space === s
            return (
              <button key={s} type="button" role="radio" aria-checked={on} tabIndex={on ? 0 : -1} className="grad-row" onClick={() => props.onSettings({ ...settings, space: s })} data-tip={`${MIX_SPACES[s].note}${on ? ' Exports use this blend.' : ' Pick it for the gradient exports.'}`}>
                <span className="grad-name"><Dash space={s} />{MIX_SPACES[s].label}</span>
                <Strip stops={stops} space={s} gamut={gamut} look={look} />
                <span className={Math.abs(c.bend) < 0.5 || Math.abs(c.bend) <= best.bend + 0.5 ? 'grad-num best' : 'grad-num'}>{bendText(c.bend)}</span>
                <span className={c.dip <= best.dip + 0.005 ? 'grad-num best' : 'grad-num'}>{c.dip < 0.0005 ? '0' : c.dip.toFixed(3)}</span>
                <span className={c.uneven <= best.uneven + 0.02 ? 'grad-num best' : 'grad-num'}>{Math.round(c.uneven * 100)} %</span>
              </button>
            )
          })}
        </div>
        <div className="grad-plots">
          <svg viewBox="0 0 120 120" role="img" aria-label="The four blends seen from above, hue round and chroma out; the cross is grey">
            <title>From above</title>
            <circle cx="60" cy="60" r="52" fill="none" stroke={ink} strokeOpacity=".12" />
            <path d="M56 60 H64 M60 56 V64" stroke={ink} strokeOpacity=".5" />
            <text x="66" y="57" fontSize="9.5" fill={ink} fillOpacity=".75">grey</text>
            {MIX_ORDER.map((s) => <polyline key={s} points={line(paths[s].map(top))} fill="none" stroke={ink} strokeOpacity={settings.space === s ? 1 : 0.45} strokeWidth={settings.space === s ? 1.6 : 0.9} strokeDasharray={DASH[s]} />)}
            {ordered.map((sw, i) => { const [x, y] = top(sw.lch); return <circle key={i} cx={x} cy={y} r="4" fill={cssOf(sw, look, gamut)} stroke="#fff" strokeWidth="1.2" /> })}
            <text x="2" y="118" fontSize="8.5" fill={ink} fillOpacity=".75">From above</text>
          </svg>
          <svg viewBox="0 0 170 120" role="img" aria-label="Value along each gradient, light at the top">
            <title>Value along the way</title>
            {[vLo, (vLo + vHi) / 2, vHi].map((v) => { const y = along(0, 2, v)[1]; return <g key={v}><line x1="20" x2="164" y1={y} y2={y} stroke={ink} strokeOpacity=".1" /><text x="17" y={y + 3} fontSize="9" textAnchor="end" fill={ink} fillOpacity=".75">{Math.round(v)}</text></g> })}
            {MIX_ORDER.map((s) => { const pts = paths[s]; return <polyline key={s} points={line(pts.map((p, i) => along(i, pts.length, valueOf(p))))} fill="none" stroke={ink} strokeOpacity={settings.space === s ? 1 : 0.45} strokeWidth={settings.space === s ? 1.6 : 0.9} strokeDasharray={DASH[s]} /> })}
            {ordered.map((sw, i) => { const [x, y] = along(i, ordered.length, valueOf(sw.lch)); return <circle key={i} cx={x} cy={y} r="3.4" fill={cssOf(sw, look, gamut)} stroke="#fff" strokeWidth="1.2" /> })}
            <text x="20" y="118" fontSize="8.5" fill={ink} fillOpacity=".75">Value along the way</text>
          </svg>
        </div>
      </div>
      <figcaption className="grad-cap">
        <span><b>Gradient</b> <span>{MIX_SPACES[settings.space].note} Exports use this blend.</span>{drift ? <span className="note warn grad-drift"> {drift}</span> : null}</span>
        {props.fixedOrder ? <span className="note">{props.fixedOrder}</span> : <Seg label="Gradient order" value={settings.order} options={ORDERS} onChange={(order) => props.onSettings({ ...settings, order })} />}
      </figcaption>
    </figure>
  )
}
