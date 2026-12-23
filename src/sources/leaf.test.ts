// The leaf picture's depth: each leaf casts a close shadow on what lies under it (and only there), the ginkgo fan is
// cupped instead of folded along a midrib it does not have, and the branch has bark.
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

/** Just enough of an SVG DOM for the leaf layout to build in node. */
class El {
  attrs = new Map<string, string>()
  children: El[] = []
  parent: El | null = null
  constructor(readonly tag: string) {}
  setAttribute(k: string, v: string) { this.attrs.set(k, String(v)) }
  getAttribute(k: string) { return this.attrs.get(k) ?? null }
  append(...c: El[]) { for (const x of c) { x.parent = this; this.children.push(x) } }
  replaceChildren(...c: El[]) { this.children = []; this.append(...c) }
  all(): El[] { return this.children.flatMap((c) => [c, ...c.all()]) }
}
const g = globalThis as unknown as Record<string, unknown>
const saved = { document: g.document, innerWidth: g.innerWidth, innerHeight: g.innerHeight, matchMedia: g.matchMedia }
beforeAll(() => {
  g.document = { createElementNS: (_: string, tag: string) => new El(tag) }
  g.innerWidth = 1200; g.innerHeight = 800
  g.matchMedia = () => ({ matches: false })
})
afterAll(() => { Object.assign(g, saved) })

async function laidOut(species: number) {
  const { LeafSource } = await import('./leaf')
  const leaf = new LeafSource()
  const svg = new El('svg'), shadow = new El('svg')
  const inner = leaf as unknown as { svg: El; shadow: El; sp: number; layout: () => void }
  inner.svg = svg; inner.shadow = shadow; inner.sp = species
  inner.layout()
  return svg
}

describe('Leaf', () => {
  it('each leaf casts a close shadow, clipped to one path: the branch and the leaves under it', async () => {
    const svg = await laidOut(0)
    const els = svg.all()
    const clips = els.filter((e) => e.tag === 'clipPath')
    const casts = svg.children.filter((e) => e.tag === 'g' && /^url\(#leaf-under-\d+\)$/.test(e.getAttribute('clip-path') ?? ''))
    expect(casts.length).toBe(32)
    expect(clips.length).toBe(casts.length)
    let withLeaves = 0
    clips.forEach((c, i) => {
      expect(c.children.length).toBe(1)
      const d = c.children[0]!.getAttribute('d') ?? ''
      const parts = d.split('M').length - 1
      // The branch outline, then only leaves drawn before this one.
      expect(parts).toBeGreaterThanOrEqual(1)
      expect(parts).toBeLessThanOrEqual(1 + i)
      if (parts > 1) withLeaves++
    })
    expect(withLeaves).toBeGreaterThan(10)
    // The shadow sits under its own leaf: each cast group comes right before that leaf's fill.
    for (const cg of casts) {
      const i = Number(/leaf-under-(\d+)/.exec(cg.getAttribute('clip-path') ?? '')![1])
      const at = svg.children.indexOf(cg)
      const fill = svg.children.findIndex((e) => e.getAttribute('fill') === `url(#leaf-${i})`)
      expect(fill).toBeGreaterThan(at)
    }
  })
  it('a ginkgo fan is cupped, not folded along a midrib; a maple leaf keeps its fold', async () => {
    const ginkgo = (await laidOut(1)).all(), maple = (await laidOut(0)).all()
    const folds = (els: El[], tag: string) => els.filter((e) => e.tag === tag && /^fold-\d+$/.test(e.getAttribute('id') ?? '')).length
    expect(folds(ginkgo, 'linearGradient')).toBe(0)
    expect(folds(ginkgo, 'radialGradient')).toBe(34)
    expect(folds(maple, 'linearGradient')).toBe(32)
  })
  it('the branch has bark: fissures along it and pale lenticels', async () => {
    const svg = await laidOut(0)
    const strokes = svg.children.filter((e) => e.tag === 'path' && e.getAttribute('fill') === 'none' && e.getAttribute('stroke'))
    expect(strokes.length).toBeGreaterThanOrEqual(15)
  })
})
