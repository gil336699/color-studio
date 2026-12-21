// Layout sums the components share.

/** How many rows the dock's swatches take: one while each swatch keeps about 88 px, at most three. */
export function swatchRows(n: number, width: number, min = 88, gap = 6): number {
  if (width <= 0) return 1
  for (let rows = 1; rows < 3; rows++) if ((width + gap) / Math.ceil(n / rows) - gap >= min) return rows
  return 3
}
