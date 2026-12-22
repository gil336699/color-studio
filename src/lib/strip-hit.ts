// Which colour of the strip lies under a point. A seam's grab area is wider than the seam (44 px on touch screens),
// so it can cover a narrow colour; a tap on a seam that does not move passes through to the colour under the finger.

export interface Span { readonly left: number; readonly right: number }

/** Index of the span that contains x, else the nearest one; -1 when there are none. */
export function spanAt(spans: readonly Span[], x: number): number {
  let best = -1, bestD = Infinity
  for (let i = 0; i < spans.length; i++) {
    const s = spans[i]!
    if (x >= s.left && x <= s.right) return i
    const d = x < s.left ? s.left - x : x - s.right
    if (d < bestD) { bestD = d; best = i }
  }
  return best
}

/** How far a press may wander and still count as a tap, in CSS px. */
export const TAP_SLOP = 5
