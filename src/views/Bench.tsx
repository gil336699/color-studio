// The bench: each colour opens into its own value series (one hue, light to dark), so a painter can see the steps
// around a colour and swap one in. Facts under each colour say how loud it is and how it reads as text.
import { useState } from 'react'
import { at, cMax, contrastRatio, curveValues, NO_CURVES, type Curve, type CurveLaw, generate, looksLikeIsRough, looksLikeOf, makeSwatch, parseHex, valueOf, type Gamut, type Oklch, type Swatch } from '../engine'
import { arrowTo } from '../lib/keys'
import { cssOf, type Look } from './raster'

interface Props {
  colors: readonly Swatch[]
  selected: number
  locked: readonly boolean[]
  look: Look
  gamut: Gamut
  /** The value curve on the palette, if any: the ladders start by following it. */
  law: Curve | null
  onSelect: (i: number) => void
  onSwap: (i: number, lch: Oklch, text: string) => void
}

const value = (s: Swatch) => Math.round(valueOf(s.lch))

const LADDERS: readonly [CurveLaw, string, string][] = [['even', 'Even', 'Equal steps of value.'], ['light', 'Water depth', 'Each step keeps the same share of the light.'], ['grow', 'Growth', 'Small steps at both ends, large in the middle.'], ['exp', 'Exponential', 'Each step is 1.6 times the last: fine lights, bold darks.'], ['fib', 'Fibonacci', 'Each step is the sum of the two before.']]

export function Bench(props: Props) {
  const [picked, setPicked] = useState<CurveLaw | null>(null)
  const law = picked ?? (LADDERS.some(([l]) => l === props.law?.law) ? props.law!.law : 'even')
  const targets = law === 'even' ? null : curveValues({ ...NO_CURVES.value, law, from: 95, to: 18 }, 9)
  return (
    <>
    <div className="bench-ladder"><span>Steps</span><div className="seg" role="radiogroup" aria-label="How the steps grow" onKeyDown={(e) => arrowTo(e, (i) => { const x = LADDERS[i]; if (x) setPicked(x[0]) })}>
      {LADDERS.map(([l, label, tip]) => <button key={l} type="button" role="radio" aria-checked={law === l} tabIndex={law === l ? 0 : -1} data-tip={tip} onClick={() => setPicked(l)}>{label}</button>)}
    </div></div>
    <div className="bench" aria-label="Each colour and its value series">
      {props.colors.map((s, i) => {
        const hue = Number.isFinite(s.lch.h) ? s.lch.h : 0
        const even = generate({ rule: 'value-series', seed: 1, n: 9, hue, strength: Math.min(1, s.lch.c / Math.max(0.01, cMax(s.lch.l, hue, props.gamut)) || 0.5) }, props.gamut)
        // Another ladder keeps each step's hue and strength and moves it to its own value.
        const series = targets ? even.map((x, j) => makeSwatch(at(targets[j] ?? 50, x.lch.h, x.lch.c / Math.max(0.001, cMax(x.lch.l, x.lch.h, props.gamut)), props.gamut), props.gamut)) : even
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
    </>
  )
}
