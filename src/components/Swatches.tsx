// The palette row. Each swatch is as wide as its share of the picture, so the row is the composition: drag the seam
// between two colours (or focus it and use the arrow keys) to move area from one to the other. When a view measures
// what it really drew (cells in the solid, a pattern), a thin strip underneath shows that.
import { Fragment, useRef, useState } from 'react'
import { contrastRatio, moveBorder, parseHex, roundShares, sharesLabel, textOn, type Gamut, type RatioId, type Swatch } from '../engine'
import type { PrintCheck } from '../lib/print'
import { cssOf, type Look } from '../views/raster'
import { valueText } from '../lib/value-text'

export interface Achieved { readonly shares: readonly number[]; readonly label: string }

export function SwatchBar(props: {
  colors: readonly Swatch[]
  locked: readonly boolean[]
  selected: number
  shares: readonly number[]
  look: Look
  gamut: Gamut
  print: PrintCheck | null
  achieved: Achieved | null
  onShares: (shares: readonly number[], ratio: RatioId | null, text: string, group?: string) => void
  onSelect: (i: number) => void
  onLock: (i: number) => void
  onRemove: (i: number) => void
}) {
  const row = useRef<HTMLDivElement>(null)
  const [dragging, setDragging] = useState(-1)
  const { colors, shares } = props
  const pct = roundShares(shares)
  const before = (i: number, v: readonly number[]) => v.slice(0, i).reduce((a, b) => a + b, 0)
  // A seam moves area between its two neighbours only. The pair's outer edges stay put while it moves, so the
  // pointer's place across the pair is the left colour's part of their joint share, whatever the minimum widths do.
  const dragSeam = (i: number, e: React.PointerEvent<HTMLElement>) => {
    const box = row.current
    const a = box?.querySelector<HTMLElement>(`[data-i="${i}"]`), b = box?.querySelector<HTMLElement>(`[data-i="${i + 1}"]`)
    if (!a || !b) return
    e.preventDefault()
    const target = e.currentTarget
    target.setPointerCapture(e.pointerId)
    setDragging(i)
    let now = [...shares]
    const x0 = a.getBoundingClientRect().left, w = Math.max(1, b.getBoundingClientRect().right - x0)
    const cum = before(i, now), pair = (now[i] ?? 0) + (now[i + 1] ?? 0)
    const move = (ev: PointerEvent) => {
      const t = Math.min(1, Math.max(0, (ev.clientX - x0) / w))
      now = moveBorder(now, i, cum + pair * t)
      props.onShares(now, null, `Shares ${sharesLabel(now)}`, `border-${i}`)
    }
    const up = () => { setDragging(-1); target.removeEventListener('pointermove', move); target.removeEventListener('pointerup', up); target.removeEventListener('pointercancel', up) }
    target.addEventListener('pointermove', move)
    target.addEventListener('pointerup', up)
    target.addEventListener('pointercancel', up)
  }
  const nudge = (i: number, step: number) => {
    const next = moveBorder(shares, i, before(i + 1, shares) + step)
    props.onShares(next, null, `Shares ${sharesLabel(next)}`, `border-${i}`)
  }
  return (
    <div className="swatchbar">
      <div className="sw-row" ref={row} role="group" aria-label="Palette. Each colour is as wide as its share of the picture.">
        {colors.map((s, i) => {
          const rgb = parseHex(s.hex) ?? [0, 0, 0]
          const ink = textOn(rgb).rgb[0] > 0.5 ? '#fff' : '#000'
          const p = props.print?.colors[i]
          return (
            <Fragment key={i}>
              {i > 0 ? (
                <span className={dragging === i - 1 ? 'seam dragging' : 'seam'} role="slider" tabIndex={0}
                  aria-label={`Share between ${colors[i - 1]?.name ?? `colour ${i}`} and ${s.name}`}
                  aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(before(i, shares) * 100)} aria-valuetext={`${pct[i - 1] ?? 0} and ${pct[i] ?? 0} percent`}
                  data-tip="Drag to give one neighbour more of the picture and the other less. Arrow keys move it 1 %."
                  onPointerDown={(e) => dragSeam(i - 1, e)}
                  onKeyDown={(e) => {
                    if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') { e.preventDefault(); e.stopPropagation(); nudge(i - 1, -0.01) }
                    else if (e.key === 'ArrowRight' || e.key === 'ArrowUp') { e.preventDefault(); e.stopPropagation(); nudge(i - 1, 0.01) }
                  }} />
              ) : null}
              <div data-i={i} className={i === props.selected ? 'swatch on' : 'swatch'} style={{ flexGrow: shares[i] ?? 0, background: cssOf(s, props.look, props.gamut), color: ink }}>
                <button type="button" className="pick" aria-pressed={i === props.selected} onClick={() => props.onSelect(i)} data-tip={`${s.name}${s.role ? `, ${s.role}` : ''}. ${pct[i] ?? 0} % of the picture. ${valueText(s.lch).replace(/^v/, 'V')}, chroma ${s.lch.c.toFixed(2)}${Number.isFinite(s.lch.h) ? `, hue ${Math.round(s.lch.h)}°` : ''}. Contrast on white ${contrastRatio(rgb, [1, 1, 1]).toFixed(1)} : 1.`}>
                  <span className="sshare num">{pct[i] ?? 0}%</span>
                  <span className="sname">{s.name}</span>
                  <span className="shex num">{s.hex.toUpperCase()}</span>
                  {p ? <span className="sink num">{p.cmyk.map((v) => Math.round(v * 100)).join(' ')}{p.fits ? '' : ' ⚠︎'}</span> : <span className="sink num">{s.role ?? valueText(s.lch)}</span>}
                </button>
                <button type="button" className={props.locked[i] ? 'lock on' : 'lock'} aria-pressed={!!props.locked[i]} aria-label={`${props.locked[i] ? 'Unlock' : 'Lock'} ${s.name}`} onClick={() => props.onLock(i)} data-tip={props.locked[i] ? 'Locked: Shuffle keeps this colour. Click to unlock.' : 'Lock this colour so Shuffle keeps it.'} data-key="L">
                  {props.locked[i] ? '●' : '○'}
                </button>
                {i === props.selected && colors.length > 2 ? (
                  <button type="button" className="remove" aria-label={`Remove ${s.name}`} onClick={() => props.onRemove(i)} data-tip="Remove this colour from the palette. Undo brings it back." data-key="Delete">×</button>
                ) : null}
              </div>
            </Fragment>
          )
        })}
      </div>
      {props.achieved && props.achieved.shares.length === colors.length ? (
        <div className="sw-real" data-tip="What the view really drew. Shapes fill space unevenly, so it can differ a little from the shares you set.">
          <div className="sw-real-track" aria-hidden="true">
            {colors.map((c, i) => <span key={i} style={{ flexGrow: props.achieved?.shares[i] ?? 0, background: cssOf(c, props.look, props.gamut) }} />)}
          </div>
          <span className="sw-real-label">{props.achieved.label}: <span className="num">{roundShares(props.achieved.shares).join(' · ')}</span></span>
        </div>
      ) : null}
    </div>
  )
}
