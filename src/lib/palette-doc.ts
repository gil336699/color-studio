// A palette file's text into the palette the studio works on, and back checks for the scene saved beside it. One place,
// so a file, a link, the autosave and the shelf all read palettes the same way.
import { docShares, docSwatches, type PaletteDoc } from '../engine'
import { UNTITLED, type Palette, type SceneRef } from '../state'

/** `seed`: the recipe's seed when the file has no recipe. */
export function paletteFromDoc(doc: PaletteDoc, seed: number, opened = true): Palette {
  const colors = docSwatches(doc)
  return { colors, locked: doc.colors.map((c) => !!c.locked), recipe: doc.recipe ?? { rule: 'value-plan', seed, n: colors.length }, name: doc.name === UNTITLED ? '' : doc.name, shares: docShares(doc), ratio: null, ...(opened ? { opened: true } : {}) }
}

/** Any scene saved on this device: a source's id and its knobs, all real numbers. */
export const isScene = (x: unknown): x is SceneRef => {
  if (!x || typeof x !== 'object') return false
  const o = x as { source?: unknown; knobs?: unknown }
  return typeof o.source === 'string' && !!o.knobs && typeof o.knobs === 'object' && Object.values(o.knobs as object).every((v) => typeof v === 'number' && Number.isFinite(v))
}
