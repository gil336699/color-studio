import type { Insets } from '../modes/types'

// Where the Look inside views may put their controls: below the top bar, above the dock, and clear of a notch.

export interface SafeArea { readonly top: number; readonly right: number; readonly bottom: number; readonly left: number }

/** The screen's own unsafe edges (a notch, rounded corners) in CSS px; all 0 on most screens. */
export function safeArea(): SafeArea {
  const p = document.createElement('div')
  p.style.cssText = 'position:fixed;visibility:hidden;pointer-events:none;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)'
  document.body.append(p)
  const c = getComputedStyle(p), v = (s: string) => parseFloat(s) || 0
  const out = { top: v(c.paddingTop), right: v(c.paddingRight), bottom: v(c.paddingBottom), left: v(c.paddingLeft) }
  p.remove()
  return out
}

/** The bar sits 16 px from the top, or at the notch's edge when that is lower, and is 60 px tall with its gap. */
export function insetsFor(sa: SafeArea, bottom: number, side = 0): Insets {
  return { top: Math.round(Math.max(16, sa.top)) + 60, right: Math.round(Math.max(12, sa.right)), bottom, left: Math.round(Math.max(12, sa.left)), side }
}
