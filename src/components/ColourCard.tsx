// A colour's card, opened by tapping it in the strip: its name, hex, value and share, the same hue and chroma at nine
// values (tap one to use it), a hex field, Lock, and Look inside (where the colour sits among every colour).
import { useEffect, useRef, useState } from 'react'
import { contrastRatio, parseHex, rgbToOklch, roundShares, toHex, valueOf, fitted, type Gamut, type Oklch, type Swatch } from '../engine'
import { css } from '../modes/shared/kit'
import { withValue } from '../frame/variations'

const STEPS = [92, 82, 72, 62, 52, 42, 32, 22, 12]

export function ColourCard(props: {
  swatch: Swatch
  index: number
  shares: readonly number[]
  locked: boolean
  canRemove: boolean
  gamut: Gamut
  left: number
  /** The dock's height from the bottom of the window: the card sits just above it. */
  bottom: number
  onSet: (lch: Oklch, text: string) => void
  onLock: () => void
  onRemove: () => void
  onInside: () => void
  onCopy: (text: string, what: string) => void
  /** restore: hand focus back to the colour in the strip (Esc, ×); not after a click elsewhere. */
  onClose: (restore: boolean) => void
}) {
  const { swatch: s } = props
  const box = useRef<HTMLDivElement>(null)
  const [hex, setHex] = useState(s.hex.toUpperCase())
  const [bad, setBad] = useState(false)
  // Copy answers in the card itself (the whisper is hidden while a card is open).
  const [copied, setCopied] = useState(false)
  useEffect(() => { if (!copied) return; const t = window.setTimeout(() => setCopied(false), 1500); return () => clearTimeout(t) }, [copied])
  // The field follows the colour when it changes from outside (a variation, Undo); typing keeps what is typed.
  const [shown, setShown] = useState(s.hex)
  if (shown !== s.hex) { setShown(s.hex); setHex(s.hex.toUpperCase()); setBad(false) }
  const v = valueOf(s.lch)
  const h = Number.isFinite(s.lch.h) ? s.lch.h : 0
  const pct = roundShares(props.shares)[props.index] ?? 0
  // As text, a designer's first question: does it read on white, on black? Rounded down, so 4.49 never shows as 4.5.
  const rgb = fitted(s.lch, 'srgb').rgb
  const ratio = (bg: readonly [number, number, number]) => Math.floor(contrastRatio(rgb, bg) * 10) / 10
  const onWhite = ratio([1, 1, 1]), onBlack = ratio([0, 0, 0])
  const grade = (r: number) => (r >= 7 ? 'AAA' : r >= 4.5 ? 'AA' : r >= 3 ? 'large text' : 'too low')
  const near = STEPS.reduce((b, x, i) => (Math.abs(x - v) < Math.abs((STEPS[b] ?? 0) - v) ? i : b), 0)

  // A typed hex is kept when the card closes from a click elsewhere (that click comes before the field's blur).
  const pending = useRef<() => void>(() => {})
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); props.onClose(true) } }
    const down = (e: PointerEvent) => {
      const t = e.target instanceof Element ? e.target : null
      if (t && (box.current?.contains(t) || t.closest('.f-seg'))) return
      pending.current()
      props.onClose(false)
    }
    window.addEventListener('keydown', key, true)
    window.addEventListener('pointerdown', down, true)
    return () => { window.removeEventListener('keydown', key, true); window.removeEventListener('pointerdown', down, true) }
  }, [props])

  // Focus moves into the card when it opens, so Tab reaches its controls next.
  useEffect(() => { box.current?.focus({ preventScroll: true }) }, [])

  const commitHex = () => {
    const rgb = parseHex(hex.startsWith('#') ? hex : `#${hex}`)
    if (!rgb) { setBad(true); return }
    setBad(false)
    if (toHex(rgb).toLowerCase() === s.hex.toLowerCase()) return
    props.onSet(rgbToOklch(rgb), `${s.name} set to ${toHex(rgb).toUpperCase()}`)
  }

  useEffect(() => { pending.current = () => { if (box.current?.contains(document.activeElement) && (document.activeElement as HTMLElement | null)?.matches('.f-hex input')) commitHex() } })

  return (
    <div className="f-card glass" ref={box} role="dialog" aria-modal="false" aria-label={`${s.name}, its card`} tabIndex={-1} style={{ left: props.left, bottom: props.bottom + 8 }}>
      <div className="f-card-top">
        <span className="f-card-sw" style={{ background: css(s.lch, props.gamut) }} />
        <div className="f-card-id">
          <b>{s.name}</b>
          <span className="num">value&nbsp;{Math.round(v)} · chroma&nbsp;{s.lch.c.toFixed(2)}{Number.isFinite(s.lch.h) ? <> · hue&nbsp;{Math.round(h)}°</> : ''}</span>
          <span className="num">{pct} % of the picture</span>
          <span className="num" data-tip="WCAG 2.2 contrast as text: body text needs 4.5 : 1 (AA), large text 3 : 1, AAA 7 : 1">as text: <span className="nw">on white {onWhite.toFixed(1)}&nbsp;:&nbsp;1 ({grade(onWhite)})</span> <span className="nw">· on black {onBlack.toFixed(1)}&nbsp;:&nbsp;1 ({grade(onBlack)})</span></span>
        </div>
        <button type="button" className="icon f-card-close" aria-label="Close" onClick={() => props.onClose(true)} data-tip="Close" data-key="Esc">
          <svg viewBox="0 0 20 20" width="14" height="14" aria-hidden="true"><path d="M5 5l10 10M15 5 5 15" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg>
        </button>
      </div>

      <div className="f-ramp" role="group" aria-label="The same hue and chroma at nine values">
        {STEPS.map((x, i) => {
          const c = withValue(x, h, s.lch.c, props.gamut)
          const hx = toHex(fitted(c, 'srgb').rgb).toUpperCase()
          return (
            <button key={x} type="button" className={`f-step${i === near ? ' near' : ''}${x > 55 ? ' light' : ''}`} style={{ background: css(c, props.gamut) }}
              aria-label={`Value ${x}, ${hx}`} data-tip={`Value ${x} · ${hx}. Tap to use it: same hue, as much of the chroma as fits.`}
              onClick={() => props.onSet(c, `${s.name} moved to value ${x}`)}>
              <span className="num">{x}</span>
            </button>
          )
        })}
      </div>

      <div className="f-card-row">
        <label className={bad ? 'f-hex bad' : 'f-hex'}>
          <span className="visually-hidden">Hex</span>
          <input type="text" value={hex} maxLength={7} spellCheck={false} onFocus={(e) => e.currentTarget.select()}
            onChange={(e) => setHex(e.target.value)} onBlur={commitHex} onKeyDown={(e) => { if (e.key === 'Enter') { commitHex(); e.currentTarget.blur() } }}
            data-tip="Type a hex code; Enter sets the colour" aria-invalid={bad} />
        </label>
        <button type="button" onClick={() => { props.onCopy(s.hex.toUpperCase(), 'hex'); setCopied(true) }} data-tip="Copy the hex code" aria-live="polite">{copied ? 'Copied ✓' : 'Copy'}</button>
        <button type="button" className={props.locked ? 'on' : ''} aria-pressed={props.locked} onClick={props.onLock} data-tip={props.locked ? 'Locked: new scenes, Space and variations keep it. Tap to unlock.' : 'Lock it: new scenes, Space and variations keep this colour.'} data-key="L">{props.locked ? 'Locked' : 'Lock'}</button>
        <button type="button" onClick={props.onInside} data-tip="See where this colour sits among every colour, in 3D">Look inside</button>
        {props.canRemove ? <button type="button" className="f-remove" onClick={props.onRemove} data-tip="Take it out of the palette. Undo brings it back." data-key="Delete">Remove</button> : null}
      </div>
    </div>
  )
}
