/**
 * The plates with no mark in them: those of `seeds` (cells, x y pairs) round which the coat holds almost none of the
 * second chemical. `v` is the coat sampled on every 3rd cell (vw × vh); `reach` is how far to look, in samples.
 */
export function bareSeeds(v: ArrayLike<number>, vw: number, vh: number, seeds: ArrayLike<number>, reach: number): number[] {
  const out: number[] = []
  for (let i = 0; i + 1 < seeds.length; i += 2) {
    const cx = Math.floor(seeds[i]! / 3), cy = Math.floor(seeds[i + 1]! / 3)
    let most = 0
    for (let y = -reach; y <= reach; y++) for (let x = -reach; x <= reach; x++) {
      const k = (((cy + y) % vh) + vh) % vh * vw + (((cx + x) % vw) + vw) % vw
      most = Math.max(most, v[k] ?? 0)
    }
    if (most < 0.05) out.push(seeds[i]!, seeds[i + 1]!)
  }
  return out
}
