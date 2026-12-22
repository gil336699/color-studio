// Drawing helpers for Garden: vector (SVG) elements and paths, and the fill for a colour under the app's look
// (squint shows the grey of each colour's value; vision simulates a colour-vision deficiency).
import { fitted, fromLinear, luminanceOf, simulate, toHex, type Gamut, type Oklch, type Vision } from '../../engine'
import { css } from '../shared/kit'

const NS = 'http://www.w3.org/2000/svg'

export function s<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number> = {}, parent?: Element): SVGElementTagNameMap[K] {
  const e = document.createElementNS(NS, tag) as SVGElementTagNameMap[K]
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v))
  parent?.append(e)
  return e
}

const f2 = (n: number) => (Math.round(n * 100) / 100).toString()
export const polyPath = (pts: readonly (readonly [number, number])[], closed = false) =>
  pts.map((p, i) => `${i ? 'L' : 'M'}${f2(p[0])} ${f2(p[1])}`).join('') + (closed ? 'Z' : '')

export interface Look { readonly gamut: Gamut; readonly squint: boolean; readonly vision: Vision }

/** The CSS fill for a colour as the app's look shows it. Flat and exact: no shading. */
export function paint(p: Oklch, look: Look): string {
  const q: Oklch = Number.isFinite(p.h) ? p : { l: p.l, c: 0, h: 0 }
  if (look.squint) {
    // The grey with the same luminance, so the same value (CIELAB L*): what a black-and-white photo shows.
    const y = Math.min(1, Math.max(0, luminanceOf(q)))
    return toHex(fromLinear([y, y, y]))
  }
  if (look.vision !== 'normal') return toHex(simulate(fitted(q, 'srgb').rgb, look.vision))
  return css(q, look.gamut)
}
