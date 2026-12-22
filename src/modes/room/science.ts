// The "Feel it" experiments: which colours each one shows and what it says afterwards. Pure, so the choices can be
// tested. Experiments never change the palette; "Try another" turns a local hue.
import { looksLikeIsRough, looksLikeOf, mul, nameOf, oklabToOklch, oklabToXyz, oklchToOklab, valueOf, xyzToOklab, type Oklch } from '../../engine'
import { clamp, wrap } from '../shared/kit'
import type { CMax } from './walk'

// ---- Afterimage: stare at a vivid colour, then at grey, and see roughly the opposite hue. ----

/** Seconds to stare before the grey. */
export const STARE_SECONDS = 15
/** The grey the eyes rest on after staring. */
export const AFTER_GREY: Oklch = { l: 0.82, c: 0, h: 0 }

/** The colour to stare at: yours when it is vivid enough, else a vivid colour of the same hue. */
export function afterimageSource(base: Oklch, cMax: CMax): Oklch {
  if (base.c >= 0.1) return { ...base }
  const l = 0.65
  return { l, c: cMax(l, base.h) * 0.9, h: base.h }
}

// Cone responses (Hunt–Pointer–Estévez, normalised to D65), the usual space for von Kries adaptation, and its inverse.
const HPE = [[0.4002, 0.7076, -0.0808], [-0.2263, 1.1653, 0.0457], [0, 0, 0.9182]] as const
const HPE_INV = [[1.86007, -1.12948, 0.2199], [0.36122, 0.6388, -0.00001], [0, 0, 1.08909]] as const
/** How far the eyes adapt to the stared-at colour in 15 seconds: partly, not fully. */
export const ADAPTED = 0.6

/**
 * The colour the afterimage roughly looks like, from tired cones (von Kries): each cone type's gain drops in
 * proportion to how much the stared-at colour excited it, so the grey afterwards excites it less than the others.
 * Red's ghost comes out cyan-like and blue's a warm tan. For the usual vivid colours this lands within about 7° of
 * the opposite OKLCH hue, but it follows the cones, not a wheel. Shown pale, as afterimages are.
 */
export function ghostOf(src: Oklch): Oklch {
  const s = mul(HPE, oklabToXyz(oklchToOklab(src))), g = mul(HPE, oklabToXyz(oklchToOklab(AFTER_GREY)))
  const seen = [0, 1, 2].map((i) => { const gi = g[i] as number, a = ADAPTED * (s[i] as number) + (1 - ADAPTED) * gi; return (gi * gi) / Math.max(1e-6, a) }) as [number, number, number]
  const p = oklabToOklch(xyzToOklab(mul(HPE_INV, seen)))
  return { l: 0.8, c: Math.min(0.08, p.c), h: wrap(p.h) }
}

export const STARE_TEXT = 'Keep your eyes on the dot for 15 seconds. Try not to blink.'

export function afterimageText(src: Oklch): string {
  const ghost = nameOf(ghostOf(src)).toLowerCase()
  return `Keep looking at the dot. The faint colour you see is made by your own eyes: roughly the opposite of ${nameOf(src).toLowerCase()}. The ghost is close to ${ghost}. The cones that took in the colour got tired, so for a moment the grey looks tinted the other way. Red's ghost is cyan-like, not the painter's green (Witzel 2025). The ghost named here is estimated from how much each kind of cone tired.`
}

// ---- One chip, two rooms (Albers): the same colour looks different on two grounds. ----

/** Degrees "Try another" turns the hue. */
export const ALBERS_TURN = 67

export interface Albers { readonly chip: Oklch; readonly left: Oklch; readonly right: Oklch }

/** One mid chip, a light ground with its hue turned one way and a dark ground turned the other, all inside the wall. */
export function albersColors(base: Oklch, cMax: CMax): Albers {
  const l = clamp(base.l, 0.5, 0.7)
  const chip: Oklch = { l, c: Math.min(base.c, 0.09, cMax(l, base.h)), h: base.h }
  const ground = (gl: number, h: number): Oklch => ({ l: gl, c: Math.min(0.1, cMax(gl, h)), h })
  return { chip, left: ground(0.88, wrap(base.h + 100)), right: ground(0.32, wrap(base.h - 100)) }
}

export const ALBERS_ASK = 'Are the two small squares the same colour?'

/** The answer, as trusted HTML (the book title is in italics). `said` is "Yes." or "Most people say so." */
export const albersText = (said: string): string =>
  `${said} They are the same colour: watch the bridge join them. The room around a colour changes how it looks. A light ground makes it look darker, a dark ground lighter, and each ground pushes its hue away (simultaneous contrast; Josef Albers, <i>Interaction of Color</i>, 1963).`

// ---- Which is lighter? Match a grey to a vivid colour by eye, then compare with its measured value. ----

/** Degrees "Try another hue" turns the hue. */
export const HK_TURN = 97

/** The vivid colour to match: your hue at a mid lightness, as vivid as the wall allows. */
export function hkColor(base: Oklch, cMax: CMax): Oklch {
  const l = clamp(base.l, 0.45, 0.7)
  return { l, c: cMax(l, base.h), h: base.h }
}

/** Where the grey starts, OKLab lightness 0.35 to 0.75, from a random number 0 to 1. */
export const hkStartGrey = (r: number): number => 0.35 + clamp(r, 0, 1) * 0.4

/** The grey after a drag of dy pixels (up makes it lighter) or a wheel scroll of dy. */
export const hkDrag = (grey: number, dy: number): number => clamp(grey - dy * 0.0015, 0.05, 0.98)
export const hkWheel = (grey: number, dy: number): number => clamp(grey - dy * 0.0006, 0.05, 0.98)

export const greyAt = (l: number): Oklch => ({ l, c: 0, h: 0 })

export interface HkResult { readonly matched: number; readonly measured: number; readonly predicted: number; readonly rough: boolean }

export function hkResult(grey: number, col: Oklch): HkResult {
  return {
    matched: Math.round(valueOf(greyAt(grey))),
    measured: Math.round(valueOf(col)),
    predicted: Math.round(looksLikeOf(col)),
    rough: looksLikeIsRough(col),
  }
}

export const HK_ASK = 'Make the grey on the right look exactly as light as the colour on the left. Drag up or down on the grey.'

/** The result, as trusted HTML (the numbers are bold). */
export const hkText = (r: HkResult): string =>
  `You matched a grey of value <b>${r.matched}</b>. Worked out from its screen colour, its value is <b>${r.measured}</b>: the grey it becomes in grayscale or a black-and-white print. Fairchild &amp; Pirrotta's model predicts it looks like <b>${r.rough ? '≈ ' : ''}${r.predicted}</b>${r.rough ? ' (a rough estimate for a colour this vivid)' : ''}. Vivid colours, most of all blues, purples, magentas and reds, look lighter than their value; yellow hardly changes. This is the Helmholtz–Kohlrausch effect, and on a bright screen it is often bigger than the model says. So keep both: your eye for how the colour reads in colour, and the value for how it holds up in greyscale and print.`
