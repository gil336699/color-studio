// Export: every format with a live preview, Copy and Download. Files are named so they sync safely (letters, numbers,
// dashes). In CMYK mode the Adobe swatches and the SVG card carry the inks of the chosen press condition.
import { useMemo, useState } from 'react'
import { MIX_SPACES, toAco, toAse, toCss, toCssGradient, toDtcg, toGpl, toScss, toSvgCard, toSvgGradient, toTailwind3, toTailwind4, toText, toDoc, type CmykOf, type ExportPalette, type Recipe } from '../engine'
import { gradientStops, type GradientSettings } from '../lib/gradient-settings'
import { Dialog } from './Overlay'
import { titleOf } from '../state'
import { download, fileStem, svgToPng } from '../lib/download'
import { arrowTo } from '../lib/keys'

type Format = 'css' | 'scss' | 'tw4' | 'tw3' | 'dtcg' | 'json' | 'ase' | 'aco' | 'gpl' | 'svg' | 'png' | 'txt' | 'grad-css' | 'grad-svg'

const FORMATS: { id: Format; label: string; ext: string; for: string }[] = [
  { id: 'css', label: 'CSS variables', ext: 'css', for: 'Web: hex for every browser, OKLCH where supported.' },
  { id: 'tw4', label: 'Tailwind 4', ext: 'css', for: 'An @theme block of --color-* variables.' },
  { id: 'tw3', label: 'Tailwind 3', ext: 'js', for: 'A config snippet.' },
  { id: 'scss', label: 'SCSS', ext: 'scss', for: 'Variables and a $palette map.' },
  { id: 'dtcg', label: 'Design tokens', ext: 'tokens.json', for: 'W3C DTCG 2025.10 format, with OKLCH colours.' },
  { id: 'ase', label: 'Adobe swatches', ext: 'ase', for: 'Illustrator, Photoshop, InDesign, Affinity. CMYK in CMYK mode.' },
  { id: 'aco', label: 'Photoshop', ext: 'aco', for: 'Photoshop swatches with names.' },
  { id: 'gpl', label: 'GIMP / Krita', ext: 'gpl', for: 'GIMP, Inkscape, Krita; Blender with the Import Palettes add-on.' },
  { id: 'grad-css', label: 'CSS gradient', ext: 'gradient.css', for: 'A linear gradient in the blend picked in Previews, with an sRGB copy for older browsers.' },
  { id: 'grad-svg', label: 'SVG gradient', ext: 'gradient.svg', for: 'A gradient bar at real size; extra stops hold the blend in apps that only blend sRGB.' },
  { id: 'svg', label: 'SVG card', ext: 'svg', for: 'A swatch card at real size, with values. Inks in CMYK mode.' },
  { id: 'png', label: 'PNG card', ext: 'png', for: 'The swatch card as an image at 300 dpi, at its real size.' },
  { id: 'json', label: 'Palette file', ext: 'json', for: 'Opens again in Color Studio with its recipe and locks.' },
  { id: 'txt', label: 'Text', ext: 'txt', for: 'Hex codes and names, one per line.' },
]

export function ExportDialog(props: { palette: ExportPalette; gradient: GradientSettings; recipe: Recipe; locked: readonly boolean[]; cmyk?: CmykOf; onRename: (name: string) => void; onClose: () => void; onStatus: (t: string) => void }) {
  const [fmt, setFmt] = useState<Format>('css')
  const f = FORMATS.find((x) => x.id === fmt) ?? FORMATS[0]!
  // The field shows what is typed, even empty; files fall back to a name so they are never called ".css".
  const typed = props.palette.name
  const p = useMemo(() => ({ ...props.palette, name: titleOf(typed) }), [props.palette, typed])
  const g = props.gradient
  const text = useMemo(() => {
    const gp: ExportPalette = { ...p, colors: gradientStops(p.colors, g.order) }
    switch (fmt) {
      case 'grad-css': return toCssGradient(gp, { space: g.space })
      case 'grad-svg': return toSvgGradient(gp, { space: g.space })
      case 'css': return toCss(p)
      case 'scss': return toScss(p)
      case 'tw4': return toTailwind4(p)
      case 'tw3': return toTailwind3(p)
      case 'dtcg': return toDtcg(p)
      case 'json': return `${JSON.stringify(toDoc(p.colors, { name: p.name, gamut: p.gamut, recipe: props.recipe, locked: props.locked }), null, 2)}\n`
      case 'gpl': return toGpl(p)
      case 'svg': case 'png': return toSvgCard(p, props.cmyk ? { cmyk: props.cmyk } : {})
      case 'txt': return toText(p)
      default: return null
    }
  }, [fmt, p, g, props.recipe, props.locked, props.cmyk])
  const name = `${fileStem(p.name)}.${f.ext}`
  const save = async () => {
    if (fmt === 'ase') download(new Blob([toAse(p, props.cmyk) as BlobPart], { type: 'application/octet-stream' }), name)
    else if (fmt === 'aco') download(new Blob([toAco(p) as BlobPart], { type: 'application/octet-stream' }), name)
    else if (fmt === 'png') download(await svgToPng(text ?? '', 300), name)
    else download(new Blob([text ?? ''], { type: fmt === 'svg' || fmt === 'grad-svg' ? 'image/svg+xml' : 'text/plain' }), name)
    props.onStatus(`Saved ${name}`)
  }
  const copy = async () => {
    if (text === null || fmt === 'png') return
    try { await navigator.clipboard.writeText(text); props.onStatus(`Copied ${f.label}`) } catch { props.onStatus('The browser did not allow copying; use Download instead.') }
  }
  const binary = fmt === 'ase' || fmt === 'aco'
  return (
    <Dialog title="Export" wide onClose={props.onClose} actions={<>
      <button type="button" onClick={copy} disabled={binary || fmt === 'png'} data-tip={binary || fmt === 'png' ? 'This format is a file, not text: use Download.' : 'Copy the text to the clipboard'}>Copy</button>
      <button type="button" className="primary" onClick={save} data-tip={`Save ${name}`}>Download</button>
    </>}>
      <label className="field export-name">
        <span className="flabel">Palette name</span>
        <input type="text" value={typed} maxLength={80} placeholder="Untitled palette" onFocus={(e) => e.currentTarget.select()} onChange={(e) => props.onRename(e.target.value)} data-tip="Goes in every file and its file name" />
      </label>
      <div className="export">
        <div className="formats" role="radiogroup" aria-label="Format" onKeyDown={(e) => arrowTo(e, (i) => { const x = FORMATS[i]; if (x) setFmt(x.id) })}>
          {FORMATS.map((x) => (
            <button key={x.id} type="button" role="radio" aria-checked={fmt === x.id} tabIndex={fmt === x.id ? 0 : -1} className="choice" data-tip={`${x.for} (.${x.ext})`} onClick={() => setFmt(x.id)}>
              {x.label}<span>{x.for}</span>
            </button>
          ))}
        </div>
        <div className="preview">
          {fmt === 'svg' || fmt === 'png' || fmt === 'grad-svg' ? <div className="card-preview" dangerouslySetInnerHTML={{ __html: text ?? '' }} />
            : binary ? <p className="note">{f.label} is a binary file with {p.colors.length} named colours{fmt === 'ase' && props.cmyk ? ', as CMYK inks for the chosen press' : ', as sRGB'}.</p>
              : <pre>{text}</pre>}
          {fmt === 'grad-css' || fmt === 'grad-svg' ? <p className="note">Blended in {MIX_SPACES[g.space].label}, {g.order === 'value' ? 'light to dark' : 'in dock order'}. Change both in Previews, on the Gradient tile.</p> : null}
          {props.cmyk ? <p className="note">CMYK values are approximate, from Fogra reference data. Proof with your printer’s profile.</p> : null}
        </div>
      </div>
    </Dialog>
  )
}
