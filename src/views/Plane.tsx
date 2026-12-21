// The flat views of colour space. Top: the disc of every colour at the selected colour's lightness (the hue wheel).
// Side: every colour of the selected colour's hue, value up and chroma out (the slice). Beads are the palette; drag one
// and it moves in the plane, stopping at the gamut wall. Both views follow the same selected colour, so they stay linked.
import { useEffect, useRef, useState } from 'react'
import { toeInv, type Gamut, type Oklch, type Swatch } from '../engine'
import type { Wall } from '../lib/wall'
import { clampToWall } from '../state'
import { isLight, paintSlice, paintWheel, rgbOf, screenP3, type Look } from './raster'

export type PlaneKind = 'top' | 'side'

export interface PlaneProps {
  kind: PlaneKind
  colors: readonly Swatch[]
  selected: number
  gamut: Gamut
  wall: Wall
  look: Look
  /** Golden-angle spokes in the top view (sunflower and value plan). */
  spokes?: boolean
  compact?: boolean
  /** Where to draw inside the canvas, in CSS px; the whole canvas when missing. */
  area?: { x: number; y: number; w: number; h: number }
  onSelect: (i: number) => void
  onBegin: (i: number) => void
  onMove: (i: number, lch: Oklch, atWall: boolean) => void
  onEnd: (i: number) => void
  label: string
}

const MAX_C = 0.37

/** The cusp of a hue on any wall: the lightness with the most chroma (scanned, then refined). */
function cuspOf(wall: Wall, h: number): { l: number; c: number } {
  let best = { l: 0.5, c: 0 }
  for (let i = 1; i < 200; i++) { const l = i / 200, c = wall.cMax(l, h); if (c > best.c) best = { l, c } }
  for (let d = 0.0025; d > 1e-5; d /= 2) for (const l of [best.l - d, best.l + d]) { const c = wall.cMax(l, h); if (c > best.c) best = { l, c } }
  return best
}
const hueOf = (sw: Swatch | undefined) => (sw && Number.isFinite(sw.lch.h) ? sw.lch.h : 0)

interface Frame { x: number; y: number; w: number; h: number; cx: number; cy: number; r: number }

/** Where things go: the drawing box and, for the top view, the disc's centre and radius. */
function frameOf(kind: PlaneKind, area: { x: number; y: number; w: number; h: number }, compact: boolean): Frame {
  const pad = compact ? 10 : 34
  if (kind === 'top') {
    const r = Math.max(20, Math.min(area.w, area.h) / 2 - pad)
    return { x: area.x + area.w / 2 - r, y: area.y + area.h / 2 - r, w: 2 * r, h: 2 * r, cx: area.x + area.w / 2, cy: area.y + area.h / 2, r }
  }
  const left = compact ? 30 : 58, bottom = compact ? 18 : 40, top = compact ? 8 : 26
  const h = Math.max(40, area.h - top - bottom)
  const w = Math.max(40, Math.min(area.w - left - pad, h * 1.25))
  return { x: area.x + left + Math.max(0, (area.w - left - pad - w) / 2), y: area.y + top, w, h, cx: 0, cy: 0, r: 0 }
}

/** Screen position of a colour in a view. */
function place(kind: PlaneKind, f: Frame, p: Oklch): [number, number] {
  if (kind === 'top') {
    const h = (Number.isFinite(p.h) ? p.h : 0) * (Math.PI / 180)
    return [f.cx + (p.c * Math.cos(h) / MAX_C) * f.r, f.cy - (p.c * Math.sin(h) / MAX_C) * f.r]
  }
  return [f.x + (p.c / MAX_C) * f.w, f.y + (1 - p.l) * f.h]
}

/** The colour under a screen point, in the plane of the selected colour. */
function unplace(kind: PlaneKind, f: Frame, x: number, y: number, at: Oklch): Oklch {
  if (kind === 'top') {
    const a = ((x - f.cx) / f.r) * MAX_C, b = (-(y - f.cy) / f.r) * MAX_C
    return { l: at.l, c: Math.hypot(a, b), h: ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360 }
  }
  return { l: 1 - (y - f.y) / f.h, c: Math.max(0, ((x - f.x) / f.w) * MAX_C), h: Number.isFinite(at.h) ? at.h : 0 }
}

export function Plane(props: PlaneProps) {
  const host = useRef<HTMLCanvasElement>(null)
  const raster = useRef<{ key: string; space: Gamut; canvas: HTMLCanvasElement } | null>(null)
  // h: the hue the drag keeps while the colour passes through grey, where a colour has no hue of its own.
  const drag = useRef<{ i: number; id: number; h: number } | null>(null)
  const latest = useRef(props)
  useEffect(() => { latest.current = props })
  // The last hue of a colour dragged to grey in the Side view, so the slice stays put instead of jumping to red.
  const [greyHue, setGreyHue] = useState<{ i: number; h: number } | null>(null)

  const sel = props.colors[props.selected]
  const fixed = props.kind === 'top' ? (sel?.lch.l ?? 0.5) : sel && !Number.isFinite(sel.lch.h) && greyHue?.i === props.selected ? greyHue.h : hueOf(sel)
  const lookKey = `${props.look.vision}${props.look.squint}`

  // Draw: raster (cached while the plane stays the same), then walls, axes and beads.
  useEffect(() => {
    const cv = host.current
    if (!cv) return
    const draw = () => {
      const p = latest.current
      const dpr = Math.min(2, window.devicePixelRatio || 1)
      const W = cv.clientWidth, H = cv.clientHeight
      if (!W || !H) return
      if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr) }
      const area = p.area ?? { x: 0, y: 0, w: W, h: H }
      const f = frameOf(p.kind, area, !!p.compact)
      // On a P3 screen the visible canvas is P3 too; an sRGB canvas would clip the P3 raster when it is drawn in.
      const ctx = cv.getContext('2d', screenP3() ? { colorSpace: 'display-p3' } : undefined) as CanvasRenderingContext2D | null
      if (!ctx) return
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, W, H)
      const space: Gamut = p.gamut === 'p3' && screenP3() && p.look.vision === 'normal' && !p.look.squint ? 'p3' : 'srgb'
      // Raster at about one sample per 1.5 CSS px (compact: 1), then scaled with smoothing.
      const scale = p.compact ? 1 : 1.5
      const rw = Math.max(16, Math.round(f.w / scale)), rh = Math.max(16, Math.round(f.h / scale))
      const key = `${p.kind}|${fixed.toFixed(4)}|${p.wall.id}|${space}|${lookKey}|${rw}x${rh}`
      if (raster.current?.key !== key) {
        // A canvas keeps the colour space of its first context, so a new space needs a new canvas.
        const off = raster.current && raster.current.space === space ? raster.current.canvas : document.createElement('canvas')
        off.width = rw
        off.height = rh
        const octx = off.getContext('2d', space === 'p3' ? { colorSpace: 'display-p3' } : undefined) as CanvasRenderingContext2D | null
        if (octx) {
          const img = octx.createImageData(rw, rh, space === 'p3' ? { colorSpace: 'display-p3' } : undefined)
          if (p.kind === 'top') paintWheel(img, fixed, p.wall.inside, space, p.look, MAX_C)
          else paintSlice(img, fixed, p.wall.inside, space, p.look, MAX_C)
          octx.putImageData(img, 0, 0)
        }
        raster.current = { key, space, canvas: off }
      }
      ctx.imageSmoothingEnabled = true
      ctx.drawImage(raster.current.canvas, f.x, f.y, f.w, f.h)

      const ink = getComputedStyle(cv).getPropertyValue('--label').trim() || 'rgba(0,0,0,.86)'
      const ink2 = getComputedStyle(cv).getPropertyValue('--label-2').trim() || 'rgba(60,60,67,.76)'
      const line = getComputedStyle(cv).getPropertyValue('--separator').trim() || 'rgba(60,60,67,.14)'
      ctx.font = `${p.compact ? 10 : 11}px -apple-system, BlinkMacSystemFont, "Helvetica Neue", sans-serif`
      ctx.lineJoin = 'round'

      // The wall, drawn as a line so it reads on any backdrop.
      const wall = p.kind === 'top'
        ? Array.from({ length: 180 }, (_, i) => { const h = i * 2; return place('top', f, { l: fixed, c: p.wall.cMax(fixed, h), h }) })
        : Array.from({ length: 97 }, (_, i) => { const l = 1 - i / 96; return place('side', f, { l, c: p.wall.cMax(l, fixed), h: fixed }) })
      ctx.beginPath()
      wall.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)))
      if (p.kind === 'top') ctx.closePath()
      ctx.strokeStyle = ink
      ctx.lineWidth = p.compact ? 1 : 1.5
      ctx.stroke()

      if (p.kind === 'top') {
        ctx.strokeStyle = line
        ctx.lineWidth = 1
        for (const c of [0.1, 0.2, 0.3]) { ctx.beginPath(); ctx.arc(f.cx, f.cy, (c / MAX_C) * f.r, 0, Math.PI * 2); ctx.stroke() }
        if (!p.compact) {
          ctx.fillStyle = ink2
          ctx.textAlign = 'center'
          for (const h of [0, 90, 180, 270]) {
            const [x, y] = place('top', f, { l: fixed, c: MAX_C * 1.07, h })
            ctx.fillText(`${h}°`, x, y + 4)
          }
          ctx.textAlign = 'left'
          ctx.fillText('chroma 0.1', f.cx + (0.1 / MAX_C) * f.r + 4, f.cy - 4)
        }
        if (p.spokes && p.colors.length > 1) {
          ctx.setLineDash([3, 4])
          ctx.strokeStyle = ink2
          for (const sw of p.colors) { const [x, y] = place('top', f, sw.lch); ctx.beginPath(); ctx.moveTo(f.cx, f.cy); ctx.lineTo(x, y); ctx.stroke() }
          ctx.setLineDash([])
          const a = p.colors[0], b = p.colors[1]
          if (a && b && !p.compact) {
            const h0 = hueOf(a), d = ((hueOf(b) - h0 + 540) % 360) - 180
            const rr = f.r * 0.16
            ctx.beginPath()
            ctx.arc(f.cx, f.cy, rr, -h0 * (Math.PI / 180), -(h0 + d) * (Math.PI / 180), d > 0)
            ctx.stroke()
            const mid = (h0 + d / 2) * (Math.PI / 180)
            ctx.fillStyle = ink
            ctx.textAlign = 'center'
            ctx.fillText(`${Math.abs(d).toFixed(1)}°`, f.cx + Math.cos(mid) * (rr + 22), f.cy - Math.sin(mid) * (rr + 22) + 4)
            ctx.textAlign = 'left'
          }
        }
      } else {
        // Value ticks on the left (the value of the grey at that height; a vivid colour at the same height differs a little),
        // chroma along the bottom, and the cusp.
        ctx.fillStyle = ink2
        ctx.strokeStyle = line
        ctx.lineWidth = 1
        ctx.textAlign = 'right'
        for (const v of p.compact ? [20, 50, 80] : [10, 20, 30, 40, 50, 60, 70, 80, 90]) {
          const y = f.y + (1 - toeInv(v / 100)) * f.h
          ctx.beginPath(); ctx.moveTo(f.x - 4, y); ctx.lineTo(f.x + f.w, y); ctx.stroke()
          ctx.fillText(String(v), f.x - 7, y + 3.5)
        }
        ctx.textAlign = 'center'
        for (const c of [0.1, 0.2, 0.3]) ctx.fillText(String(c), f.x + (c / MAX_C) * f.w, f.y + f.h + (p.compact ? 13 : 16))
        if (!p.compact) {
          ctx.save(); ctx.translate(f.x - 40, f.y + f.h / 2); ctx.rotate(-Math.PI / 2); ctx.fillText('Value', 0, 0); ctx.restore()
          ctx.fillText('Chroma →', f.x + f.w / 2, f.y + f.h + 32)
          const k = cuspOf(p.wall, fixed)
          const [kx, ky] = place('side', f, { l: k.l, c: k.c, h: fixed })
          ctx.fillStyle = ink
          ctx.beginPath(); ctx.arc(kx, ky, 3, 0, Math.PI * 2); ctx.fill()
          ctx.textAlign = 'left'
          ctx.fillText('cusp: most chroma this hue can show', kx + 8, ky + 4)
        }
        ctx.textAlign = 'left'
      }

      // Beads: the palette, joined light to dark in palette order; the selected one is larger.
      const pts = p.colors.map((sw) => place(p.kind, f, sw.lch))
      if (p.colors.length > 1) {
        ctx.beginPath()
        pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)))
        ctx.strokeStyle = ink2
        ctx.lineWidth = 1
        ctx.stroke()
      }
      const order = p.colors.map((_, i) => i).filter((i) => i !== p.selected).concat(p.selected < p.colors.length ? [p.selected] : [])
      for (const i of order) {
        const sw = p.colors[i]
        const pt = pts[i]
        if (!sw || !pt) continue
        const on = i === p.selected
        // In the side view, colours of other hues are projected: drawn hollow, at their value and chroma.
        const other = p.kind === 'side' && !on && Math.abs(((hueOf(sw) - fixed + 540) % 360) - 180) > 12 && sw.lch.c > 0.02
        const r = (on ? 9 : 6.5) * (p.compact ? 0.75 : 1)
        const rgb = rgbOf(sw, p.look)
        ctx.beginPath()
        ctx.arc(pt[0], pt[1], r, 0, Math.PI * 2)
        ctx.fillStyle = `rgb(${rgb.map((v) => Math.round(v * 255)).join(',')})`
        if (!other) ctx.fill()
        ctx.lineWidth = on ? 2.5 : 1.5
        ctx.strokeStyle = other ? ink : isLight(rgb) ? 'rgba(0,0,0,.7)' : '#fff'
        ctx.stroke()
        if (on) { ctx.beginPath(); ctx.arc(pt[0], pt[1], r + 2.5, 0, Math.PI * 2); ctx.strokeStyle = ink; ctx.lineWidth = 1; ctx.stroke() }
        if (!p.compact && (on || p.colors.length <= 8)) {
          ctx.fillStyle = ink
          ctx.fillText(sw.name, pt[0] + r + 5, pt[1] - r + 2)
        }
      }
    }
    draw()
    const ro = new ResizeObserver(draw)
    ro.observe(cv)
    return () => ro.disconnect()
  }, [props.colors, props.selected, props.gamut, props.wall, props.kind, props.area, props.compact, props.spokes, fixed, lookKey, props.look])

  // Pointer: press near a bead to pick and drag it; arrows nudge the selected colour from the keyboard (in App).
  const frame = () => {
    const cv = host.current
    if (!cv) return null
    const p = latest.current
    return frameOf(p.kind, p.area ?? { x: 0, y: 0, w: cv.clientWidth, h: cv.clientHeight }, !!p.compact)
  }
  const hit = (x: number, y: number, touch: boolean): number => {
    const f = frame()
    if (!f) return -1
    const p = latest.current
    let best = -1, d = touch ? 28 : 18
    p.colors.forEach((sw, i) => {
      const [px, py] = place(p.kind, f, sw.lch)
      const e = Math.hypot(px - x, py - y) - (i === p.selected ? 3 : 0)
      if (e < d) { d = e; best = i }
    })
    return best
  }
  const pos = (e: React.PointerEvent) => { const r = (e.currentTarget as HTMLElement).getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top] as const }

  return (
    <canvas
      ref={host}
      className="plane"
      role="img"
      aria-label={props.label}
      onPointerDown={(e) => {
        const [x, y] = pos(e)
        const i = hit(x, y, e.pointerType === 'touch')
        if (i < 0) return
        e.preventDefault()
        ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
        const lch = latest.current.colors[i]?.lch
        const h = lch && Number.isFinite(lch.h) ? lch.h : greyHue?.i === i ? greyHue.h : 0
        drag.current = { i, id: e.pointerId, h }
        if (props.kind === 'side') setGreyHue({ i, h })
        props.onSelect(i)
        props.onBegin(i)
      }}
      onPointerMove={(e) => {
        const d = drag.current
        const f = frame()
        if (!d || !f || d.id !== e.pointerId) {
          const [x, y] = pos(e)
          ;(e.currentTarget as HTMLElement).style.cursor = hit(x, y, false) >= 0 ? 'grab' : 'default'
          return
        }
        const p = latest.current
        const sw = p.colors[d.i]
        if (!sw) return
        const [x, y] = pos(e)
        if (Number.isFinite(sw.lch.h)) d.h = sw.lch.h
        const want = unplace(p.kind, f, x, y, Number.isFinite(sw.lch.h) ? sw.lch : { ...sw.lch, h: d.h })
        const c = clampToWall(want, p.wall)
        p.onMove(d.i, c.lch, c.atWall)
      }}
      onPointerUp={(e) => {
        const d = drag.current
        if (d && d.id === e.pointerId) { drag.current = null; latest.current.onEnd(d.i) }
      }}
      onPointerCancel={() => { const d = drag.current; drag.current = null; if (d) latest.current.onEnd(d.i) }}
    />
  )
}
