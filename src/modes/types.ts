// The contract between the app and its modes (Explore, Garden, Room, Grow). The app owns the palette, its shares, undo,
// files, export and help; a mode owns its stage and its own controls. Modes are plain TypeScript that draw into the
// element they are given, so the same code can later run in other apps (Voronoi Studio, Line Growth) with another host.
import type { Gamut, Oklch, Swatch, Vision } from '../engine'

export type ModeId = 'explore' | 'garden' | 'room' | 'grow'

/** The gamut wall: the most chroma a colour can have at a lightness and hue (the screen in RGB mode, the press in CMYK). */
export interface ModeWall {
  readonly label: string
  cMax(l: number, h: number): number
}

/** Room the app's floating panels take at each edge of the window, in CSS pixels. Modes keep their own controls clear. */
export interface Insets {
  readonly top: number; readonly right: number; readonly bottom: number; readonly left: number
  /** How much the dock takes from the right when it sits beside the view (a phone held sideways), not under it; else 0. */
  readonly side?: number
}

export interface ModeState {
  readonly colors: readonly Swatch[]
  /** One share per colour, adding up to 1: how much of the picture each colour gets. */
  readonly shares: readonly number[]
  /** The ratio preset the shares came from, or null when the user dragged them. */
  readonly ratio: string | null
  readonly selected: number
  readonly locked: readonly boolean[]
  readonly gamut: Gamut
  readonly wall: ModeWall
  readonly vision: Vision
  readonly squint: boolean
  readonly dark: boolean
  readonly reducedMotion: boolean
  readonly insets: Insets
}

export interface ModeHost {
  select(index: number): void
  /** A drag of colour `index`: begin, any number of moves, then end. The whole drag is one undo step. */
  begin(): void
  move(index: number, lch: Oklch): void
  end(index: number, text: string): void
  /** One change to one colour, one undo step. */
  setColor(index: number, lch: Oklch, text: string): void
  /**
   * Replace the palette (and its shares, when given), one undo step. Calls with the same `group` close together (one
   * drag on a wheel) are one step. Asks first when the colours were the user's own (opened from a file or pasted).
   */
  setPalette(colors: readonly Oklch[], shares: readonly number[] | null, text: string, group?: string): void
  /** New shares. Calls with the same `group` close together are one undo step (one drag). */
  setShares(shares: readonly number[], text: string, group?: string): void
  /** Add a colour to the palette (up to the most it holds). */
  keep(lch: Oklch, text: string): void
  /** The share each colour really covers in the mode's picture, shown under the palette bar; null hides it. */
  achieved(shares: readonly number[] | null, label?: string): void
  /** A short message that fades. */
  status(text: string): void
}

export interface ModeView {
  /** Called whenever the state changes (palette, shares, look, insets). */
  update(state: ModeState): void
  /** A key the app did not use. Return true when the mode used it. */
  key?(e: KeyboardEvent): boolean
  destroy(): void
}

/** What a mode is, for the switcher and its info card. */
export interface ModeInfo {
  readonly id: ModeId
  readonly label: string
  /** The switcher's tooltip. */
  readonly tip: string
  /** The info card: what you do here and what you learn (HTML, trusted, written by us). */
  readonly about: string
  /** The mode's own keys, for the help dialog. */
  readonly keys: readonly (readonly [string, string])[]
}

export type MountMode = (el: HTMLElement, host: ModeHost, state: ModeState) => ModeView
