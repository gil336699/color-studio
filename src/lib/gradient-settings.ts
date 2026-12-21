// What the gradient tile and the gradient exports share: the blend space and the order the colours go in.
import { valueOf, type MixSpace, type Recipe, type Swatch } from '../engine'

export type GradientOrder = 'palette' | 'value'

export interface GradientSettings {
  readonly space: MixSpace
  readonly order: GradientOrder
}

export const DEFAULT_GRADIENT: GradientSettings = { space: 'oklab', order: 'value' }

/**
 * The settings a palette's gradient really uses. A diverging scale is light in the middle, so sorting it light to dark
 * would zig-zag between its two hues: it keeps its own order, and `fixed` says why.
 */
export function effectiveGradient(g: GradientSettings, r: Recipe): { settings: GradientSettings; fixed?: string } {
  return r.rule === 'data' && r.data === 'diverging'
    ? { settings: { ...g, order: 'palette' }, fixed: 'A diverging scale keeps its own order, light in the middle.' }
    : { settings: g }
}

/** The palette's colours in gradient order: as they sit in the dock, or lightest to darkest. */
export function gradientStops(colors: readonly Swatch[], order: GradientOrder): Swatch[] {
  if (order === 'palette') return [...colors]
  return colors.map((s, i) => ({ s, i, v: valueOf(s.lch) })).sort((a, b) => b.v - a.v || a.i - b.i).map((x) => x.s)
}
