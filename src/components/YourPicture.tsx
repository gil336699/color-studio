// Your picture, in the palette's colours, live. A glass card over the scene: drag the sun and your drawing changes with
// it. It starts on a public domain print, so there is something to play with before you find a file of your own. The
// picture stays on this device: it is read here, never sent, and forgotten when the card closes.
import { useEffect, useMemo, useRef, useState } from 'react'
import type { Oklab, Oklch } from '../engine'
import { sharedPainter, type PicturePainter } from '../picture/gl'
import { drawSize, FINE, mainColoursOf, matchTo, samplePixels, takeColours } from '../picture/recolour'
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
    return { pic, ...drawSize(pic.naturalWidth, pic.naturalHeight, typeof src !== 'string' && (src.type === 'image/svg+xml' || /\.svg$/i.test(src.name))) }
  } finally { if (typeof src !== 'string') URL.revokeObjectURL(url) }
}

/** Phone photos and scans come in formats most browsers cannot draw. */
const unreadable = (f: File): string => (/heic|heif|tiff/i.test(f.type) || /\.(heic|heif|tiff?)$/i.test(f.name)
  ? 'This browser cannot open HEIC or TIFF pictures. Save it as JPG or PNG and try again.'
  : 'That file could not be read as a picture. JPG, PNG, WebP, GIF and SVG work.')

export function YourPicture(props: {
  colors: readonly Oklch[]
  /** A file dropped or pasted on the app, or null to start with the sample. */
  file: File | null
  touch: boolean
  /** On a phone held upright: the height left for the picture between the top bar and what sits above the dock, in px. */
  room: number
  /** Keep light and dark: held by the app, so it survives a look inside. */
  keep: boolean
  onKeep: (on: boolean) => void
  onFile: (f: File) => void
  /** Light to dark, like every palette here. */
  onTake: (colours: Oklab[], shares: number[], name: string) => void
  onSaved: (blob: Blob, name: string) => void
  onSay: (text: string) => void
  onClose: () => void
}) {
  const { colors, file, keep, onSay, onClose } = props
  const card = useRef<HTMLElement>(null)
  const frame = useRef<HTMLDivElement>(null)
  const painter = useRef<PicturePainter | null>(null)
  const [pic, setPic] = useState<Loaded | null>(null)
  const [original, setOriginal] = useState(false)
  const [again, setAgain] = useState(0)
  const pick = useRef<HTMLInputElement>(null)

  useEffect(() => {
    let live = true
    read(file ?? sample).then(({ pic: img, w, h }) => {
      if (!live) return
      const p = sharedPainter()
      p.onLost = () => setAgain((n) => n + 1)
      if (p.canvas.parentElement !== frame.current) frame.current?.prepend(p.canvas)
      const data = p.load(img, w, h)
      painter.current = p
      setPic({ name: file ? file.name : SAMPLE_NAME, mine: !!file, w: p.size.w, h: p.size.h, px: samplePixels(data, p.size.w, p.size.h) })
    }).catch(() => { if (live) { onSay(file ? unreadable(file) : 'The picture could not be shown in this browser.'); if (!painter.current) onClose() } })
    return () => { live = false }
  }, [file, again, onSay, onClose])
  // Closing the card lets go of the picture.
  useEffect(() => () => { if (painter.current) { painter.current.onLost = null; painter.current.forget() } }, [])
  // Drawn at the size it shows, whatever the window does.
  useEffect(() => {
    const at = frame.current
    if (!at) return
    const ro = new ResizeObserver(() => painter.current?.fit())
    ro.observe(at)
    return () => ro.disconnect()
  }, [])

  // The keyboard goes into the card when it opens, and back to the button that opens it when it closes.
  useEffect(() => {
    const el = card.current
    el?.focus({ preventScroll: true })
    return () => {
      const at = document.activeElement
      if (at && at !== document.body && at !== el) return
      requestAnimationFrame(() => [...document.querySelectorAll<HTMLElement>('.f-yours-btn, .f-more')].find((b) => b.offsetParent)?.focus({ preventScroll: true }))
    }
  }, [])

  // The main colours are worked out when the picture or the palette's count changes, not on every drag.
  const n = colors.length
  const own = useMemo(() => (pic ? mainColoursOf(pic.px, n) : null), [pic, n])
  const fine = useMemo(() => (pic ? mainColoursOf(pic.px, FINE) : null), [pic])
  const match = useMemo(() => (own && fine ? matchTo(own, fine, colors) : null), [own, fine, colors])
  useEffect(() => { if (match?.main.centres.length) painter.current?.draw({ match, keep, original }) }, [match, keep, original])

  const save = () => { painter.current?.save((b) => { if (b && pic) props.onSaved(b, `${pic.mine ? pic.name.replace(/\.[^.]*$/, '') : 'great-wave'}-recoloured.png`) }) }
  const take = () => { if (pic) { const m = takeColours(pic.px); props.onTake([...m.centres].reverse(), [...m.shares].reverse(), pic.mine ? 'your picture' : 'the Great Wave') } }

  return (
    <section ref={card} tabIndex={-1} className="f-yours glass" aria-label="Your picture in these colours" style={{ ['--pic-room' as string]: `${Math.max(110, props.room)}px`, ['--pic-ratio' as string]: pic ? (pic.w / pic.h).toFixed(4) : '1.5' }} onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); onClose() } }}>
      <div className="f-yours-pic">
        <div ref={frame} className="f-yours-canvas" role="button" tabIndex={0} aria-pressed={original} aria-label={`${pic?.name ?? 'Your picture'}, ${original ? 'as it was' : 'in your palette’s colours. Hold to see it as it was'}`}
          onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); setOriginal(true) }} onPointerUp={() => setOriginal(false)} onPointerCancel={() => setOriginal(false)}
          onKeyDown={(e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); setOriginal(true) } }}
          onKeyUp={(e) => { if (e.key === ' ' || e.key === 'Enter') setOriginal(false) }} onBlur={() => setOriginal(false)}
          onContextMenu={(e) => e.preventDefault()} data-tip={props.touch ? undefined : 'Press and hold to see it as it was'} />
        {original ? <span className="f-yours-tag">As it was</span> : null}
        <button type="button" className="icon f-yours-x save" aria-label="Save this version as a picture" data-tip="Save this version as a PNG" onClick={save}>
          <svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true"><path d="M10 3.5v8.6m-3.4-3.3 3.4 3.4 3.4-3.4M4 13.8v1.4c0 .8.5 1.3 1.3 1.3h9.4c.8 0 1.3-.5 1.3-1.3v-1.4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg>
        </button>
        <button type="button" className="icon f-yours-x" aria-label="Close your picture" onClick={onClose}>×</button>
      </div>
      <div className="f-yours-row">
        <button type="button" className="f-yours-pick" onClick={() => pick.current?.click()} data-tip="Your own drawing or photo. It stays on this device.">{pic?.mine ? 'Open another' : 'Use mine'}</button>
        <button type="button" className={keep ? 'on' : ''} aria-pressed={keep} onClick={() => {
          props.onKeep(!keep)
          onSay(keep ? 'Dark parts take your darkest colour, light parts your lightest.' : 'Every spot keeps its own light and dark; only hue and vividness change. The picture still reads, because value does most of that work.')
        }} data-tip="Keep the picture’s own values: only hue and chroma change">Keep light and dark</button>
        <button type="button" onClick={take} data-tip="Make a palette from this picture’s main colours, with the room each takes">Take its colours</button>
      </div>
      <input ref={pick} type="file" accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) props.onFile(f); e.target.value = '' }} />
    </section>
  )
}
