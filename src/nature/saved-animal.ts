// How an animal is written into a scene (which holds numbers only) and read back: its permanent number, and for an
// animal with changed genes or a throw of the die, the seed of every change. Bad numbers are dropped, never trusted.
import { GENES, type Edits, type Gene } from './genome'
import { placeOf, savedNumber } from './coat-path'

/** Scene keys for each gene's last change. Never rename one: saves depend on them. */
export const GENE_KEY: Readonly<Record<Gene, string>> = { pattern: 'gp', size: 'gs', plates: 'gl', colours: 'gc', shift: 'gh', speckles: 'gf' }

export interface SavedAnimal { readonly place: number; readonly invented: { readonly base: number; readonly dice: number; readonly edits: Edits } | null }

export function writeAnimal(place: number, inv: SavedAnimal['invented']): Record<string, number> {
  if (!inv) return { animal: savedNumber(place) }
  const out: Record<string, number> = { animal: savedNumber(inv.base >= 0 ? inv.base : place), inv: 1, base: inv.base >= 0 ? savedNumber(inv.base) : -1, dice: inv.dice }
  for (const gene of GENES) if (inv.edits[gene]) out[GENE_KEY[gene]] = inv.edits[gene]!
  return out
}

/** The animal in a scene, or null when the scene names none this version knows. */
export function readAnimal(scene: Readonly<Record<string, unknown>>): SavedAnimal | null {
  if (typeof scene.animal !== 'number' || !Number.isFinite(scene.animal)) return null
  const place = placeOf(scene.animal)
  if (place < 0) return null
  const seed = (v: unknown) => (typeof v === 'number' && Number.isInteger(v) && Math.abs(v) < 2 ** 31 ? v : 0)
  if (scene.inv === 1) {
    const base = scene.base === -1 ? -1 : placeOf(seed(scene.base)), dice = seed(scene.dice)
    if (base >= 0 || (scene.base === -1 && dice > 0)) {
      const edits: Edits = {}
      for (const gene of GENES) { const v = seed(scene[GENE_KEY[gene]]); if (v) edits[gene] = v }
      return { place, invented: { base, dice, edits } }
    }
  }
  return { place, invented: null }
}
