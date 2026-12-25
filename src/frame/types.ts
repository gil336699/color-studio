// The contract between the frame and its sources. A source is a law of nature with one knob (the sun's height, the
// season, the temperature) drawn full screen; it hands the frame a palette (colours with shares) whenever the knob moves.
// Sources are plain TypeScript that draw into the element they are given, like the modes, so other apps can host them.
import type { Oklch } from '../engine'
import type { Place } from '../nature/place'

/** A palette as sources and variations see it: colours and each colour's share of the picture (adding up to 1). */
export interface Pal { readonly colors: readonly Oklch[]; readonly shares: readonly number[] }

/** What a hold explains: a title, a small chart (trusted SVG written by us) and one or two sentences. */
export interface Why { readonly title: string; readonly svg: string; readonly text: string }

/** A source's knobs as plain numbers, saved with each palette so Undo and a reload put the scene back. */
export type Scene = Readonly<Record<string, number>>

export interface Source {
  readonly id: string
  readonly name: string
  /** One line shown on arrival: what to touch. */
  readonly hint: string
  /** `ui`: where the source's own controls go (beside the stage, so screen readers hear them). */
  mount(host: HTMLElement, frame: Frame, ui: HTMLElement): void
  show(on: boolean): void
  resize(): void
  /** Home and End on the stage: the first or the last place of the knob. */
  toEnd?(last: boolean): void
  /** Space: a new scene from the same source. A source without it (Picture) lets the frame run the generator. */
  renew?(): void
  /** Read the colours again from the same scene, because the number asked for changed (see `Frame.count`). */
  again?(): void
  /** Hold at (x, y), in window pixels: the picture and sentence that explain what is there. */
  why(x: number, y: number): Why | null
  /** Where the keyboard's "why" (Enter, H) opens, when that isn't the knob (Picture's knob is the animal walk). */
  whyAt?(): [number, number]
  /** + and − on the keyboard: a scene with a size (Picture) shrinks or grows it; 0 puts it back. */
  zoom?(dir: -1 | 0 | 1): void
  /** A natural gradient from this scene (top to bottom), if it has one. */
  gradient(): Oklch[] | null
  /** Colours on screen that the palette doesn't list (a coat's colour shift), for Make to offer. */
  extra?(): readonly Oklch[]
  /** "Say what you want": set the scene for a word (dusk, autumn, candle); returns a line to show, or null. */
  tune?(word: string): string | null
  /** Now: set the scene for this time and place (the real Sun, the season where you are), with the weather's air if
   *  asked for. Returns the line to show. */
  now?(t: Date, place: Place, air?: { mie: number; mist: number } | null): string
  /** The knobs now. */
  scene?(): Scene
  /** Put the knobs back (Undo, a reload) without handing the frame a new palette. */
  restore?(scene: Scene): void
  /** The one knob, for the keyboard and screen readers: its name, value, range, the value in words, and where it is on
   *  screen (so "why" can open there). A source with no knob (Picture) leaves this out. */
  knob?(): Knob | null
  /** Turn the knob one step with the keyboard (big: Shift held). Steps in a row become one undo step. */
  step?(dir: -1 | 1, big: boolean): void
  /** Draw the picture now, in the caller's task (a WebGL canvas can only be copied before the browser clears it). */
  drawNow?(): void
  /** True while the scene behind the glass is light (for the palette on screen), so dark mode can make the glass dense enough to read. */
  light?(shown: Pal): boolean
  destroy?(): void
}

export interface Knob { readonly label: string; readonly value: number; readonly min: number; readonly max: number; readonly text: string; readonly at: readonly [number, number]; /** What a screen reader says, if more than the text. */ readonly spoken?: string }

export interface Frame {
  /** A new palette from the scene. `quiet` while a knob is still moving: the whole drag becomes one undo step.
   *  `step`: the scene changed even if the colours didn't (a gene), so it is still its own undo step. */
  setPalette(p: Pal, quiet?: boolean, step?: boolean): void
  /** The scene changed but the palette did not (a gene, under your own colours): one undo step. `before` is the scene as
   *  it was, so Undo has somewhere to go back to even if the palette came from another source. */
  stepScene?(before: Scene): void
  /** One line that fades: what just happened, named after it happened. */
  whisper(text: string): void
  /** The palette on screen now. */
  readonly palette: Pal
  /** How many colours the person asked for, or null when the scene chooses. A scene that can find more or fewer colours
   *  in its own picture does; the frame then makes the number exact. */
  readonly count: number | null
  /** Called with the palette on screen (a hovered variation shows as a preview, then reverts). */
  /** Hear every palette shown (a preview too). Returns a function that stops listening. */
  listen(fn: (p: Pal, preview: boolean) => void): () => void
  /** The user asked for less motion. */
  readonly reduced: boolean
  /** True from the moment a hold opens its bubble until the finger lifts: letting go then must not act. */
  readonly holding: boolean
  /** The person did something a tip teaches ('walk', 'shrink'), so that tip can go. */
  did?(what: string): void
}
