// Your picture, in the palette's colours, live. A glass card over the scene: drag the sun and your drawing changes with
// it. It starts on a public domain print, so there is something to play with before you find a file of your own. The
// picture stays on this device: it is read here, never sent, and forgotten when the card closes.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { rgbToOklab, type Oklab, type Oklch } from '../engine'
import { sharedPainter, type PicturePainter } from '../picture/gl'
import { mainColoursOf, targetsFor } from '../picture/recolour'
import sample from '../assets/great-wave.jpg'

interface Loaded { readonly name: string; readonly mine: boolean; readonly w: number; readonly h: number; readonly px: readonly Oklab[] }
const SAMPLE_NAME = 'The Great Wave, Katsushika Hokusai'

/** Read a picture file; SVG drawings go through an <img>, which every browser can draw. */
async function read(src: File | string): Promise<{ pic: HTMLImageElement; w: number; h: number }> {
  const url = typeof src === 'string' ? src : URL.createObjectURL(src)
  try {
    const pic = new Image()
    pic.src = url
    await pic.decode()
    // An SVG without a size reports 0 × 0 in some browsers.
    return { pic, w: pic.naturalWidth || 1200, h: pic.naturalHeight || 900 }
  } finally { if (typeof src !== 'string') URL.revokeObjectURL(url) }
}

/** The picture's pixels in OKLab at thumbnail size, enough to find its main colours. Clear pixels have none. */
function pixelsOf(pic: CanvasImageSource, w: number, h: number): Oklab[] {
  const s = 110 / Math.max(w, h)
  const c = document.createElement('canvas')
  c.width = Math.max(1, Math.round(w * s)); c.height = Math.max(1, Math.round(h * s))
  const g = c.getContext('2d', { willReadFrequently: true })
  if (!g) return []
  g.drawImage(pic, 0, 0, c.width, c.height)
  const d = g.getImageData(0, 0, c.width, c.height).data
  const out: Oklab[] = []
  for (let i = 0; i + 3 < d.length; i += 4) if ((d[i + 3] ?? 0) >= 128) out.push(rgbToOklab([(d[i] ?? 0) / 255, (d[i + 1] ?? 0) / 255, (d[i + 2] ?? 0) / 255]))
  return out
}

export function YourPicture(props: {
  colors: readonly Oklch[]
  /** A file dropped or pasted on the app, or null to start with the sample. */
  file: File | null
  touch: boolean
  onFile: (f: File) => void
  /** Light to dark, like every palette here. */
  onTake: (colours: Oklab[], shares: number[], name: string) => void
  onSaved: (blob: Blob, name: string) => void
  onSay: (text: string) => void
  onClose: () => void
}) {
  const { colors, file, onSay, onClose } = props
  const frame = useRef<HTMLDivElement>(null)
  const painter = useRef<PicturePainter | null>(null)
  const [pic, setPic] = useState<Loaded | null>(null)
  const [keep, setKeep] = useState(false)
  const [original, setOriginal] = useState(false)
  const pick = useRef<HTMLInputElement>(null)

  useEffect(() => {
    let live = true
    read(file ?? sample).then(({ pic: img, w, h }) => {
      if (!live) return
      const p = sharedPainter()
      p.load(img, w, h)
      if (p.canvas.parentElement !== frame.current) frame.current?.prepend(p.canvas)
      painter.current = p
      setPic({ name: file ? file.name : SAMPLE_NAME, mine: !!file, w: p.canvas.width, h: p.canvas.height, px: pixelsOf(img, w, h) })
    }).catch(() => { if (live) { onSay(file ? 'That file could not be read as a picture.' : 'The picture could not be shown in this browser.'); if (!painter.current) onClose() } })
    return () => { live = false }
  }, [file, onSay, onClose])

  // As many main colours as the palette has: worked out when the picture or the count changes, not on every drag.
  const n = colors.length
  const main = useMemo(() => (pic ? mainColoursOf(pic.px, n) : null), [pic, n])
  const targets = useMemo(() => (main ? targetsFor(main.centres, colors) : []), [main, colors])
  useEffect(() => { if (main?.centres.length) painter.current?.draw({ main, targets, keep, original }) }, [main, targets, keep, original])

  const save = useCallback(() => {
    painter.current?.canvas.toBlob((b) => { if (b && pic) props.onSaved(b, `${pic.mine ? pic.name.replace(/\.[^.]*$/, '') : 'great-wave'}-recoloured.png`) }, 'image/png')
  }, [pic, props])
  const take = () => { if (pic) { const m = mainColoursOf(pic.px, 6); props.onTake([...m.centres].reverse(), [...m.shares].reverse(), pic.mine ? 'your picture' : 'the Great Wave') } }

  return (
    <section className="f-yours glass" aria-label="Your picture in these colours" onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); onClose() } }}>
      <div className="f-yours-pic">
        <div ref={frame} className="f-yours-canvas" role="img" aria-label={`${pic?.name ?? 'Your picture'}, ${original ? 'as it was' : 'in your palette’s colours'}`}
          onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); setOriginal(true) }} onPointerUp={() => setOriginal(false)} onPointerCancel={() => setOriginal(false)}
          onContextMenu={(e) => e.preventDefault()} data-tip={props.touch ? undefined : 'Press and hold to see it as it was'} />
        {original ? <span className="f-yours-tag">As it was</span> : null}
        <button type="button" className="icon f-yours-x save" aria-label="Save this version as a picture" data-tip="Save this version as a PNG" onClick={save}>
          <svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true"><path d="M10 3.5v8.6m-3.4-3.3 3.4 3.4 3.4-3.4M4 13.8v1.4c0 .8.5 1.3 1.3 1.3h9.4c.8 0 1.3-.5 1.3-1.3v-1.4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg>
        </button>
        <button type="button" className="icon f-yours-x" aria-label="Close your picture" onClick={onClose}>×</button>
      </div>
      <div className="f-yours-row">
        <button type="button" className="f-yours-pick" onClick={() => pick.current?.click()} data-tip="Your own drawing or photo. It stays on this device.">{pic?.mine ? 'Another' : 'Use mine'}</button>
        <button type="button" className={keep ? 'on' : ''} aria-pressed={keep} onClick={() => {
          setKeep(!keep)
          onSay(keep ? 'Dark parts take your darkest colour, light parts your lightest.' : 'Every spot keeps its own light and dark; only hue and vividness change. The picture still reads, because value does most of that work.')
        }} data-tip="Keep the picture’s own values: only hue and chroma change">Keep light and dark</button>
        <button type="button" onClick={take} data-tip="Make a palette from this picture’s main colours, with the room each takes">Take its colours</button>
      </div>
      <input ref={pick} type="file" accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) props.onFile(f); e.target.value = '' }} />
    </section>
  )
}
