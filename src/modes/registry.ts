// The modes, loaded on demand. Each module exports `mount` (a MountMode) and `info` (a ModeInfo).
import type { ModeId, ModeInfo, MountMode } from './types'

export interface LoadedMode { readonly mount: MountMode; readonly info: ModeInfo }
export const MODE_LOADERS: Record<ModeId, () => Promise<LoadedMode>> = {
  explore: () => import('./explore'),
  garden: () => import('./garden'),
  room: () => import('./room'),
  grow: () => import('./grow'),
}

/** The switcher, in order. Keys 1–4 switch modes. */
export const MODES: readonly Pick<ModeInfo, 'id' | 'label' | 'tip'>[] = [
  { id: 'explore', label: 'Explore', tip: 'Step inside colour: the solid of every colour in seven models. Cut it, scan it, hover to read any colour.' },
  { id: 'garden', label: 'Garden', tip: 'Grow palettes: tap the child you like, or split one colour into two, four, eight.' },
  { id: 'room', label: 'Room', tip: 'The screen becomes one colour. Drag to change it, and try experiments your own eyes run.' },
  { id: 'grow', label: 'Grow', tip: 'Your palette, living: growth patterns paint with it at its shares.' },
]
