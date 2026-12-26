// Four pictures that wear a palette: a landscape, an interface, a chart and a pattern. In use shows them for the palette
// on screen; the shelf shows the same one for every palette kept, so they can be compared.
import { useEffect, useRef } from 'react'
import { GOLDEN_ANGLE, textOn, valueOf, type Gamut, type Swatch } from '../engine'
import { AA, uiRoles } from '../lib/ui-roles'
import { cssOf, rgbOf, type Look } from './raster'

export interface Art { colors: readonly Swatch[]; look: Look; gamut: Gamut }

const byValue = (list: readonly Swatch[]) => list.map((s, i) => ({ s, i, v: valueOf(s.lch) })).sort((a, b) => b.v - a.v)

/** Sky, far hills, near hills, ground and a tree, painted light to dark: value carries the depth. */
export function Painting({ colors, look, gamut }: Art) {
  const v = byValue(colors)
  const pick = (t: number) => v[Math.min(v.length - 1, Math.round(t * (v.length - 1)))]?.s
  const c = (t: number) => { const s = pick(t); return s ? cssOf(s, look, gamut) : '#888' }
  return (
    <svg viewBox="0 0 300 180" preserveAspectRatio="xMidYMid slice" role="img" aria-label="A landscape painted with the palette, lightest in the sky, darkest in front">
      <rect width="300" height="180" fill={c(0)} />
      <circle cx="226" cy="44" r="18" fill={c(0)} stroke={c(0.25)} strokeWidth="2" />
      <path d="M0 96 C40 70 80 78 120 88 C160 98 200 64 240 70 C270 74 290 86 300 90 V180 H0Z" fill={c(0.25)} />
      <path d="M0 120 C50 100 90 108 140 116 C190 124 230 104 300 112 V180 H0Z" fill={c(0.5)} />
      <path d="M0 146 C60 132 120 140 180 146 C230 151 270 140 300 142 V180 H0Z" fill={c(0.75)} />
      <path d="M58 180 V126 M58 132 C40 120 36 104 44 92 C48 82 62 78 70 88 C82 98 78 118 58 132Z" fill={c(1)} stroke={c(1)} strokeWidth="5" strokeLinecap="round" />
    </svg>
  )
}

/** A card: background, surface, text, a main button and an accent badge, by role when the palette has roles, else by value and chroma. */
export function Interface({ colors, look, gamut }: Art) {
  const roles = uiRoles(colors)
  if (!roles) return null
  const { bg, surface, text, main, accent, ratio } = roles
  const on = (s: Swatch) => (textOn(rgbOf(s, { vision: 'normal', squint: false })).rgb[0] > 0.5 ? '#fff' : '#000')
  const k = (s: Swatch) => cssOf(s, look, gamut)
  return (
    <div className="ui-mock" style={{ background: k(bg), color: k(text) }}>
      <div className="ui-card" style={{ background: k(surface) }}>
        <span className="ui-badge" style={{ background: k(accent), color: on(accent) }}>New</span>
        <div className="ui-h">Field notes</div>
        <div className="ui-p">Body text in {text.name} on {surface.name}: {ratio.toFixed(1)} : 1{ratio >= AA ? ', passes AA' : ', below the 4.5 : 1 body text needs'}.</div>
        <div className="ui-row">
          <span className="ui-btn" style={{ background: k(main), color: on(main) }}>Save</span>
          <span className="ui-btn ghost" style={{ borderColor: k(main), color: k(text) }}>Cancel</span>
        </div>
      </div>
    </div>
  )
}

export function Chart({ colors, look, gamut }: Art) {
  const n = colors.length
  const bars = colors.map((s, i) => ({ s, h: 30 + ((i * 37 + 23) % 70) }))
  const w = 260 / Math.max(1, n)
  return (
    <svg viewBox="0 0 300 180" role="img" aria-label="A bar chart and a line chart in the palette">
      <rect width="300" height="180" fill="#fff" />
      <line x1="20" y1="150" x2="285" y2="150" stroke="#c7c7cc" />
      {bars.map(({ s, h }, i) => <rect key={i} x={24 + i * w} y={150 - h} width={w * 0.7} height={h} rx="2" fill={cssOf(s, look, gamut)} />)}
      {colors.slice(0, 4).map((s, k) => (
        <polyline key={k} fill="none" strokeWidth="2.2" stroke={cssOf(s, look, gamut)} points={Array.from({ length: 8 }, (_, j) => `${24 + j * 36},${40 + k * 12 + Math.sin(j * 0.9 + k * 1.7) * 14}`).join(' ')} />
      ))}
    </svg>
  )
}

const W = 300, H = 180
let owners: Int32Array | null = null
/** Which seed each pixel belongs to. The same for every palette, so it is worked out once. */
function cells(): Int32Array {
  if (owners) return owners
  const n = 89
  const seeds = Array.from({ length: n }, (_, i) => {
    const r = Math.sqrt((i + 0.5) / n) * 190, a = (i * GOLDEN_ANGLE * Math.PI) / 180
    return [W / 2 + r * Math.cos(a), H / 2 + r * Math.sin(a)] as const
  })
  owners = new Int32Array(W * H)
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let best = 0, d = Infinity
    for (let i = 0; i < n; i++) { const s = seeds[i]!; const e = (s[0] - x) ** 2 + (s[1] - y) ** 2; if (e < d) { d = e; best = i } }
    owners[y * W + x] = best
  }
  return owners
}

/** Cells round seeds placed on the golden-angle spiral (Vogel), coloured in palette order. */
export function Pattern({ colors, look }: Art) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const cv = ref.current
    if (!cv) return
    cv.width = W
    cv.height = H
    const ctx = cv.getContext('2d')
    if (!ctx) return
    const fills = colors.map((s) => rgbOf(s, look).map((v) => Math.round(v * 255)))
    const img = ctx.createImageData(W, H)
    const owner = cells()
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const o = owner[y * W + x]!
      const edge = (x > 0 && owner[y * W + x - 1] !== o) || (y > 0 && owner[(y - 1) * W + x] !== o)
      const f = edge ? [255, 255, 255] : fills[o % Math.max(1, fills.length)] ?? [128, 128, 128]
      const k = (y * W + x) * 4
      img.data[k] = f[0]!; img.data[k + 1] = f[1]!; img.data[k + 2] = f[2]!; img.data[k + 3] = 255
    }
    ctx.putImageData(img, 0, 0)
  }, [colors, look])
  return <canvas ref={ref} role="img" aria-label="A Voronoi pattern on golden-angle seeds, in the palette" />
}
