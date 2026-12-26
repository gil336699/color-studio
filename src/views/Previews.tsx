// The palette in use: a gradient, a value study, an interface, a chart, a golden-angle pattern, a contrast grid and print.
// Seeing colours in place teaches more than any swatch row; each tile follows the squint and colour-blind looks.
import { contrastRatio, parseHex, type Gamut, type HarmonyModel, type Oklch, type Swatch } from '../engine'
import { Chart, Interface, Painting, Pattern } from './Arts'
import { cssOf, type Look } from './raster'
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

const rgb = (s: Swatch) => parseHex(s.hex) ?? [0, 0, 0]

function Tile(props: { title: string; note: string; children: React.ReactNode }) {
  return (
    <figure className="tile">
      <div className="tile-art">{props.children}</div>
      <figcaption><b>{props.title}</b> <span>{props.note}</span></figcaption>
    </figure>
  )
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
    return <div className="print-empty"><p>In <b>Make</b>, choose <b>For print</b> to see each colour as ink percentages and which ones a press cannot print.</p></div>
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
