// The first-use sequence ("one gesture at a time", Gil's pick for 0.5): one small tip on screen at a time, next to the
// thing it names, gone when the person does the thing. A short list in storage remembers what each person has done,
// so a tip shows once per feature, and a returning visit gets at most one new tip a day. Pure, so it is tested.

export type TipId = 'drag' | 'walk' | 'gene' | 'shrink' | 'hold' | 'vary' | 'grey' | 'sources' | 'type' | 'card' | 'seam' | 'picture' | 'yours' | 'keep' | 'make'

/** The order tips come in. A later tip waits until the earlier ones are done (or set aside for this visit). */
export const TIP_ORDER: readonly TipId[] = ['drag', 'walk', 'gene', 'shrink', 'hold', 'vary', 'grey', 'sources', 'type', 'card', 'seam', 'picture', 'yours', 'keep', 'make']

export const TIPS_KEY = 'color-studio/tips/v1'

export interface TipMemory {
  readonly done: readonly TipId[]
  /** The day (YYYY-MM-DD) the last tip of a returning visit was shown, and how many were shown that day. */
  readonly day: string
  readonly shownToday: number
}

export const freshMemory = (): TipMemory => ({ done: [], day: '', shownToday: 0 })

export interface TipContext {
  /** The source on screen: 'sky', 'leaf', 'glow' or 'picture'. */
  readonly source: string
  /** Something covers the screen (a card, a hold bubble, a dialog, Look inside): no tip. */
  readonly busy: boolean
  /** A visit after one where the person already did something. */
  readonly returning: boolean
  readonly today: string
  /** Seconds since the first drag of this visit (null before it). */
  readonly sinceDrag: number | null
  /** Seconds since the person last did anything. */
  readonly idle: number
  /** Scene drags this visit. */
  readonly drags: number
  /** Tips set aside for this visit (shown a while and not taken up). */
  readonly snoozed: ReadonlySet<TipId>
  /** The tip already on screen this visit, if any (a returning visit may keep showing it). */
  readonly showing: TipId | null
}

const SCENES = new Set(['sky', 'leaf', 'glow'])

/** Whether a tip's moment has come, given what is done. */
function ready(id: TipId, done: ReadonlySet<TipId>, c: TipContext): boolean {
  const scene = SCENES.has(c.source)
  switch (id) {
    case 'drag': return scene
    // On Skin: walk along the animals first, then change one gene (or invent), then shrink the coat.
    case 'walk': return c.source === 'picture'
    case 'gene': return c.source === 'picture' && done.has('walk')
    case 'shrink': return c.source === 'picture' && done.has('gene')
    case 'hold': return scene && done.has('drag')
    // The variations wake after the first hold, or 20 s after the first drag if the person never holds.
    case 'vary': return done.has('drag') && (done.has('hold') || (c.sinceDrag ?? 0) >= 20)
    case 'grey': return done.has('vary')
    case 'sources': return done.has('drag') && (done.has('grey') || c.drags >= 3)
    // Typed words are offered when the person hesitates.
    case 'type': return done.has('sources') && c.idle >= 8
    case 'card': return done.has('sources')
    case 'seam': return done.has('card')
    case 'picture': return done.has('vary') && done.has('sources') && c.source !== 'picture'
    // Once the palette has been grown on Skin, try it on a drawing.
    case 'yours': return done.has('picture')
    // Before it goes out: a place to keep it while you try another.
    case 'keep': return done.has('picture') || done.has('seam')
    case 'make': return done.has('picture') || done.has('seam')
  }
}

/** The one tip to show now, or null. */
export function nextTip(m: TipMemory, c: TipContext): TipId | null {
  if (c.busy) return null
  const done = new Set(m.done)
  // A returning visit: one new tip a day at most (the one already showing may stay).
  const spent = c.returning && m.day === c.today && m.shownToday >= 1
  for (const id of TIP_ORDER) {
    if (done.has(id) || c.snoozed.has(id) || !ready(id, done, c)) continue
    if (spent && id !== c.showing) return null
    return id
  }
  return null
}

/** The person did something a tip teaches. */
export const markDone = (m: TipMemory, id: TipId): TipMemory => (m.done.includes(id) ? m : { ...m, done: [...m.done, id] })

/** A tip came on screen: count it against a returning visit's daily one. */
export function noteShown(m: TipMemory, returning: boolean, today: string): TipMemory {
  if (!returning) return m
  return m.day === today ? { ...m, shownToday: m.shownToday + 1 } : { ...m, day: today, shownToday: 1 }
}

/** How long a tip may sit untaken before it steps aside for this visit (the first one never does). */
export const SNOOZE_S = 25
export const snoozes = (id: TipId) => id !== 'drag'

/** Read the memory; a save from 0.4 that finished the old three-step box has done what that box taught. */
export function readMemory(raw: string | null, oldSeen: boolean): TipMemory {
  try {
    if (raw) {
      const j = JSON.parse(raw) as Partial<TipMemory>
      const done = Array.isArray(j.done) ? j.done.filter((d): d is TipId => (TIP_ORDER as readonly string[]).includes(d as string)) : []
      return { done, day: typeof j.day === 'string' ? j.day : '', shownToday: typeof j.shownToday === 'number' && Number.isFinite(j.shownToday) ? j.shownToday : 0 }
    }
  } catch { /* a broken memory starts fresh */ }
  return oldSeen ? { done: ['drag', 'hold', 'sources'], day: '', shownToday: 0 } : freshMemory()
}

/** Whisper timing: about 2 s plus 0.35 s a word, between 5.2 and 20 s, so a reader at 3 words a second finishes. */
export function whisperMs(text: string): number {
  const words = text.trim().split(/\s+/).filter(Boolean).length
  return Math.round(Math.min(20000, Math.max(5200, 2000 + 350 * words)))
}

/**
 * A whisper's first sentence (shown) and the rest (behind "Why?"). A sentence ends at ". ", "? " or "! " before a
 * capital letter or a digit; a colon does not end it. Short whispers stay whole.
 */
export function splitWhisper(text: string): [string, string] {
  // A line break is the writer's own split: everything before it stays on screen, however long.
  const nl = text.indexOf('\n')
  if (nl >= 0) return [text.slice(0, nl).trim(), text.slice(nl + 1).trim()]
  const words = text.trim().split(/\s+/).length
  if (words <= 18) return [text, '']
  const m = /^(.+?[.!?])\s+(?=[A-Z0-9“"(])/.exec(text)
  if (!m || !m[1]) return [text, '']
  const first = m[1]
  const rest = text.slice(m[0].length).trim()
  return rest ? [first, rest] : [text, '']
}
