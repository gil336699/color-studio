// Where the palette on screen is kept between visits. Each tab keeps its own, so a reload brings back what that tab had,
// whatever another tab saved meanwhile; a new tab starts from the last one saved anywhere.
export const SAVE_KEY = 'color-studio/state/v1'

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
export interface Stores { readonly tab: () => Store; readonly all: () => Store }
// Read through functions: with cookies blocked, even naming the store throws.
const HERE: Stores = { tab: () => sessionStorage, all: () => localStorage }
const attempt = <T>(f: () => T, or: T): T => { try { return f() } catch { return or } }

/** What was saved, this tab's first: the first one `read` can use. A damaged one is passed over. */
export function readSave<T>(read: (text: string) => T | null, s: Stores = HERE): T | null {
  for (const from of [s.tab, s.all]) {
    const text = attempt(() => from().getItem(SAVE_KEY), null), got = text ? attempt(() => read(text), null) : null
    if (got) return got
  }
  return null
}
/** 'kept'; 'tab' when only this tab could keep it, so it goes with the tab; 'lost' when nothing could. */
export function writeSave(text: string, s: Stores = HERE): 'kept' | 'tab' | 'lost' {
  const put = (to: () => Store) => attempt(() => { to().setItem(SAVE_KEY, text); return true }, false)
  const tab = put(s.tab), all = put(s.all)
  // An older palette left there would come back in this tab's place on the next reload.
  if (!tab) attempt(() => { s.tab().removeItem(SAVE_KEY) }, undefined)
  return all ? 'kept' : tab ? 'tab' : 'lost'
}
export function clearSave(s: Stores = HERE): void {
  for (const from of [s.tab, s.all]) attempt(() => { from().removeItem(SAVE_KEY) }, undefined)
}
