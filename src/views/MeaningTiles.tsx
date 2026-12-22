// Two tiles that turn the papers' models into things to touch:
//   Harmony: every pair of colours as a bubble, as Ou & Luo drew their own results (filled = harmonious, hollow = not).
//            Point at a pair to see which part of the model helps or hurts it.
//   Feeling: each colour on the active–passive and heavy–light scales of Ou et al. (2018); the palette is the ring at
//            their mean. Drag a dot up or down to change its lightness (lightness alone sets heavy–light); at the
//            gamut wall its chroma is cut too.
import { useMemo, useRef, useState } from 'react'
import {
  colourEmotion, FEELING_POPULATION, feelingWords, HARMONY_MODELS, harmonyErrorNote, harmonyTestNote, harmonyWords, labD65Of, labD65ToOklab, oklabToOklch, ouLuo2006, ouUniversal2018,
  paletteFeeling, paletteHarmony, type Gamut, type HarmonyModel, type Oklch, type Swatch,
} from '../engine'
import { Seg } from '../components/controls'
import { clampToWall } from '../state'
import type { Wall } from '../lib/wall'
import { cssOf, type Look } from './raster'

const sign = (v: number, d = 2) => `${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(d)}`
const MID_GREY = '#777777' // L* about 50: the grey the pairs were judged on

const MODELS: { value: HarmonyModel; label: string; tip: string }[] = [
  { value: 'ou2018', label: '7 groups', tip: `Universal model (Ou et al. 2018). ${HARMONY_MODELS.ou2018.population}. 'Universal' is the paper's name; the authors found harmony less shared between people than colour feelings.` },
  { value: 'ou2006', label: '2006', tip: `Ou & Luo 2006. ${HARMONY_MODELS.ou2006.population}. It also scores each colour's own hue: for these observers, pairs with blue or light yellow were more harmonious.` },
]

interface HarmonyProps { colors: readonly Swatch[]; look: Look; gamut: Gamut; model: HarmonyModel; onModel: (m: HarmonyModel) => void }

/** The terms of one pair under a model, as labelled bars. */
function terms(a: Oklch, b: Oklch, model: HarmonyModel): { label: string; v: number; tip: string }[] {
  const la = labD65Of(a), lb = labD65Of(b)
  if (model === 'ou2018') {
    const t = ouUniversal2018(la, lb)
    return [
      { label: 'Hue difference', v: t.hue, tip: 'Similar hues score up; far-apart hues score down, more so when both are strong.' },
      { label: 'Chroma difference', v: t.chroma, tip: 'Similar colourfulness scores up.' },
      { label: 'Light–dark step', v: t.step, tip: 'A step under about 16 L* scores down; bigger steps score up, levelling off by about 50.' },
      { label: 'Both light', v: t.light, tip: 'Pairs of light colours were rated more harmonious.' },
    ]
  }
  const t = ouLuo2006(la, lb)
  return [
    { label: 'Chromatic effect', v: t.HC, tip: 'Similar hue and chroma score up.' },
    { label: 'Lightness effect', v: t.HL, tip: 'Light pairs score up and dark pairs down (when the two L* add up to less than about 114). A light–dark step adds a little, most of it by about 15 L*.' },
    { label: 'Hue effect', v: t.HH, tip: 'Some hues helped harmony for the 2006 observers: blue and light yellow up; red, orange, purple and khaki down.' },
  ]
}

export function HarmonyTile(props: HarmonyProps) {
  const { colors, model } = props
  const h = useMemo(() => paletteHarmony(colors.map((c) => c.lch), model), [colors, model])
  const [focus, setFocus] = useState<[number, number] | null>(null)
  const n = colors.length
  const pair = focus && focus[0] < n && focus[1] < n ? focus : h.worst.pair
  const [i, j] = pair
  const a = colors[i], b = colors[j]
  const css = (s: Swatch) => cssOf(s, props.look, props.gamut)
  // The map: an upper triangle of bubbles, with the colours as chips along the edges.
  const size = 220, pad = 18, cell = (size - pad) / Math.max(1, n - 1)
  const rMax = cell * 0.46
  const score = n >= 2 && a && b ? (h.matrix[i]?.[j] ?? 0) : 0
  const bars = a && b && n >= 2 ? terms(a.lch, b.lch, model) : []
  return (
    <figure className="tile wide meaning">
      <div className="meaning-body">
        {n < 2 ? <p className="note">Harmony needs two colours or more.</p> : (
          <svg viewBox={`0 0 ${size} ${size}`} className="pair-map" role="group" aria-label={`Predicted harmony of every pair. Mean ${sign(h.mean)}, ${harmonyWords(h.mean)}.`}>
            {colors.slice(0, n - 1).map((s, r) => <rect key={`r${r}`} x={pad + r * cell + cell / 2 - 5} y={2} width={10} height={10} rx={2} fill={css(s)} stroke="#0002" />)}
            {colors.slice(1).map((s, k) => <rect key={`c${k}`} x={2} y={pad + k * cell + cell / 2 - 5} width={10} height={10} rx={2} fill={css(s)} stroke="#0002" />)}
            {colors.map((_, r) => colors.map((__, c) => {
              if (c <= r) return null
              const v = h.matrix[r]?.[c] ?? 0
              const x = pad + r * cell + cell / 2, y = pad + (c - 1) * cell + cell / 2
              const rad = Math.max(1.2, Math.min(1, Math.abs(v) / 1.4) * rMax)
              const on = r === i && c === j
              const label = `${colors[r]?.name} and ${colors[c]?.name}: ${sign(v)}, ${harmonyWords(v)}`
              return (
                <g key={`${r}-${c}`} className={on ? 'pair on' : 'pair'} tabIndex={0} role="button" aria-label={label} aria-pressed={on} data-tip={label}
                  onMouseEnter={() => setFocus([r, c])} onFocus={() => setFocus([r, c])} onClick={() => setFocus([r, c])}>
                  <rect x={x - cell / 2} y={y - cell / 2} width={cell} height={cell} fill="transparent" />
                  <circle cx={x} cy={y} r={rad} fill={v >= 0 ? '#1d1d1f' : 'none'} stroke="#1d1d1f" strokeWidth={v >= 0 ? 0 : 1.2} />
                  {on ? <rect x={x - cell / 2 + 1} y={y - cell / 2 + 1} width={cell - 2} height={cell - 2} rx={3} fill="none" stroke="var(--tint)" strokeWidth={1.6} /> : null}
                </g>
              )
            }))}
          </svg>
        )}
        {a && b && n >= 2 ? (
          <div className="pair-detail">
            <div className="pair-swatches" style={{ background: MID_GREY }} aria-hidden="true">
              <span style={{ background: css(a) }} /><span style={{ background: css(b) }} />
            </div>
            <p className="pair-score"><b>{a.name} and {b.name}</b>: {sign(score)}, {harmonyWords(score)}{pair === h.worst.pair && !focus ? ' (the weakest pair)' : ''}</p>
            <ul className="term-bars">
              {bars.map((t) => (
                <li key={t.label} data-tip={t.tip}>
                  <span className="term-label">{t.label}</span>
                  <span className="term-track"><span className={t.v >= 0 ? 'term-fill up' : 'term-fill down'} style={{ width: `${Math.min(50, Math.abs(t.v) * 50)}%`, left: t.v >= 0 ? '50%' : `${50 - Math.min(50, Math.abs(t.v) * 50)}%` }} /></span>
                  <span className="term-v">{sign(t.v)}</span>
                </li>
              ))}
            </ul>
            <p className="note">Palette: mean of {h.pairs} pair{h.pairs === 1 ? '' : 's'}, {sign(h.mean)} ({harmonyWords(h.mean)}).{h.tested ? '' : ` ${harmonyTestNote(model, n)}`}</p>
          </div>
        ) : null}
      </div>
      <figcaption>
        <span><b>Harmony</b> <span>Predicted from studies of flat colour pairs on a grey screen. Similar hue and chroma, a clear light–dark step and light colours were rated most harmonious; strong, far-apart hues lower. Filled: harmonious, hollow: not. <span className="dotted" data-tip={harmonyErrorNote(model)}>Differences under 0.25 mean little.</span></span></span>
        <Seg label="Harmony model" value={model} options={MODELS} onChange={props.onModel} />
      </figcaption>
    </figure>
  )
}

interface FeelingProps {
  colors: readonly Swatch[]; look: Look; gamut: Gamut; wall: Pick<Wall, 'cMax'>
  onBegin: (i: number) => void; onMove: (i: number, lch: Oklch, atWall: boolean) => void; onEnd: (i: number) => void
}

// The plane: active–passive across (−3 to +5), light (top) to heavy (bottom) up the side (HL −3.5 to +4).
const W = 300, H = 190, M = { l: 30, r: 26, t: 12, b: 26 }
const AX = { min: -3, max: 5 }, HY = { min: -3.5, max: 4 }
const px = (ap: number) => M.l + ((Math.min(AX.max, Math.max(AX.min, ap)) - AX.min) / (AX.max - AX.min)) * (W - M.l - M.r)
const py = (hl: number) => M.t + ((Math.min(HY.max, Math.max(HY.min, hl)) - HY.min) / (HY.max - HY.min)) * (H - M.t - M.b)
const hlAt = (y: number) => HY.min + ((y - M.t) / (H - M.t - M.b)) * (HY.max - HY.min)

export function FeelingTile(props: FeelingProps) {
  const { colors } = props
  const f = useMemo(() => paletteFeeling(colors.map((c) => c.lch)), [colors])
  const [hover, setHover] = useState<number | null>(null)
  const drag = useRef<{ i: number; id: number } | null>(null)
  const svg = useRef<SVGSVGElement>(null)
  const words = feelingWords(f)
  const css = (s: Swatch) => cssOf(s, props.look, props.gamut)
  const shown = hover !== null && hover < colors.length ? hover : null
  const lab = shown !== null && colors[shown] ? labD65Of(colors[shown].lch) : null
  const e = lab ? colourEmotion(lab) : null

  // Dragging up or down aims at L* = (3.8 − HL) / 0.07, keeping a* and b*: only lightness moves heavy–light. At the gamut
  // wall clampToWall cuts chroma at the same OKLab L, so L* can land a little off (#ff0000 to L* 80 lands at 82.6).
  const moveTo = (i: number, clientY: number) => {
    const el = svg.current
    if (!el) return
    const box = el.getBoundingClientRect()
    setL(i, (3.8 - hlAt(((clientY - box.top) / box.height) * H)) / 0.07)
  }
  const setL = (i: number, target: number) => {
    const s = colors[i]
    if (!s) return
    const L = Math.min(99.5, Math.max(0.5, target))
    const [, a, b] = labD65Of(s.lch)
    const want = oklabToOklch(labD65ToOklab([L, a, b]))
    const c = clampToWall(Number.isFinite(want.h) ? want : { ...want, h: s.lch.h }, props.wall)
    props.onMove(i, c.lch, c.atWall)
  }

  return (
    <figure className="tile meaning-feel">
      <div className="tile-art">
        <svg ref={svg} viewBox={`0 0 ${W} ${H}`} role="group" aria-label={`How the palette reads: ${words.warm}, ${words.heavy}, ${words.active}.`}
          onPointerMove={(ev) => { const d = drag.current; if (d && d.id === ev.pointerId) moveTo(d.i, ev.clientY) }}
          onPointerUp={(ev) => { const d = drag.current; if (d && d.id === ev.pointerId) { drag.current = null; props.onEnd(d.i) } }}
          onPointerCancel={() => { const d = drag.current; drag.current = null; if (d) props.onEnd(d.i) }}>
          <rect x={M.l} y={M.t} width={W - M.l - M.r} height={H - M.t - M.b} fill="#f4f4f4" />
          <line x1={px(0)} x2={px(0)} y1={M.t} y2={H - M.b} stroke="#0002" />
          <line x1={M.l} x2={W - M.r} y1={py(0)} y2={py(0)} stroke="#0002" />
          <text x={M.l + 2} y={H - M.b + 12} fontSize="9.5" fill="#48484d">passive</text>
          <text x={W - M.r - 2} y={H - M.b + 12} fontSize="9.5" fill="#48484d" textAnchor="end">active</text>
          <text x={M.l - 4} y={M.t + 7} fontSize="9.5" fill="#48484d" textAnchor="end">light</text>
          <text x={M.l - 4} y={H - M.b} fontSize="9.5" fill="#48484d" textAnchor="end">heavy</text>
          {f.colors.map((c, k) => <line key={`l${k}`} x1={px(c.active)} y1={py(c.heavy)} x2={px(f.active)} y2={py(f.heavy)} stroke="#0003" strokeWidth="0.6" />)}
          <circle cx={px(f.active)} cy={py(f.heavy)} r="9" fill="none" stroke="#1d1d1f" strokeWidth="1.6"><title>The palette, taken as the mean of its colours (tested on pairs)</title></circle>
          {f.colors.map((c, k) => {
            const s = colors[k]
            if (!s) return null
            return (
              <g key={k} data-tip="Drag up or down to make this colour lighter or darker">
              {/* A wider, invisible grab area round the small dot. */}
              <circle cx={px(c.active)} cy={py(c.heavy)} r={14} fill="transparent" className="feel-hit" aria-hidden="true"
                onPointerEnter={() => setHover(k)}
                onPointerDown={(ev) => { ev.preventDefault(); (ev.currentTarget as Element).setPointerCapture(ev.pointerId); drag.current = { i: k, id: ev.pointerId }; setHover(k); props.onBegin(k) }} />
              <circle cx={px(c.active)} cy={py(c.heavy)} r={hover === k ? 7 : 5.5} fill={css(s)} stroke="#fff" strokeWidth="1.4" className="feel-dot"
                tabIndex={0} role="slider" aria-label={`${s.name}: ${sign(c.heavy, 1)} heavy, ${sign(c.active, 1)} active. Drag up or down to change its lightness.`}
                aria-valuenow={Math.round(labD65Of(s.lch)[0])} aria-valuemin={0} aria-valuemax={100} aria-valuetext={`L* ${Math.round(labD65Of(s.lch)[0])}`}
                onKeyDown={(ev) => {
                  if (ev.key !== 'ArrowUp' && ev.key !== 'ArrowDown') return
                  ev.preventDefault()
                  ev.stopPropagation()
                  props.onBegin(k)
                  setL(k, labD65Of(s.lch)[0] + (ev.key === 'ArrowUp' ? 2 : -2))
                  props.onEnd(k)
                }}
                onPointerEnter={() => setHover(k)} onFocus={() => setHover(k)}
                onPointerDown={(ev) => { ev.preventDefault(); (ev.currentTarget as Element).setPointerCapture(ev.pointerId); drag.current = { i: k, id: ev.pointerId }; setHover(k); props.onBegin(k) }} />
              </g>
            )
          })}
          {/* The warm–cool strip along the bottom: cool −3 to warm +5. */}
          <rect x={M.l} y={H - 9} width={W - M.l - M.r} height={3} rx={1.5} fill="url(#warmcool)" />
          <text x={M.l - 4} y={H - 5} fontSize="9.5" fill="#48484d" textAnchor="end">cool</text>
          <text x={W - M.r + 4} y={H - 5} fontSize="9.5" fill="#48484d">warm</text>
          <defs><linearGradient id="warmcool"><stop offset="0" stopColor="#5b8fd6" /><stop offset="0.375" stopColor="#ddd" /><stop offset="1" stopColor="#e2793a" /></linearGradient></defs>
          {f.colors.map((c, k) => { const s = colors[k]; return s ? <circle key={`w${k}`} cx={px(c.warm)} cy={H - 7.5} r="2.6" fill={css(s)} stroke="#fff" strokeWidth="0.8" /> : null })}
          <path d={`M${px(f.warm) - 3.5} ${H - 1} L${px(f.warm)} ${H - 5} L${px(f.warm) + 3.5} ${H - 1}Z`} fill="#1d1d1f" />
        </svg>
      </div>
      <figcaption>
        <b>Feeling</b>{' '}
        {e && lab && shown !== null ? (
          <span>{colors[shown]?.name}: heavy = 3.8 − 0.07 × L* {lab[0].toFixed(1)} = {sign(e.heavy)}; active {sign(e.active)}; warm {sign(e.warm)}. Only lightness moves it up or down.</span>
        ) : (
          <span><span className="dotted" data-tip={`Darker reads heavier; colourful and far from mid grey reads active; reds and oranges read warm, blues cool (the strip along the bottom). Ou et al. 2018. ${FEELING_POPULATION}.`}>Reads {words.warm}, {words.heavy} and {words.active}.</span> The ring is the palette, the mean of its colours. Drag a dot up or down.</span>
        )}
      </figcaption>
    </figure>
  )
}
