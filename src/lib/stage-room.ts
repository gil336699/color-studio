// The picture of a layer with a bar and a panel has the room between them, or beside the panel on a phone held sideways.
import { useLayoutEffect, type RefObject } from 'react'
import { safeArea } from './insets'

type Box = RefObject<HTMLElement | null>
export function useStageRoom(bar: Box, panel: Box, stage: Box): void {
  useLayoutEffect(() => {
    const measure = () => {
      const p = panel.current?.getBoundingClientRect(), b = bar.current?.getBoundingClientRect(), s = stage.current, sa = safeArea()
      if (!p || !b || !s) return
      const side = window.innerHeight <= 500, left = Math.max(16, sa.left)
      const set = (what: string, px: number) => s.style.setProperty(what, `${px}px`)
      set('left', left)
      set('top', b.bottom + 14)
      set('width', Math.max(60, (side ? p.left - 12 : window.innerWidth - Math.max(16, sa.right)) - left))
      set('height', Math.max(60, (side ? window.innerHeight - Math.max(10, sa.bottom) : p.top - 14) - b.bottom - 14))
    }
    measure()
    let raf = 0
    const ro = new ResizeObserver(() => { cancelAnimationFrame(raf); raf = requestAnimationFrame(measure) })
    if (panel.current) ro.observe(panel.current)
    window.addEventListener('resize', measure)
    return () => { cancelAnimationFrame(raf); ro.disconnect(); window.removeEventListener('resize', measure) }
  }, [bar, panel, stage])
}
