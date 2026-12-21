// The values a rule uses when the recipe leaves them out (they mirror the engine's defaults), for sliders to show.
import type { Recipe } from '../engine'

export const defaultLight = (r: Recipe): number => (r.rule === 'sunflower' ? 88 : r.rule === 'harmony' ? 92 : 95)
export const defaultDark = (r: Recipe): number =>
  r.rule === 'sunflower' ? 40 : r.rule === 'harmony' ? 25 : r.rule === 'value-series' ? 18 : r.rule === 'data' ? (r.data === 'diverging' ? 35 : 25) : 22
export const defaultStrength = (r: Recipe): number =>
  r.rule === 'sunflower' ? 0.75 : r.rule === 'harmony' ? 0.65 : r.rule === 'value-series' ? 0.7 : r.rule === 'accent' ? 0.95
    : r.rule === 'data' ? (r.data === 'categorical' || r.data === undefined ? 0.85 : 0.8) : 0.6

const categorical = (r: Recipe) => r.rule === 'data' && (r.data ?? 'categorical') === 'categorical'
/** Does the rule build from a base hue? Chart categories pick their own hues to stay far apart. */
export const usesHue = (r: Recipe): boolean => !categorical(r)
/** Does the rule use the lightest and darkest values? The accent set and chart categories use fixed values. */
export const usesLightDark = (r: Recipe): boolean => r.rule !== 'accent' && !categorical(r)
