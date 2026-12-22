// The small spectrum chart the hold bubbles show: curves over a rainbow baseline from 400 to 700 nm, legend top left.
// Each point is placed at its own wavelength, so data sampled 380-780 nm (leaf, glow) or 395-695 nm (sky) share one
// true axis; points outside 400-700 nm are left off. Colours inside the SVG follow the page's label colours, so it
// reads in light and dark mode.
const LO = 400, HI = 700
const RAINBOW: [number, string][] = [[400, '#7a3cff'], [450, '#2b6bff'], [500, '#00b3a4'], [550, '#5fd33a'], [580, '#ffd21a'], [600, '#ff8a1a'], [650, '#ff2a1a'], [700, '#c8102e']]

export function spectrumSvg(lines: { s: readonly number[]; label: string; colour: string; dash?: boolean }[], wl: readonly number[]): string {
  const W = 252, H = 112, pad = 6
  // Bottom to top: the 400/700 nm labels, the rainbow bar, then the curves.
  const barY = H - 20, base = barY - 6
  const inside = (i: number) => (wl[i] ?? 0) >= LO - 1e-9 && (wl[i] ?? 0) <= HI + 1e-9
  const max = Math.max(1e-12, ...lines.flatMap((l) => l.s.filter((_, i) => inside(i))))
  const x = (l: number) => pad + ((l - LO) / (HI - LO)) * (W - 2 * pad)
  const y = (v: number) => base - (v / max) * (base - 10 - lines.length * 12)
  // Smooth curves through the samples (quadratic through midpoints), not corners at every sample.
  const path = (s: readonly number[]) => {
    const p = s.map((v, i) => ({ v, i })).filter(({ i }) => inside(i)).map(({ v, i }) => [x(wl[i]!), y(v)] as const)
    if (p.length < 2) return ''
    const f = (n: number) => n.toFixed(1)
    let d = `M${f(p[0]![0])},${f(p[0]![1])}`
    for (let k = 1; k < p.length - 1; k++) d += `Q${f(p[k]![0])},${f(p[k]![1])} ${f((p[k]![0] + p[k + 1]![0]) / 2)},${f((p[k]![1] + p[k + 1]![1]) / 2)}`
    return d + `L${f(p[p.length - 1]![0])},${f(p[p.length - 1]![1])}`
  }
  const stops = RAINBOW.map(([l, c]) => `<stop offset="${((l - LO) / (HI - LO)).toFixed(3)}" stop-color="${c}"/>`).join('')
  const legend = lines.map((l, i) => `<text x="${pad}" y="${10 + i * 12}" fill="${l.colour}" font-size="10">${l.label}</text>`).join('')
  const curves = lines.map((l) => `<path d="${path(l.s)}" fill="none" stroke="${l.colour}" stroke-width="1.6"${l.dash ? ' stroke-dasharray="3 2.5"' : ''}/>`).join('')
  return `<svg viewBox="0 0 ${W} ${H}" style="color:var(--label)"><defs><linearGradient id="rb">${stops}</linearGradient></defs><rect x="${pad}" y="${barY}" width="${W - 2 * pad}" height="5" rx="2.5" fill="url(#rb)"/>${curves}${legend}<text x="${pad}" y="${H - 3}" font-size="9" fill="var(--label-2)">${LO} nm</text><text x="${W - pad}" y="${H - 3}" font-size="9" fill="var(--label-2)" text-anchor="end">${HI} nm</text></svg>`
}

/** When WebGL 2 is missing or a shader fails, say so on the scene instead of showing black (the palette still works). */
export function noGl(host: HTMLElement, what: string) {
  const n = document.createElement('p')
  n.className = 'source-note'
  n.textContent = `This browser could not draw ${what} (WebGL 2 is off or failed). The palette below is still computed from the light; Leaf and Picture draw without it.`
  host.append(n)
}
