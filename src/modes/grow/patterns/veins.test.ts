// Veins change colour softly: where a vein passes from one colour to the next, a short piece over the cut shades
// one into the other, with real colours (a saved picture keeps them) that follow a colour fade.
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { oklabToOklch } from '../../../engine'
import { css } from '../../shared/kit'
import type { Lab, Paint, Stage } from './types'
import { Veins } from './veins'

/** Just enough of an SVG DOM for a pattern to build its elements in node. */
class El {
  attrs = new Map<string, string>()
  children: El[] = []
  style: Record<string, string> = {}
  parent: El | null = null
  innerHTML = ''
  constructor(readonly tag: string) {}
  setAttribute(k: string, v: string) { this.attrs.set(k, String(v)) }
  getAttribute(k: string) { return this.attrs.get(k) ?? null }
  append(...c: El[]) { for (const x of c) { x.remove(); x.parent = this; this.children.push(x) } }
  replaceChildren(...c: El[]) { this.children = []; this.innerHTML = ''; this.append(...c) }
  remove() { if (this.parent) { const i = this.parent.children.indexOf(this); if (i >= 0) this.parent.children.splice(i, 1); this.parent = null } }
}
const saved = (globalThis as { document?: unknown }).document
beforeAll(() => { (globalThis as { document?: unknown }).document = { createElementNS: (_: string, tag: string) => new El(tag) } })
afterAll(() => { (globalThis as { document?: unknown }).document = saved })

const LABS: Lab[] = [[0.95, 0, 0.01], [0.75, 0.1, 0.05], [0.6, -0.08, 0.06], [0.45, 0.02, -0.1], [0.3, 0.05, 0.02]]
const paintOf = (shown: Lab[]): Paint => ({
  n: 5, colours: shown.map(() => ({ l: 0.5, c: 0, h: 0 })), shares: [0.3, 0.25, 0.2, 0.15, 0.1], order: [0, 1, 2, 3, 4], ground: 0,
  darkPaper: false, steps: false, version: 1, shown, shownVersion: 1,
})
const cssOf = (lab: Lab) => css(oklabToOklch(lab))

function grown() {
  const svg = new El('svg')
  const stage = { w: 900, h: 600, dpr: 1, svg, gl: null, paint: paintOf(LABS), reduced: true } as unknown as Stage
  const v = new Veins(stage)
  v.setPreset('bloom')
  v.resize()
  for (let i = 0; i < 400; i++) v.tick(4)
  v.draw()
  const root = svg.children[0] as El
  const defs = root.children.find((c) => c.tag === 'defs') as El
  const g = root.children.find((c) => c.tag === 'g') as El
  return { v, stage, defs, g }
}

describe('Veins', () => {
  it('shade one colour into the next where a vein changes colour, with a gradient for every join', () => {
    const { defs, g } = grown()
    const ids = [...defs.innerHTML.matchAll(/<linearGradient id="([^"]+)"/g)].map((m) => m[1])
    const refs = g.children.filter((c) => c.tag === 'g').flatMap((c) => [...c.innerHTML.matchAll(/fill:url\(#([^)]+)\)/g)].map((m) => m[1]))
    expect(refs.length).toBeGreaterThan(20)
    expect(new Set(refs)).toEqual(new Set(ids))
    // Each gradient runs between two different palette colours, written as real colours.
    const palette = new Set(LABS.map(cssOf))
    for (const m of defs.innerHTML.matchAll(/<stop offset="0" stop-color="([^"]+)"\/><stop offset="1" stop-color="([^"]+)"\/>/g)) {
      expect(palette.has(m[1]!)).toBe(true)
      expect(palette.has(m[2]!)).toBe(true)
      expect(m[1]).not.toBe(m[2])
    }
    // Every join sits right over the colour it starts from (the trunk's), so the twig's runs stay under it.
    const order = g.children.map((c) => (c.tag === 'path' ? c.getAttribute('class') : 'joins'))
    for (let i = 0; i < order.length; i++) if (order[i] === 'joins') expect(order[i - 1]).toMatch(/^vein f\d$/)
  })
  it('a colour fade repaints the joins without regrowing the veins', () => {
    const { v, stage, defs } = grown()
    const before = defs.innerHTML
    const next = LABS.map((l): Lab => [l[0] * 0.9, l[2], l[1]])
    stage.paint.shown = next
    stage.paint.shownVersion++
    v.draw()
    expect(defs.innerHTML).not.toBe(before)
    expect(defs.innerHTML).toContain(cssOf(next[1]!))
    expect(defs.innerHTML).not.toContain(cssOf(LABS[1]!))
  })
})
