// The shelf: every palette you kept, side by side, all in the same picture and seen the same way, so the difference you
// see is the colours. The palette on screen stands first (or is marked, if it is already kept).
import { useRef } from 'react'
import type { Gamut, HarmonyModel, Swatch } from '../engine'
import { checkLine } from '../lib/checks'
import { arrowTo } from '../lib/keys'
import type { Kept } from '../lib/shelf'
import { Chart, Interface, Painting, Pattern } from '../views/Arts'
import { cssOf, type Look } from '../views/raster'
import { Dialog } from './Overlay'

export const SHELF_VIEWS = ['colours', 'painting', 'interface', 'chart', 'pattern'] as const
export type ShelfView = (typeof SHELF_VIEWS)[number]
const VIEW_NAMES: Record<ShelfView, string> = { colours: 'Colours', painting: 'Painting', interface: 'Interface', chart: 'Chart', pattern: 'Pattern' }

interface Shown { readonly colors: readonly Swatch[]; readonly shares: readonly number[]; readonly gamut: Gamut; readonly natural: boolean }

function Picture({ view, p, look }: { view: ShelfView; p: Shown; look: Look }) {
  const art = { colors: p.colors, look, gamut: p.gamut }
  if (view === 'painting') return <Painting {...art} />
  if (view === 'interface') return <Interface {...art} />
  if (view === 'chart') return <Chart {...art} />
  if (view === 'pattern') return <Pattern {...art} />
  return <Bands p={p} look={look} />
}
const Bands = ({ p, look }: { p: Shown; look: Look }) => (
  <div className="shelf-bands">{p.colors.map((c, i) => <i key={i} style={{ flexGrow: Math.max(0.03, p.shares[i] ?? 0), background: cssOf(c, look, p.gamut) }} />)}</div>
)
function Marks({ p, harmony, on }: { p: Shown; harmony: HarmonyModel; on: boolean }) {
  return (
    <p className="shelf-marks">
      {on ? <b className="shelf-tag">On screen</b> : null}
      <span>{p.colors.length} colours</span>
      {checkLine(p.colors, harmony).map((c) => (
        <span key={c.id} className={c.ok ? 'ok' : p.natural ? 'close' : 'weak'}><i aria-hidden="true">{c.ok ? '✓' : p.natural ? '·' : '!'}</i>{c.text}<span className="visually-hidden">{c.ok ? ', passes' : ', weak'}</span></span>
      ))}
    </p>
  )
}

export function Shelf(props: {
  list: readonly (Kept & { readonly shares: readonly number[] })[]
  /** The palette on screen, and the card it already has, if it is kept. */
  now: Shown & { readonly label: string }
  nowId: string | null
  look: Look
  harmony: HarmonyModel
  view: ShelfView
  /** The palette taken off last, while it can still be put back. */
  removed: { readonly id: string; readonly label: string } | null
  onView: (v: ShelfView) => void
  onGrey: () => void
  onColourBlind: () => void
  onKeep: () => void
  onUse: (id: string) => void
  onRemove: (id: string) => void
  onUndo: () => void
  onRename: (id: string, label: string) => void
  onSave: () => void
  onOpen: () => void
  onClose: () => void
}) {
  const { list, now, look, view, harmony } = props
  const undo = useRef<HTMLButtonElement>(null)
  const box = useRef<HTMLDivElement>(null)
  // The button just pressed goes away with its row, so the focus moves to what took its place.
  const focusNext = (selector: string) => requestAnimationFrame(() => box.current?.querySelector<HTMLElement>(selector)?.focus({ preventScroll: true }))
  const putBack = () => { if (!props.removed) return; const id = props.removed.id; props.onUndo(); focusNext(`[data-kept="${CSS.escape(id)}"] .shelf-acts button`) }
  return (
    <Dialog title="Shelf" className="shelf" onClose={props.onClose} focus={list.length ? '.shelf-views [aria-checked="true"]' : '.shelf-keep'}>
      {/* ⌘Z here puts back the palette just taken off; in a name field it stays the field's own. */}
      <div ref={box} onKeyDown={(e) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z' && props.removed && !(e.target instanceof HTMLInputElement)) { e.preventDefault(); e.stopPropagation(); putBack() } }}>
      <div className="shelf-bar">
        <div className="seg shelf-views" role="radiogroup" aria-label="Show every palette as" onKeyDown={(e) => arrowTo(e, (i) => { const v = SHELF_VIEWS[i]; if (v) props.onView(v) })}>
          {SHELF_VIEWS.map((v) => <button key={v} type="button" role="radio" aria-checked={view === v} tabIndex={view === v ? 0 : -1} onClick={() => props.onView(v)}>{VIEW_NAMES[v]}</button>)}
        </div>
        <div className="shelf-seeing" role="group" aria-label="See them all">
          <button type="button" aria-pressed={look.squint} onClick={props.onGrey} data-tip="Every palette as the greys of its values: the one that still reads has clearer steps from light to dark">In grey</button>
          <button type="button" aria-pressed={look.vision !== 'normal'} onClick={props.onColourBlind} data-tip="Every palette as a red–green colour-blind eye may see it">Red–green</button>
        </div>
      </div>
      <ul className={view === 'colours' ? 'shelf-grid colours' : 'shelf-grid'}>
        {props.nowId === null ? (
          <li className="shelf-card now">
            <div className="shelf-art"><div aria-hidden="true"><Picture view={view} p={now} look={look} /></div></div>
            {view !== 'colours' ? <Bands p={now} look={look} /> : null}
            <div className="shelf-name"><b>{now.label}</b></div>
            <Marks p={now} harmony={harmony} on />
            <div className="shelf-acts"><button type="button" className="primary shelf-keep" onClick={() => { props.onKeep(); focusNext('.shelf-views [aria-checked="true"]') }}>Keep it</button></div>
          </li>
        ) : null}
        {list.map((k) => {
          const p: Shown = { colors: k.palette.colors, shares: k.shares, gamut: k.gamut, natural: !!k.palette.fromScene }
          const on = k.id === props.nowId
          return (
            <li key={k.id} data-kept={k.id} className={on ? 'shelf-card on' : 'shelf-card'}>
              <div className="shelf-art">
                <div aria-hidden="true"><Picture view={view} p={p} look={look} /></div>
                {on ? null : <button type="button" className="shelf-hit" tabIndex={-1} aria-hidden="true" data-tip={`Use ${k.label}`} onClick={() => props.onUse(k.id)} />}
              </div>
              {view !== 'colours' ? <Bands p={p} look={look} /> : null}
              <div className="shelf-name">
                {/* Remounted when the name changes from outside, so the field always shows the name that is kept. */}
                <input key={k.label} type="text" defaultValue={k.label} maxLength={80} spellCheck={false} aria-label={`Name of ${k.label}`} data-tip="Type a name; exports use it too"
                  onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); else if (e.key === 'Escape') { e.stopPropagation(); e.nativeEvent.stopImmediatePropagation(); e.currentTarget.value = k.label; e.currentTarget.blur() } }}
                  onBlur={(e) => { const v = e.currentTarget.value.trim(); if (v && v !== k.label) props.onRename(k.id, v); else e.currentTarget.value = k.label }} />
              </div>
              <Marks p={p} harmony={harmony} on={on} />
              <div className="shelf-acts">
                {on ? null : <button type="button" onClick={() => props.onUse(k.id)} aria-label={`Use ${k.label}`} data-tip="Bring it back to work on. Undo returns to the palette you have now.">Use</button>}
                <button type="button" className="shelf-x" aria-label={`Take ${k.label} off the shelf`} data-tip="Take it off the shelf. Undo puts it back."
                  onClick={() => { props.onRemove(k.id); requestAnimationFrame(() => undo.current?.focus({ preventScroll: true })) }}>
                  <svg viewBox="0 0 20 20" width="13" height="13" aria-hidden="true"><path d="M5 5l10 10M15 5 5 15" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg>
                </button>
              </div>
            </li>
          )
        })}
        {list.length < 2 ? <li className="shelf-empty">{list.length ? 'Change the palette and keep another: they stand here side by side.' : 'Keep a palette, change it, and keep another. They stand here side by side, in the same picture.'}</li> : null}
      </ul>
      <div className="shelf-foot">
        {props.removed ? <span className="shelf-undo" role="status">{props.removed.label} is off the shelf. <button ref={undo} type="button" className="linkish" onClick={putBack}>Undo</button></span> : <span className="note">Kept in this browser only. A file keeps them safe, or takes them to another device.</span>}
        <span className="shelf-files">
          {list.length ? <button type="button" onClick={props.onSave} data-tip="Save every palette here in one file">Save the shelf</button> : null}
          <button type="button" onClick={props.onOpen} data-tip="Open a saved shelf: its palettes join the ones here">Open…</button>
        </span>
      </div>
      </div>
    </Dialog>
  )
}
