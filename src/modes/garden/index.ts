// Garden: two ways to grow a palette, both steered by taste.
//   Mutate: the app's palette is a golden-angle flower; around it bloom eight children, each changed by one simple rule
//   (colour or room). Tap the child you like and it becomes the palette (one undo step in the app).
//   Split: one seed colour splits into yin and yang, again and again: 1 → 2 → 4 → 8 (see split-math.ts). Tap a leaf and
//   it becomes the new seed; "Use these colours" puts the leaves in the app's palette.
//   Every flower is vector (SVG), so it stays sharp at any zoom. Shapes are separated by gaps, never outlines.
import './garden.css'
import { equalShares, normalShares, paletteHarmony, rgbToOklab, sharesLabel, type Oklab, type Oklch } from '../../engine'
import { keepLocked } from '../../state'
import type { Insets, ModeInfo, ModeState, MountMode } from '../types'
import { clamp, el, hexOf } from '../shared/kit'
import { paint, polyPath, s, type Look } from './draw'
import {
  bigChange, cellAreas, coverage, floretCells, floretColours, mainColours, makeFit, mostVivid, mutationById, regrowChildren,
  sameCols, samePal, saneHue, sprout, type Child, type Pal,
} from './mutate-math'
import { childWidth, flowersBeside, NAME_GAP, type Spot } from './beside'
import { defaultLevels, fitLeaves, labelOf, linesOf, nodeName, type Level, type SplitNode } from './split-math'
import { cardHtml, mountSplit } from './split-view'

type Mode = 'mutate' | 'split'

const ZH = (t: string) => `<span lang="zh-Hant-TW">${t}</span>`

export const info: ModeInfo = {
  id: 'garden',
  label: 'Garden',
  tip: 'Grow palettes: tap the child you like, or split one colour into two, four, eight.',
  about: `<p>Grow a palette by eye, two ways.</p>
<p><b>Mutate.</b> Your palette is a flower. Its florets follow the golden angle, like a sunflower head; the darkest colours sit at the centre, and each colour gets as many florets as its share.</p>
<ul><li>Around it bloom <b>eight children</b>, each changed by one simple rule: wider values, more muted, one colour leads…</li>
<li><b>Tap the child you like.</b> It becomes your palette and new children bloom. No theory needed: you steer by eye.</li>
<li><b>Room matters as much as colour.</b> Children keep your shares unless their rule is about room. 60 · 30 · 10 and the golden split are designers’ traditions, not lab findings.</li>
<li>After a few picks the garden tells you what you keep choosing, and what studies found about it.</li>
<li><b>Plant from a photo</b> (or drop one on the garden): its main colours, with the room each takes in the photo.</li></ul>
<p><b>Split.</b> Grow a palette by halving: your most colourful colour splits into two, two into four, four into eight, up to 64.</p>
<ul><li><b>Line 1</b> splits by value (darker, lighter), <b>line 2</b> by warmth (cooler, warmer), <b>line 3</b> by chroma (muted, vivid). Read them from the bottom, like the lines of a trigram.</li>
<li>Across the circle every leaf faces its opposite: lighter, warmer and vivid sits across from darker, cooler and muted. This is Shao Yong’s Earlier Heaven circle, ${ZH('先天圖')}.</li>
<li><b>Room</b> sets how much of the picture each side gets. A leaf’s share is the product along its path, so one rule shapes the whole composition.</li>
<li><b>Tap any colour</b>: it becomes the new centre and splits again. <b>Use these colours</b> puts the leaves in your palette.</li></ul>
<p>${ZH('易有太極，是生兩儀，兩儀生四象，四象生八卦。')} “In change there is the Great Ultimate. It gives rise to the two forms; the two forms give rise to the four images; the four images give rise to the eight trigrams.” Xici zhuan, ${ZH('繫辭上')} (a plain gloss).</p>
<p>The I Ching is not colour science; here it is a way to grow a palette by halving. Value (CIELAB L*), warmth and chroma are the colour-science part: warm–cool is a colour–word link; Ou et al. (2018) predicted it for 10 groups from 9 countries, Taiwan included, though regions weigh hue and chroma differently. Warm here means toward orange, cool toward blue, as painters say. In 1703 Leibniz wrote that Shao Yong’s order of the 64 hexagrams counts in binary; here too yang is 1, read from the bottom line.</p>`,
  keys: [
    ['M', 'Switch between Mutate and Split'],
    ['Backspace', 'One step back: the palette before (Mutate) or the centre before (Split)'],
    ['U', 'Split: use the leaves as your palette'],
    ['Tab, Enter', 'Reach a child or a leaf and pick it'],
  ],
}

// ---- Kept between visits to Garden (the palette itself always comes from the app) ----
interface SplitStep { seed: Oklch; leaves: Pal }
const memo = {
  mode: 'mutate' as Mode,
  depth: 3,
  levels: defaultLevels() as Level[],
  /** Mutate's family line: the palettes before this one, and the rule picked at each step ('split' for leaves). */
  lineage: [] as Pal[],
  picks: [] as string[],
  /** Steps the app's undo took back, so its redo can put them in the family line again. */
  redo: [] as { child: Pal; parent: Pal; pick: string }[],
  /** Split's own line: each step remembers the seed it came from and the leaves it showed. */
  splitLine: [] as SplitStep[],
  splitPicks: [] as { bits: number; depth: number }[],
  splitSeed: null as Oklch | null,
  /** The palettes the split belongs to: the one its seed came from, and leaves it gave the app. */
  splitOwn: [] as Pal[],
}

// A small seeded generator for which rules bloom, so a session is repeatable; it runs on across visits.
let rngState = 7
const rand = () => { rngState = (rngState * 1664525 + 1013904223) >>> 0; return rngState / 2 ** 32 }

// The florets of a flower, built once (they don't depend on the colours). Paths in a 2000-unit view, so the
// 2-decimal path numbers are far finer than any screen pixel.
let CELL_D: string[] | null = null
let AREAS: number[] = []
function cellPaths(): string[] {
  if (!CELL_D) {
    const cells = floretCells()
    CELL_D = cells.map((c) => (c.length >= 3 ? polyPath(c.map(([x, y]) => [x * 1000, y * 1000] as [number, number]), true) : ''))
    AREAS = cellAreas(cells)
  }
  return CELL_D
}

const palOf = (st: ModeState): Pal => ({
  cols: st.colors.map((c) => saneHue(c.lch)),
  shares: st.shares.length === st.colors.length ? normalShares(st.shares) : equalShares(st.colors.length),
})
const leadOf = (p: Pal): Oklch => p.cols[mostVivid(p.cols)] ?? { l: 0.62, c: 0.12, h: 40 }
const sameInsets = (a: Insets, b: Insets) => a.top === b.top && a.right === b.right && a.bottom === b.bottom && a.left === b.left && a.side === b.side
const lowerFirst = (t: string) => t.charAt(0).toLowerCase() + t.slice(1)

type Pending =
  | { kind: 'child'; pal: Pal; pick: string }
  | { kind: 'back'; pal: Pal; idx: number }
  | { kind: 'leaves'; pal: Pal }
  | { kind: 'plant'; pal: Pal }

interface Bloom { btn: HTMLElement; paths: SVGPathElement[]; p: Pal; tag?: HTMLDivElement }

export const mount: MountMode = (stage, host, state0) => {
  let st = state0
  let alive = true
  let mode: Mode = memo.mode
  const addedClass = !stage.classList.contains('mode-garden')
  stage.classList.add('mode-garden')

  const look = (): Look => ({ gamut: st.gamut, squint: st.squint, vision: st.vision })
  const fill = (p: Oklch) => paint(p, look())
  const fit = () => makeFit(st.wall.cMax)

  // ---- Elements ----
  const root = el('div', 'garden-root')
  const field = el('div', 'g-field')
  const top = el('div', 'g-top')
  const modeBar = el('div', 'panel g-modes')
  const modeSeg = el('div', 'g-seg')
  modeSeg.setAttribute('role', 'radiogroup')
  modeSeg.setAttribute('aria-label', 'How the garden grows')
  const modeBtns = (['mutate', 'split'] as Mode[]).map((m) => {
    const b = el('button', '', m === 'mutate' ? 'Mutate' : 'Split')
    b.type = 'button'; b.dataset.mode = m; b.setAttribute('role', 'radio')
    b.dataset.tip = m === 'mutate' ? 'Eight children, each changed by one rule. Tap the one you like.' : 'One colour splits in two, two in four, four in eight.'
    b.dataset.key = 'M'
    b.addEventListener('click', () => setMode(m))
    modeSeg.append(b)
    return b
  })
  modeSeg.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight' && e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return
    e.preventDefault(); e.stopPropagation()
    setMode(mode === 'mutate' ? 'split' : 'mutate')
    modeBtns.find((b) => b.dataset.mode === mode)?.focus()
  })
  const btnPhoto = el('button', '', 'Plant from a photo')
  btnPhoto.type = 'button'
  btnPhoto.dataset.tip = 'Plant the main colours of a photo, with the room each takes in it. You can also drop a photo on the garden.'
  const file = el('input')
  file.type = 'file'; file.accept = 'image/*'; file.hidden = true
  modeBar.append(modeSeg, btnPhoto)
  const lineageBar = el('div', 'panel g-lineage')
  top.append(modeBar, lineageBar)
  const mirror = el('div', 'panel mirror')
  mirror.setAttribute('aria-live', 'polite')
  const card = el('div', 'node-card')
  card.setAttribute('aria-hidden', 'true')
  const dropHint = el('div', 'drop-hint', 'Drop a photo to plant its colours')

  // ---- The palette and its children ----
  // A locked colour stays, exactly, in every child, ancestor and split: what a flower shows is what a tap gives.
  const lockIn = (p: Pal): Pal => {
    if (!st.locked.some(Boolean)) return p
    const k = keepLocked(p.cols, p.shares, st)
    return { cols: k.list.map(saneHue), shares: normalShares(k.shares ?? p.shares) }
  }
  const locked = (list: Child[]): Child[] => list.map((ch) => ({ ...ch, p: lockIn(ch.p) }))
  let parent: Pal = palOf(st)
  let children: Child[] = locked(sprout(parent, rand, fit()))
  let blooms: Bloom[] = []
  let pending: Pending | null = null
  let animating = false
  let dirty = false
  let grace = 0
  let flight = 0

  // ---- Split ----
  if (!memo.splitOwn.length || !memo.splitSeed) { memo.splitOwn = [parent]; memo.splitSeed = leadOf(parent); memo.splitLine = []; memo.splitPicks = [] }
  const split = mountSplit({
    change: () => { memo.depth = split.depth(); memo.splitSeed = split.seed() },
    pick: (n) => {
      memo.splitLine.push({ seed: split.seed(), leaves: leafPal() })
      memo.splitPicks.push({ bits: n.bits, depth: n.depth })
      split.setSeed(n.col, !st.reducedMotion)
      drawLineage(); reflectSplit()
      const nm = nodeName(n)
      host.status(`${nm ? `${nm.sign ? nm.sign + ' ' : ''}${nm.name} · ` : ''}${labelOf(n, split.levels).replace(/^[^:]*: /, '').replace(/, /g, ' · ')} is the new centre.`)
    },
    hover: (n, at) => { if (n && at) showCard(n, at); else hideCard() },
    use: () => takeLeaves(),
  }, { cMax: () => st.wall.cMax, paint: fill, still: () => st.reducedMotion }, { seed: memo.splitSeed, levels: memo.levels, depth: memo.depth })
  const leafPal = (): Pal => { const L = split.leaves(); return { cols: L.cols, shares: L.shares } }

  root.append(field, split.stage, top, split.panel, mirror, card, dropHint, file)
  stage.append(root)

  // ---- Drawing a flower ----
  /** Set fills only: the cell paths are built once per flower. Colours sit in rings, darkest at the centre, sized by share. */
  function recolour(b: Bloom) {
    const ci = floretColours(b.p)
    const fills = b.p.cols.map(fill)
    b.paths.forEach((path, j) => path.setAttribute('fill', fills[ci[j] ?? 0] ?? 'none'))
  }
  function tagText(ch: Child, tag: HTMLDivElement, hp: number) {
    if (ch.m.ratio) { tag.innerHTML = `${ch.m.label} <small>${sharesLabel([...ch.p.shares].sort((a, b) => b - a))}</small>`; return }
    const dh = paletteHarmony(ch.p.cols).mean - hp
    tag.innerHTML = `${ch.m.label}${Math.abs(dh) >= 0.25 ? ` <small>${dh > 0 ? '▲' : '▼'} harmony</small>` : ''}`
  }

  function mutateGeometry(): { parent: Spot; children: Spot[]; left: number; right: number; nameGap: number } {
    const W = root.clientWidth, H = root.clientHeight, ins = st.insets
    const rr = root.getBoundingClientRect()
    const topB = Math.max(ins.top, top.getBoundingClientRect().bottom - rr.top) + 6
    const botT = H - ins.bottom - 6
    if (ins.side) {
      // A phone held sideways: beside the dock the whole height is free, but the room is too low for a ring.
      const room = { left: ins.left, right: Math.max(ins.left + 100, W - ins.side), top: topB, bottom: H - 10 }
      root.style.setProperty('--name-w', `${Math.floor(childWidth(room, children.length)) - 6}px`)
      const nameH = Math.max(0, ...blooms.map((b) => b.tag?.offsetHeight ?? 0))
      return { ...flowersBeside(room, children.length, nameH), left: room.left, right: room.right, nameGap: NAME_GAP }
    }
    const left = ins.left, right = Math.max(left + 100, W - ins.right), w = right - left
    const avail = Math.max(200, botT - topB)
    const m = Math.max(80, Math.min(w * 0.98, (avail / 2 - 34) / 0.416, H))
    const cx = left + w / 2, cy = topB + avail / 2
    const r = m * 0.085, ringX = m * 0.36
    // Phones are tall: the ring of children stretches into the free height instead of crowding the parent.
    const ringY = w < 700 ? Math.max(ringX * 0.92, Math.min(avail / 2 - r - 34, ringX * 1.6)) : ringX * 0.92
    const ring = children.map((_, k) => {
      const a = (-90 + k * (360 / Math.max(1, children.length))) * (Math.PI / 180)
      return { x: cx + Math.cos(a) * ringX, y: cy + Math.sin(a) * ringY, r }
    })
    return { parent: { x: cx, y: cy, r: m * 0.16 }, children: ring, left, right, nameGap: 8 }
  }
  const put = (e: HTMLElement, x: number, y: number, rad: number) => { e.style.cssText = `left:${x - rad}px;top:${y - rad}px;width:${rad * 2}px;height:${rad * 2}px` }

  function buildMutate(bloomIn: boolean) {
    field.replaceChildren()
    blooms = []
    const d = cellPaths()
    const mk = (p: Pal, btn: HTMLElement) => {
      const svg = s('svg', { viewBox: '-1000 -1000 2000 2000', class: 'bloom breathe', 'aria-hidden': 'true' })
      const paths = d.map((dd) => s('path', { d: dd }, svg))
      btn.append(svg)
      field.append(btn)
      const b: Bloom = { btn, paths, p }
      recolour(b)
      blooms.push(b)
      return b
    }
    const pe = el('div', 'flower parent')
    pe.setAttribute('role', 'img')
    pe.setAttribute('aria-label', `Your palette as a flower: ${parent.cols.map(hexOf).join(', ')}`)
    mk(parent, pe)
    const hp = paletteHarmony(parent.cols).mean
    children.forEach((ch, i) => {
      const btn = el('button', 'flower child')
      btn.type = 'button'
      btn.setAttribute('aria-label', `${ch.m.label}. Tap to make it your palette.`)
      const b = mk(ch.p, btn)
      const tag = el('div', 'panel tag')
      field.append(tag)
      b.tag = tag
      tagText(ch, tag, hp)
      btn.addEventListener('click', () => choose(i))
      if (bloomIn && !st.reducedMotion) btn.animate([{ transform: 'scale(0.2)', opacity: 0 }, { transform: 'scale(1)', opacity: 1 }], { duration: 520, delay: i * 45, easing: 'cubic-bezier(.2,.8,.2,1.15)', fill: 'backwards' })
    })
    placeMutate()
  }
  function placeMutate() {
    if (mode !== 'mutate') return
    const g = mutateGeometry()
    blooms.forEach((b, k) => {
      const spot = k ? g.children[k - 1] : g.parent
      if (!spot) return
      const { x, y, r } = spot
      put(b.btn, x, y, r)
      if (b.tag) {
        // Keep every label inside the room the app's panels leave.
        const tw = b.tag.offsetWidth
        b.tag.style.left = `${clamp(x, g.left + tw / 2 + 6, g.right - tw / 2 - 6)}px`
        b.tag.style.top = `${y + r + g.nameGap}px`
      }
    })
  }
  /** Rebuild the flowers, unless a pick is flying to the centre: then after it lands. */
  function draw(bloomIn: boolean) {
    if (animating) { dirty = true; return }
    dirty = false
    buildMutate(bloomIn)
    reportCoverage()
  }
  /** Same flowers, new colours or shares (a drag in the palette, or the look): fills and labels only. */
  function refill() {
    if (animating) { dirty = true; return }
    if (blooms.length !== children.length + 1) { draw(false); return }
    const hp = paletteHarmony(parent.cols).mean
    blooms.forEach((b, k) => {
      const ch = k ? children[k - 1] : undefined
      b.p = ch ? ch.p : parent
      recolour(b)
      if (ch && b.tag) tagText(ch, b.tag, hp)
    })
    blooms[0]?.btn.setAttribute('aria-label', `Your palette as a flower: ${parent.cols.map(hexOf).join(', ')}`)
    placeMutate()
    reportCoverage()
  }
  /** The share of the flower each colour really covers (rim florets are bigger), shown under the app's palette bar. */
  function reportCoverage() {
    if (mode !== 'mutate' || !parent.cols.length) return
    cellPaths()
    host.achieved(coverage(floretColours(parent), AREAS, parent.cols.length), 'Flower')
  }

  function choose(i: number) {
    const ch = children[i], b = blooms[i + 1]
    if (!ch || !b || animating) return
    hideCard()
    clearTimeout(grace)
    pending = { kind: 'child', pal: ch.p, pick: ch.m.id }
    if (!st.reducedMotion) {
      animating = true
      root.classList.add('busy')
      const g = mutateGeometry()
      const rr = root.getBoundingClientRect(), box = b.btn.getBoundingClientRect()
      const dx = g.parent.x - (box.left - rr.left + box.width / 2), dy = g.parent.y - (box.top - rr.top + box.height / 2)
      const k = g.parent.r / Math.max(1, box.width / 2)
      // The others fade and stop taking taps; the pick flies to the centre.
      for (const o of blooms) if (o !== b) { o.btn.classList.add('leaving'); o.btn.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 260, fill: 'forwards' }); o.tag?.remove() }
      b.btn.classList.add('leaving')
      b.tag?.remove()
      const anim = b.btn.animate([{ transform: 'translate(0,0) scale(1)' }, { transform: `translate(${dx}px,${dy}px) scale(${k})` }], { duration: 560, easing: 'cubic-bezier(.3,.7,.2,1)', fill: 'forwards' })
      // Landed (or cut short): once only, and never later than a moment after the flight, so taps can't stay locked.
      let landed = false
      const land = () => { if (landed || !alive) return; landed = true; clearTimeout(flight); animating = false; root.classList.remove('busy'); settle() }
      anim.onfinish = land
      anim.oncancel = land
      clearTimeout(flight)
      flight = window.setTimeout(land, 900)
    }
    host.setPalette(ch.p.cols, ch.p.shares, `Garden: ${lowerFirst(ch.m.label)}`)
  }
  /** The pick has landed. If the app took the palette, the new children bloom; if it is still asking, wait a moment,
   *  then show the palette as it is (the pick still lands if the app takes it later). */
  function settle() {
    if (dirty || pending?.kind !== 'child') { draw(true); return }
    grace = window.setTimeout(() => { if (alive && !animating) draw(false) }, 400)
  }

  // ---- The app's palette changed ----
  function newChildren(bloomIn: boolean) { children = locked(sprout(parent, rand, fit())); draw(bloomIn) }
  function accept(p: Pending, incoming: Pal) {
    clearTimeout(grace)
    memo.redo = []
    if (p.kind === 'child') {
      memo.lineage.push(parent); memo.picks.push(p.pick)
      parent = incoming
      newChildren(true)
    } else if (p.kind === 'back') {
      memo.lineage = memo.lineage.slice(0, p.idx); memo.picks = memo.picks.slice(0, p.idx)
      parent = incoming
      newChildren(true)
    } else if (p.kind === 'leaves') {
      // Up to 64 leaves become the palette, with their shares; the old palette stays one step back.
      memo.lineage.push(parent); memo.picks.push('split')
      parent = incoming
      memo.splitOwn.push(incoming)
      newChildren(mode === 'mutate')
      host.status(`The ${incoming.cols.length} leaves are your palette now, with their shares. Mutate grows from them; the old palette is one step back in Ancestors.`)
    } else {
      memo.lineage = []; memo.picks = []
      parent = incoming
      newChildren(mode === 'mutate')
      const n = incoming.cols.length
      if (mode === 'split') {
        memo.splitOwn = [incoming]; memo.splitLine = []; memo.splitPicks = []
        split.setSeed(leadOf(incoming), !st.reducedMotion)
        host.status(`Planted the most colourful of your photo’s ${n} main colours. Now split it.`)
      } else host.status(`Planted ${n} colours from your photo, with the room each takes in it. Now grow them.`)
    }
    drawLineage()
    reflectAny()
  }
  function onPalette(incoming: Pal) {
    const p = pending
    pending = null // anything else replaces a request the app did not carry out
    if (p && samePal(incoming, p.pal)) { accept(p, incoming); return }
    const last = memo.lineage[memo.lineage.length - 1]
    const redo = memo.redo[memo.redo.length - 1]
    if (last && samePal(incoming, last)) {
      // The app's undo took the last step back: so does the family line.
      memo.redo.push({ child: parent, parent: incoming, pick: memo.picks[memo.picks.length - 1] ?? '' })
      memo.lineage.pop(); memo.picks.pop()
      parent = incoming
      newChildren(true)
      drawLineage(); reflectAny()
      if (mode === 'split') syncSplit()
      return
    }
    if (redo && samePal(incoming, redo.child) && samePal(parent, redo.parent)) {
      memo.redo.pop()
      memo.lineage.push(parent); memo.picks.push(redo.pick)
      parent = incoming
      newChildren(true)
      drawLineage(); reflectAny()
      if (mode === 'split') syncSplit()
      return
    }
    // A change made outside Garden: a shuffle, a file, a drag in the palette dock.
    memo.redo = []
    const colsSame = sameCols(parent.cols, incoming.cols)
    const big = bigChange(parent.cols, incoming.cols)
    parent = incoming
    if (big) newChildren(true)
    else {
      // Same rules, same random draws: the children follow the edit instead of jumping.
      children = locked(regrowChildren(children, parent, fit()))
      if (!colsSame && children.some((ch) => samePal(ch.p, parent))) newChildren(true)
      else refill()
    }
    if (mode === 'split') syncSplit()
  }
  /** Split follows the app's palette: a new palette reseeds it from its most colourful colour; a small edit moves the
   *  seed along quietly, unless you have tapped your way to another centre. Leaves it gave the app keep it as it is. */
  function syncSplit() {
    if (memo.splitOwn.some((p) => samePal(p, parent))) return
    const base = memo.splitOwn[memo.splitOwn.length - 1]
    const big = !base || bigChange(base.cols, parent.cols)
    memo.splitOwn = [parent]
    if (big) {
      memo.splitLine = []; memo.splitPicks = []
      split.setSeed(leadOf(parent), !st.reducedMotion)
      drawLineage(); reflectSplit()
    } else if (!memo.splitLine.length) split.setSeed(leadOf(parent), false)
  }

  // ---- Mode ----
  function setMode(m: Mode, force = false) {
    if (m === mode && !force) return
    mode = m
    memo.mode = m
    root.dataset.mode = m
    for (const b of modeBtns) { const on = b.dataset.mode === m; b.classList.toggle('on', on); b.setAttribute('aria-checked', String(on)); b.tabIndex = on ? 0 : -1 }
    hideCard()
    if (m === 'split') { syncSplit(); host.achieved(null) } else draw(!force)
    drawLineage()
    reflectAny()
    layout()
  }

  // ---- Layout: everything inside the room the app's floating panels leave ----
  function layout() {
    if (!alive) return
    const ins = st.insets
    root.classList.toggle('phone', !ins.side && root.clientWidth < 700)
    // A phone held sideways: the dock is a column on the right, so Split's circle goes between the lines and the dock.
    root.classList.toggle('sideways', !!ins.side)
    root.classList.toggle('small', !!ins.side && root.clientWidth < 700)
    // A short stage (a phone with the sheet open) has no room for the tags; the flowers keep it.
    // Under about 420 px the names of eight flowers lie over each other: they step aside, and a tap says the name.
    root.classList.toggle('cramped', !ins.side && root.clientHeight - ins.top - ins.bottom < 420)
    root.style.setProperty('--in-t', `${ins.top}px`)
    root.style.setProperty('--in-r', `${ins.right}px`)
    root.style.setProperty('--in-b', `${ins.bottom}px`)
    root.style.setProperty('--in-l', `${ins.left}px`)
    const rr = root.getBoundingClientRect()
    root.style.setProperty('--top-b', `${Math.round(top.getBoundingClientRect().bottom - rr.top + 10)}px`)
    if (mode === 'mutate') placeMutate()
    else placeSplit()
  }
  function placeSplit() {
    const W = root.clientWidth, H = root.clientHeight, ins = st.insets
    const rr = root.getBoundingClientRect()
    const side = ins.side ?? 0, phone = !side && W < 700
    const topB = top.getBoundingClientRect().bottom - rr.top + 10
    const pr = split.panel.getBoundingClientRect()
    const pRight = pr.right - rr.left, pTop = pr.top - rr.top
    const left = ins.left, right = Math.max(left + 120, W - ins.right), w = right - left
    if (side) {
      // Beside the dock: the whole height is free there, and the ancestors above may be, too.
      const l = pRight + 12, r = W - side, h = H - 10 - topB
      split.place((l + r) / 2, topB + h / 2, Math.max(60, Math.min((r - l) / 2, h / 2)))
      return
    }
    const botT = (phone ? pTop : H - ins.bottom) - 10
    const availH = Math.max(160, botT - topB)
    let cx = left + w / 2, R: number
    if (phone) R = Math.min((w - 24) / 2, availH / 2)
    else {
      // Centred in the free room, or beside the lines panel: whichever gives the bigger circle.
      const R1 = Math.min(330, availH / 2, cx - pRight - 16, right - cx - 16)
      const cx2 = (pRight + right) / 2, R2 = Math.min(360, availH / 2, (right - pRight) / 2 - 16)
      if (R2 > R1 + 1) { cx = cx2; R = R2 } else R = R1
    }
    split.place(cx, topB + availH / 2, Math.max(60, R))
  }
  let raf = 0
  const schedule = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => { raf = 0; layout() }) }
  const ro = new ResizeObserver(schedule)
  ro.observe(root); ro.observe(top); ro.observe(split.panel)

  // ---- Lineage ----
  function swatchRow(box: HTMLElement, p: Pal) {
    p.cols.forEach((c, i) => { const sp = el('span'); sp.style.background = fill(c); sp.style.flexGrow = String(Math.max(0.001, p.shares[i] ?? 0)); box.append(sp) })
  }
  function drawLineage() {
    const line = mode === 'mutate' ? memo.lineage : memo.splitLine.map((x) => x.leaves)
    lineageBar.replaceChildren(el('span', 'kicker', line.length ? 'Ancestors' : mode === 'mutate' ? 'Pick a child to start a family line' : 'Tap a colour to grow from it'))
    line.slice(-10).forEach((p, k, arr) => {
      const idx = line.length - arr.length + k
      const b = el('button')
      b.type = 'button'
      b.setAttribute('aria-label', `Go back to generation ${idx + 1}`)
      b.dataset.tip = mode === 'mutate' ? `Go back to generation ${idx + 1}: ${p.cols.length} colours, ${sharesLabel(p.shares)}` : `Go back to the centre before step ${idx + 1}`
      swatchRow(b, p)
      b.addEventListener('click', () => goBack(idx))
      lineageBar.append(b)
    })
    lineageBar.scrollLeft = lineageBar.scrollWidth // where the row scrolls, the newest ancestor is in view
  }
  function goBack(idx: number): boolean {
    if (mode === 'mutate') {
      const old = memo.lineage[idx]
      if (!old || animating) return false
      const p = lockIn(old)
      pending = { kind: 'back', pal: p, idx }
      host.setPalette(p.cols, p.shares, `Garden: back to generation ${idx + 1}`)
      return true
    }
    const stp = memo.splitLine[idx]
    if (!stp) return false
    memo.splitLine = memo.splitLine.slice(0, idx); memo.splitPicks = memo.splitPicks.slice(0, idx)
    split.setSeed(stp.seed, !st.reducedMotion)
    drawLineage(); reflectSplit()
    return true
  }
  const back = () => goBack((mode === 'mutate' ? memo.lineage.length : memo.splitLine.length) - 1)
  function takeLeaves() {
    const p = lockIn(fitLeaves(leafPal()))
    pending = { kind: 'leaves', pal: p }
    host.setPalette(p.cols, p.shares, `Garden split: ${p.cols.length} leaves`)
  }

  // ---- The taste mirror: what you keep choosing, and what studies say about it ----
  const reflectAny = () => (mode === 'mutate' ? reflect() : reflectSplit())
  function reflect() {
    if (mode !== 'mutate') return
    const real = memo.picks.filter((id) => id !== 'split')
    if (real.length < 4) { mirror.classList.remove('show'); return }
    const count = new Map<string, number>()
    for (const id of real) count.set(id, (count.get(id) ?? 0) + 1)
    const top2 = [...count.entries()].sort((a, b) => b[1] - a[1]).slice(0, 2)
    const lines = top2.map(([id, n]) => { const m = mutationById(id); return m ? `<p><b>${n} × ${m.label.toLowerCase()}.</b> ${m.note ?? ''}</p>` : '' })
    mirror.innerHTML = `<h3>What you keep choosing</h3>${lines.join('')}<p>These are your eyes at work. The studies describe averages, not your taste.</p>`
    mirror.classList.add('show')
  }
  /** In Split, the mirror counts which side of each line you tap. */
  function reflectSplit() {
    if (mode !== 'split') return
    const P = memo.splitPicks.filter((p) => p.depth >= 1)
    if (P.length < 4) { mirror.classList.remove('show'); return }
    const words: [string, string][] = [['darker', 'lighter'], ['cooler', 'warmer'], ['more muted', 'more vivid']]
    const out: string[] = []
    for (let line = 0; line < 3; line++) {
      const seen = P.filter((p) => p.depth > line)
      if (seen.length < 3) continue
      const yang = seen.filter((p) => linesOf(p.bits, p.depth)[line]).length
      const side = yang * 2 >= seen.length ? 1 : 0
      const n = side ? yang : seen.length - yang
      if (n / seen.length >= 0.75) out.push(`<p><b>${n} of ${seen.length} × ${words[line]?.[side] ?? ''}.</b> Line ${line + 1} keeps going one way.</p>`)
    }
    if (!out.length) out.push('<p>No side wins yet: you move both ways on every line.</p>')
    mirror.innerHTML = `<h3>What you keep choosing</h3>${out.join('')}<p>These are your eyes at work, not a rule.</p>`
    mirror.classList.add('show')
  }

  // ---- The hover card for a node of the split ----
  function showCard(n: SplitNode, at: { x: number; y: number }) {
    card.innerHTML = cardHtml(n, split.levels, fill(n.col))
    card.classList.add('show')
    const rr = root.getBoundingClientRect(), r = card.getBoundingClientRect()
    let L = at.x + 16, T = at.y + 18
    if (L + r.width > rr.right - 8) L = at.x - r.width - 16
    if (T + r.height > rr.bottom - 8) T = at.y - r.height - 14
    card.style.left = `${Math.max(rr.left + 8, L) - rr.left}px`
    card.style.top = `${Math.max(rr.top + 8, T) - rr.top}px`
  }
  const hideCard = () => card.classList.remove('show')

  // ---- Planting from a photo ----
  async function plant(f: File) {
    try {
      const img = await createImageBitmap(f)
      if (!alive) { img.close(); return }
      const sc = 64 / Math.max(img.width, img.height)
      const W = Math.max(1, Math.round(img.width * sc)), H = Math.max(1, Math.round(img.height * sc))
      const c = new OffscreenCanvas(W, H)
      const g = c.getContext('2d')
      if (!g) throw new Error('no 2d canvas')
      g.drawImage(img, 0, 0, W, H)
      img.close()
      const d = g.getImageData(0, 0, W, H).data
      const px: Oklab[] = []
      // Clear pixels have no colour to plant.
      for (let i = 0; i + 3 < d.length; i += 4) if ((d[i + 3] ?? 255) >= 128) px.push(rgbToOklab([(d[i] ?? 0) / 255, (d[i + 1] ?? 0) / 255, (d[i + 2] ?? 0) / 255]))
      const found = mainColours(px, fit())
      if (!found.cols.length) { host.status('That photo has no colours to plant.'); return }
      const p = lockIn(found)
      pending = { kind: 'plant', pal: p }
      host.setPalette(p.cols, p.shares, 'Garden: planted from a photo')
    } catch {
      if (alive) host.status('That file could not be read as a photo.')
    }
  }
  btnPhoto.addEventListener('click', () => file.click())
  file.addEventListener('change', () => { const f = file.files?.[0]; if (f) void plant(f); file.value = '' })
  // A photo dropped on the garden is planted; anything else goes on to the app (palette files).
  const hasImage = (e: DragEvent) => [...(e.dataTransfer?.items ?? [])].some((it) => it.kind === 'file' && it.type.startsWith('image/'))
  root.addEventListener('dragover', (e) => { if (hasImage(e)) { e.preventDefault(); root.classList.add('dragging') } })
  root.addEventListener('dragleave', (e) => { if (!(e.relatedTarget instanceof globalThis.Node && root.contains(e.relatedTarget))) root.classList.remove('dragging') })
  root.addEventListener('drop', (e) => {
    root.classList.remove('dragging')
    const f = e.dataTransfer?.files[0]
    if (f && f.type.startsWith('image/')) { e.preventDefault(); e.stopPropagation(); void plant(f) }
  })

  // ---- Start ----
  root.classList.toggle('still', st.reducedMotion)
  root.classList.toggle('dark', st.dark)
  setMode(mode, true)
  if (mode === 'split') { syncSplit(); host.achieved(null) }

  return {
    update(next: ModeState) {
      const prev = st
      st = next
      root.classList.toggle('still', next.reducedMotion)
      root.classList.toggle('dark', next.dark)
      const lookChanged = prev.squint !== next.squint || prev.vision !== next.vision || prev.gamut !== next.gamut
      const wallChanged = prev.wall.label !== next.wall.label || prev.gamut !== next.gamut
      const incoming = palOf(next)
      if (!samePal(incoming, parent)) onPalette(incoming)
      else if (wallChanged || prev.locked.join() !== next.locked.join()) { children = locked(regrowChildren(children, parent, fit())); refill() }
      if (wallChanged) split.regrow()
      if (lookChanged) {
        hideCard()
        if (!animating) for (const b of blooms) recolour(b)
        split.recolour()
        drawLineage()
      }
      if (!sameInsets(prev.insets, next.insets)) layout()
    },
    key(e: KeyboardEvent): boolean {
      if (e.metaKey || e.ctrlKey || e.altKey) return false
      const t = e.target instanceof HTMLElement ? e.target : null
      if (t && (t.closest('input, textarea, select, [contenteditable]') || t.getAttribute('role') === 'slider')) return false
      const k = e.key.toLowerCase()
      if (k === 'm') { setMode(mode === 'mutate' ? 'split' : 'mutate'); return true }
      if (e.key === 'Backspace') { if (back()) { e.preventDefault(); return true } return false }
      if (k === 'u' && mode === 'split') { takeLeaves(); return true }
      return false
    },
    destroy() {
      alive = false
      cancelAnimationFrame(raf)
      clearTimeout(grace)
      clearTimeout(flight)
      ro.disconnect()
      for (const a of root.getAnimations({ subtree: true })) a.cancel()
      memo.splitSeed = split.seed()
      memo.depth = split.depth()
      host.achieved(null)
      root.remove()
      if (addedClass) stage.classList.remove('mode-garden')
    },
  }
}
