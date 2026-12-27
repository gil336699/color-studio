// Where the whisper stands in Look inside. It floats just above the dock, and so do Solid's knives, Grow's patterns,
// Room's colours and, on an upright phone, the panel of Garden's Split. So it rises above whichever of them is there, instead of lying over their buttons.
interface Box { readonly top: number; readonly bottom: number }

/** The controls that sit right above the dock, one per view at most. */
export const LOW_CONTROLS = '.x-dock, .g-dock, .room-doors, .garden-root.phone[data-mode="split"] .split-panel'

const GAP = 10

/** Where an element rests on the page. A view zooms in as it opens; offsets leave that out, so the answer is right at once. */
export function restingBox(el: HTMLElement): Box {
  let top = 0
  for (let e: Element | null = el; e instanceof HTMLElement; e = e.offsetParent) top += e.offsetTop
  return { top, bottom: top + el.offsetHeight }
}

/**
 * How far up to move the whisper, in px, from its usual place (its lower edge GAP above the dock, or level with the
 * dock's lower edge on a phone held sideways, where it stands beside the dock).
 */
export function whisperLift(controls: Box | null, dock: Box, height: number): number {
  // Controls in the upper part of the screen (a phone held sideways) are not in its way.
  if (!controls || controls.bottom <= controls.top || controls.top < height * 0.4) return 0
  const usual = height <= 500 ? dock.bottom : dock.top - GAP
  return Math.max(0, Math.round(usual - (controls.top - GAP)))
}
