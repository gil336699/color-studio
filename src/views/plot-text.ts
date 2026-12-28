// Text on a drawing that shrinks as one picture (an SVG with a viewBox): how large it must be, in the drawing's own units,
// to stay readable on screen.

/** The smallest text on screen, in px, and the size on a full-size drawing. */
export const MIN_TEXT = 11
const FULL = 12

/** Screen px for one unit of a W x H drawing fitted into a box. A box with no size yet counts as full size. */
export const plotScale = (width: number, height: number, W: number, H: number): number => (width > 0 && height > 0 ? Math.min(width / W, height / H) : 1)
/** The text size in the drawing's units: 12, or more when that would be under 11 px on screen. */
export const textUnits = (scale: number): number => Math.max(FULL, MIN_TEXT / scale)
/** Label every so many points, so that numbers of this many characters do not touch. A digit is about 0.6 of the size wide. */
export const labelEvery = (gap: number, size: number, chars: number): number => Math.max(1, Math.ceil((chars * 0.6 * size + size * 0.25) / gap))
