// The studio's state as a pure reducer: palette, recipe, locks, view settings, undo history and the "what changed" log.
// Everything random comes in with the action (a new seed), so the reducer is deterministic and testable.
import type { Wall } from './lib/wall'
import { generate, makeSwatch, renamed, RULE_NAMES, valueOf, type Gamut, type Oklch, type Recipe, type Swatch, type Vision } from './engine'

export type View = '3d' | 'top' | 'side' | 'previews' | 'bench'
export type Mode = 'rgb' | 'cmyk'

export interface Palette {
  readonly colors: readonly Swatch[]
  readonly locked: readonly boolean[]
  readonly recipe: Recipe
  readonly name: string
  /** Colours opened from a file or pasted, not made by the recipe: replacing them asks first. */
  readonly opened?: boolean
}

export interface LogEntry { readonly text: string; readonly at: number }

/** One undo step: the palette and the gamut it was made in. */
export interface Snapshot { readonly palette: Palette; readonly gamut: Gamut }

export interface StudioState {
  readonly palette: Palette
  readonly gamut: Gamut
  readonly mode: Mode
  readonly selected: number
  readonly vision: Vision
  readonly squint: boolean
  readonly view: View
  readonly past: readonly Snapshot[]
  readonly future: readonly Snapshot[]
  readonly log: readonly LogEntry[]
  /** Where a drag or a run of arrow-key nudges started; it becomes one undo step when the colours have changed. */
  readonly held: Snapshot | null
  /** The last slider or name edit, so a run of them (one drag, one word typed) is one undo step. */
  readonly group: { readonly key: string; readonly at: number } | null
}

export type Action =
  | { type: 'shuffle'; seed: number; at: number; fit?: Fit }
  | { type: 'recipe'; patch: Partial<Recipe>; at: number; text?: string; fit?: Fit; group?: string }
  | { type: 'begin' }
  | { type: 'move'; index: number; lch: Oklch }
  | { type: 'end'; at: number; text: string }
  | { type: 'cancel' }
  | { type: 'set-color'; index: number; lch: Oklch; at: number; text: string }
  | { type: 'lock'; index: number; at: number }
  | { type: 'select'; index: number }
  | { type: 'load'; palette: Palette; at: number; text: string; gamut?: Gamut }
  | { type: 'rename'; name: string; at: number }
  | { type: 'undo'; at: number }
  | { type: 'redo'; at: number }
  | { type: 'gamut'; gamut: Gamut; at: number }
  | { type: 'mode'; mode: Mode }
  | { type: 'vision'; vision: Vision }
  | { type: 'squint'; on: boolean }
  | { type: 'view'; view: View }

/** Moves a colour inside a smaller gamut (the press, in CMYK mode). */
export type Fit = (lch: Oklch) => Oklch

export const DEFAULT_RECIPE: Recipe = { rule: 'value-plan', seed: 255, n: 5 }
/** What files call a palette that has no name yet. */
export const UNTITLED = 'Untitled palette'
export const titleOf = (name: string): string => name.trim() || UNTITLED
const HISTORY = 100
const LOG = 30
/** Edits of the same control closer together than this are one undo step. */
export const GROUP_MS = 1200

export function makePalette(recipe: Recipe, gamut: Gamut, keep?: Palette, fit?: Fit): Palette {
  const locked = Array.from({ length: recipe.rule === 'accent' ? 5 : recipe.n }, (_, i) => keep?.locked[i] ?? false)
  const lockedSwatches = locked.map((on, i) => (on ? keep?.colors[i] ?? null : null))
  let colors = generate(recipe, gamut, lockedSwatches)
  if (fit) colors = renamed(colors.map((c, i) => (lockedSwatches[i] ? c : makeSwatch(fit(c.lch), gamut, '', c.role))), lockedSwatches)
  return { colors, locked: locked.slice(0, colors.length), recipe, name: keep?.name ?? '' }
}

export function initialState(palette?: Palette, gamut: Gamut = 'srgb'): StudioState {
  return {
    palette: palette ?? makePalette(DEFAULT_RECIPE, gamut),
    gamut, mode: 'rgb', selected: 0, vision: 'normal', squint: false, view: '3d', past: [], future: [], log: [], held: null, group: null,
  }
}

export const VIEWS: readonly View[] = ['3d', 'top', 'side', 'previews', 'bench']
const logged = (s: StudioState, text: string, at: number): readonly LogEntry[] => [{ text, at }, ...s.log].slice(0, LOG)
/** Replaces the newest log line: a grouped edit keeps one line that follows it. */
const relogged = (s: StudioState, text: string, at: number): readonly LogEntry[] => [{ text, at }, ...s.log.slice(1)].slice(0, LOG)
const snap = (s: StudioState): Snapshot => ({ palette: s.palette, gamut: s.gamut })
const nameAt = (p: Palette, i: number) => p.colors[i]?.name ?? `Colour ${i + 1}`
const sameColors = (a: Palette, b: Palette) => a.colors.length === b.colors.length && a.colors.every((c, i) => c.hex === b.colors[i]?.hex && c.lch.l === b.colors[i]?.lch.l && c.lch.c === b.colors[i]?.lch.c)
/** A pending drag or nudge run becomes an undo step, if it changed anything. */
function settle(s: StudioState): StudioState {
  if (!s.held) return s
  if (s.held.gamut === s.gamut && sameColors(s.held.palette, s.palette)) return { ...s, held: null }
  return { ...s, held: null, past: [s.held, ...s.past].slice(0, HISTORY), future: [] }
}
const remember = (s: StudioState): Pick<StudioState, 'past' | 'future' | 'held' | 'group'> =>
  ({ past: [snap(s), ...settle(s).past].slice(0, HISTORY), future: [], held: null, group: null })
/** The same control again within GROUP_MS: no new undo step. */
const grouped = (s: StudioState, key: string | undefined, at: number) => !!key && s.group?.key === key && at - s.group.at < GROUP_MS && !s.held
/** A value-series step is labelled with its value ("Value 57"); keep the label true when the colour moves. */
const restamp = (role: string | undefined, lch: Oklch): string | undefined => (role && /^Value \d+$/.test(role) ? `Value ${Math.round(valueOf(lch))}` : role)

/** Keep a dragged colour inside the gamut: chroma stops at the wall for its lightness and hue. */
export function clampToWall(lch: Oklch, wall: Pick<Wall, 'cMax'>): { lch: Oklch; atWall: boolean } {
  const l = Math.min(0.995, Math.max(0.005, lch.l))
  const h = Number.isFinite(lch.h) ? ((lch.h % 360) + 360) % 360 : 0
  const w = wall.cMax(l, h)
  const c = Math.max(0, lch.c)
  return c > w ? { lch: { l, c: w, h }, atWall: true } : { lch: { l, c, h: c < 1e-4 && !Number.isFinite(lch.h) ? NaN : h }, atWall: false }
}

export function reducer(s: StudioState, a: Action): StudioState {
  switch (a.type) {
    case 'shuffle': {
      const recipe = { ...s.palette.recipe, seed: a.seed }
      const palette = makePalette(recipe, s.gamut, s.palette, a.fit)
      // Nothing changed (every colour locked, or a rule with nothing left to shuffle): no undo step.
      if (sameColors(palette, s.palette)) return { ...s, palette: { ...s.palette, recipe }, log: logged(s, 'Shuffle: nothing to change', a.at) }
      const held = s.palette.locked.filter(Boolean).length
      return { ...s, ...remember(s), palette, log: logged(s, `Shuffled to seed ${a.seed}${held ? `, ${held} locked` : ''}`, a.at) }
    }
    case 'recipe': {
      const recipe = { ...s.palette.recipe, ...a.patch }
      const palette = makePalette(recipe, s.gamut, s.palette, a.fit)
      const text = a.text ?? (a.patch.rule ? `Rule: ${RULE_NAMES[recipe.rule]}` : 'Changed the recipe')
      const group = a.group ? { key: a.group, at: a.at } : null
      if (grouped(s, a.group, a.at)) return { ...s, palette, group, selected: Math.min(s.selected, palette.colors.length - 1), log: relogged(s, text, a.at) }
      if (sameColors(palette, s.palette)) return { ...s, palette: { ...s.palette, recipe }, group, log: logged(s, `${text} (no change)`, a.at) }
      return { ...s, ...remember(s), group, palette, selected: Math.min(s.selected, palette.colors.length - 1), log: logged(s, text, a.at) }
    }
    case 'begin': {
      const t = settle(s)
      return { ...t, held: snap(t), group: null }
    }
    case 'move': {
      const colors = [...s.palette.colors]
      const old = colors[a.index]
      if (!old) return s
      colors[a.index] = { ...makeSwatch(a.lch, s.gamut, old.name, restamp(old.role, a.lch)) }
      // A move with no drag begun (an arrow-key nudge right after Undo) still starts its own undo step.
      return { ...s, held: s.held ?? snap(s), group: null, palette: { ...s.palette, colors }, selected: a.index }
    }
    case 'end': {
      // A click with no drag, or a drag that came back to where it began: no undo step and no log line.
      if (!s.held || (s.held.gamut === s.gamut && sameColors(s.held.palette, s.palette))) return { ...s, held: null }
      const t = settle(s)
      return { ...t, palette: { ...t.palette, colors: renamed(t.palette.colors, t.palette.colors.map((c, i) => (i === t.selected ? null : c))) }, log: logged(t, a.text, a.at) }
    }
    case 'cancel':
      // A drag called off (a pinch began on a bead): back to where it started, with no undo step.
      return s.held ? { ...s, palette: s.held.palette, gamut: s.held.gamut, held: null } : s
    case 'set-color': {
      const colors = [...s.palette.colors]
      const old = colors[a.index]
      if (!old) return s
      colors[a.index] = makeSwatch(a.lch, s.gamut, '', restamp(old.role, a.lch))
      const named = renamed(colors, colors.map((c, i) => (i === a.index ? null : c)))
      return { ...s, ...remember(s), palette: { ...s.palette, colors: named }, selected: a.index, log: logged(s, a.text, a.at) }
    }
    case 'lock': {
      const locked = [...s.palette.locked]
      locked[a.index] = !locked[a.index]
      // A lock is its own undo step, so Undo after a lock takes back the lock, not the shuffle before it.
      return { ...s, ...remember(s), palette: { ...s.palette, locked }, log: logged(s, `${nameAt(s.palette, a.index)} ${locked[a.index] ? 'locked' : 'unlocked'}`, a.at) }
    }
    case 'select':
      return a.index >= 0 && a.index < s.palette.colors.length ? { ...s, selected: a.index } : s
    case 'load':
      // A file made in the other gamut brings its gamut along, in the same undo step.
      return { ...s, ...remember(s), palette: a.palette, gamut: a.gamut ?? s.gamut, selected: 0, log: logged(s, a.text, a.at) }
    case 'rename': {
      const name = a.name.slice(0, 80)
      if (name === s.palette.name) return s
      const text = name.trim() ? `Named the palette: ${name.trim()}` : 'Cleared the palette name'
      const group = { key: 'rename', at: a.at }
      if (grouped(s, 'rename', a.at)) return { ...s, group, palette: { ...s.palette, name }, log: relogged(s, text, a.at) }
      return { ...s, ...remember(s), group, palette: { ...s.palette, name }, log: logged(s, text, a.at) }
    }
    case 'undo': {
      const t = settle(s)
      const [prev, ...rest] = t.past
      if (!prev) return t
      return { ...t, palette: prev.palette, gamut: prev.gamut, past: rest, future: [snap(t), ...t.future].slice(0, HISTORY), group: null, selected: Math.min(t.selected, prev.palette.colors.length - 1), log: logged(t, 'Undo', a.at) }
    }
    case 'redo': {
      const t = settle(s)
      const [next, ...rest] = t.future
      if (!next) return t
      return { ...t, palette: next.palette, gamut: next.gamut, future: rest, past: [snap(t), ...t.past].slice(0, HISTORY), group: null, selected: Math.min(t.selected, next.palette.colors.length - 1), log: logged(t, 'Redo', a.at) }
    }
    case 'gamut': {
      if (a.gamut === s.gamut) return s
      // Colours stay where they are when they fit; in a smaller gamut they are fitted to its wall.
      const colors = renamed(s.palette.colors.map((c) => makeSwatch(c.lch, a.gamut, c.name, c.role)), s.palette.colors)
      const moved = colors.filter((c, i) => c.hex !== s.palette.colors[i]?.hex || Math.abs(c.lch.c - (s.palette.colors[i]?.lch.c ?? 0)) > 1e-4).length
      const text = a.gamut === 'p3' ? 'Gamut: Display P3, about a third more colour than sRGB' : `Gamut: sRGB${moved ? `, ${moved} colour${moved > 1 ? 's' : ''} pulled in to its wall` : ''}`
      return { ...s, ...remember(s), gamut: a.gamut, palette: { ...s.palette, colors }, log: logged(s, text, a.at) }
    }
    case 'mode':
      return { ...s, mode: a.mode }
    case 'vision':
      return { ...s, vision: a.vision }
    case 'squint':
      return { ...s, squint: a.on }
    case 'view':
      return { ...s, view: a.view }
  }
}

/** A short line for the log after a drag: "Violet: value 46, chroma 0.12". */
export const describeColor = (sw: Swatch): string => `${sw.name}: value ${Math.round(valueOf(sw.lch))}, chroma ${sw.lch.c.toFixed(2)}${Number.isFinite(sw.lch.h) ? `, hue ${Math.round(sw.lch.h)}°` : ''}`
