// The studio's state as a pure reducer: palette, recipe, locks, view settings, undo history and the "what changed" log.
// Everything random comes in with the action (a new seed), so the reducer is deterministic and testable.
import type { VarId } from './frame/variations'
import type { Wall } from './lib/wall'
import { applyCurves, CURVE_CHANNELS, deltaEOK, generate, makeSwatch, normalShares, oklchToOklab, NOTE_NAMES, noteOfHue, ratioPreset, renamed, RULE_NAMES, valueOf, type Curves, type Gamut, type Oklch, type RatioId, type Recipe, type Station, type Swatch, type Vision } from './engine'

/** The modes (full-screen stages) and the two palette views from 0.1. */
export type View = 'explore' | 'garden' | 'room' | 'grow' | 'previews' | 'bench'
export type ModeView = 'explore' | 'garden' | 'room' | 'grow'
export const isModeView = (v: View): v is ModeView => v === 'explore' || v === 'garden' || v === 'room' || v === 'grow'
export type Mode = 'rgb' | 'cmyk'

export interface Palette {
  readonly colors: readonly Swatch[]
  readonly locked: readonly boolean[]
  readonly recipe: Recipe
  readonly name: string
  /** Colours opened from a file or pasted, not made by the recipe: replacing them asks first. */
  readonly opened?: boolean
  /** Composition: each colour's share of the area, adding up to 1; null means equal. */
  readonly shares?: readonly number[] | null
  /** The preset that made the shares; it is applied again when the colours change (a shuffle keeps 60 · 30 · 10). */
  readonly ratio?: RatioId | null
  /** Hand changes since the recipe last made these colours (drags, picks, kept colours, a Garden child). The recipe
   *  card says so, so it never claims the rule made colours it didn't. A shuffle or a recipe change resets it. */
  readonly changes?: number
  /** The scene that made these colours (a source and its knobs), so Undo and a reload put the scene back too. */
  readonly scene?: SceneRef | null
  /** True while the colours are exactly what a scene handed over: no variation kept, no colour or share edited, nothing
   *  opened or made by a rule since. Switching scene replaces such a palette; any other palette stays. Locks and the
   *  press fit do not change it (they are not edits). */
  readonly fromScene?: boolean
  /** Kept variations that stay on (the chips above the strip): the next scene palette gets them too. They are part of the
   *  palette, so Undo takes the chip off with the colours. Not saved: a reload turns them off. */
  readonly chips?: readonly VarId[]
  /** True while the only changes to a scene's own colours are kept variations, so one more can stay on as well. */
  readonly varied?: boolean
  /** The person chose how many colours (− and + under the strip, or "6 colours"): the next scenes and rules give as
   *  many. It is part of the palette, so Undo and a reload bring it back too. */
  readonly counted?: boolean
  /** The curves on this palette and the colours they started from. The colours above are always worked out from these,
   *  so taking a curve off gives the start back. Any change by hand makes a new start: the curves go, the colours stay. */
  readonly curves?: PaletteCurves | null
  /** Mood flow's path as it was with these colours, so Undo puts the path back with them. Saved beside the palette, not in it. */
  readonly mood?: readonly Station[] | null
}

/** Curves, with the untouched palette they shape. */
export interface PaletteCurves {
  readonly set: Curves
  readonly base: readonly Swatch[]
  readonly shares: readonly number[] | null
  readonly ratio: RatioId | null
}

/** Where a palette came from: a source's id and its knobs (the sun's height, the season, the temperature). */
export interface SceneRef { readonly source: string; readonly knobs: Readonly<Record<string, number>> }

/** The shares a preset gives these colours (null if the preset is unknown, so the caller falls back to equal). */
const presetShares = (id: RatioId, colors: readonly Swatch[]): number[] | null => ratioPreset(id)?.make(colors.map((c) => c.lch)) ?? null
/** The most colours a palette holds; keeping one more is refused with a reason. */
export const MAX_COLORS = 12
/** Each colour's share, always one per colour and adding up to 1. */
export function sharesOf(p: Palette): number[] {
  const n = p.colors.length
  return p.shares && p.shares.length === n ? normalShares(p.shares) : Array.from({ length: n }, () => 1 / Math.max(1, n))
}
/** Shares for a new set of colours: the preset again if there is one, the old shares if the count is the same, else equal. */
function carryShares(colors: readonly Swatch[], keep: Palette | undefined): Pick<Palette, 'shares' | 'ratio'> {
  if (keep?.ratio) return { shares: presetShares(keep.ratio, colors), ratio: keep.ratio }
  if (keep?.shares && keep.shares.length === colors.length) return { shares: keep.shares, ratio: null }
  return { shares: null, ratio: null }
}
/** The recipe's count follows the palette, so a shuffle after keeping a colour keeps the count. */
const countTo = (r: Recipe, n: number): Recipe => (r.rule === 'accent' ? r : { ...r, n })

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
  | { type: 'shares'; shares: readonly number[] | null; ratio: RatioId | null; at: number; text: string; group?: string }
  /** Shape the palette with curves (value, hue, chroma, share), always from the colours it started with. */
  | { type: 'curves'; set: Curves; at: number; text: string; group?: string; wall?: (l: number, h: number) => number }
  | { type: 'step-scene'; before: SceneRef; scene: SceneRef; text: string; at: number }
  | {
    type: 'set-palette'; colors: readonly Oklch[]; shares: readonly number[] | null; at: number; text: string; group?: string; fit?: Fit
    /** Locked colours stay: each takes the place of the nearest new colour (keeping that colour's share). */
    keepLocked?: boolean
    /** The scene that made the colours, stored with them. */
    scene?: SceneRef | null
    /** The person chose this number of colours (left out: as before). */
    counted?: boolean
    /** A variation kept on a scene: the ones that are on now, this one too. */
    chips?: readonly VarId[]
    /** The end of a drag: the next change starts a new undo step even if it comes quickly. */
    close?: boolean
    /** Not a hand edit (fitting colours to the press): the palette stays a scene's own if it was one. */
    edit?: false
    /** The Mood flow path that made the colours, stored with them. */
    mood?: readonly Station[] | null
    /** A new scene with the same colours (a pattern's gene changed) is still its own undo step. */
    step?: boolean
  }
  | { type: 'keep'; lch: Oklch; at: number; text: string; fit?: Fit }
  | { type: 'remove'; index: number; at: number }
  /** Let scenes and rules choose the number of colours again. The colours stay. */
  | { type: 'free-count' }
  /** Turn one kept variation off for the next drag. The colours stay. */
  | { type: 'drop-chip'; id: VarId }
  /** Forget the undo history (the first visit's opening scene is where history starts). */
  | { type: 'clear-history' }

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

export function makePalette(recipe0: Recipe, gamut: Gamut, keep?: Palette, fit?: Fit): Palette {
  // A locked colour is never dropped: fewer Colours than the last locked one keeps the palette that long, and the
  // accent set's five come first, then any colour kept after them.
  const lastLocked = keep ? keep.locked.lastIndexOf(true) : -1
  const recipe = recipe0.rule !== 'accent' && lastLocked + 1 > recipe0.n ? { ...recipe0, n: lastLocked + 1 } : recipe0
  const locked = Array.from({ length: recipe.rule === 'accent' ? 5 : recipe.n }, (_, i) => keep?.locked[i] ?? false)
  const lockedSwatches = locked.map((on, i) => (on ? keep?.colors[i] ?? null : null))
  let colors = generate(recipe, gamut, lockedSwatches)
  if (fit) colors = renamed(colors.map((c, i) => (lockedSwatches[i] ? c : makeSwatch(fit(c.lch), gamut, '', c.role))), lockedSwatches)
  const extra = recipe.rule === 'accent' && keep ? keep.colors.filter((_, i) => i >= 5 && keep.locked[i]) : []
  colors = [...colors, ...extra]
  return { colors, locked: [...locked.slice(0, colors.length - extra.length), ...extra.map(() => true)], recipe, name: keep?.name ?? '', ...carryShares(colors, keep) }
}

export function initialState(palette?: Palette, gamut: Gamut = 'srgb'): StudioState {
  return {
    palette: palette ?? makePalette(DEFAULT_RECIPE, gamut),
    gamut, mode: 'rgb', selected: 0, vision: 'normal', squint: false, view: 'explore', past: [], future: [], log: [], held: null, group: null,
  }
}

export const VIEWS: readonly View[] = ['explore', 'garden', 'room', 'grow', 'previews', 'bench']
/** A saved view: 0.1's 3D, Top and Side views all live in Explore now; anything unknown opens Explore. */
export const viewFrom = (v: unknown): View => VIEWS.find((x) => x === v) ?? 'explore'
const logged = (s: StudioState, text: string, at: number): readonly LogEntry[] => [{ text, at }, ...s.log].slice(0, LOG)
/** Replaces the newest log line: a grouped edit keeps one line that follows it. */
const relogged = (s: StudioState, text: string, at: number): readonly LogEntry[] => [{ text, at }, ...s.log.slice(1)].slice(0, LOG)
const snap = (s: StudioState): Snapshot => ({ palette: s.palette, gamut: s.gamut })
const nameAt = (p: Palette, i: number) => p.colors[i]?.name ?? `Colour ${i + 1}`
const sameColors = (a: Palette, b: Palette) => a.colors.length === b.colors.length && a.colors.every((c, i) => c.hex === b.colors[i]?.hex && c.lch.l === b.colors[i]?.lch.l && c.lch.c === b.colors[i]?.lch.c)
const sameShares = (a: Palette, b: Palette) => { const x = sharesOf(a), y = sharesOf(b); return x.length === y.length && x.every((v, i) => Math.abs(v - (y[i] ?? -1)) < 1e-9) }
/** A pending drag or nudge run becomes an undo step, if it changed anything. */
function settle(s: StudioState): StudioState {
  if (!s.held) return s
  if (s.held.gamut === s.gamut && sameColors(s.held.palette, s.palette)) return { ...s, held: null }
  return { ...s, held: null, past: [s.held, ...s.past].slice(0, HISTORY), future: [] }
}
const remember = (s: StudioState): Pick<StudioState, 'past' | 'future' | 'held' | 'group'> =>
  ({ past: [snap(s), ...settle(s).past].slice(0, HISTORY), future: [], held: null, group: null })
/** The same control again within GROUP_MS: no new undo step. A scene drag ("scene-<source>-<n>", one key per drag or key
 *  run) and a drag on Mood flow's pad ("drag-<n>") stay one step however long they pause. */
const grouped = (s: StudioState, key: string | undefined, at: number) => !!key && s.group?.key === key && (/^(scene|drag)-/.test(key) || at - s.group.at < GROUP_MS) && !s.held
/** A value-series step is labelled with its value ("Value 57"); keep the label true when the colour moves. */
const restamp = (role: string | undefined, lch: Oklch, recipe?: Recipe, was?: Oklch): string | undefined => {
  if (!role) return role
  if (/^Value \d+$/.test(role)) return `Value ${Math.round(valueOf(lch))}`
  // A chord voice keeps its part ("Third") but its note name follows its hue: a walked root is no longer "A".
  const m = recipe?.rule === 'chord' ? /^(.+) · ([A-G][♯♭]?)( \(octave up\))?$/.exec(role) : null
  // A move that keeps the hue (a value nudge) keeps the name: rounding the stored hue could flip it to the next note.
  const sameHue = was && Number.isFinite(was.h) && Math.abs(((lch.h - was.h + 540) % 360) - 180) < 1e-3
  if (m && Number.isFinite(lch.h) && !sameHue) return `${m[1]} · ${NOTE_NAMES[noteOfHue(lch.h, recipe?.circle ?? 'fifths')] ?? ''}${m[3] ?? ''}`
  return role
}
const changed = (p: Palette): number => (p.changes ?? 0) + 1
/** Locking a shaped colour holds it as it is now: it becomes its own start, so the next curve does not send it back. */
const curvesAfterLock = (p: Palette, i: number): Pick<Palette, 'curves'> => (p.curves ? { curves: { ...p.curves, base: p.curves.base.map((c, j) => (j === i ? p.colors[i] ?? c : c)) } } : {})

/**
 * Fit locked colours into a new list: each locked colour takes the place of the nearest new colour (OKLab distance),
 * keeping that place's share; locked colours with no place left are added at the end with an average share.
 */
export function keepLocked(list: readonly Oklch[], shares: readonly number[] | null, old: Pick<Palette, 'colors' | 'locked'>): { list: Oklch[]; shares: number[] | null; fixed: (Swatch | null)[] } {
  const out = [...list]
  const fixed: (Swatch | null)[] = list.map(() => null)
  let sh = shares ? [...shares] : null
  old.colors.forEach((c, i) => {
    if (!old.locked[i]) return
    let bi = -1, bd = Infinity
    out.forEach((lch, j) => { if (fixed[j]) return; const d = deltaEOK(oklchToOklab(lch), oklchToOklab(c.lch)); if (d < bd) { bd = d; bi = j } })
    if (bi >= 0) { out[bi] = c.lch; fixed[bi] = c; return }
    if (out.length >= MAX_COLORS) return
    out.push(c.lch); fixed.push(c)
    if (sh) { const avg = 1 / out.length; sh = [...sh.map((v) => v * (1 - avg)), avg] }
  })
  return { list: out, shares: sh, fixed }
}

/** Keep a dragged colour inside the gamut: chroma stops at the wall for its lightness and hue. */
export function clampToWall(lch: Oklch, wall: Pick<Wall, 'cMax'>): { lch: Oklch; atWall: boolean } {
  const l = Math.min(0.995, Math.max(0.005, lch.l))
  const h = Number.isFinite(lch.h) ? ((lch.h % 360) + 360) % 360 : 0
  const w = wall.cMax(l, h)
  const c = Math.max(0, lch.c)
  return c > w ? { lch: { l, c: w, h }, atWall: true } : { lch: { l, c, h: c < 1e-4 && !Number.isFinite(lch.h) ? NaN : h }, atWall: false }
}

/** Actions that never count as editing the colours: the scene's hand-over, a palette loaded whole (it says itself where it is from), history, the gamut and the press mode. */
const NOT_EDITS = new Set<Action['type']>(['set-palette', 'load', 'step-scene', 'undo', 'redo', 'gamut', 'mode', 'lock', 'select', 'rename', 'vision', 'squint', 'view', 'free-count', 'drop-chip', 'clear-history', 'begin', 'cancel'])

export function reducer(s: StudioState, a: Action): StudioState {
  let t = reduce(s, a)
  // Mood flow's path stays with whatever comes next, so its map is the same after a variation; only history takes it back.
  if (s.palette.mood && t.palette.mood === undefined && a.type !== 'undo' && a.type !== 'redo') t = { ...t, palette: { ...t.palette, mood: s.palette.mood } }
  // Kept variations stay on for whatever comes next, and only history takes them back.
  if (s.palette.chips && t.palette.chips === undefined && a.type !== 'undo' && a.type !== 'redo') t = { ...t, palette: { ...t.palette, chips: s.palette.chips } }
  // Curves shape the colours they started from. A change by hand (a drag, a kept colour, dragged shares) is a new start.
  if (t.palette.curves && a.type !== 'curves' && t.palette.curves === s.palette.curves && (!sameColors(t.palette, s.palette) || !sameShares(t.palette, s.palette))) {
    t = { ...t, palette: { ...t.palette, curves: null } }
  }
  // Any other change to the colours or their shares makes the palette yours: the next scene will not replace it.
  if ((t.palette.fromScene || t.palette.varied) && !NOT_EDITS.has(a.type) && (!sameColors(t.palette, s.palette) || !sameShares(t.palette, s.palette))) {
    return { ...t, palette: { ...t.palette, fromScene: false, varied: false } }
  }
  return t
}

function reduce(s: StudioState, a: Action): StudioState {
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
      // Nothing changed: no undo step, and no group either, so the next real change gets its own step.
      if (sameColors(palette, s.palette)) return { ...s, palette: { ...s.palette, recipe }, group: null, log: logged(s, `${text} (no change)`, a.at) }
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
      colors[a.index] = { ...makeSwatch(a.lch, s.gamut, old.name, restamp(old.role, a.lch, s.palette.recipe, old.lch)) }
      // A move with no drag begun (an arrow-key nudge right after Undo) still starts its own undo step.
      return { ...s, held: s.held ?? snap(s), group: null, palette: { ...s.palette, colors }, selected: a.index }
    }
    case 'end': {
      // A click with no drag, or a drag that came back to where it began: no undo step and no log line.
      if (!s.held || (s.held.gamut === s.gamut && sameColors(s.held.palette, s.palette))) return { ...s, held: null }
      const t = settle(s)
      return { ...t, palette: { ...t.palette, colors: renamed(t.palette.colors, t.palette.colors.map((c, i) => (i === t.selected ? null : c))), changes: changed(t.palette) }, log: logged(t, a.text, a.at) }
    }
    case 'cancel':
      // A drag called off (a pinch began on a bead): back to where it started, with no undo step.
      return s.held ? { ...s, palette: s.held.palette, gamut: s.held.gamut, held: null } : s
    case 'set-color': {
      const colors = [...s.palette.colors]
      const old = colors[a.index]
      if (!old) return s
      colors[a.index] = makeSwatch(a.lch, s.gamut, '', restamp(old.role, a.lch, s.palette.recipe, old.lch))
      const named = renamed(colors, colors.map((c, i) => (i === a.index ? null : c)))
      return { ...s, ...remember(s), palette: { ...s.palette, colors: named, changes: changed(s.palette) }, selected: a.index, log: logged(s, a.text, a.at) }
    }
    case 'lock': {
      const locked = [...s.palette.locked]
      locked[a.index] = !locked[a.index]
      // A lock is its own undo step, so Undo after a lock takes back the lock, not the shuffle before it.
      return { ...s, ...remember(s), palette: { ...s.palette, locked, ...curvesAfterLock(s.palette, a.index) }, log: logged(s, `${nameAt(s.palette, a.index)} ${locked[a.index] ? 'locked' : 'unlocked'}`, a.at) }
    }
    case 'select':
      return a.index >= 0 && a.index < s.palette.colors.length ? { ...s, selected: a.index } : s
    case 'load':
      // The variations that are on now stay as they are: one that was on when the palette went to the shelf does not come back.
      // A file made in the other gamut brings its gamut along, in the same undo step.
      return { ...s, ...remember(s), palette: { ...a.palette, varied: false, chips: s.palette.chips ?? [] }, gamut: a.gamut ?? s.gamut, selected: 0, log: logged(s, a.text, a.at) }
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
    case 'shares': {
      const n = s.palette.colors.length
      const shares = a.shares && a.shares.length === n ? normalShares(a.shares) : null
      const palette = { ...s.palette, shares, ratio: a.ratio }
      const group = a.group ? { key: a.group, at: a.at } : null
      if (grouped(s, a.group, a.at)) return { ...s, palette, group, log: relogged(s, a.text, a.at) }
      if (sameShares(palette, s.palette) && palette.ratio === (s.palette.ratio ?? null)) return { ...s, group }
      return { ...s, ...remember(s), group, palette, log: logged(s, a.text, a.at) }
    }
    case 'curves': {
      const from: PaletteCurves = s.palette.curves ?? { set: a.set, base: s.palette.colors, shares: s.palette.shares ?? null, ratio: s.palette.ratio ?? null }
      const on = CURVE_CHANNELS.some((k) => a.set[k].law !== 'own')
      const r = applyCurves(from.base.map((c) => c.lch), from.shares, a.set, { gamut: s.gamut, locked: s.palette.locked, ...(a.wall ? { wall: a.wall } : {}) })
      const kept = from.base.map((c, i) => (r.colors[i] === c.lch ? c : null))
      const colors = renamed(from.base.map((c, i) => kept[i] ?? makeSwatch(r.colors[i] ?? c.lch, s.gamut, '', restamp(c.role, r.colors[i] ?? c.lch, s.palette.recipe, c.lch))), kept)
      const palette: Palette = { ...s.palette, colors, shares: r.shares, ratio: a.set.share.law === 'own' ? from.ratio : null, curves: on ? { ...from, set: a.set } : null }
      const group = a.group ? { key: a.group, at: a.at } : null
      if (grouped(s, a.group, a.at)) return { ...s, palette, group, log: relogged(s, a.text, a.at) }
      // A slider that moves nothing yet (a law at strength 0) is kept, without an undo step.
      if (sameColors(palette, s.palette) && sameShares(palette, s.palette)) return { ...s, palette, group: null }
      return { ...s, ...remember(s), group, palette: { ...palette, changes: changed(s.palette) }, log: logged(s, a.text, a.at) }
    }
    case 'free-count':
      return s.palette.counted ? { ...s, palette: { ...s.palette, counted: false } } : s
    case 'drop-chip':
      return s.palette.chips?.includes(a.id) ? { ...s, palette: { ...s.palette, chips: s.palette.chips.filter((x) => x !== a.id) } } : s
    case 'clear-history':
      return { ...s, past: [], future: [], log: [], held: null, group: null }
    case 'set-palette': {
      // A mode hands over a whole palette (a Garden child, a wheel scheme, colours levelled to one value).
      const list = a.colors.slice(0, MAX_COLORS)
      if (list.length < 2) return { ...s, log: logged(s, 'A palette needs at least two colours', a.at) }
      const kept = a.keepLocked ? keepLocked(list, a.shares, s.palette) : { list, shares: a.shares, fixed: list.map(() => null) }
      const made = kept.list.map((lch, j) => kept.fixed[j] ?? makeSwatch(a.fit ? a.fit(lch) : lch, s.gamut))
      const colors = renamed(made, kept.fixed)
      // Shares follow the colours that fit: a longer list than MAX_COLORS drops the extra shares and rescales the rest.
      const sh = kept.shares && kept.shares.length >= colors.length ? kept.shares.slice(0, colors.length) : null
      const palette: Palette = {
        colors, locked: kept.fixed.map((f) => !!f), recipe: countTo(s.palette.recipe, colors.length), name: s.palette.name, changes: s.palette.changes ?? 0,
        scene: a.scene === undefined ? s.palette.scene ?? null : a.scene,
        fromScene: a.scene ? true : a.edit === false ? !!s.palette.fromScene : false,
        counted: a.counted ?? !!s.palette.counted,
        varied: a.chips ? true : a.edit === false ? !!s.palette.varied : false,
        ...(a.chips ? { chips: a.chips } : {}),
        ...(a.mood ? { mood: a.mood } : {}),
        // No shares given: the user's shares stay when the count does (a preset is re-applied to the new colours).
        ...(sh ? { shares: normalShares(sh), ratio: null } : carryShares(colors, s.palette)),
      }
      const group = a.group && !a.close ? { key: a.group, at: a.at } : null
      const selected = Math.min(s.selected, colors.length - 1)
      if (grouped(s, a.group, a.at)) return { ...s, palette, group, selected, log: relogged(s, a.text, a.at) }
      // The same palette again (a second tap on the same spot): no new undo step, but the scene still follows.
      // A closed group stays closed: a late echo of the same colours must not reopen it and swallow the next drag.
      const sceneMoved = !!a.step && JSON.stringify(palette.scene ?? null) !== JSON.stringify(s.palette.scene ?? null)
      if (sameColors(palette, s.palette) && sameShares(palette, s.palette) && !sceneMoved) return { ...s, group: s.group ? group : null, palette: { ...s.palette, scene: palette.scene ?? null, fromScene: palette.fromScene, counted: palette.counted, varied: palette.varied, ...(a.chips ? { chips: a.chips } : {}), ...(a.mood ? { mood: a.mood } : {}) } }
      return { ...s, ...remember(s), group, palette: { ...palette, changes: changed(s.palette) }, selected, log: logged(s, a.text, a.at) }
    }
    case 'step-scene': {
      // The scene moved under the same palette: the step before it remembers where the scene was.
      const from: StudioState = { ...s, palette: { ...s.palette, scene: a.before } }
      return { ...s, ...remember(from), group: null, palette: { ...s.palette, scene: a.scene, changes: changed(s.palette) }, log: logged(s, a.text, a.at) }
    }
    case 'keep': {
      // A colour picked from a view joins the palette, locked, so a shuffle keeps it.
      const n = s.palette.colors.length
      if (n >= MAX_COLORS) return { ...s, log: logged(s, `A palette holds ${MAX_COLORS} colours; remove one to keep another`, a.at) }
      const sw = makeSwatch(a.fit ? a.fit(a.lch) : a.lch, s.gamut)
      const colors = renamed([...s.palette.colors, sw], [...s.palette.colors, null])
      const old = s.palette.shares && s.palette.shares.length === n ? normalShares(s.palette.shares) : null
      const shares = s.palette.ratio ? presetShares(s.palette.ratio, colors) : old ? [...old.map((x) => (x * n) / (n + 1)), 1 / (n + 1)] : null
      const palette: Palette = { ...s.palette, colors, locked: [...s.palette.locked, true], recipe: countTo(s.palette.recipe, n + 1), shares, ratio: s.palette.ratio ?? null, changes: changed(s.palette) }
      return { ...s, ...remember(s), palette, selected: n, log: logged(s, a.text, a.at) }
    }
    case 'remove': {
      const n = s.palette.colors.length
      if (n <= 2 || a.index < 0 || a.index >= n) return s
      const gone = s.palette.colors[a.index]
      const colors = s.palette.colors.filter((_, i) => i !== a.index)
      const old = s.palette.shares && s.palette.shares.length === n ? s.palette.shares.filter((_, i) => i !== a.index) : null
      const shares = s.palette.ratio ? presetShares(s.palette.ratio, colors) : old ? normalShares(old) : null
      const palette: Palette = { ...s.palette, colors, locked: s.palette.locked.filter((_, i) => i !== a.index), recipe: countTo(s.palette.recipe, n - 1), shares, ratio: s.palette.ratio ?? null, changes: changed(s.palette) }
      return { ...s, ...remember(s), palette, selected: Math.min(s.selected, n - 2), log: logged(s, `Removed ${gone?.name ?? 'a colour'}`, a.at) }
    }
  }
}

/** A short line for the log after a drag: "Violet: value 46, chroma 0.12". */
export const describeColor = (sw: Swatch): string => `${sw.name}: value ${Math.round(valueOf(sw.lch))}, chroma ${sw.lch.c.toFixed(2)}${Number.isFinite(sw.lch.h) ? `, hue ${Math.round(sw.lch.h)}°` : ''}`
