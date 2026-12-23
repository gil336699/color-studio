// Shared shapes for Grow: the stage the patterns draw on, the paint (palette, shares and the colours on screen) they
// use, and the contract every pattern keeps.
import type { Oklch } from '../../../engine'

export type Lab = [number, number, number]

/**
 * The palette as the patterns see it. Everything is in palette order (index i is the palette's colour i), so shares
 * and the app's share bar line up. `order` is the value ramp: palette indices from the ground end (lightest, or
 * darkest with a dark ground) to the far end.
 */
export interface Paint {
  n: number
  colours: Oklch[]
  /** How much of the picture each colour should get; sums to 1. */
  shares: number[]
  order: number[]
  /** The colour with the most room (ties: the one nearest the ground end): the ground of area pictures. */
  ground: number
  /** Light or dark paper behind line pictures (a neutral, not a palette colour). */
  darkPaper: boolean
  /** Fields in flat steps rather than smooth blends. */
  steps: boolean
  /** Bumps when colours, shares, order or steps change. */
  version: number
  /** The colours on screen now, after the lens (squint, see as) and any fade, in OKLab. */
  shown: Lab[]
  /** Bumps every frame `shown` changes. */
  shownVersion: number
}

export interface Stage {
  w: number
  h: number
  dpr: number
  svg: SVGSVGElement
  gl: WebGL2RenderingContext | null
  paint: Paint
  /** Reduced motion: strokes and pebbles appear without animating in or out. */
  reduced: boolean
}

export interface Preset { id: string; label: string }

export interface Pattern {
  readonly id: string
  readonly label: string
  /** One line: what this pattern teaches about colour. */
  readonly caption: string
  /** What a tap or drag does. */
  readonly hint: string
  readonly kind: 'gl' | 'svg'
  /** Area pictures cover every pixel with palette colours; line pictures draw on neutral paper. */
  readonly picture: 'area' | 'line'
  readonly presets: readonly Preset[]
  preset: string
  /** Simulation steps done so far, for the step-rate readout. */
  steps: number
  show(on: boolean): void
  resize(): void
  /** Advance one frame's worth (boost > 1 for the Step button). */
  tick(boost: number): void
  /** Nothing left to grow until something changes (a tap, new paint): the caller may stop ticking. */
  settled?(): boolean
  draw(): void
  pointer(kind: 'down' | 'move' | 'up', x: number, y: number): void
  seed(): void
  clear(): void
  setPreset(id: string): void
  /** The paint changed (palette, shares, order): re-share colours. */
  recolour(): void
  /** The share of the picture (or of the line, for line pictures) each colour really covers, in palette order. */
  achieved(): number[] | null
  /** Free everything: GPU textures, buffers and programs, and the pattern's SVG nodes. */
  dispose(): void
}
