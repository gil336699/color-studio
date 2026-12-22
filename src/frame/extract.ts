// Main colours of a picture: area-weighted k-means in OKLab, deterministic, with near-twins merged.

/**
 * k-means in OKLab, deterministic (k-means++ with a fixed sequence). Each sample has an area `w` and, optionally, an
 * attention weight `a` (default 1): attention decides where the centres go, so a small vivid band can hold a colour
 * of its own, while every share is still counted by area.
 */
export function mainColours(samples: { lab: [number, number, number]; w: number; a?: number }[], k: number): { lab: [number, number, number]; share: number }[] {
  if (!samples.length) return []
  const cent: [number, number, number][] = []
  let tot = 0, m0 = 0, m1 = 0, m2 = 0
  let att = 0
  const pull = (s: { w: number; a?: number }) => s.w * (s.a ?? 1)
  for (const s of samples) { tot += s.w; const p = pull(s); att += p; m0 += s.lab[0] * p; m1 += s.lab[1] * p; m2 += s.lab[2] * p }
  if (!(tot > 0) || !(att > 0)) return []
  const mean = [m0 / att, m1 / att, m2 / att]
  const d2 = (a: readonly number[], b: readonly number[]) => (a[0]! - b[0]!) ** 2 + (a[1]! - b[1]!) ** 2 + (a[2]! - b[2]!) ** 2
  // First centre: the sample nearest the weighted mean; then each next centre the farthest point (deterministic ++).
  let best = samples[0]!
  for (const s of samples) if (d2(s.lab, mean) < d2(best.lab, mean)) best = s
  cent.push([...best.lab])
  while (cent.length < k) {
    let far = samples[0]!, fd = -1
    for (const s of samples) { const d = Math.min(...cent.map((c) => d2(s.lab, c))) * pull(s); if (d > fd) { fd = d; far = s } }
    cent.push([...far.lab])
  }
  const assign = new Array<number>(samples.length).fill(0)
  for (let it = 0; it < 14; it++) {
    samples.forEach((s, i) => { let bi = 0, bd = Infinity; cent.forEach((c, j) => { const d = d2(s.lab, c); if (d < bd) { bd = d; bi = j } }); assign[i] = bi })
    const acc = cent.map(() => [0, 0, 0, 0])
    samples.forEach((s, i) => { const a = acc[assign[i]!]!, p = pull(s); a[0]! += s.lab[0] * p; a[1]! += s.lab[1] * p; a[2]! += s.lab[2] * p; a[3]! += p })
    acc.forEach((a, j) => { if (a[3]! > 0) cent[j] = [a[0]! / a[3]!, a[1]! / a[3]!, a[2]! / a[3]!] })
  }
  const weight = cent.map(() => 0)
  samples.forEach((s, i) => { weight[assign[i]!]! += s.w })
  let out = cent.map((lab, j) => ({ lab, share: weight[j]! / tot })).filter((c) => c.share > 0.004)
  // Colours an eye would call the same (closer than about 3.5 OKLab units) become one, with their shares added.
  for (let merged = true; merged && out.length > 2;) {
    merged = false
    let bi = -1, bj = -1, bd = 0.035
    for (let i = 0; i < out.length; i++) for (let j = i + 1; j < out.length; j++) { const d = Math.sqrt(d2(out[i]!.lab, out[j]!.lab)); if (d < bd) { bd = d; bi = i; bj = j } }
    if (bi >= 0) {
      const a = out[bi]!, b = out[bj]!, w = a.share + b.share
      out[bi] = { lab: [(a.lab[0] * a.share + b.lab[0] * b.share) / w, (a.lab[1] * a.share + b.lab[1] * b.share) / w, (a.lab[2] * a.share + b.lab[2] * b.share) / w], share: w }
      out = out.filter((_, k) => k !== bj)
      merged = true
    }
  }
  return out
}
