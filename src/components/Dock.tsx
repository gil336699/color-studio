// The dock at the bottom of every screen: one quiet glass panel with the palette strip as its hero. Above the strip,
// six named variations (hover or press and hold to preview, click to keep; the name is the lesson); under it, the
// gradient and three checks, each a button that explains itself. The whisper floats above the panel and says what just
// happened. The strip is the one constant: it shows the same palette whatever is on stage.
import { Fragment, useRef, useState } from 'react'
import { splitWhisper } from '../lib/tips'
import { spanAt, TAP_SLOP } from '../lib/strip-hit'
import { moveBorder, roundShares, sharesLabel, valueOf, type Gamut, type Oklch, type Swatch } from '../engine'
import { cssOf, type Look } from '../views/raster'
import { css } from '../modes/shared/kit'
import type { Pal } from '../frame/types'
import type { NextStep } from '../lib/path'

export interface Offer { readonly id: string; readonly name: string; readonly lesson: string; readonly pal: Pal
  /** The check it mends, when it is a Fix. */
  readonly check?: string }
export interface Check {
  readonly id: string
  readonly label: string
  /** A shorter name for phones (the full one is still read out). */
  short?: string
  readonly ok: boolean
  /** The measured value and what it means. */
  readonly tip: string
  /** A variation that makes this check pass, if one does. */
  readonly fix?: Offer
}

const HOLD_MS = 450

export function Dock(props: {
  colors: readonly Swatch[]
  shares: readonly number[]
  locked: readonly boolean[]
  previewing: string | null
  open: number
  selected: number
  look: Look
  gamut: Gamut
  gradient: readonly Oklch[] | null
  gradientTip: string
  offers: readonly Offer[]
  showVariations: boolean
  checks: readonly Check[]
  /** Checks whose view is on (grey, colour-blind): their buttons show pressed. */
  showing: Readonly<Record<string, boolean>>
  whisper: string | null
  /** In Look inside: where the path leads from here, and why. */
  next?: NextStep | null
  onNext?: (to: NextStep['to']) => void
  /** The variations rest at 60 % (before the first hold). */
  quietVariations?: boolean
  /** No warning marks on the checks yet (nothing has been changed). */
  calmChecks?: boolean
  /** The palette came straight from a scene: nature made it, so a weak check is a neutral note, not a warning. */
  natural?: boolean
  /** Kept variations that stay on across drags of the scene, each with ✕. */
  chips?: readonly { id: string; name: string; tip?: string }[]
  onChipOff?: (id: string) => void
  /** How many colours the palette has (a hovered variation may show another number). */
  count: number
  /** The fewest and the most colours − and + can reach (the locked ones always stay). */
  fewest: number
  most: number
  onCount: (n: number) => void
  /** The palette on screen is on the shelf, and how many are there. */
  kept: boolean
  shelf: number
  onShelve: () => void
  onShelf: () => void
  /** The gradient row's label ("The sky's gradient"). */
  gradientLabel?: string
  /** The pointer is over the whisper, or Why? opened it: hold it on screen. */
  onWhisperHold?: (hold: boolean) => void
  /** "Why?" opened the rest of the whisper: it gets the time to read it. */
  onWhy?: () => void
  onPreview: (offer: Offer | null) => void
  onKeep: (offer: Offer) => void
  onShares: (shares: readonly number[], text: string, group: string) => void
  onOpen: (i: number) => void
  onExplain: (check: Check) => void
  onGradient: () => void
}) {
  const row = useRef<HTMLDivElement>(null)
  // After a click keeps a variation, the button under the pointer is a new one: it waits until the pointer leaves the row
  // before it previews, so the palette just kept is what the strip shows.
  const hush = useRef(false)
  // Touch has no hover: press and hold previews (and shows the tip); letting go of a hold does not keep.
  const press = useRef<{ timer: number; long: boolean } | null>(null)
  const [dragging, setDragging] = useState(-1)
  // Which whisper has its Why? open (by its text, so a new whisper starts closed).
  const [whyOpen, setWhyOpen] = useState<string | null>(null)
  const { colors, shares } = props
  const [first, rest] = props.whisper ? splitWhisper(props.whisper) : ['', '']
  const opened = !!props.whisper && whyOpen === props.whisper
  const pct = roundShares(shares)
  const before = (i: number, v: readonly number[]) => v.slice(0, i).reduce((a, b) => a + b, 0)
  const previewing = props.previewing !== null
  const n = props.count
  const atLeast = n <= props.fewest, atMost = n >= props.most

  // A seam moves area between its two neighbours only, as in 0.2's palette row.
  const dragSeam = (i: number, e: React.PointerEvent<HTMLElement>) => {
    const box = row.current
    const a = box?.querySelector<HTMLElement>(`[data-i="${i}"]`), b = box?.querySelector<HTMLElement>(`[data-i="${i + 1}"]`)
    if (!a || !b || previewing) return
    e.preventDefault()
    e.stopPropagation()
    const target = e.currentTarget
    target.setPointerCapture(e.pointerId)
    setDragging(i)
    let now = [...shares]
    const x0 = a.getBoundingClientRect().left, w = Math.max(1, b.getBoundingClientRect().right - x0)
    const cum = before(i, now), pair = (now[i] ?? 0) + (now[i + 1] ?? 0)
    const sx = e.clientX, sy = e.clientY
    let moved = false
    const move = (ev: PointerEvent) => {
      if (!moved && Math.hypot(ev.clientX - sx, ev.clientY - sy) < TAP_SLOP) return
      moved = true
      const t = Math.min(1, Math.max(0, (ev.clientX - x0) / w))
      now = moveBorder(now, i, cum + pair * t)
      props.onShares(now, `Shares ${sharesLabel(now)}`, `border-${i}`)
    }
    const up = (ev: PointerEvent) => {
      setDragging(-1); target.removeEventListener('pointermove', move); target.removeEventListener('pointerup', up); target.removeEventListener('pointercancel', up)
      // A tap that never moved was meant for the colour under the finger, not the seam.
      if (!moved && ev.type === 'pointerup') {
        const segs = [...(box?.querySelectorAll<HTMLElement>('.f-seg') ?? [])]
        const j = spanAt(segs.map((el) => el.getBoundingClientRect()), ev.clientX)
        if (j >= 0) props.onOpen(props.open === j ? -1 : j)
      }
    }
    target.addEventListener('pointermove', move)
    target.addEventListener('pointerup', up)
    target.addEventListener('pointercancel', up)
  }
  const nudge = (i: number, step: number) => {
    const next = moveBorder(shares, i, before(i + 1, shares) + step)
    props.onShares(next, `Shares ${sharesLabel(next)}`, `border-${i}`)
  }
  const grad = props.gradient && props.gradient.length > 1 ? props.gradient : null
  const endPress = () => {
    const p = press.current
    if (!p) return
    clearTimeout(p.timer)
    if (p.long) props.onPreview(null)
  }

  return (
    <div className="f-dock">
      <div className={props.whisper ? 'f-whisper show' : 'f-whisper'} role="status" aria-live="polite"
        onPointerEnter={() => props.onWhisperHold?.(true)} onPointerLeave={() => props.onWhisperHold?.(false)}>
        {props.whisper ? (opened || !rest ? props.whisper : <>{first}{' '}<button type="button" className="f-why" onClick={() => { setWhyOpen(props.whisper); props.onWhy?.() }}>Why?</button></>) : ''}
      </div>

      <div className="f-panel glass">
        {props.showVariations ? (
          <div className={props.quietVariations ? 'f-vars quiet' : 'f-vars'} role="group" aria-label="Variations: hover or press and hold to preview, click to keep" onPointerLeave={() => { hush.current = false }}>
            {props.offers.map((o, idx) => {
              const tot = o.pal.shares.reduce((a, b) => a + b, 0) || 1
              // Keyed by place, not by name: after a keep the focused button stays focused (its contents change).
              return (
                <button key={idx} type="button" className={props.previewing === o.id ? 'f-var on' : 'f-var'} data-tip={o.lesson}
                  onPointerEnter={(e) => { if (e.pointerType !== 'touch' && !hush.current) props.onPreview(o) }}
                  onPointerLeave={(e) => { if (e.pointerType !== 'touch') props.onPreview(null) }}
                  onPointerDown={(e) => {
                    if (e.pointerType !== 'touch') return
                    const p = { timer: 0, long: false }
                    p.timer = window.setTimeout(() => { p.long = true; props.onPreview(o) }, HOLD_MS)
                    press.current = p
                  }}
                  onPointerUp={endPress} onPointerCancel={endPress}
                  onContextMenu={(e) => e.preventDefault()}
                  onFocus={(e) => { if (e.currentTarget.matches(':focus-visible')) props.onPreview(o) }} onBlur={() => props.onPreview(null)}
                  onClick={() => {
                    const p = press.current
                    press.current = null
                    if (p?.long) return
                    hush.current = true
                    props.onKeep(o)
                  }}>
                  <span className="f-mini" aria-hidden="true">
                    {o.pal.colors.map((c, i) => <i key={i} style={{ background: css(c, props.gamut), flexGrow: Math.max(0.06, (o.pal.shares[i] ?? 0) / tot) }} />)}
                  </span>
                  <span className="f-var-name">{o.name}</span>
                </button>
              )
            })}
          </div>
        ) : null}

        {props.chips && props.chips.length ? (
          <div className="f-chips" role="group" aria-label="Kept variations: they stay on when you drag the scene">
            {props.chips.map((c) => (
              <span key={c.id} className="f-chip">{c.name}<button type="button" aria-label={`Turn off ${c.name}`} data-tip={c.tip ?? `Turn off ${c.name}: the next drag gives the scene's own colours`} onClick={() => props.onChipOff?.(c.id)}>×</button></span>
            ))}
          </div>
        ) : null}

        <div className={previewing ? 'f-strip f-previewing' : 'f-strip'} ref={row} role="group" style={{ '--n': colors.length } as React.CSSProperties}
          aria-label={previewing ? `Previewing ${props.offers.find((o) => o.id === props.previewing)?.name ?? 'a variation'}. Click it to keep.` : 'Your palette. Each colour is as wide as its share of the picture.'}>
          {colors.map((s, i) => (
            <Fragment key={i}>
              {i > 0 ? (
                <span className={dragging === i - 1 ? 'f-seam dragging' : 'f-seam'} role="slider" tabIndex={previewing ? -1 : 0}
                  aria-label={`Share between ${colors[i - 1]?.name ?? `colour ${i}`} and ${s.name}`}
                  aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(before(i, shares) * 100)} aria-valuetext={`${pct[i - 1] ?? 0} and ${pct[i] ?? 0} percent`}
                  data-tip="Drag to give one neighbour more of the picture. Arrow keys move it 1 %."
                  onPointerDown={(e) => dragSeam(i - 1, e)}
                  onKeyDown={(e) => {
                    if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') { e.preventDefault(); e.stopPropagation(); nudge(i - 1, -0.01) }
                    else if (e.key === 'ArrowRight' || e.key === 'ArrowUp') { e.preventDefault(); e.stopPropagation(); nudge(i - 1, 0.01) }
                  }} />
              ) : null}
              <button type="button" data-i={i} className={`f-seg${props.open === i ? ' open' : ''}${props.locked[i] ? ' locked' : ''}`}
                style={{ flexGrow: Math.max(0.035, shares[i] ?? 0), background: cssOf(s, props.look, props.gamut) }}
                aria-label={`${s.name}, ${s.hex.toUpperCase()}, ${pct[i] ?? 0} percent${props.locked[i] ? ', locked' : ''}. Open its card.`}
                aria-expanded={props.open === i} aria-current={props.selected === i ? 'true' : undefined}
                data-tip={`${s.name} · ${s.hex.toUpperCase()} · value ${Math.round(valueOf(s.lch))} · ${pct[i] ?? 0} %${props.locked[i] ? ' · locked' : ''}`}
                onClick={() => props.onOpen(props.open === i ? -1 : i)} />
            </Fragment>
          ))}
        </div>

        {grad ? (
          <div className="f-grad-row">
            {props.gradientLabel ? <span className="f-grad-label" aria-hidden="true">{props.gradientLabel}</span> : null}
            <button type="button" className="f-grad" aria-label={`${props.gradientLabel ?? 'The gradient'}. Open it in Make as a CSS gradient.`} data-tip={`${props.gradientTip} Click to take it out as a CSS gradient.`}
              style={{ background: `linear-gradient(90deg in oklab, ${grad.map((c) => css(c, props.gamut)).join(', ')})` }} onClick={props.onGradient} />
            {/* How many colours: right under the strip, whose colours it adds to and takes from. At an end the button stays
                focusable and says why it cannot go further. */}
            {/* Keep it for later, and the shelf where the kept ones stand side by side (there once something is kept). */}
            {props.shelf ? (
              <button type="button" className="f-shelf" aria-label={`Shelf, ${props.shelf} ${props.shelf === 1 ? 'palette' : 'palettes'}`} data-tip="Your shelf: every palette you kept, side by side" data-key="⇧F" onClick={props.onShelf}>
                <svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true"><path d="M3 16.5h14M5 13.5v-9M8.7 13.5v-9M12 13.2l2.6-8.4" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" /></svg>
                <span className="f-shelf-w">Shelf </span>{props.shelf}
              </button>
            ) : null}
            <button type="button" className={props.kept ? 'f-keep on' : 'f-keep'} aria-pressed={props.kept} aria-label="Keep this palette on the shelf" data-key="F"
              data-tip={props.kept ? 'On your shelf. Press to take it off.' : 'Keep this palette on your shelf, to compare it with others and come back to it'} onClick={props.onShelve}>
              <svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true"><path d="M5.5 3.5h9v13L10 13l-4.5 3.5z" fill={props.kept ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" /></svg>
            </button>
            <div className="f-count" role="group" aria-label="How many colours">
              <button type="button" aria-label="One colour fewer" aria-disabled={atLeast} onClick={() => props.onCount(n - 1)}
                data-tip={!atLeast ? 'One colour fewer: of the two closest, one goes' : props.fewest > 2 ? `${props.fewest} colours are locked, so ${props.fewest} is the fewest` : 'A palette needs at least 2 colours'}><span aria-hidden="true">−</span></button>
              <span className="f-count-n" aria-live="polite"><b>{n}</b><span className="f-count-w"> colours</span></span>
              <button type="button" aria-label="One colour more" aria-disabled={atMost} onClick={() => props.onCount(n + 1)}
                data-tip={atMost ? `A palette holds ${props.most} colours at most` : 'One colour more. The others stay as they are.'}><span aria-hidden="true">+</span></button>
            </div>
          </div>
        ) : null}

        <div className={props.calmChecks ? 'f-checks calm' : 'f-checks'} role="group" aria-label="Checks">
          {props.checks.map((c) => (
            <span key={c.id} className={c.ok ? 'f-check-row ok' : props.natural ? 'f-check-row close' : 'f-check-row weak'}>
              {/* A shape and a word, not colour alone: ✓ passes, ! needs a look (· on nature's own palette, which nobody got wrong). The button says why. */}
              <button type="button" data-check={c.id} className={props.showing[c.id] ? 'f-check on' : 'f-check'} aria-label={`${c.label}: ${c.ok ? 'passes' : props.natural ? 'close' : 'weak'}.${c.id in props.showing ? ' Show it.' : ' Tell me why.'}`}
                aria-pressed={c.id in props.showing ? !!props.showing[c.id] : undefined} data-tip={c.tip} onClick={() => props.onExplain(c)}>
                <i aria-hidden="true">{c.ok ? '✓' : props.natural ? '·' : '!'}</i>{c.short ? <><span className="f-long">{c.label}</span><span className="f-short" aria-hidden="true">{c.short}</span></> : c.label}
              </button>
              {!c.ok && c.fix ? (
                <button type="button" className="f-fix" data-tip={`${c.fix.name}: ${c.fix.lesson}`} aria-label={`Fix ${c.label} with ${c.fix.name}`}
                  onPointerEnter={(e) => { if (e.pointerType !== 'touch' && c.fix) props.onPreview(c.fix) }} onPointerLeave={(e) => { if (e.pointerType !== 'touch') props.onPreview(null) }}
                  onFocus={(e) => { if (c.fix && e.currentTarget.matches(':focus-visible')) props.onPreview(c.fix) }} onBlur={() => props.onPreview(null)}
                  onClick={() => c.fix && props.onKeep(c.fix)}>Fix</button>
              ) : null}
            </span>
          ))}
        </div>

        {props.next ? <div className="f-next"><span>{props.next.line}</span><button type="button" data-tip={props.next.line} onClick={() => props.next && props.onNext?.(props.next.to)}>{props.next.label}<span aria-hidden="true"> →</span></button></div> : null}
      </div>
    </div>
  )
}
