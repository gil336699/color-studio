// The browser's Back button (and the swipe on a phone) closes what covers the scene, instead of leaving the app. Each
// layer that opens adds one entry to the browser's history, whose state names the layers open there; closing it on the
// page takes that entry away again, so one press of Back is always one step. No DOM here, so it is tested with a made-up
// history.

/** What can cover the scene, from the bottom up. */
export const LAYERS = ['inside', 'apart', 'hum', 'recall', 'far', 'thing', 'shelf', 'make', 'help'] as const
export type Layer = (typeof LAYERS)[number]

/** The layers named in a history entry's state; an entry that is not ours names none. */
export function layersIn(state: unknown): Layer[] {
  const l = state && typeof state === 'object' ? (state as { layers?: unknown }).layers : null
  return Array.isArray(l) ? l.filter((x): x is Layer => (LAYERS as readonly unknown[]).includes(x)) : []
}
const same = (a: readonly Layer[], b: readonly Layer[]) => a.length === b.length && a.every((x, i) => x === b[i])

/** The parts of window.history used here. */
export type HistoryLike = Pick<History, 'state' | 'pushState' | 'replaceState' | 'go'>

/** How long to wait for a step back that never arrives (the entry was not there) before carrying on without it. */
export const STEP_MS = 1000

export class BackSteps {
  private open: readonly Layer[] = []
  /** A step back is on its way: the browser takes it later, and until then its history is not to be touched. */
  private waiting: ReturnType<typeof setTimeout> | null = null

  /** `show`: the person pressed Back or Forward; put these layers on screen. */
  constructor(private readonly history: HistoryLike, private readonly show: (layers: readonly Layer[]) => void) {}

  /** The page starts with nothing open. After a reload the entry may still name layers: step back past them. */
  start() { this.sync() }

  /** These layers are on screen now, however they came to be. */
  now(layers: readonly Layer[]) {
    this.open = layers
    this.sync()
  }

  /** The browser moved in its history (popstate). */
  moved(state: unknown) {
    // Our own step back has arrived; what is on screen may have changed since, so the history follows the screen.
    if (this.waiting !== null) { this.arrived(); this.sync(); return }
    const to = layersIn(state)
    if (!same(to, this.open)) this.show(to)
  }

  stop() { if (this.waiting !== null) this.arrived() }

  private arrived() { if (this.waiting !== null) clearTimeout(this.waiting); this.waiting = null }

  /** Make the history name the layers on screen: one entry for each. */
  private sync() {
    if (this.waiting !== null) return
    const at = layersIn(this.history.state), want = this.open
    if (same(at, want)) return
    if (at.length > want.length) {
      this.waiting = setTimeout(() => { this.waiting = null; this.write('replaceState', this.open) }, STEP_MS)
      this.history.go(want.length - at.length)
      return
    }
    // The entries below keep their names where they agree; one that differs is renamed, and new layers get new entries.
    if (!same(at, want.slice(0, at.length)) && !this.write('replaceState', want.slice(0, at.length))) return
    for (let n = at.length + 1; n <= want.length; n++) if (!this.write('pushState', want.slice(0, n))) return
  }

  /** False when the browser refuses (Safari allows 100 changes in 30 seconds): Back then works as it did before. */
  private write(how: 'pushState' | 'replaceState', layers: readonly Layer[]): boolean {
    try { this.history[how]({ layers }, ''); return true } catch { return false }
  }
}
