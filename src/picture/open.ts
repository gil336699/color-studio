// Opening a picture from a file, for Your picture and Take it apart. It is read here and never sent.
import { drawSize } from './recolour'
import sample from '../assets/great-wave.jpg'

/** The picture to play with before there is one of your own: The Met, Open Access, public domain. */
export const SAMPLE = { src: sample, name: 'The Great Wave, Katsushika Hokusai' } as const

export interface Opened { readonly pic: HTMLImageElement; readonly w: number; readonly h: number; /** Drawn from lines, not pixels. */ readonly vector: boolean }
/** Read a picture file; SVG drawings go through an <img>, which every browser can draw. */
export async function openPicture(src: File | string): Promise<Opened> {
  const url = typeof src === 'string' ? src : URL.createObjectURL(src)
  try {
    const pic = new Image()
    pic.src = url
    await pic.decode()
    const vector = typeof src !== 'string' && (src.type === 'image/svg+xml' || /\.svg$/i.test(src.name))
    return { pic, vector, ...drawSize(pic.naturalWidth, pic.naturalHeight, vector) }
  } finally { if (typeof src !== 'string') URL.revokeObjectURL(url) }
}

/** Phone photos and scans come in formats most browsers cannot draw. */
export const unreadable = (f: File): string => (/heic|heif|tiff/i.test(f.type) || /\.(heic|heif|tiff?)$/i.test(f.name)
  ? 'This browser cannot open HEIC or TIFF pictures. Save it as JPG or PNG and try again.'
  : 'That file could not be read as a picture. JPG, PNG, WebP, GIF and SVG work.')

/** The picture on a small grid, each spot one of its real pixels: picked, never blended with its neighbours. */
export function pixelGrid(o: Opened, w: number, h: number): Uint8ClampedArray {
  const draw = (from: CanvasImageSource, W: number, H: number, smooth: boolean) => {
    const c = document.createElement('canvas'); c.width = W; c.height = H
    const x = c.getContext('2d', { willReadFrequently: true })
    if (!x) throw new Error('no 2d canvas')
    x.imageSmoothingEnabled = smooth
    x.drawImage(from, 0, 0, W, H)
    return { c, x }
  }
  // A line drawing has no pixels until it is drawn: large first, so its thin lines are whole.
  const from = o.vector ? draw(o.pic, o.w, o.h, true).c : o.pic
  return draw(from, w, h, false).x.getImageData(0, 0, w, h).data
}
