// Split's view: a vector sunburst (Shao Yong's circle) and the lines panel, read from the bottom like a trigram.
// Everything it listens to is its own element, so removing the elements leaves nothing behind.
import { valueOf, type Oklch } from '../../engine'
import { clamp, el, hexOf } from '../shared/kit'
import { s } from './draw'
import {
  AXIS_ENDS, AXIS_NAME, AXIS_UNIT, GOLDEN_YIN, MAX_DEPTH, PALETTE_MAX, gapSector, grow, labelOf, leafPalette, lineWords, linesOf, nodeName, sane,
  spreadOf, splitColour, type CMax, type Level, type SplitNode,
} from './split-math'

export interface SplitHooks {
  /** Leaves changed (seed, spread, room or depth). */
  change: () => void
  /** A node was tapped; it becomes the new centre. */
  pick: (n: SplitNode) => void
  /** Pointer or focus over a node (or null when it leaves). */
  hover: (n: SplitNode | null, at?: { x: number; y: number }) => void
  /** "Use these colours": the leaves become the app's palette. */
  use: () => void
}
/** What the view reads from the app's state, live. */
export interface SplitEnv { cMax: () => CMax; paint: (p: Oklch) => string; still: () => boolean }

export interface SplitView {
  readonly stage: HTMLDivElement
  readonly panel: HTMLDivElement
  readonly levels: Level[]
  depth: () => number
  seed: () => Oklch
  leaves: () => ReturnType<typeof leafPalette>
  setSeed: (c: Oklch, unfold?: boolean) => void
  setDepth: (d: number) => void
  setRoom: (k: number, yin: number) => void
  place: (cx: number, cy: number, R: number) => void
  /** The look changed (squint, vision, gamut): fills only. */
  recolour: () => void
  /** The wall changed: the colours split again inside it. */
  regrow: () => void
}

/** Small drawing of the lines, bottom line at the bottom: yang solid, yin broken. Vector, so it stays sharp. */
export function linesSvg(n: SplitNode, w = 22): string {
  const L = linesOf(n.bits, n.depth)
  const gap = 4, th = 3, h = L.length * th + (L.length - 1) * gap
  const rows = L.map((yang, i) => {
    const y = h - (i + 1) * th - i * gap
    return yang ? `<rect x="0" y="${y}" width="${w}" height="${th}" rx=".6"/>` : `<rect x="0" y="${y}" width="${w * 0.42}" height="${th}" rx=".6"/><rect x="${w * 0.58}" y="${y}" width="${w * 0.42}" height="${th}" rx=".6"/>`
  })
  return `<svg class="lines" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" aria-hidden="true">${rows.join('')}</svg>`
}

const ZH = 'lang="zh-Hant-TW"'
/** The hover card for a node. */
export function cardHtml(n: SplitNode, levels: readonly Level[], fill: string): string {
  const nm = nodeName(n)
  const head = n.depth === 0
    ? `<b class="zh" ${ZH}>太極</b><span>the seed, before any split</span>`
    : `${nm?.sign ? `<span class="sign">${nm.sign}</span>` : linesSvg(n)}${nm ? `<b class="zh" ${ZH}>${nm.name}</b>` : ''}`
  const words = n.depth ? `<p class="words">${lineWords(n, levels).join(' · ')}</p>` : ''
  const bin = n.depth ? `<p class="bin">${n.bits.toString(2).padStart(n.depth, '0')} = ${n.bits} of ${2 ** n.depth}</p>` : ''
  return `<div class="card-head">${head}</div>${words}<p class="hexv"><i style="background:${fill}"></i>${hexOf(n.col)} · value ${Math.round(valueOf(n.col))} · ${(n.share * 100).toFixed(n.share < 0.1 ? 1 : 0)} %</p>${bin}`
}

export function mountSplit(hooks: SplitHooks, env: SplitEnv, start: { seed: Oklch; levels: Level[]; depth: number }): SplitView {
  const levels = start.levels
  let depth = clamp(Math.round(start.depth), 1, MAX_DEPTH)
  let seed = sane(start.seed)
  let rings: SplitNode[][] = grow(seed, levels, depth, env.cMax())

  const stage = el('div', 'split-stage')
  const svg = s('svg', { viewBox: '-1000 -1000 2000 2000', class: 'sunburst', role: 'group', 'aria-label': 'The palette as a circle of splits' }, stage)
  let groups: SVGGElement[] = []
  let paths: SVGPathElement[][] = []
  let hot: SVGPathElement[] = []

  // Ring radii in view units (the view is 2000 wide, so 2-decimal paths are exact to a hundred-thousandth of the radius):
  // a centre disc, equal inner rings and a wider outer ring (the palette itself).
  const U = 1000
  const radii = () => {
    const rc = depth <= 1 ? 0.34 : depth <= 3 ? 0.25 : 0.16
    const w = (0.985 - rc) / (depth - 1 + 1.6)
    const out: [number, number][] = [[0, rc]]
    for (let k = 1; k <= depth; k++) { const r0 = rc + (k - 1) * w; out.push([r0, k === depth ? 0.985 : r0 + w]) }
    return out.map(([a, b]) => [a * U, b * U] as [number, number])
  }
  // Shapes are separated by real gaps (the backdrop shows through), never by outlines. Sector sides run parallel to
  // the radius, half a gap away, so every gap has the same width from the centre to the rim.
  const GAP = 0.010 * U
  const dOf = (n: SplitNode, r0: number, r1: number): string => {
    if (n.depth === 0) { const r = r1 - GAP / 2; return `M0 ${-r}A${r} ${r} 0 1 1 0 ${r}A${r} ${r} 0 1 1 0 ${-r}Z` }
    return gapSector(r0 + GAP / 2, r1 - GAP / 2, n.a0, n.a1, n.a1 - n.a0 >= 359.999 ? 0 : GAP / 2)
  }

  function build() {
    svg.replaceChildren()
    groups = []; paths = []; hot = []
    rings.forEach((ring, k) => {
      const g = s('g', { class: `ring ring-${k}` }, svg)
      groups.push(g)
      paths.push(ring.map((n) => {
        const p = s('path', { class: k === 0 ? 'node centre' : 'node', 'data-k': k, 'data-bits': n.bits }, g)
        if (k > 0) { p.setAttribute('tabindex', k === depth ? '0' : '-1'); p.setAttribute('role', 'button') }
        return p
      }))
    })
    shape(); colour()
  }
  // Geometry changes only with room (ratios) or depth; colour changes only fills.
  function shape() {
    const R = radii()
    rings.forEach((ring, k) => { const r = R[k]; if (r) ring.forEach((n) => paths[k]?.[n.bits]?.setAttribute('d', dOf(n, r[0], r[1]))) })
  }
  function colour() {
    rings.forEach((ring, k) => ring.forEach((n) => {
      const p = paths[k]?.[n.bits]
      if (!p) return
      p.setAttribute('fill', env.paint(n.col))
      if (k > 0) p.setAttribute('aria-label', `${labelOf(n, levels)}. ${hexOf(n.col)}, ${Math.round(n.share * 100)} percent. Tap to make it the centre.`)
      else p.setAttribute('aria-label', `The seed, 太極: ${hexOf(n.col)}`)
    }))
  }
  function regrow(geometry: boolean) {
    rings = grow(seed, levels, depth, env.cMax())
    if (geometry) shape()
    colour()
    drawPanel()
    hooks.change()
  }
  function unfold() {
    if (env.still()) return
    groups.forEach((g, k) => g.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 360, delay: k * 110, easing: 'ease-out', fill: 'backwards' }))
  }

  const nodeAt = (t: EventTarget | null): SplitNode | null => {
    const p = t instanceof Element ? t.closest('path.node') : null
    if (!(p instanceof SVGPathElement)) return null
    return rings[Number(p.dataset.k)]?.[Number(p.dataset.bits)] ?? null
  }
  // Hover lifts the node a little outward, and its complement (every line flipped, straight across) with it.
  const light = (n: SplitNode | null) => {
    for (const p of hot) { p.classList.remove('hot', 'twin'); p.style.transform = '' }
    hot = []
    if (!n || n.depth === 0) return
    const lift = (m: SplitNode, cls: string) => {
      const p = paths[m.depth]?.[m.bits]
      if (!p) return
      const mid = (((m.a0 + m.a1) / 2) * Math.PI) / 180, d = 0.022 * U
      p.classList.add(cls)
      p.style.transform = `translate(${(Math.sin(mid) * d).toFixed(2)}px, ${(-Math.cos(mid) * d).toFixed(2)}px)`
      hot.push(p)
    }
    lift(n, 'hot')
    const twin = rings[n.depth]?.[(2 ** n.depth - 1) ^ n.bits]
    if (twin) lift(twin, 'twin')
  }
  svg.addEventListener('pointermove', (e) => { const n = nodeAt(e.target); light(n); hooks.hover(n, { x: e.clientX, y: e.clientY }) })
  svg.addEventListener('pointerleave', () => { light(null); hooks.hover(null) })
  svg.addEventListener('focusin', (e) => {
    const n = nodeAt(e.target); light(n)
    const r = (e.target as Element).getBoundingClientRect()
    hooks.hover(n, { x: r.left + r.width / 2, y: r.top + r.height / 2 })
  })
  svg.addEventListener('focusout', () => { light(null); hooks.hover(null) })
  svg.addEventListener('click', (e) => { const n = nodeAt(e.target); if (n && n.depth > 0) { light(null); hooks.hover(null); hooks.pick(n) } })
  svg.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return
    const n = nodeAt(e.target)
    // Space picks only a node reached with the keyboard; after a tap, Space stays the app's shuffle.
    if (e.key === ' ' && !(e.target instanceof Element && e.target.matches(':focus-visible'))) return
    if (n && n.depth > 0) { e.preventDefault(); e.stopPropagation(); hooks.pick(n) }
  })

  // ---- The panel: lines read from the bottom, like a trigram ----
  const panel = el('div', 'panel split-panel')
  const depthSeg = el('div', 'g-seg depth')
  depthSeg.setAttribute('role', 'radiogroup')
  depthSeg.setAttribute('aria-label', 'How many leaves')
  const depthTips = ['Two forms, 兩儀: one split, by value.', 'Four images, 四象: value, then warmth.', 'Eight trigrams, 八卦: value, warmth, chroma.']
  for (let d = 1; d <= MAX_DEPTH; d++) {
    const b = el('button', '', String(2 ** d))
    b.type = 'button'
    b.dataset.d = String(d)
    b.setAttribute('role', 'radio')
    b.dataset.tip = depthTips[d - 1]
      ?? (d === 6 ? 'Go deeper: a hexagram is two trigrams, so 64 leaves. Lines 4 to 6 repeat value, warmth and chroma, gentler. The 64 then fall in Shao Yong’s order.'
        : `Go deeper: line ${d} splits by ${AXIS_NAME[levels[d - 1]?.axis ?? 'value'].toLowerCase()} again, gentler.`)
    b.addEventListener('click', () => setDepth(d))
    depthSeg.append(b)
  }
  depthSeg.addEventListener('keydown', (e) => {
    const step = e.key === 'ArrowRight' || e.key === 'ArrowUp' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -1 : 0
    if (!step) return
    e.preventDefault(); e.stopPropagation()
    setDepth(depth + step)
    depthSeg.querySelector<HTMLButtonElement>(`button[data-d="${depth}"]`)?.focus()
  })
  // On phones the circle comes first: the lines fold away until asked for.
  const linesBtn = el('button', 'chip lines-btn', 'Lines')
  linesBtn.type = 'button'
  linesBtn.dataset.tip = 'The rule behind each ring: how much room each side gets, and how far apart the two sides go.'
  linesBtn.setAttribute('aria-expanded', 'false')
  linesBtn.addEventListener('click', () => {
    const open = panel.classList.toggle('lines-open')
    linesBtn.classList.toggle('on', open)
    linesBtn.setAttribute('aria-expanded', String(open))
  })
  const head = el('div', 'split-head', '<span class="kicker">Leaves</span>')
  head.append(linesBtn, depthSeg)

  const rowsBox = el('div', 'split-rows')
  interface Row { el: HTMLDivElement; room: HTMLDivElement; yin: HTMLSpanElement; yang: HTMLSpanElement; knob: HTMLSpanElement; num: HTMLSpanElement; spread: HTMLInputElement; sval: HTMLSpanElement }
  const rows: Row[] = levels.map((lv, k) => {
    const row = el('div', 'split-row')
    const name = el('span', 'line-name', `<small>${k + 1}</small>${AXIS_NAME[lv.axis]}`)
    const room = el('div', 'room')
    room.tabIndex = 0
    room.setAttribute('role', 'slider')
    room.setAttribute('aria-label', `Line ${k + 1}: room for the ${AXIS_ENDS[lv.axis][0]} side`)
    room.setAttribute('aria-valuemin', '10')
    room.setAttribute('aria-valuemax', '90')
    room.dataset.tip = `Room: how much of the picture the ${AXIS_ENDS[lv.axis][0]} side gets, against the ${AXIS_ENDS[lv.axis][1]} side. Drag; it snaps at 50 and at the golden split.`
    const yin = el('span', 'yin'), yang = el('span', 'yang'), knob = el('span', 'knob'), num = el('span', 'num')
    room.append(yin, yang, knob)
    const spread = el('input')
    spread.type = 'range'; spread.min = '0'; spread.max = '100'; spread.step = '1'
    spread.setAttribute('aria-label', `Line ${k + 1}: how far apart the two ${AXIS_NAME[lv.axis].toLowerCase()} sides go`)
    spread.dataset.tip = lv.axis === 'chroma' ? 'Spread: how far the muted side moves toward grey, and the vivid side toward the most chroma your screen can show there.'
      : `Spread: how far apart the ${AXIS_ENDS[lv.axis][0]} and ${AXIS_ENDS[lv.axis][1]} sides go${lv.axis === 'value' ? ' (in value, CIELAB L*)' : ' (hue turned toward orange and toward blue, the painter’s warm and cool ends)'}.`
    const sval = el('span', 'sval')
    spread.addEventListener('input', () => { lv.spread = Number(spread.value) / 100; regrow(false) })
    roomDrag(room, k)
    row.append(name, room, num, spread, sval)
    rowsBox.append(row)
    return { el: row, room, yin, yang, knob, num, spread, sval }
  })
  const cols = el('div', 'split-cols', '<span></span><span>Room</span><span></span><span>Spread</span><span></span>')
  cols.setAttribute('aria-hidden', 'true')
  const chips = el('div', 'split-chips')
  const mkChip = (label: string, yin: number, tip: string) => {
    const b = el('button', 'chip', label)
    b.type = 'button'; b.dataset.tip = tip; b.dataset.yin = String(yin)
    b.addEventListener('click', () => { for (const lv of levels) lv.yin = yin; regrow(true) })
    chips.append(b)
  }
  mkChip('Even', 0.5, 'Every split gives both sides the same room: all leaves equal.')
  mkChip('Golden', GOLDEN_YIN, 'Every split gives 62 to the dark, cool, muted side and 38 to the other (the golden ratio). The leaves multiply out to one quiet lead and a small vivid accent. Tradition, not a lab finding.')
  const use = el('button', 'primary use')
  use.type = 'button'
  use.dataset.key = 'U'
  use.addEventListener('click', () => hooks.use())
  const foot = el('div', 'split-foot')
  foot.append(chips, use)
  panel.append(head, rowsBox, cols, foot)

  function roomDrag(room: HTMLDivElement, k: number) {
    const SNAP = [0.5, 0.382, 0.618]
    const setAt = (clientX: number) => {
      const r = room.getBoundingClientRect()
      let v = clamp((clientX - r.left) / Math.max(1, r.width), 0.1, 0.9)
      for (const sp of SNAP) if (Math.abs(v - sp) < 0.012) v = sp
      setRoom(k, v)
    }
    room.addEventListener('pointerdown', (e) => {
      e.preventDefault()
      room.setPointerCapture(e.pointerId)
      setAt(e.clientX)
      const mv = (ev: PointerEvent) => setAt(ev.clientX)
      const up = () => { room.removeEventListener('pointermove', mv); room.removeEventListener('pointerup', up); room.removeEventListener('pointercancel', up) }
      room.addEventListener('pointermove', mv)
      room.addEventListener('pointerup', up)
      room.addEventListener('pointercancel', up)
    })
    room.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
      // The app moves the selected colour with the arrows; here they move the room instead.
      e.preventDefault(); e.stopPropagation()
      setRoom(k, clamp((levels[k]?.yin ?? 0.5) + (e.key === 'ArrowRight' ? 0.01 : -0.01), 0.1, 0.9))
    })
  }

  function drawPanel() {
    for (const b of depthSeg.querySelectorAll<HTMLButtonElement>('button')) {
      const on = Number(b.dataset.d) === depth
      b.classList.toggle('on', on)
      b.setAttribute('aria-checked', String(on))
      b.tabIndex = on ? 0 : -1
    }
    const cMax = env.cMax()
    rows.forEach((row, k) => {
      const lv = levels[k]
      if (!lv) return
      row.el.hidden = k >= depth
      // Each row shows its own split applied to the seed: what this axis does, in this palette's colours.
      const [a, b] = splitColour(seed, lv, cMax)
      row.yin.style.background = env.paint(a); row.yang.style.background = env.paint(b)
      // The border between the two sides is a gap, not a line.
      const pc = lv.yin * 100
      row.yin.style.width = `calc(${pc}% - 1.5px)`; row.yang.style.left = `calc(${pc}% + 1.5px)`; row.yang.style.width = `calc(${100 - pc}% - 1.5px)`
      row.knob.style.left = `${pc}%`
      row.num.textContent = `${Math.round(pc)} · ${100 - Math.round(pc)}`
      row.room.setAttribute('aria-valuenow', String(Math.round(pc)))
      if (document.activeElement !== row.spread) row.spread.value = String(Math.round(lv.spread * 100))
      row.spread.style.setProperty('--fill', `${row.spread.value}%`)
      row.sval.textContent = AXIS_UNIT[lv.axis].show(spreadOf(lv))
    })
    const used = levels.slice(0, depth)
    for (const c of chips.querySelectorAll<HTMLButtonElement>('.chip')) {
      const on = used.every((lv) => Math.abs(lv.yin - Number(c.dataset.yin)) < 0.004)
      c.classList.toggle('on', on)
      c.setAttribute('aria-pressed', String(on))
    }
    const n = 2 ** depth
    use.textContent = n > PALETTE_MAX ? `Use ${PALETTE_MAX} of these ${n}` : `Use these ${n} colours`
    use.dataset.tip = n > PALETTE_MAX
      ? `A palette holds ${PALETTE_MAX} colours, so ${PALETTE_MAX} leaves spread evenly around the circle go in, with their shares. One undo step.`
      : `Put the ${n} leaves in your palette, with their shares. One undo step.`
  }

  function setSeed(c: Oklch, doUnfold = true) { seed = sane(c); regrow(false); if (doUnfold) unfold() }
  function setDepth(d: number) {
    const dd = clamp(Math.round(d), 1, MAX_DEPTH)
    if (dd === depth) return
    const deeper = dd > depth
    depth = dd
    rings = grow(seed, levels, depth, env.cMax())
    build()
    drawPanel()
    hooks.change()
    if (deeper && !env.still()) groups[depth]?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 420, easing: 'ease-out' })
  }
  function setRoom(k: number, yin: number) {
    const lv = levels[k]
    if (!lv) return
    lv.yin = clamp(yin, 0.1, 0.9)
    regrow(true)
  }
  function place(cx: number, cy: number, R: number) {
    stage.style.cssText = `left:${cx - R}px;top:${cy - R}px;width:${2 * R}px;height:${2 * R}px`
  }

  build()
  drawPanel()
  return {
    stage, panel, levels,
    depth: () => depth, seed: () => seed,
    leaves: () => leafPalette(rings),
    setSeed, setDepth, setRoom, place,
    recolour: () => { colour(); drawPanel() },
    regrow: () => regrow(false),
  }
}
