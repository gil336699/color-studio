// The animal in a shared link and a palette file. A link holds the palette (the engine's format) plus one more value,
// `s`, with the scene's few numbers; a file holds the same scene object the autosave does. Versions that don't know it
// ignore it and open the colours as before. Only Skin travels: a sky or a leaf is where colours came from, while an
// animal is what was made with them.
import type { SceneRef } from '../state'

const SKIN = 'picture'
const KEY = /^[a-z]{1,8}$/
const MAX_KNOBS = 16

const travels = (ref: SceneRef | null | undefined): ref is SceneRef => !!ref && ref.source === SKIN && Object.keys(ref.knobs).length > 0

/** A scene from a file, checked: Skin only, a few whole numbers under short names. */
export function cleanScene(x: unknown): SceneRef | null {
  if (!x || typeof x !== 'object') return null
  const o = x as { source?: unknown; knobs?: unknown }
  if (o.source !== SKIN || !o.knobs || typeof o.knobs !== 'object') return null
  const list = Object.entries(o.knobs as Record<string, unknown>)
  if (!list.length || list.length > MAX_KNOBS || !list.every(([k, v]) => KEY.test(k) && typeof v === 'number' && Number.isInteger(v))) return null
  return { source: SKIN, knobs: Object.fromEntries(list) as Record<string, number> }
}

/** A link's text after #, with the animal added. */
export function withScene(hash: string, ref: SceneRef | null | undefined): string {
  return travels(ref) ? `${hash}&s=${Object.entries(ref.knobs).map(([k, v]) => `${k}.${v}`).join('~')}` : hash
}
/** The # part of a pasted Color Studio link (any address, one line, with a palette in it), or null for any other text. */
export function linkHash(text: string): string | null {
  const m = /^https?:\/\/\S+?(#\S+)$/.exec(text.trim())
  return m && /[#&]p=/.test(m[1]!) ? m[1]! : null
}
/** The animal in a link, or null. */
export function sceneFromHash(hash: string): SceneRef | null {
  const s = new URLSearchParams(hash.replace(/^#/, '')).get('s')
  if (!s) return null
  return cleanScene({ source: SKIN, knobs: Object.fromEntries(s.split('~').map((t) => { const i = t.indexOf('.'); return [t.slice(0, i), i > 0 && t.length > i + 1 ? Number(t.slice(i + 1)) : NaN] })) })
}

/** A palette file with the animal added. */
export const docWithScene = <T extends object>(doc: T, ref: SceneRef | null | undefined): T & { scene?: SceneRef } => (travels(ref) ? { ...doc, scene: ref } : doc)
/** The animal in a palette file's text, or null (also for any other text). */
export function sceneFromText(text: string): SceneRef | null {
  if (!text.trimStart().startsWith('{')) return null
  try { return cleanScene((JSON.parse(text) as { scene?: unknown }).scene) } catch { return null }
}
