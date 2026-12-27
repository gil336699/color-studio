// The shelf: palettes you keep, to look at side by side and to go back to. It lives in this browser (and in a file, if
// you save one). Pure, so it is tested; the page only stores the text and shows the cards.
import { parsePalette, toDoc, type Gamut, type Swatch } from '../engine'
import { RULES, type RuleId } from '../frame/rules'
import { MAX_COLORS, sharesOf, UNTITLED, type Palette } from '../state'
import { isScene, paletteFromDoc } from './palette-doc'
import { curvesOut, giveCurves } from './curves-doc'

export const SHELF_KEY = 'color-studio/shelf/v1'
export const SHELF_SCHEMA = 'color-studio/shelf'
export const SHELF_VERSION = 1
/** The most palettes on the shelf: more than anyone compares, few enough to draw at once and to store. */
export const MAX_KEPT = 60

export interface Kept {
  readonly id: string
  /** When it was kept, in ms. */
  readonly at: number
  /** The name on the card: typed by the person, or made from the scene, the rule or the colours. */
  readonly label: string
  readonly palette: Palette
  readonly gamut: Gamut
  /** The rule in use then, so New makes more like it. */
  readonly rule: RuleId
}

/** Same colours in the same order with the same room: the same palette, whatever its name, locks or scene. */
export function samePalette(a: Pick<Palette, 'colors' | 'shares'>, b: Pick<Palette, 'colors' | 'shares'>): boolean {
  if (a.colors.length !== b.colors.length) return false
  const x = sharesOf(a as Palette), y = sharesOf(b as Palette)
  // Files keep shares to four places and P3 colours to four too, so a palette read back is compared a little loosely.
  return a.colors.every((c, i) => c.hex.toLowerCase() === b.colors[i]!.hex.toLowerCase() && Math.abs(c.lch.c - b.colors[i]!.lch.c) < 0.003 && Math.abs(x[i]! - y[i]!) < 0.002)
}
export const findKept = (list: readonly Kept[], p: Pick<Palette, 'colors' | 'shares'>): Kept | undefined => list.find((k) => samePalette(k.palette, p))

/** A name nobody else on the shelf has: "Festival", then "Festival 2". */
export function freeLabel(list: readonly Kept[], label: string): string {
  const base = label.trim().slice(0, 80) || UNTITLED, taken = new Set(list.map((k) => k.label.toLowerCase()))
  if (!taken.has(base.toLowerCase())) return base
  for (let n = 2; ; n++) if (!taken.has(`${base} ${n}`.toLowerCase())) return `${base} ${n}`
}

/** A name from the colours: the two that stand out most, by chroma and room. */
export function colourLabel(p: Pick<Palette, 'colors' | 'shares'>): string {
  const sh = sharesOf(p as Palette)
  const loud = (c: Swatch, i: number) => c.lch.c * (0.4 + sh[i]!)
  const top = p.colors.map((c, i) => ({ c, k: loud(c, i) })).sort((a, b) => b.k - a.k).slice(0, 2).map((x) => x.c.name).filter(Boolean)
  return top.length === 2 ? `${top[0]} and ${top[1]!.toLowerCase()}` : top[0] ?? UNTITLED
}

/** Newest first. A full shelf refuses rather than dropping the oldest without a word. */
export function addKept(list: readonly Kept[], k: Kept): { list: readonly Kept[]; error?: string } {
  if (list.length >= MAX_KEPT) return { list, error: `The shelf holds ${MAX_KEPT} palettes. Take one off to keep another.` }
  return { list: [{ ...k, label: freeLabel(list, k.label) }, ...list] }
}
export const dropKept = (list: readonly Kept[], id: string): readonly Kept[] => list.filter((k) => k.id !== id)
/** Puts one back where it was (Undo in the shelf). */
export function putBack(list: readonly Kept[], k: Kept, index: number): readonly Kept[] {
  if (list.some((x) => x.id === k.id)) return list
  const next = [...list]
  next.splice(Math.min(index, next.length), 0, k)
  return next
}
export const renameKept = (list: readonly Kept[], id: string, label: string): readonly Kept[] => {
  const name = label.trim().slice(0, 80)
  return name ? list.map((k) => (k.id === id ? { ...k, label: name, palette: { ...k.palette, name } } : k)) : list
}

/** The shelf as text, for this browser and for a file. */
export function writeShelf(list: readonly Kept[]): string {
  return JSON.stringify({
    schema: SHELF_SCHEMA, version: SHELF_VERSION,
    palettes: list.map((k) => ({
      id: k.id, at: k.at, label: k.label, rule: k.rule, scene: k.palette.scene ?? null, fromScene: !!k.palette.fromScene, counted: !!k.palette.counted, curves: curvesOut(k.palette),
      palette: toDoc(k.palette.colors, { name: k.palette.name.trim() || UNTITLED, gamut: k.gamut, recipe: k.palette.recipe, locked: k.palette.locked, ...(k.palette.shares ? { shares: k.palette.shares } : {}) }),
    })),
  })
}
export const isShelf = (text: string): boolean => text.trimStart().startsWith('{') && text.includes(`"${SHELF_SCHEMA}"`)

/** Reads a shelf, each palette on its own: a damaged one is left out and counted, and the others still open. */
export function readShelf(text: string | null): { list: Kept[]; bad: number } {
  let raw: unknown
  try { raw = text ? (JSON.parse(text) as { schema?: unknown; palettes?: unknown }) : null } catch { return { list: [], bad: 0 } }
  const o = raw as { schema?: unknown; palettes?: unknown } | null
  if (!o || o.schema !== SHELF_SCHEMA || !Array.isArray(o.palettes)) return { list: [], bad: 0 }
  const list: Kept[] = [], ids = new Set<string>()
  let bad = 0
  for (const item of o.palettes as unknown[]) {
    const k = readKept(item)
    if (!k) { bad++; continue }
    if (list.length >= MAX_KEPT) { bad++; continue }
    const id = ids.has(k.id) ? `${k.id}-${list.length}` : k.id
    ids.add(id)
    list.push({ ...k, id })
  }
  return { list, bad }
}
function readKept(x: unknown): Kept | null {
  if (!x || typeof x !== 'object') return null
  const j = x as Record<string, unknown>
  try {
    const p = parsePalette(JSON.stringify(j.palette))
    if (!p.ok || p.doc.colors.length < 2 || p.doc.colors.length > MAX_COLORS) return null
    const at = typeof j.at === 'number' && Number.isFinite(j.at) ? j.at : 0
    const pal = giveCurves(paletteFromDoc(p.doc, 1, false), j.curves, p.doc.gamut)
    const scene = isScene(j.scene) ? j.scene : null
    const palette: Palette = { ...pal, scene, fromScene: j.fromScene === true && !!scene, counted: j.counted === true }
    return {
      id: typeof j.id === 'string' && j.id ? j.id.slice(0, 40) : `k${at}`, at, gamut: p.doc.gamut, palette,
      label: typeof j.label === 'string' && j.label.trim() ? j.label.trim().slice(0, 80) : colourLabel(palette),
      rule: RULES.find((r) => r.id === j.rule)?.id ?? 'natural',
    }
  } catch { return null }
}

/** Adds a shelf from a file: palettes already here are skipped, and nothing here is replaced. */
export function mergeShelf(list: readonly Kept[], more: readonly Kept[]): { list: readonly Kept[]; added: number; same: number; full: number } {
  let next = list, added = 0, same = 0, full = 0
  for (const k of [...more].reverse()) {
    if (findKept(next, k.palette)) { same++; continue }
    const id = next.some((x) => x.id === k.id) ? `${k.id}-${added}-${next.length}` : k.id
    const r = addKept(next, { ...k, id })
    if (r.error) { full++; continue }
    next = r.list
    added++
  }
  return { list: next, added, same, full }
}
