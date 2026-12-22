// The small spectrum chart the hold bubbles show: curves over a rainbow baseline from 400 to 700 nm, legend top left.
// Each point is placed at its own wavelength, so data sampled 380-780 nm (leaf, glow) or 395-695 nm (sky) share one
// true axis; points outside 400-700 nm are left off. Colours inside the SVG follow the page's label colours, so it
// reads in light and dark mode.
const LO = 400, HI = 700
const RAINBOW: [number, string][] = [[400, '#7a3cff'], [450, '#2b6bff'], [500, '#00b3a4'], [550, '#5fd33a'], [580, '#ffd21a'], [600, '#ff8a1a'], [650, '#ff2a1a'], [700, '#c8102e']]

export function spectrumSvg(lines: { s: readonly number[]; label: string; colour: string }[], wl: readonly number[]): string {
  const W = 252, H = 104, pad = 6
  const inside = (i: number) => (wl[i] ?? 0) >= LO - 1e-9 && (wl[i] ?? 0) <= HI + 1e-9
  const max = Math.max(1e-12, ...lines.flatMap((l) => l.s.filter((_, i) => inside(i))))
  const x = (l: number) => pad + ((l - LO) / (HI - LO)) * (W - 2 * pad)
  const y = (v: number) => H - 18 - (v / max) * (H - 18 - 10 - lines.length * 12)
  const path = (s: readonly number[]) => s.map((v, i) => ({ v, i })).filter(({ i }) => inside(i)).map(({ v, i }, k) => `${k ? 'L' : 'M'}${x(wl[i]!).toFixed(1)},${y(v).toFixed(1)}`).join('')
  const stops = RAINBOW.map(([l, c]) => `<stop offset="${((l - LO) / (HI - LO)).toFixed(3)}" stop-color="${c}"/>`).join('')
  const legend = lines.map((l, i) => `<text x="${pad}" y="${10 + i * 12}" fill="${l.colour}" font-size="10">${l.label}</text>`).join('')
  return `<svg viewBox="0 0 ${W} ${H}" style="color:var(--label)"><defs><linearGradient id="rb">${stops}</linearGradient></defs><rect x="${pad}" y="${H - 12}" width="${W - 2 * pad}" height="5" rx="2.5" fill="url(#rb)"/>${lines.map((l) => `<path d="${path(l.s)}" fill="none" stroke="${l.colour}" stroke-width="1.6"/>`).join('')}${legend}<text x="${pad}" y="${H - 1}" font-size="9" fill="var(--label-3)">${LO} nm</text><text x="${W - pad}" y="${H - 1}" font-size="9" fill="var(--label-3)" text-anchor="end">${HI} nm</text></svg>`
}

/** When WebGL 2 is missing or a shader fails, say so on the scene instead of showing black (the palette still works). */
export function noGl(host: HTMLElement, what: string) {
  const n = document.createElement('p')
  n.className = 'source-note'
  n.textContent = `This browser could not draw ${what} (WebGL 2 is off or failed). The palette below is still computed from the light; Leaf and Picture draw without it.`
  host.append(n)
}
