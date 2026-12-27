// Export: every format with a live preview, Copy and Download. Files are named so they sync safely (letters, numbers,
// dashes). In CMYK mode the Adobe swatches and the SVG card carry the inks of the chosen press condition.
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { MIX_SPACES, PROCREATE_MAX, toAco, toAse, toProcreate, toCss, toCssGradient, toDtcg, toGpl, toScss, toSvgCard, toSvgGradient, toTailwind3, toTailwind4, toText, toDoc, makeSwatch, type CmykOf, type ExportPalette, type Oklch, type Recipe, type Swatch } from '../engine'
import { gradientStops, type GradientSettings } from '../lib/gradient-settings'
import { Dialog } from './Overlay'
import { titleOf } from '../state'
import { download, fileStem, svgToPng } from '../lib/download'
import { arrowTo } from '../lib/keys'
import { docWithScene } from '../lib/scene-link'
import type { CurvesDoc } from '../lib/curves-doc'
import type { SceneRef } from '../state'

export type Format = 'postcard' | 'css' | 'scss' | 'tw4' | 'tw3' | 'dtcg' | 'json' | 'ase' | 'aco' | 'procreate' | 'gpl' | 'svg' | 'png' | 'txt' | 'grad-css' | 'grad-svg' | 'grad-png'

const FORMATS: { id: Format; label: string; ext: string; for: string }[] = [
  { id: 'postcard', label: 'Postcard', ext: 'postcard.png', for: 'The picture you made, with its colours underneath: to share, print or put on the fridge.' },
  { id: 'css', label: 'CSS variables', ext: 'css', for: 'Web: hex for every browser, OKLCH where supported.' },
  { id: 'tw4', label: 'Tailwind 4', ext: 'tailwind.css', for: 'An @theme block of --color-* variables.' },
  { id: 'tw3', label: 'Tailwind 3', ext: 'js', for: 'A config snippet.' },
  { id: 'scss', label: 'SCSS', ext: 'scss', for: 'Variables and a $palette map.' },
  { id: 'dtcg', label: 'Design tokens (Figma)', ext: 'tokens.json', for: 'W3C DTCG 2025.10 format, with OKLCH colours. For Figma, import it with a design-tokens plugin.' },
  { id: 'ase', label: 'Adobe swatches', ext: 'ase', for: 'Illustrator, Photoshop, InDesign, Affinity. CMYK in CMYK mode.' },
  { id: 'procreate', label: 'Procreate', ext: 'swatches', for: `Procreate on iPad: open the file and it joins your palettes (up to ${PROCREATE_MAX} colours, sRGB).` },
  { id: 'aco', label: 'Photoshop', ext: 'aco', for: 'Photoshop swatches with names.' },
  { id: 'gpl', label: 'GIMP / Krita', ext: 'gpl', for: 'GIMP, Inkscape, Krita; Blender with the Import Palettes add-on.' },
  { id: 'grad-css', label: 'CSS gradient', ext: 'gradient.css', for: 'A linear gradient, with an sRGB copy for older browsers.' },
  { id: 'grad-svg', label: 'SVG gradient', ext: 'gradient.svg', for: 'A gradient bar at real size; extra stops hold the blend in apps that only blend sRGB.' },
  { id: 'grad-png', label: 'Gradient picture', ext: 'gradient.png', for: 'The gradient as a PNG at 300 dpi: for Procreate, slides and any app that takes a picture.' },
  { id: 'svg', label: 'SVG card', ext: 'svg', for: 'A swatch card at real size, with values. Inks in CMYK mode.' },
  { id: 'png', label: 'PNG card', ext: 'png', for: 'The swatch card as an image at 300 dpi, at its real size.' },
  { id: 'json', label: 'Palette file', ext: 'json', for: 'Opens again in Color Studio with its recipe and locks.' },
  { id: 'txt', label: 'Text', ext: 'txt', for: 'Hex codes and names, one per line.' },
]

/** What a palette is for, as the first question Make asks: each narrows the list to its formats. */
const PURPOSES: { id: string; label: string; formats: readonly Format[] }[] = [
  { id: 'paint', label: 'Paint and print', formats: ['postcard', 'png', 'svg', 'ase', 'procreate', 'grad-png', 'txt'] },
  { id: 'design', label: 'Design apps', formats: ['dtcg', 'ase', 'procreate', 'aco', 'gpl', 'svg', 'grad-svg', 'grad-png'] },
  { id: 'code', label: 'Code', formats: ['css', 'tw4', 'tw3', 'scss', 'grad-css', 'dtcg', 'json', 'txt'] },
]
const FORMAT_KEY = 'color-studio/make-format'
const remembered = (): Format | null => {
  try { const v = localStorage.getItem(FORMAT_KEY); return FORMATS.some((x) => x.id === v) ? (v as Format) : null } catch { return null }
}

export function ExportDialog(props: {
  palette: ExportPalette; gradient: GradientSettings; recipe: Recipe; locked: readonly boolean[]; shares?: readonly number[]; cmyk?: CmykOf
  /** A natural gradient (the sky from zenith to horizon, a leaf through the seasons) used instead of the palette's blend. */
  natural?: { colors: readonly Oklch[]; note: string } | null
  title?: string
  /** Open on this format (the gradient bar opens the CSS gradient); otherwise the last one used. */
  initial?: Format | null
  /** Colours on the picture that the palette doesn't list (where a coat's colours shift to), named and ready to add. */
  extra?: readonly Swatch[]
  /** The animal (or another scene) a palette file takes along. */
  scene?: SceneRef | null
  /** The curves on the palette, for its file. */
  curves?: CurvesDoc | undefined
  /** Controls above the formats (screen or print, links, the picture). */
  top?: ReactNode
  /** The scene as a postcard (picture, colours underneath); without it there is no Postcard format. */
  postcard?: () => Promise<Blob | null>
  /** A name from the scene for an untitled palette ("Zebra"): the field's placeholder and the files' name. */
  suggested?: string
  onRename: (name: string) => void; onClose: () => void; onStatus: (t: string) => void
}) {
  // A first visit opens on the postcard of what you made: the thing a child (or anyone) wants first.
  const [fmt, setFmt] = useState<Format>(() => { const r = props.initial ?? remembered(); return r && (r !== 'postcard' || props.postcard) ? r : props.postcard ? 'postcard' : 'css' })
  // The first time, Make asks what the palette is for; later it opens on the last format used.
  const [purpose, setPurpose] = useState<string | null>(null)
  const [asked] = useState(() => !props.initial && remembered() === null)
  useEffect(() => { try { localStorage.setItem(FORMAT_KEY, fmt) } catch { /* storage blocked */ } }, [fmt])
  // A purpose lists its formats in its own order, most used first.
  const shownFormats = (purpose ? (PURPOSES.find((q) => q.id === purpose)?.formats ?? []).map((id) => FORMATS.find((x) => x.id === id)).filter((x): x is (typeof FORMATS)[number] => !!x) : FORMATS)
    .filter((x) => x.id !== 'postcard' || !!props.postcard)
  // The postcard is drawn once, from the scene as it was when Make opened.
  const [card, setCard] = useState<{ url: string; blob: Blob } | null | 'failed'>(null)
  const wantCard = fmt === 'postcard' && !!props.postcard && card === null
  const makeCard = props.postcard
  useEffect(() => {
    if (!wantCard || !makeCard) return
    let gone = false
    makeCard().then((blob) => { if (!gone) setCard(blob ? { url: URL.createObjectURL(blob), blob } : 'failed') }, () => { if (!gone) setCard('failed') })
    return () => { gone = true }
  }, [wantCard, makeCard])
  useEffect(() => () => { if (card && card !== 'failed') URL.revokeObjectURL(card.url) }, [card])
  // A scene has its own gradient (the sky top to horizon); the palette has its blend. The user picks which one to take.
  const [fromScene, setFromScene] = useState(true)
  const nat = fromScene ? props.natural ?? null : null
  const f = FORMATS.find((x) => x.id === fmt) ?? FORMATS[0]!
  // The field shows what is typed, even empty; files fall back to a name so they are never called ".css".
  const typed = props.palette.name
  // Untitled, the files take the scene's own words ("Zebra"), as the postcard does.
  const own = useMemo(() => ({ ...props.palette, name: !typed.trim() && props.suggested ? props.suggested : titleOf(typed) }), [props.palette, typed, props.suggested])
  // Swatch files and cards can take the shifted colours too; a palette file and a gradient keep to the palette.
  const [withExtra, setWithExtra] = useState(true)
  const extra = props.extra?.length ? props.extra : null
  const takesExtra = !!extra && fmt !== 'json' && fmt !== 'postcard' && !fmt.startsWith('grad-')
  const p = useMemo(() => (takesExtra && withExtra && extra ? { ...own, colors: [...own.colors, ...extra] } : own), [own, takesExtra, withExtra, extra])
  const g = props.gradient
  const text = useMemo(() => {
    const gp: ExportPalette = { ...p, colors: nat ? nat.colors.map((c) => makeSwatch(c, p.gamut)) : gradientStops(p.colors, g.order) }
    switch (fmt) {
      case 'grad-css': return toCssGradient(gp, { space: nat ? 'oklab' : g.space })
      case 'grad-svg': case 'grad-png': return toSvgGradient(gp, { space: nat ? 'oklab' : g.space })
      case 'css': return toCss(p)
      case 'scss': return toScss(p)
      case 'tw4': return toTailwind4(p)
      case 'tw3': return toTailwind3(p)
      case 'dtcg': return toDtcg(p)
      case 'json': return `${JSON.stringify({ ...docWithScene(toDoc(p.colors, { name: p.name, gamut: p.gamut, recipe: props.recipe, locked: props.locked, ...(props.shares ? { shares: props.shares } : {}) }), props.scene), curves: props.curves }, null, 2)}\n`
      case 'gpl': return toGpl(p)
      case 'svg': case 'png': return toSvgCard(p, props.cmyk ? { cmyk: props.cmyk } : {})
      case 'txt': return toText(p)
      default: return null
    }
  }, [fmt, p, g, props.recipe, props.locked, props.shares, props.scene, props.curves, props.cmyk, nat])
  const name = `${fileStem(p.name)}.${f.ext}`
  const save = async () => {
    if (fmt === 'postcard') {
      if (!card || card === 'failed') { props.onStatus('The postcard could not be made in this browser; try Save picture.'); return }
      download(card.blob, name); props.onStatus(`Saved ${name}`); return
    }
    if (fmt === 'procreate') download(new Blob([toProcreate(p) as BlobPart], { type: 'application/octet-stream' }), name)
    else if (fmt === 'ase') download(new Blob([toAse(p, props.cmyk) as BlobPart], { type: 'application/octet-stream' }), name)
    else if (fmt === 'aco') download(new Blob([toAco(p) as BlobPart], { type: 'application/octet-stream' }), name)
    else if (fmt === 'png' || fmt === 'grad-png') download(await svgToPng(text ?? '', 300), name)
    else download(new Blob([text ?? ''], { type: fmt === 'svg' || fmt === 'grad-svg' ? 'image/svg+xml' : 'text/plain' }), name)
    props.onStatus(`Saved ${name}`)
  }
  const copy = async () => {
    if (text === null || fmt === 'png' || fmt === 'grad-png') return
    try { await navigator.clipboard.writeText(text); props.onStatus(`Copied ${f.label}`) } catch { props.onStatus('The browser did not allow copying; use Download instead.') }
  }
  const binary = fmt === 'ase' || fmt === 'aco' || fmt === 'procreate'
  return (
    <Dialog title={props.title ?? 'Export'} wide onClose={props.onClose} focus=".formats [aria-checked='true']" actions={<>
      <button type="button" onClick={copy} disabled={binary || fmt === 'png' || fmt === 'grad-png' || fmt === 'postcard'} data-tip={binary || fmt === 'png' || fmt === 'grad-png' || fmt === 'postcard' ? 'This format is a file, not text: use Download.' : 'Copy the text to the clipboard'}>Copy</button>
      <button type="button" className="primary" onClick={save} data-tip={`Save ${name}`}>Download</button>
    </>}>
      <div className="make-strip" aria-hidden="true">
        {props.palette.colors.map((c, i) => <i key={i} style={{ background: c.hex, flexGrow: Math.max(0.04, props.shares?.[i] ?? 1) }} title={c.name} />)}
      </div>
      {props.top}
      <div className={asked ? 'make-for asked' : 'make-for'}>
        <span className="flabel" id="make-for-label">What is it for?</span>
        <div className="seg" role="radiogroup" aria-labelledby="make-for-label">
          {[{ id: null, label: 'All' }, ...PURPOSES].map((q) => (
            <button key={q.id ?? 'all'} type="button" role="radio" aria-checked={purpose === q.id}
              onClick={() => { setPurpose(q.id); const list = PURPOSES.find((x) => x.id === q.id)?.formats; if (list && !list.includes(fmt) && list[0]) setFmt(list[0]) }}>{q.label}</button>
          ))}
        </div>
      </div>
      <label className="field export-name">
        <span className="flabel">Palette name</span>
        <input type="text" value={typed} maxLength={80} placeholder={props.suggested ?? 'Untitled palette'} onFocus={(e) => e.currentTarget.select()} onChange={(e) => props.onRename(e.target.value)} data-tip="Goes in every file and its file name" />
      </label>
      <div className="export">
        <div className="formats" role="radiogroup" aria-label="Format" onKeyDown={(e) => arrowTo(e, (i) => { const x = shownFormats[i]; if (x) setFmt(x.id) })}>
          {shownFormats.map((x) => (
            <button key={x.id} type="button" role="radio" aria-checked={fmt === x.id} tabIndex={fmt === x.id ? 0 : -1} className="choice" data-tip={`${x.for} (.${x.ext})`} onClick={() => setFmt(x.id)}>
              {x.label}<span>{x.for}</span>
            </button>
          ))}
        </div>
        <div className="preview">
          {takesExtra && extra ? (
            <label className="make-extra" data-tip="This coat changes colour across the body. Your palette lists the colours at one end; these are at the other.">
              <input type="checkbox" checked={withExtra} onChange={(e) => setWithExtra(e.target.checked)} />
              <span>Add the {extra.length === 1 ? 'colour' : `${extra.length} colours`} the coat shifts to</span>
              <i aria-hidden="true">{extra.map((c, i) => <b key={i} style={{ background: c.hex }} />)}</i>
            </label>
          ) : null}
          {(fmt === 'grad-css' || fmt === 'grad-svg' || fmt === 'grad-png') && props.natural ? (
            <div className="seg grad-from" role="radiogroup" aria-label="Which gradient">
              <button type="button" role="radio" aria-checked={fromScene} onClick={() => setFromScene(true)} data-tip={props.natural.note}>From the scene</button>
              <button type="button" role="radio" aria-checked={!fromScene} onClick={() => setFromScene(false)} data-tip="Your palette's colours blended in order">From your palette</button>
            </div>
          ) : null}
          {fmt === 'postcard' ? (card && card !== 'failed' ? <img className="postcard-preview" src={card.url} alt="The postcard: your picture with its colours underneath" /> : <p className="note">{card === 'failed' ? 'This browser could not copy the picture. Save picture in the bar above may still work.' : 'Making the postcard…'}</p>)
            : fmt === 'svg' || fmt === 'png' || fmt === 'grad-svg' || fmt === 'grad-png' ? <div className="card-preview" dangerouslySetInnerHTML={{ __html: text ?? '' }} />
            : fmt === 'procreate' ? <p className="note">A Procreate palette named “{p.name || 'Color Studio'}” with {Math.min(p.colors.length, PROCREATE_MAX)} colours, as sRGB. Procreate keeps the colours but not their names.{p.colors.length > PROCREATE_MAX ? ` Only the first ${PROCREATE_MAX} fit.` : ''}</p>
            : binary ? <p className="note">{f.label} is a binary file with {p.colors.length} named colours{fmt === 'ase' && props.cmyk ? ', as CMYK inks for the chosen press' : ', as sRGB'}.</p>
              : <pre>{text}</pre>}
          {fmt === 'grad-css' || fmt === 'grad-svg' || fmt === 'grad-png' ? <p className="note">{nat ? nat.note : `Blended in ${MIX_SPACES[g.space].label}, ${g.order === 'value' ? 'light to dark' : 'in palette order'}. Change both in Look inside → In use, on the Gradient tile.`}</p> : null}
          {props.cmyk ? <p className="note">CMYK values are approximate, from Fogra reference data. Proof with your printer’s profile.</p> : null}
        </div>
      </div>
    </Dialog>
  )
}
