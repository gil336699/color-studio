// The palette in use: a gradient, a value study, an interface, a chart, a golden-angle pattern, a contrast grid and print.
// Seeing colours in place teaches more than any swatch row; each tile follows the squint and colour-blind looks.
import { useEffect, useRef } from 'react'
import { contrastRatio, GOLDEN_ANGLE, parseHex, textOn, valueOf, type Gamut, type HarmonyModel, type Oklch, type Swatch } from '../engine'
import { cssOf, rgbOf, type Look } from './raster'
import type { PrintCheck } from '../lib/print'
import type { GradientSettings } from '../lib/gradient-settings'
import { GradientTile } from './GradientTile'
import { FeelingTile, HarmonyTile } from './MeaningTiles'
import type { Wall } from '../lib/wall'

interface Props {
  colors: readonly Swatch[]; look: Look; gamut: Gamut; print: PrintCheck | null; onPick: (i: number) => void
  gradient: GradientSettings; fixedOrder?: string | undefined; onGradient: (g: GradientSettings) => void
  harmony: HarmonyModel; onHarmony: (m: HarmonyModel) => void; wall: Pick<Wall, 'cMax'>
  onBegin: (i: number) => void; onMove: (i: number, lch: Oklch, atWall: boolean) => void; onEnd: (i: number) => void
}

const byValue = (list: readonly Swatch[]) => list.map((s, i) => ({ s, i, v: valueOf(s.lch) })).sort((a, b) => b.v - a.v)
const rgb = (s: Swatch) => parseHex(s.hex) ?? [0, 0, 0]

function Tile(props: { title: string; note: string; children: React.ReactNode }) {
  return (
    <figure className="tile">
      <div className="tile-art">{props.children}</div>
      <figcaption><b>{props.title}</b> <span>{props.note}</span></figcaption>
    </figure>
  )
}

/** Sky, far hills, near hills, ground and a tree, painted light to dark: value carries the depth. */
function Painting({ colors, look, gamut }: Props) {
  const v = byValue(colors)
  const pick = (t: number) => v[Math.min(v.length - 1, Math.round(t * (v.length - 1)))]?.s
  const c = (t: number) => { const s = pick(t); return s ? cssOf(s, look, gamut) : '#888' }
  return (
    <svg viewBox="0 0 300 180" preserveAspectRatio="xMidYMid slice" role="img" aria-label="A landscape painted with the palette, lightest in the sky, darkest in front">
      <rect width="300" height="180" fill={c(0)} />
      <circle cx="226" cy="44" r="18" fill={c(0)} stroke={c(0.25)} strokeWidth="2" />
      <path d="M0 96 C40 70 80 78 120 88 C160 98 200 64 240 70 C270 74 290 86 300 90 V180 H0Z" fill={c(0.25)} />
      <path d="M0 120 C50 100 90 108 140 116 C190 124 230 104 300 112 V180 H0Z" fill={c(0.5)} />
      <path d="M0 146 C60 132 120 140 180 146 C230 151 270 140 300 142 V180 H0Z" fill={c(0.75)} />
      <path d="M58 180 V126 M58 132 C40 120 36 104 44 92 C48 82 62 78 70 88 C82 98 78 118 58 132Z" fill={c(1)} stroke={c(1)} strokeWidth="5" strokeLinecap="round" />
    </svg>
  )
}

/** A card: background, surface, text, a main button and an accent badge, by role when the palette has roles, else by value and chroma. */
function Interface({ colors, look, gamut }: Props) {
  const v = byValue(colors)
  const role = (r: string) => colors.find((s) => s.role === r)
  const bg = role('Background') ?? v[0]?.s, surface = role('Surface') ?? v[1]?.s ?? bg, text = role('Text') ?? v[v.length - 1]?.s
  const loud = [...colors].filter((s) => s !== bg && s !== text && s !== surface).sort((a, b) => b.lch.c - a.lch.c)
  const main = role('Main') ?? loud[0] ?? text, accent = role('Accent') ?? loud.find((s) => s !== main) ?? main
  if (!bg || !text || !main || !accent || !surface) return null
  const on = (s: Swatch) => (textOn(rgbOf(s, { vision: 'normal', squint: false })).rgb[0] > 0.5 ? '#fff' : '#000')
  const ratio = contrastRatio(rgb(text), rgb(bg))
  const k = (s: Swatch) => cssOf(s, look, gamut)
  return (
    <div className="ui-mock" style={{ background: k(bg), color: k(text) }}>
      <div className="ui-card" style={{ background: k(surface) }}>
        <span className="ui-badge" style={{ background: k(accent), color: on(accent) }}>New</span>
        <div className="ui-h">Field notes</div>
        <div className="ui-p">Body text in {text.name} on {bg.name}: {ratio.toFixed(1)} : 1{ratio >= 4.5 ? ', passes AA' : ', below the 4.5 : 1 body text needs'}.</div>
        <div className="ui-row">
          <span className="ui-btn" style={{ background: k(main), color: on(main) }}>Save</span>
          <span className="ui-btn ghost" style={{ borderColor: k(main), color: k(text) }}>Cancel</span>
        </div>
      </div>
    </div>
  )
}

function Chart({ colors, look, gamut }: Props) {
  const n = colors.length
  const bars = colors.map((s, i) => ({ s, h: 30 + ((i * 37 + 23) % 70) }))
  const w = 260 / Math.max(1, n)
  return (
    <svg viewBox="0 0 300 180" role="img" aria-label="A bar chart and a line chart in the palette">
      <rect width="300" height="180" fill="#fff" />
      <line x1="20" y1="150" x2="285" y2="150" stroke="#c7c7cc" />
      {bars.map(({ s, h }, i) => <rect key={i} x={24 + i * w} y={150 - h} width={w * 0.7} height={h} rx="2" fill={cssOf(s, look, gamut)} />)}
      {colors.slice(0, 4).map((s, k) => (
        <polyline key={k} fill="none" strokeWidth="2.2" stroke={cssOf(s, look, gamut)} points={Array.from({ length: 8 }, (_, j) => `${24 + j * 36},${40 + k * 12 + Math.sin(j * 0.9 + k * 1.7) * 14}`).join(' ')} />
      ))}
    </svg>
  )
}

/** Cells round seeds placed on the golden-angle spiral (Vogel), coloured in palette order. */
function Pattern({ colors, look }: Props) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const cv = ref.current
    if (!cv) return
    const W = 300, H = 180
    cv.width = W
    cv.height = H
    const ctx = cv.getContext('2d')
    if (!ctx) return
    const n = 89
    const seeds = Array.from({ length: n }, (_, i) => {
      const r = Math.sqrt((i + 0.5) / n) * 190, a = (i * GOLDEN_ANGLE * Math.PI) / 180
      return [W / 2 + r * Math.cos(a), H / 2 + r * Math.sin(a)] as const
    })
    const fills = colors.map((s) => rgbOf(s, look).map((v) => Math.round(v * 255)))
    const img = ctx.createImageData(W, H)
    const owner = new Int32Array(W * H)
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      let best = 0, d = Infinity
      for (let i = 0; i < n; i++) { const s = seeds[i]!; const e = (s[0] - x) ** 2 + (s[1] - y) ** 2; if (e < d) { d = e; best = i } }
      owner[y * W + x] = best
    }
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const o = owner[y * W + x]!
      const edge = (x > 0 && owner[y * W + x - 1] !== o) || (y > 0 && owner[(y - 1) * W + x] !== o)
      const f = edge ? [255, 255, 255] : fills[o % Math.max(1, fills.length)] ?? [128, 128, 128]
      const k = (y * W + x) * 4
      img.data[k] = f[0]!; img.data[k + 1] = f[1]!; img.data[k + 2] = f[2]!; img.data[k + 3] = 255
    }
    ctx.putImageData(img, 0, 0)
  }, [colors, look])
  return <canvas ref={ref} role="img" aria-label="A Voronoi pattern on golden-angle seeds, in the palette" />
}

function Grid({ colors, look, gamut, onPick }: Props) {
  const list = colors.slice(0, 7)
  return (
    <table className="cgrid" aria-label="Contrast of every text colour on every background">
      <tbody>
        {list.map((bg, j) => (
          <tr key={j}>
            {list.map((fg, i) => {
              const r = contrastRatio(rgb(fg), rgb(bg))
              // Rounded down, never up: 4.49 shows as 4.4, so the number and the pass/fail mark always agree.
              const shown = (Math.floor(r * 10) / 10).toFixed(1)
              return (
                <td key={i} style={{ background: cssOf(bg, look, gamut), color: cssOf(fg, look, gamut) }} data-tip={`${fg.name} on ${bg.name}: ${(Math.floor(r * 100) / 100).toFixed(2)} : 1. ${r >= 7 ? 'Passes AAA.' : r >= 4.5 ? 'Passes AA for body text.' : r >= 3 ? 'Large text and UI parts only.' : 'Too low for text.'}`}
                  tabIndex={0} role="button" aria-label={`${fg.name} on ${bg.name}: ${shown} to 1. Select ${fg.name}.`}
                  onClick={() => onPick(i)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); onPick(i) } }}>
                  {i === j ? '' : <><b>Aa</b><small>{r >= 4.5 ? shown : r >= 3 ? `${shown} L` : '✕'}</small></>}
                </td>
              )
            })}
          </tr>
        ))}
      </tbody>
    </table>
  )
}

function Print({ colors, look, gamut, print }: Props) {
  if (!print) {
    return <div className="print-empty">In <b>Make</b>, choose <b>For print</b> to see each colour as ink percentages and which ones a press cannot print.</div>
  }
  return (
    <div className="print-list">
      {colors.slice(0, 8).map((s, i) => {
        const p = print.colors[i]
        return (
          <div key={i} className="print-row">
            <span className="sw" style={{ background: cssOf(s, look, gamut) }} />
            {p ? <span className="sw" style={{ background: p.printedHex }} data-tip={`How ${print.profile} prints it`} /> : null}
            <span className="pname">{s.name}</span>
            <span className="num">{p ? p.cmyk.map((v) => Math.round(v * 100)).join(' ') : ''}</span>
            {p && !p.fits ? <span className="flag" data-tip={`Outside the press range: it prints ΔE2000 ${p.shift.toFixed(1)} away, duller (or lighter, if very dark).`}>out of range</span> : null}
          </div>
        )
      })}
    </div>
  )
}

export function Previews(props: Props) {
  return (
    <div className="previews" aria-label="The palette in use">
      {/* Pictures first, then the tiles that measure. */}
      <Tile title="Painting" note="Lightest in the sky, darkest in front; value carries depth."><Painting {...props} /></Tile>
      <Tile title="Interface" note="Background, surface, text, button, accent by value and chroma."><Interface {...props} /></Tile>
      <Tile title="Chart" note="Bars and lines in palette order."><Chart {...props} /></Tile>
      <Tile title="Pattern" note="89 seeds on the golden-angle spiral."><Pattern {...props} /></Tile>
      <GradientTile colors={props.colors} look={props.look} gamut={props.gamut} settings={props.gradient} fixedOrder={props.fixedOrder} onSettings={props.onGradient} />
      <HarmonyTile colors={props.colors} look={props.look} gamut={props.gamut} model={props.harmony} onModel={props.onHarmony} />
      <FeelingTile colors={props.colors} look={props.look} gamut={props.gamut} wall={props.wall} onBegin={props.onBegin} onMove={props.onMove} onEnd={props.onEnd} />
      <Tile title="Contrast grid" note={props.colors.length > 7 ? 'The first 7 colours as text on each other; L = large text only.' : 'Every colour as text on every other; L = large text only.'}><Grid {...props} /></Tile>
      <Tile title="Print" note={props.print ? `Inks for ${props.print.profile}.` : 'Make → For print shows inks.'}><Print {...props} /></Tile>
    </div>
  )
}
