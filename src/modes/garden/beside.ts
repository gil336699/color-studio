// Where Mutate's flowers stand on a phone held sideways. The palette dock is a column on the right there, so the free
// room is wide and low: a ring would be tiny. The palette's own flower stands on the left, and its children in two rows.

export interface Room { readonly left: number; readonly right: number; readonly top: number; readonly bottom: number }
export interface Spot { readonly x: number; readonly y: number; readonly r: number }

/** The smallest flower: 44 px across, the smallest target a finger can hit well. */
export const MIN_R = 22
/** The biggest flower, so a wide and low window does not swell them. */
const MAX_R = 44
/** Between a flower and its name, and between the rows. */
export const NAME_GAP = 4
const ROW_GAP = 8

const parentWidth = (w: number) => Math.min(120, Math.max(56, w * 0.2))

/** The width each child has for its flower and its name. */
export function childWidth(room: Room, children: number): number {
  const w = room.right - room.left
  return Math.min(150, (w - parentWidth(w)) / Math.max(1, Math.ceil(children / 2)))
}

/** The palette's flower on the left and its children in two rows beside it, all centred in the room. `nameH`: the tallest name. */
export function flowersBeside(room: Room, children: number, nameH: number): { parent: Spot; children: Spot[] } {
  const cols = Math.max(1, Math.ceil(children / 2)), rows = children > cols ? 2 : 1
  const pw = parentWidth(room.right - room.left), cw = childWidth(room, children)
  const h = room.bottom - room.top
  const r = Math.max(MIN_R, Math.min(MAX_R, (cw - 8) / 2, ((h - ROW_GAP * (rows - 1)) / rows - NAME_GAP - nameH) / 2))
  const rowH = 2 * r + NAME_GAP + nameH
  const x0 = (room.left + room.right - pw - cols * cw) / 2
  // A room too low for it all: the flowers stay clear of Garden's bar, and the last names give way.
  const y0 = Math.max(room.top, (room.top + room.bottom - rows * rowH - (rows - 1) * ROW_GAP) / 2)
  return {
    parent: { x: x0 + pw / 2, y: (room.top + room.bottom) / 2, r: Math.min(pw / 2 - 4, h / 2) },
    children: Array.from({ length: children }, (_, i) => ({
      x: x0 + pw + ((i % cols) + 0.5) * cw,
      y: y0 + Math.floor(i / cols) * (rowH + ROW_GAP) + r,
      r,
    })),
  }
}
