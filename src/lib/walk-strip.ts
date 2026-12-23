// Where the animals of the walk sit. When every animal gets a slot of at least 28 px they all show at once and the ring
// goes to the finger. When they don't fit (phones), the row becomes a strip like a camera's mode picker: 44 px slots, the
// animal you are on always in the middle, and you pull the row past it. Pure, so it is tested without a browser.

/** The narrowest slot a finger or pointer can still hit. */
export const MIN_SLOT = 28
/** A slot on the strip (a full touch target). */
export const STRIP_SLOT = 44

export interface WalkLayout {
  readonly strip: boolean
  /** Width of one animal's slot, px. */
  readonly slot: number
  /** Width of the window the row shows through, px. */
  readonly inner: number
  /** How many animals. */
  readonly n: number
}

const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x))

export function walkLayout(inner: number, n: number): WalkLayout {
  const fit = inner / n
  return fit < MIN_SLOT ? { strip: true, slot: STRIP_SLOT, inner, n } : { strip: false, slot: fit, inner, n }
}

/** How far the row moves so that place `at` sits in the middle of the strip (0 when everything fits). */
export const rowShift = (l: WalkLayout, at: number) => (l.strip ? l.inner / 2 - (at + 0.5) * l.slot : 0)

/** The place under x (px from the left of the row's window) while the row shows place `at`. */
export const placeAt = (l: WalkLayout, x: number, at: number) => clamp((x - rowShift(l, at)) / l.slot - 0.5, 0, l.n - 1)

/** Where a drag has got to: the strip follows the finger (left brings the next animal); otherwise the ring does. */
export const dragPlace = (l: WalkLayout, x: number, x0: number, at0: number) =>
  (l.strip ? clamp(at0 - (x - x0) / l.slot, 0, l.n - 1) : placeAt(l, x, 0))

/** Where it comes to rest after the finger lifts at v px/ms: a flick on the strip carries on, at most four animals. */
export const restPlace = (l: WalkLayout, at: number, v: number) =>
  Math.round(clamp(at - (l.strip ? clamp((v * 140) / l.slot, -4, 4) : 0), 0, l.n - 1))
