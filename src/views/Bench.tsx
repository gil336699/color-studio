// The bench: each colour opens into its own value series (one hue, light to dark), so a painter can see the steps
// around a colour and swap one in. Facts under each colour say how loud it is and how it reads as text.
import { cMax, contrastRatio, generate, looksLikeIsRough, looksLikeOf, parseHex, valueOf, type Gamut, type Oklch, type Swatch } from '../engine'
import { cssOf, type Look } from './raster'

interface Props {
  colors: readonly Swatch[]
  selected: number
  locked: readonly boolean[]
  look: Look
  gamut: Gamut
  onSelect: (i: number) => void
  onSwap: (i: number, lch: Oklch, text: string) => void
}

const value = (s: Swatch) => Math.round(valueOf(s.lch))

export function Bench(props: Props) {
  return (
    <div className="bench" aria-label="Each colour and its value series">
      {props.colors.map((s, i) => {
        const hue = Number.isFinite(s.lch.h) ? s.lch.h : 0
        const series = generate({ rule: 'value-series', seed: 1, n: 9, hue, strength: Math.min(1, s.lch.c / Math.max(0.01, cMax(s.lch.l, hue, props.gamut)) || 0.5) }, props.gamut)
        const near = series.reduce((b, x, k) => (Math.abs(value(x) - value(s)) < Math.abs(value(series[b]!) - value(s)) ? k : b), 0)
        const rgb = parseHex(s.hex) ?? [0, 0, 0]
        const onWhite = contrastRatio(rgb, [1, 1, 1]), onBlack = contrastRatio(rgb, [0, 0, 0])
        const wall = cMax(s.lch.l, hue, props.gamut)
        const loud = wall > 0 ? Math.min(100, Math.round((s.lch.c / wall) * 100)) : 0
        return (
          <section key={i} className={i === props.selected ? 'bench-col on' : 'bench-col'} aria-label={s.name}>
            <button type="button" className="bench-chip" style={{ background: cssOf(s, props.look, props.gamut) }} onClick={() => props.onSelect(i)} aria-pressed={i === props.selected} aria-label={`Select ${s.name}`} data-tip={`Select ${s.name}`} />
            <div className="bench-name">{s.name}{props.locked[i] ? ' · locked' : ''}</div>
            <div className="bench-facts num">
              <span data-tip="Value: CIELAB L*, 0 to 100. The grey it becomes in grayscale, and about the value printed on a Munsell chip (× 10).">value {value(s)}{Math.abs(looksLikeOf(s.lch) - valueOf(s.lch)) >= 5 ? <span className="looks" data-tip={`${looksLikeIsRough(s.lch) ? 'Rough estimate: more vivid or darker than the colours the model was tested on. ' : ''}A black-and-white photo or a greyscale print shows the value. To the eye, next to a grey scale, it looks about this light (Fairchild & Pirrotta 1991).`}> · looks {looksLikeIsRough(s.lch) ? 'about ' : ''}{Math.round(looksLikeOf(s.lch))}</span> : null}</span>
              <span data-tip="How much of the most chroma this value and hue can hold in the gamut.">{loud} % of the wall</span>
              <span data-tip="WCAG contrast as text on white and on black.">{onWhite.toFixed(1)} on white · {onBlack.toFixed(1)} on black</span>
              <span>{s.hex.toUpperCase()}</span>
            </div>
            <div className="series" role="group" aria-label={`${s.name} value series`}>
              {series.map((x, k) => (
                <button
                  key={k}
                  type="button"
                  aria-label={`Value ${value(x)}`}
                  className={k === near ? 'step near' : 'step'}
                  style={{ background: cssOf(x, props.look, props.gamut) }}
                  disabled={props.locked[i]}
                  data-tip={props.locked[i] ? `${s.name} is locked; unlock it to swap.` : `Swap in value ${value(x)} of about this hue`}
                  onClick={() => props.onSwap(i, x.lch, `${s.name} swapped to value ${value(x)}`)}
                >
                  <span>{value(x)}</span>
                </button>
              ))}
            </div>
          </section>
        )
      })}
    </div>
  )
}
