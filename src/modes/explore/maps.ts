// The Maps drawer for Shapes: four flat views of the palette, all vector (SVG). Smooth colour fills sit in a
// canvas underneath, painted per device pixel and outlined by vector edges.
import {
  cMax, deltaEOK, fitted, harmonyWords, lightnessFor, looksLikeOf, mul, oklchToRgb, paletteHarmony, rgbToOklab, rgbToOklch, simulate, SPACES,
  valueOf, type Oklch, type Rgb, type Vision,
} from '../../engine'
import { buildCellMap } from './cellmap'
import { evenSeeds, linOfXyz, oklabOfLin, toGamma, type Metric } from './cells'
import { clamp, css, el, hexOf, REDUCED, wrap } from '../shared/kit'
import { hslToRgb, hsvOf } from './models'
import { LOOKS_GAP } from '../../lib/value-text'
import { fieldLayer, loopPath, mapBox, polyPath, s, sectorPath, type Pt } from './svg'

export type MapTab = 'Wheel' | 'Level' | 'Web' | 'CIE xy'
export const MAP_TABS: MapTab[] = ['Wheel', 'Level', 'Web', 'CIE xy']
export interface MapCtx { pal(): Oklch[]; wall(l: number, h: number): number; setPalette(p: Oklch[], text: string, group?: string): void; metric(): Metric; count(): number; status(text: string): void }
type V3 = [number, number, number]

export function seg<T extends string>(opts: [T, string][], value: T, onChange: (v: T) => void): HTMLDivElement {
  const box = el('div', 'seg') as HTMLDivElement
  for (const [v, label] of opts) {
    const b = el('button', v === value ? 'on' : '', label) as HTMLButtonElement
    b.type = 'button'
    b.addEventListener('click', () => { [...box.children].forEach((c) => c.classList.toggle('on', c === b)); onChange(v) })
    box.append(b)
  }
  return box
}
const fillOf = (e: SVGElement, p: Oklch) => { e.style.fill = css(p); return e }
const rgbCss = (c: Rgb) => `rgb(${c.map((v) => Math.round(clamp(v, 0, 1) * 255)).join(',')})`

// -- Wheel: classic schemes on three different wheels --
type WheelKind = 'ryb' | 'hsv' | 'oklch'
type Scheme = 'comp' | 'analog' | 'triad' | 'split' | 'tetrad' | 'square'
const OFFSETS: Record<Scheme, number[]> = { comp: [0, 180], analog: [-30, 0, 30], triad: [0, 120, 240], split: [0, 150, 210], tetrad: [0, 60, 180, 240], square: [0, 90, 180, 270] }
const RYB: [number, number][] = [[0, 0], [60, 30], [120, 58], [180, 120], [240, 225], [300, 280], [360, 360]]
const ryb2hsv = (a: number) => { a = wrap(a); for (let i = 1; i < RYB.length; i++) { const [a1, h1] = RYB[i] as [number, number], [a0, h0] = RYB[i - 1] as [number, number]; if (a <= a1) return h0 + ((a - a0) / (a1 - a0)) * (h1 - h0) } return a }
const hsv2ryb = (h: number) => { h = wrap(h); for (let i = 1; i < RYB.length; i++) { const [a1, h1] = RYB[i] as [number, number], [a0, h0] = RYB[i - 1] as [number, number]; if (h <= h1) return a0 + ((h - h0) / (h1 - h0)) * (a1 - a0) } return h }
export const wheelState = { wheel: 'ryb' as WheelKind, scheme: 'split' as Scheme, base: 20, ring: 0, steps: false }
function wheelColour(kind: WheelKind, angle: number, k: number): Oklch {
  const lv = [0.72, 0.6, 0.48, 0.36][k] as number, sat = [1, 0.85, 0.7, 0.55][k] as number
  if (kind === 'oklch') { const l = [0.78, 0.66, 0.54, 0.42][k] as number; return { l, c: cMax(l, angle, 'srgb') * 0.92, h: wrap(angle) } }
  const hue = kind === 'ryb' ? ryb2hsv(angle) : wrap(angle)
  return rgbToOklch(hslToRgb(hue, sat, lv * 0.7 + 0.08))
}
function angleOn(kind: WheelKind, p: Oklch) { const hsv = hsvOf(fitted(p, 'srgb').rgb)[0]; return kind === 'oklch' ? wrap(p.h) : kind === 'ryb' ? hsv2ryb(hsv) : hsv }
export function schemePalette(): Oklch[] {
  const W = wheelState
  let p = OFFSETS[W.scheme].map((o) => wheelColour(W.wheel, W.base + o, W.ring))
  if (W.steps) { const lo = 30, hi = 88; p = p.map((c, i) => { const v = hi - ((hi - lo) * i) / Math.max(1, p.length - 1); const l = lightnessFor(c, v); return { l, h: c.h, c: Math.min(c.c, cMax(l, c.h, 'srgb')) } }) }
  return p
}
function renderWheel(body: HTMLElement, ctx: MapCtx) {
  const W = wheelState, size = 400, cx = 200, cy = 200, R = 190
  const { box, svg } = mapBox(size, size)
  const ringsG = s('g', {}, svg), shapeG = s('g', {}, svg)
  const draw = () => {
    ringsG.replaceChildren(); shapeG.replaceChildren()
    const SEG = 24
    for (let k = 0; k < 4; k++) for (let q = 0; q < SEG; q++) {
      const a0 = (q / SEG) * 360, a1 = ((q + 1) / SEG) * 360
      fillOf(s('path', { d: sectorPath(cx, cy, R * (1 - (k + 1) * 0.2), R * (1 - k * 0.2), a0, a1), stroke: 'rgba(255,255,255,.7)', 'stroke-width': 1, 'vector-effect': 'non-scaling-stroke' }, ringsG), wheelColour(W.wheel, (a0 + a1) / 2, k))
    }
    const rr = R * (1 - (W.ring + 0.5) * 0.2)
    const pts = OFFSETS[W.scheme].map((o) => { const a = ((W.base + o) * Math.PI) / 180; return [cx + Math.sin(a) * rr, cy - Math.cos(a) * rr] as Pt })
    s('path', { d: polyPath(pts, pts.length > 2), fill: 'none', stroke: 'var(--label)', 'stroke-width': 2.5, 'stroke-linejoin': 'round' }, shapeG)
    const cols = schemePalette()
    pts.forEach(([x, y], i) => fillOf(s('circle', { cx: x, cy: y, r: i === 0 ? 11 : 9, stroke: 'var(--gap)', 'stroke-width': 3.5 }, shapeG), cols[i] as Oklch))
  }
  let drag = false
  const set = (e: PointerEvent) => {
    const b = svg.getBoundingClientRect(), x = ((e.clientX - b.left) / b.width) * size - cx, y = ((e.clientY - b.top) / b.height) * size - cy
    W.base = wrap((Math.atan2(x, -y) * 180) / Math.PI); W.ring = clamp(Math.floor((1 - Math.hypot(x, y) / R) / 0.2), 0, 3); draw(); update(true)
  }
  svg.addEventListener('pointerdown', (e) => { drag = true; svg.setPointerCapture(e.pointerId); set(e) })
  svg.addEventListener('pointermove', (e) => { if (drag) set(e) })
  for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) svg.addEventListener(ev, () => { drag = false })
  const info = el('div', 'stack')
  // Opening the wheel only shows it; the palette changes when you drag the shape or pick a scheme (one drag, one undo step).
  const update = (apply = false) => {
    const next = schemePalette()
    if (apply) ctx.setPalette(next, `${W.scheme === 'comp' ? 'Complementary' : W.scheme === 'analog' ? 'Analogous' : W.scheme === 'triad' ? 'Triad' : W.scheme === 'split' ? 'Split complementary' : W.scheme === 'tetrad' ? 'Tetrad' : 'Square'} scheme on the ${W.wheel === 'ryb' ? 'painter' : W.wheel === 'hsv' ? 'screen' : 'perceptual'} wheel`, 'wheel')
    const pal = next, first = next[0] as Oklch
    const opp = (k: WheelKind) => { const a = angleOn(k, first) + 180; return k === W.wheel ? wheelColour(k, a, W.ring) : wheelColour(k, a, 0) }
    const h = paletteHarmony(pal)
    info.innerHTML = `<p class="cap"><b>The opposite of ${hexOf(first)} depends on the wheel.</b> Painters' wheels (red–yellow–blue), screen wheels (HSV) and the OKLCH wheel each put a different colour across. None is the eye's own opposite: an afterimage, a mix to grey and the eye's opponent channels each give yet another.</p>
    <div class="chips">${(['ryb', 'hsv', 'oklch'] as WheelKind[]).map((k) => `<div><span style="background:${css(opp(k))}"></span>${k === 'ryb' ? "Painter's" : k === 'hsv' ? 'Screen' : 'OKLCH'}</div>`).join('')}</div>
    <p class="cap">Predicted harmony <b>${h.mean >= 0 ? '+' : '−'}${Math.abs(h.mean).toFixed(2)}</b> (${harmonyWords(h.mean)}). Wheel schemes are a tradition. In lab studies, similar hues with a clear light–dark step were rated most harmonious (Ou et al. 2018).</p>`
    const b = el('button', `pill${W.steps ? ' on' : ''}`, W.steps ? 'Light–dark steps: on' : 'Add light–dark steps') as HTMLButtonElement
    b.addEventListener('click', () => { const before = paletteHarmony(schemePalette()).mean; W.steps = !W.steps; draw(); update(true); const d = paletteHarmony(schemePalette()).mean - before; ctx.status(Math.abs(d) < 0.25 ? 'Predicted harmony barely changed: under 0.25, too small to mean much.' : `Predicted harmony ${d >= 0 ? 'rose' : 'fell'} by ${Math.abs(d).toFixed(2)}.`) })
    info.append(b)
  }
  body.replaceChildren(
    seg<WheelKind>([['ryb', "Painter's"], ['hsv', 'Screen'], ['oklch', 'OKLCH']], W.wheel, (v) => { W.wheel = v; draw(); update(true) }),
    seg<Scheme>([['comp', 'Opposite'], ['analog', 'Neighbours'], ['triad', 'Triad'], ['split', 'Split'], ['tetrad', 'Tetrad'], ['square', 'Square']], W.scheme, (v) => { W.scheme = v; draw(); update(true) }),
    box, info,
  )
  draw(); update()
  return () => {}
}

// -- Level: measured value as bars --
const levelState = { src: 'demo' as 'demo' | 'mine', space: 'hsl' as 'hsl' | 'oklch' }
function renderLevel(body: HTMLElement, ctx: MapCtx) {
  const L = levelState, w = 400, h = 300
  const demo = () => Array.from({ length: 12 }, (_, i) => (L.space === 'hsl' ? rgbToOklch(hslToRgb(i * 30, 0.7, 0.5)) : { l: 0.7, c: Math.min(0.12, cMax(0.7, i * 30 + 10, 'srgb')), h: i * 30 + 10 }))
  let cols = L.src === 'demo' ? demo() : ctx.pal()
  let target = cols.map(valueOf), shown = target.map(() => 0)
  const { box, svg } = mapBox(w, h)
  s('rect', { x: 0, y: 0, width: w, height: h, rx: 14, fill: '#1c1c1e' }, svg)
  const g = s('g', {}, svg)
  s('text', { x: 12, y: h - 8, fill: 'rgba(255,255,255,.55)', 'font-size': 11, 'font-family': 'ui-monospace, Menlo, monospace' }, svg).textContent = 'bars: value (CIELAB L*) · dashes: how light it looks'
  const cap = el('p', 'cap')
  const draw = () => {
    g.replaceChildren()
    const nn = cols.length, gap = 6, bw = (w - 24 - gap * (nn - 1)) / nn, base = h - 24, top = 64
    cols.forEach((p, i) => {
      const x = 12 + i * (bw + gap), v = shown[i] as number, bh = ((base - top) * v) / 100
      fillOf(s('circle', { cx: x + bw / 2, cy: 28, r: Math.min(bw / 2, 14) }, g), p)
      fillOf(s('rect', { x, y: base - bh, width: bw, height: bh, rx: 3 }, g), p)
      const t = s('text', { x: x + bw / 2, y: base - bh - 5, 'text-anchor': 'middle', fill: 'rgba(255,255,255,.85)', 'font-size': 10, 'font-weight': 600, 'font-family': 'ui-monospace, Menlo, monospace' }, g)
      t.textContent = String(Math.round(v))
      // How light it looks in colour: a white tick where vivid colours look lighter than their value.
      const lk = looksLikeOf(p)
      if (Math.abs(lk - valueOf(p)) >= LOOKS_GAP && v > 0.5) {
        const ly = base - ((base - top) * Math.min(100, lk) * (v / Math.max(1e-6, target[i] ?? v))) / 100
        s('line', { x1: x - 2, x2: x + bw + 2, y1: ly, y2: ly, stroke: '#fff', 'stroke-width': 1.5, 'stroke-dasharray': '3 2', 'vector-effect': 'non-scaling-stroke' }, g)
      }
    })
  }
  let raf = 0
  const animate = () => { let moving = false; shown = shown.map((v, i) => { const t = target[i] as number; const nv = REDUCED ? t : v + (t - v) * 0.18; if (Math.abs(nv - t) > 0.05) moving = true; return nv }); draw(); if (moving) raf = requestAnimationFrame(animate) }
  const go = () => { cancelAnimationFrame(raf); target = cols.map(valueOf); if (shown.length !== target.length) shown = target.map(() => 0); animate() }
  const spread = (vals: number[]) => Math.round(Math.max(...vals) - Math.min(...vals))
  const caption = () => {
    cap.innerHTML = L.src === 'demo'
      ? (L.space === 'hsl' ? `<b>Every colour here is hsl(h, 70 %, 50 %)</b>: the same "lightness". Measured, their values spread over <b>${spread(target)}</b> steps. Yellow and cyan measure much lighter than blue.` : `<b>Every colour here is oklch(0.70 0.12 h).</b> One OKLCH lightness gives nearly one value: a spread of only <b>${spread(target)}</b>. Level makes it exact by solving each colour's lightness.`)
      : `Your palette's values spread over <b>${spread(target)}</b> steps. <b>Level</b> gives them all one value, one grey in grayscale. Vivid colours will still look lighter, some by a lot (the dashes); <b>Even steps</b> spaces them from light to dark (shape and depth).`
  }
  const btns = el('div', 'row')
  const mk = (label: string, fn: () => void) => { const b = el('button', 'pill', label) as HTMLButtonElement; b.type = 'button'; b.addEventListener('click', fn); btns.append(b) }
  // The app's own wall (P3 or print), so levelling never takes chroma a wide-gamut palette had.
  const level = (ps: Oklch[], v: number) => ps.map((p) => { const l = lightnessFor(p, v); return { l, h: p.h, c: Math.min(p.c, ctx.wall(l, p.h)) } })
  if (L.src === 'demo') mk('Level them', () => { const v = target.reduce((a, x) => a + x, 0) / target.length; cols = level(cols, v); go(); cap.innerHTML = `Levelled: every colour now has value <b>${Math.round(v)}</b>, each keeping its hue. In a black-and-white photo they would all be one grey.` })
  else {
    mk('Level: same value', () => { const v = target.reduce((a, x) => a + x, 0) / target.length; ctx.setPalette(level(ctx.pal(), v), `Levelled: every colour at value ${Math.round(v)}`); cols = level(ctx.pal(), v); go(); caption(); ctx.status(`Every colour now has value ${Math.round(v)}.`) })
    mk('Even steps', () => { const pal = ctx.pal(); const order = pal.map((p, i) => [valueOf(p), i] as const).sort((a, b) => b[0] - a[0]); const next = [...pal]; order.forEach(([, i], k) => { const p = pal[i] as Oklch; const v = 88 - (60 * k) / Math.max(1, pal.length - 1); next[i] = (level([p], v)[0]) as Oklch }); ctx.setPalette(next, 'Even value steps, light to dark'); cols = next; go(); caption() })
  }
  const top = el('div', 'row')
  top.append(seg<'demo' | 'mine'>([['demo', '12 hues'], ['mine', 'My palette']], L.src, (v) => { L.src = v; renderLevel(body, ctx) }))
  if (L.src === 'demo') top.append(seg<'hsl' | 'oklch'>([['hsl', 'Picked in HSL'], ['oklch', 'Picked in OKLCH']], L.space, (v) => { L.space = v; renderLevel(body, ctx) }))
  body.replaceChildren(top, box, cap, btns)
  caption(); go()
  return () => cancelAnimationFrame(raf)
}

// -- Web: the palette as springs whose length is colour difference --
let vision: Vision = 'normal'
function renderWeb(body: HTMLElement, ctx: MapCtx) {
  const w = 400, h = 320, pal = ctx.pal(), nn = pal.length
  const { box, svg } = mapBox(w, h)
  s('rect', { x: 0, y: 0, width: w, height: h, rx: 14, fill: '#f4f4f6' }, svg)
  const lines = s('g', {}, svg), dots = s('g', {}, svg)
  const pos = pal.map((_, i) => [w / 2 + Math.cos((i / nn) * 6.283) * 80, h / 2 + Math.sin((i / nn) * 6.283) * 80] as Pt)
  const shown = () => pal.map((p) => simulate(fitted(p, 'srgb').rgb, vision))
  let seen = shown(), L = seen.map((c) => rgbToOklab(c))
  const normalMax = (() => { const N = pal.map((p) => rgbToOklab(fitted(p, 'srgb').rgb)); let m = 0.05; for (let i = 0; i < nn; i++) for (let j = i + 1; j < nn; j++) m = Math.max(m, deltaEOK(N[i] as V3, N[j] as V3)); return m })()
  const scale = (Math.min(w, h) * 0.78) / normalMax, CLOSE = 0.06
  const pairs: { i: number; j: number; e: SVGLineElement }[] = []
  for (let i = 0; i < nn; i++) for (let j = i + 1; j < nn; j++) pairs.push({ i, j, e: s('line', { 'vector-effect': 'non-scaling-stroke' }, lines) })
  const circles = pal.map(() => s('circle', { r: 17, stroke: '#fff', 'stroke-width': 2 }, dots))
  let raf = 0
  const step = () => {
    for (let it = 0; it < 6; it++) for (const { i, j } of pairs) {
      const a = pos[i] as Pt, b = pos[j] as Pt, want = Math.max(16, deltaEOK(L[i] as V3, L[j] as V3) * scale)
      const dx = b[0] - a[0], dy = b[1] - a[1], d = Math.hypot(dx, dy) || 0.01, f = ((d - want) / d) * 0.08
      a[0] += dx * f; a[1] += dy * f; b[0] -= dx * f; b[1] -= dy * f
    }
    const mx = pos.reduce((q, p) => q + p[0], 0) / nn, my = pos.reduce((q, p) => q + p[1], 0) / nn
    for (const p of pos) { p[0] += (w / 2 - mx) * 0.1; p[1] += (h / 2 - my) * 0.1 }
    for (const { i, j, e } of pairs) {
      const a = pos[i] as Pt, b = pos[j] as Pt, close = deltaEOK(L[i] as V3, L[j] as V3) < CLOSE
      e.setAttribute('x1', a[0].toFixed(1)); e.setAttribute('y1', a[1].toFixed(1)); e.setAttribute('x2', b[0].toFixed(1)); e.setAttribute('y2', b[1].toFixed(1))
      e.setAttribute('stroke', close ? '#d70015' : 'rgba(0,0,0,.22)'); e.setAttribute('stroke-width', close ? '2' : '1'); e.setAttribute('stroke-dasharray', close ? '4 3' : '')
    }
    circles.forEach((c, i) => { const p = pos[i] as Pt; c.setAttribute('cx', p[0].toFixed(1)); c.setAttribute('cy', p[1].toFixed(1)); c.style.fill = rgbCss(seen[i] as Rgb) })
    if (!REDUCED) raf = requestAnimationFrame(step)
  }
  const cap = el('p', 'cap')
  const caption = () => {
    let close = 0
    for (const { i, j } of pairs) if (deltaEOK(L[i] as V3, L[j] as V3) < CLOSE) close++
    cap.innerHTML = `Each line is as long as two colours differ (ΔEOK). ${vision === 'normal' ? 'Switch to a colour-blind view and watch the web shrink.' : 'For this reader the web shrinks.'} <b>${close}</b> pair${close === 1 ? '' : 's'} ${close === 1 ? 'is' : 'are'} closer than 0.06 (red dashes): hard to tell apart as small marks.`
  }
  body.replaceChildren(seg<Vision>([['normal', 'Normal'], ['deutan', 'Deutan'], ['protan', 'Protan'], ['tritan', 'Tritan'], ['achroma', 'Grey']], vision, (v) => { vision = v; seen = shown(); L = seen.map((c) => rgbToOklab(c)); caption(); if (REDUCED) for (let k = 0; k < 60; k++) step() }), box, cap)
  caption()
  if (REDUCED) for (let k = 0; k < 120; k++) step(); else step()
  return () => cancelAnimationFrame(raf)
}

// -- CIE xy: every colour the eye can see, the screen triangles, confusion lines, and even cells --
/** CIE 1931 2° spectral locus (x, y), 380 to 700 nm, from the standard observer tables (CIE 015:2018). */
export const LOCUS: Pt[] = [
  [0.1741, 0.005], [0.1738, 0.0049], [0.1733, 0.0048], [0.1726, 0.0048], [0.1714, 0.0051], [0.1689, 0.0069], [0.1644, 0.0109],
  [0.1566, 0.0177], [0.144, 0.0297], [0.1241, 0.0578], [0.1096, 0.0868], [0.0913, 0.1327], [0.0687, 0.2007], [0.0454, 0.295],
  [0.0235, 0.4127], [0.0082, 0.5384], [0.0039, 0.6548], [0.0139, 0.7502], [0.0389, 0.812], [0.0743, 0.8338], [0.1142, 0.8262],
  [0.1547, 0.8059], [0.1929, 0.7816], [0.2296, 0.7543], [0.2658, 0.7243], [0.3016, 0.6923], [0.3373, 0.6589], [0.3731, 0.6245],
  [0.4087, 0.5896], [0.4441, 0.5547], [0.4788, 0.5202], [0.5125, 0.4866], [0.5448, 0.4544], [0.5752, 0.4242], [0.6029, 0.3965],
  [0.627, 0.3725], [0.6658, 0.334], [0.6915, 0.3083], [0.7079, 0.292], [0.719, 0.2809], [0.726, 0.274], [0.73, 0.27],
  [0.7334, 0.2666], [0.7347, 0.2653],
]
const COPUNCTAL = { deutan: [1.4, -0.4], protan: [0.7465, 0.2535], tritan: [0.1748, 0.0] } as const
type XyMode = 'plain' | 'deutan' | 'protan' | 'tritan' | 'cells'
const xyState = { mode: 'plain' as XyMode, level: 0.7 }
function inPoly(x: number, y: number, poly: Pt[]) { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [xi, yi] = poly[i] as Pt, [xj, yj] = poly[j] as Pt; if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c } return c }
function renderXY(body: HTMLElement, ctx: MapCtx) {
  const X = xyState, w = 400, h = 400
  const sx = (x: number) => 30 + (x / 0.8) * (w - 40), sy = (y: number) => h - 26 - (y / 0.9) * (h - 40)
  const ix = (px: number) => ((px - 30) / (w - 40)) * 0.8, iy = (py: number) => ((h - 26 - py) / (h - 40)) * 0.9
  const { box, svg } = mapBox(w, h)
  const xyOf = (rgb: Rgb): Pt => { const lin = rgb.map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)) as unknown as V3; const [Xc, Yc, Zc] = mul(SPACES.srgb.toXyz, lin); const t = Xc + Yc + Zc || 1; return [Xc / t, Yc / t] }
  // The colour at a chromaticity with OKLab lightness L (OKLab lightness scales as the cube root of the stimulus).
  const atLevel = (x: number, y: number, L: number): Rgb | null => {
    if (y <= 0.004) return null
    const l1 = linOfXyz([x / y, 1, (1 - x - y) / y]), L1 = oklabOfLin(l1)[0]
    if (L1 <= 1e-4) return null
    const k = (L / L1) ** 3, lin: V3 = [l1[0] * k, l1[1] * k, l1[2] * k]
    return lin.map((v) => { const a = Math.abs(v), e = a <= 0.0031308 ? 12.92 * a : 1.055 * a ** (1 / 2.4) - 0.055; return v < 0 ? -e : e }) as unknown as Rgb
  }
  const locusPath = polyPath(LOCUS.map(([x, y]) => [sx(x), sy(y)] as Pt), true)
  const field = fieldLayer(box, (img, W, H) => {
    for (let py = 0; py < H; py++) for (let px = 0; px < W; px++) {
      const x = ix((px / W) * w), y = iy((py / H) * h), o = (py * W + px) * 4
      if (X.mode === 'cells') {
        const c = atLevel(x, y, X.level)
        if (!c || c.some((v) => v < 0 || v > 1)) continue
        img.data[o] = c[0] * 255; img.data[o + 1] = c[1] * 255; img.data[o + 2] = c[2] * 255; img.data[o + 3] = 255
        continue
      }
      if (y <= 0.001 || !inPoly(x, y, LOCUS)) continue
      const raw = mul(SPACES.srgb.fromXyz, [x / y, 1, (1 - x - y) / y])
      const lin = raw.map((v) => Math.max(0, v))
      const m = Math.max(...lin) || 1
      const enc = toGamma(lin.map((v) => v / m) as unknown as V3)
      // Outside the sRGB triangle the screen can't show the real colour: the clipped stand-in is drawn faded so it
      // doesn't pass for the real thing.
      const outside = raw.some((v) => v < -1e-6)
      img.data[o] = enc[0] * 255; img.data[o + 1] = enc[1] * 255; img.data[o + 2] = enc[2] * 255; img.data[o + 3] = outside ? 80 : 255
    }
  })
  const over = s('g', {}, svg)
  const cap = el('p', 'cap')
  const levelRow = el('div', 'row')
  const draw = () => {
    over.replaceChildren()
    const pal = ctx.pal()
    if (X.mode === 'cells') {
      const cands: Rgb[] = []
      for (let j = 0; j < 70; j++) for (let i = 0; i < 70; i++) { const c = atLevel(ix((i / 69) * w), iy((j / 69) * h), X.level); if (c && c.every((v) => v >= 0 && v <= 1)) cands.push(c) }
      const seeds = evenSeeds(cands, ctx.metric(), ctx.count()).map((rgb) => ({ rgb, pull: 0 }))
      const map = buildCellMap((u, v) => atLevel(ix(u * w), iy(v * h), X.level), seeds, ctx.metric(), 1, 161, { cells: true, values: false })
      const clipId = `xyclip${Math.random().toString(36).slice(2, 7)}`
      const clip = s('clipPath', { id: clipId }, s('defs', {}, over))
      for (const lp of map.gamut) s('path', { d: loopPath(lp.pts.map(([u, v]) => [u * w, v * h] as Pt), lp.corner) }, clip)
      const cg = s('g', { 'clip-path': `url(#${clipId})` }, over)
      map.cells.forEach((loops, k) => { for (const lp of loops) s('path', { d: loopPath(lp.pts.map(([u, v]) => [u * w, v * h] as Pt), lp.corner), fill: rgbCss((seeds[k] as { rgb: Rgb }).rgb), stroke: 'rgba(17,17,17,.85)', 'stroke-width': 1, 'vector-effect': 'non-scaling-stroke', 'stroke-linejoin': 'round' }, cg) })
      for (const lp of map.gamut) s('path', { d: loopPath(lp.pts.map(([u, v]) => [u * w, v * h] as Pt), lp.corner), fill: 'none', stroke: 'var(--label-3)', 'stroke-width': 0.8, 'vector-effect': 'non-scaling-stroke' }, over)
      const inner = map.share.filter((a, k) => a > 0 && !map.edge[k])
      const spread = inner.length >= 3 ? Math.max(...inner) / Math.min(...inner) : NaN
      cap.innerHTML = `<b>${seeds.length}</b> colours spaced evenly by <b>${ctx.metric() === 'oklab' ? 'OKLab' : ctx.metric() === 'lab' ? 'CIELAB' : ctx.metric() === 'hsv' ? 'HSV' : 'Screen RGB'}</b>, all at OKLab lightness ${X.level.toFixed(2)}, drawn on the CIE xy map. ${Number.isFinite(spread) ? `Inner cells differ in size by <b>×${spread.toFixed(1)}</b>. ` : ''}${ctx.metric() === 'oklab' ? 'OKLab’s even steps are tiny near blue and big in green on this map: CIE xy is not even for the eye, as MacAdam’s 1942 ellipses showed.' : ''}`
    } else {
      const tri = (gm: 'srgb' | 'p3', dash: string) => {
        const M = SPACES[gm].toXyz
        const prim = [0, 1, 2].map((k) => { const col3: V3 = [0, 0, 0]; col3[k] = 1; const [Xc, Yc, Zc] = mul(M, col3); const t = Xc + Yc + Zc; return [sx(Xc / t), sy(Yc / t)] as Pt })
        s('path', { d: polyPath(prim, true), fill: 'none', stroke: '#111', 'stroke-width': 1.5, 'stroke-dasharray': dash, 'vector-effect': 'non-scaling-stroke' }, over)
        const [lx, ly] = prim[1] as Pt
        s('text', { x: lx + 6, y: ly + (gm === 'srgb' ? 12 : -4), 'font-size': 10, 'font-weight': 600, fill: '#111' }, over).textContent = gm === 'srgb' ? 'sRGB' : 'Display P3'
      }
      tri('p3', '5 4'); tri('srgb', '')
      const pts = pal.map((p) => xyOf(fitted(p, 'srgb').rgb))
      if (X.mode !== 'plain') {
        const [cx0, cy0] = COPUNCTAL[X.mode]
        const cl = s('clipPath', { id: 'xyframe' }, s('defs', {}, over)); s('rect', { x: 30, y: 14, width: w - 40, height: h - 40 }, cl)
        const lg = s('g', { 'clip-path': 'url(#xyframe)' }, over)
        for (const [x, y] of pts) { const dx = x - cx0, dy = y - cy0; s('line', { x1: sx(cx0 - dx * 3), y1: sy(cy0 - dy * 3), x2: sx(cx0 + dx * 3), y2: sy(cy0 + dy * 3), stroke: 'rgba(0,0,0,.45)', 'stroke-width': 1, 'vector-effect': 'non-scaling-stroke' }, lg) }
      }
      pts.forEach(([x, y], i) => fillOf(s('circle', { cx: sx(x), cy: sy(y), r: 6, stroke: 'var(--gap)', 'stroke-width': 2.5 }, over), pal[i] as Oklch))
      cap.innerHTML = X.mode === 'plain'
        ? 'Every colour the eye can see sits inside the horseshoe (pure rainbow light on its curved edge). The triangles are what screens can show: sRGB, and the larger Display P3. Lightness is left out, so this map shows chromaticity: hue and purity, stretched unevenly. Outside the sRGB triangle your screen can’t show the real colour; the faded fill there only stands in for it. The cross is the white point (D65).'
        : `Lines through the ${X.mode} confusion point. Colours on or near one line look alike to a ${X.mode === 'deutan' ? 'deuteranope' : X.mode === 'protan' ? 'protanope' : 'tritanope'}, unless their lightness differs. Spread your colours across lines, or give them different values.`
    }
    s('path', { d: locusPath, fill: 'none', stroke: '#333', 'stroke-width': 1.2, 'vector-effect': 'non-scaling-stroke' }, over)
    // The white point (D65): where every hue fades to grey.
    const wx = sx(0.3127), wy = sy(0.329)
    s('path', { d: `M${wx - 5},${wy}H${wx + 5}M${wx},${wy - 5}V${wy + 5}`, stroke: '#222', 'stroke-width': 1.2, 'vector-effect': 'non-scaling-stroke' }, over)
    s('text', { x: w - 16, y: h - 10, 'font-size': 10, fill: 'rgba(0,0,0,.55)', 'font-family': 'ui-monospace, Menlo, monospace' }, over).textContent = 'x'
    s('text', { x: 8, y: 20, 'font-size': 10, fill: 'rgba(0,0,0,.55)', 'font-family': 'ui-monospace, Menlo, monospace' }, over).textContent = 'y'
    levelRow.style.display = X.mode === 'cells' ? '' : 'none'
    field.redraw()
  }
  const lvl = el('input') as HTMLInputElement
  lvl.type = 'range'; lvl.min = '0.3'; lvl.max = '0.95'; lvl.step = '0.01'; lvl.value = String(X.level); lvl.setAttribute('aria-label', 'Lightness of the cells')
  const lvlLbl = el('span', 'lbl', `Lightness ${X.level.toFixed(2)}`)
  lvl.addEventListener('input', () => { X.level = Number(lvl.value); lvlLbl.textContent = `Lightness ${X.level.toFixed(2)}` })
  lvl.addEventListener('change', draw)
  levelRow.append(lvlLbl, lvl)
  body.replaceChildren(seg<XyMode>([['plain', 'Plain'], ['deutan', 'Deutan'], ['protan', 'Protan'], ['tritan', 'Tritan'], ['cells', 'Even cells']], X.mode, (v) => { X.mode = v; draw() }), box, levelRow, cap)
  draw()
  return () => field.stop()
}

export function renderMap(tab: MapTab, body: HTMLElement, ctx: MapCtx): () => void {
  if (tab === 'Wheel') return renderWheel(body, ctx)
  if (tab === 'Level') return renderLevel(body, ctx)
  if (tab === 'Web') return renderWeb(body, ctx)
  return renderXY(body, ctx)
}
export { oklchToRgb }
