// Vector drawing helpers. Every 2D map is SVG, so lines, shapes and text stay sharp at any zoom and print.
// Smooth colour fields (which no vector shape can hold exactly) sit in a canvas underneath, re-rendered at the
// screen's pixel density whenever the size or zoom changes, with vector outlines drawn over their edges.
export type Pt = [number, number]
const NS = 'http://www.w3.org/2000/svg'

export function s<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number> = {}, parent?: Element): SVGElementTagNameMap[K] {
  const e = document.createElementNS(NS, tag) as SVGElementTagNameMap[K]
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v))
  parent?.append(e)
  return e
}

const f2 = (n: number) => (Math.round(n * 100) / 100).toString()

/** A closed loop as a path: smooth Catmull–Rom curves through the points, straight into and out of corners. */
export function loopPath(pts: Pt[], corner: boolean[] = []): string {
  const n = pts.length
  if (n < 3) return ''
  const P = (i: number) => pts[((i % n) + n) % n] as Pt
  const C = (i: number) => corner[((i % n) + n) % n] === true
  let d = `M${f2(P(0)[0])} ${f2(P(0)[1])}`
  for (let i = 0; i < n; i++) {
    const a = P(i), b = P(i + 1)
    if (C(i) && C(i + 1)) { d += `L${f2(b[0])} ${f2(b[1])}`; continue }
    const p0 = C(i) ? a : P(i - 1), p3 = C(i + 1) ? b : P(i + 2)
    const c1: Pt = C(i) ? [a[0] + (b[0] - a[0]) / 3, a[1] + (b[1] - a[1]) / 3] : [a[0] + (b[0] - p0[0]) / 6, a[1] + (b[1] - p0[1]) / 6]
    const c2: Pt = C(i + 1) ? [b[0] - (b[0] - a[0]) / 3, b[1] - (b[1] - a[1]) / 3] : [b[0] - (p3[0] - a[0]) / 6, b[1] - (p3[1] - a[1]) / 6]
    d += `C${f2(c1[0])} ${f2(c1[1])} ${f2(c2[0])} ${f2(c2[1])} ${f2(b[0])} ${f2(b[1])}`
  }
  return d + 'Z'
}
export const polyPath = (pts: Pt[], closed = false) => pts.map((p, i) => `${i ? 'L' : 'M'}${f2(p[0])} ${f2(p[1])}`).join('') + (closed ? 'Z' : '')

/** An annular sector as an exact vector path (angles in degrees, 0 = up, clockwise). */
export function sectorPath(cx: number, cy: number, r0: number, r1: number, a0: number, a1: number): string {
  const p = (r: number, a: number): Pt => [cx + r * Math.sin((a * Math.PI) / 180), cy - r * Math.cos((a * Math.PI) / 180)]
  const big = a1 - a0 > 180 ? 1 : 0
  const [x0, y0] = p(r1, a0), [x1, y1] = p(r1, a1), [x2, y2] = p(r0, a1), [x3, y3] = p(r0, a0)
  return `M${f2(x0)} ${f2(y0)}A${f2(r1)} ${f2(r1)} 0 ${big} 1 ${f2(x1)} ${f2(y1)}L${f2(x2)} ${f2(y2)}A${f2(r0)} ${f2(r0)} 0 ${big} 0 ${f2(x3)} ${f2(y3)}Z`
}

/** A map: a box holding an optional colour-field canvas under an SVG of the given view size. */
export function mapBox(w: number, h: number, cls = 'map2d'): { box: HTMLDivElement; svg: SVGSVGElement } {
  const box = document.createElement('div')
  box.className = cls
  box.style.aspectRatio = `${w} / ${h}`
  const svg = s('svg', { viewBox: `0 0 ${w} ${h}`, width: '100%', height: '100%', role: 'img' })
  box.append(svg)
  return { box, svg }
}

/** A colour field under a map, painted per device pixel, repainted on resize and on zoom (pixel density). */
export function fieldLayer(box: HTMLElement, paint: (img: ImageData, W: number, H: number) => void, colorSpace: PredefinedColorSpace = 'srgb') {
  const c = document.createElement('canvas')
  c.className = 'field'
  // Absolute, so the canvas can never push its box bigger (that would feed the resize observer forever).
  c.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block'
  if (getComputedStyle(box).position === 'static') box.style.position = 'relative'
  box.prepend(c)
  let raf = 0
  // scale < 1 paints fewer pixels while something is being dragged; the next full redraw sharpens it again.
  const redraw = (scale = 1) => {
    cancelAnimationFrame(raf)
    raf = requestAnimationFrame(() => {
      const dpr = Math.min(3, devicePixelRatio || 1) * scale
      const W = Math.min(4096, Math.max(1, Math.round(box.clientWidth * dpr))), H = Math.min(4096, Math.max(1, Math.round(box.clientHeight * dpr)))
      if (c.width !== W || c.height !== H) { c.width = W; c.height = H }
      const g = c.getContext('2d', { colorSpace }) as CanvasRenderingContext2D
      const img = g.createImageData(W, H, { colorSpace })
      paint(img, W, H)
      g.putImageData(img, 0, 0)
    })
  }
  const ro = new ResizeObserver(() => redraw())
  ro.observe(box)
  let mq = matchMedia(`(resolution: ${devicePixelRatio}dppx)`)
  const onDpr = () => { redraw(1); mq.removeEventListener('change', onDpr); mq = matchMedia(`(resolution: ${devicePixelRatio}dppx)`); mq.addEventListener('change', onDpr) }
  mq.addEventListener('change', onDpr)
  return { canvas: c, redraw, stop: () => { cancelAnimationFrame(raf); ro.disconnect(); mq.removeEventListener('change', onDpr) } }
}
