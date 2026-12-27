// Grow: your palette, living. Six growth patterns paint with the palette at its shares: reaction–diffusion and slime
// mould on WebGL2, line growth, flow lines, veins and pebbles as SVG. Each tries to give every colour exactly its
// share, and what each colour really covers goes back to the app (host.achieved), about four times a second while it
// changes. The palette, its shares, squint and see-as belong to the app; Grow owns the pattern and its presets, the
// ground (light or dark), the blend (smooth or steps), and play, step, seed and clear.
import './grow.css'
import {
  deltaEOK, fitted, greyOf, nameOf, normalShares, oklabToRgb, rgbToOklab, rgbToOklch, simulate, valueOf, type Oklch, type Vision,
} from '../../engine'
import { clamp, el, GAMUT, Tone } from '../shared/kit'
import type { Insets, ModeInfo, ModeState, ModeView, MountMode } from '../types'
import { FlowLines } from './patterns/flow'
import { floatsOk } from './patterns/gl'
import { LineGrowth } from './patterns/linegrowth'
import { Pebbles } from './patterns/pebbles'
import { ReactionDiffusion } from './patterns/rd'
import { rampOrder } from './patterns/shares'
import { Slime } from './patterns/slime'
import type { Lab, Paint, Pattern, Stage } from './patterns/types'
import { Veins } from './patterns/veins'

export const info: ModeInfo = {
  id: 'grow',
  label: 'Grow',
  tip: 'Your palette, living: growth patterns paint with it at its shares.',
  about: `<p>Living patterns, each painted with your palette, so you can feel how its colours behave in organic forms.</p>
<ul><li><b>Pick a pattern</b> (N). Each maps its structure to the palette: a field, a line, a branching tree, strokes or pebbles.</li>
<li><b>Shares first.</b> Every pattern tries to give each colour its share from the share bar. Real, under the bar, shows what each colour really covers.</li>
<li><b>Tap or drag</b> on the picture to seed it (or press A).</li>
<li>Tap <b>Reads in grey</b> under the strip to see values only: do figure and ground still separate? Tap <b>Red–green safe</b> to see which colours a colour-blind viewer may confuse.</li></ul>
<p>60 · 30 · 10 and the golden split are designers\u2019 traditions, not lab findings.</p>`,
  keys: [
    ['N', 'Next pattern'],
    ['Shift + N', 'Previous pattern'],
    ['P', 'Pause or play'],
    ['.', 'Step: grow a little'],
    ['A', 'Add a seed'],
    ['C', 'Clear'],
    ['G', 'Ground: light or dark'],
    ['B', 'Blend: smooth or steps (fields only)'],
  ],
}

const FADE = 420
const NS = 'http://www.w3.org/2000/svg'
const VISION_NAMES: Record<Vision, string> = { normal: 'normal', deutan: 'deutan', protan: 'protan', tritan: 'tritan', achroma: 'achroma' }
const NO_GPU = 'Needs WebGL2 with float textures, which this browser doesn\u2019t offer'

type Maker = { id: string; label: string; gpu: boolean; make: (s: Stage) => Pattern }
const MAKERS: Maker[] = [
  { id: 'rd', label: 'Reaction–diffusion', gpu: true, make: (s) => new ReactionDiffusion(s) },
  { id: 'line', label: 'Line growth', gpu: false, make: (s) => new LineGrowth(s) },
  { id: 'slime', label: 'Slime mould', gpu: true, make: (s) => new Slime(s) },
  { id: 'flow', label: 'Flow lines', gpu: false, make: (s) => new FlowLines(s) },
  { id: 'veins', label: 'Veins', gpu: false, make: (s) => new Veins(s) },
  { id: 'pebbles', label: 'Pebbles', gpu: false, make: (s) => new Pebbles(s) },
]

/** What Grow keeps between visits in one session: switching modes and back returns to the same picture settings. */
const memory = { pattern: 'rd', darkGround: false, steps: false, presets: {} as Record<string, string> }


function pill(label: string, tip = '', key = ''): HTMLButtonElement {
  const b = el('button', 'g-pill')
  b.type = 'button'
  b.textContent = label
  if (tip) b.dataset.tip = tip
  if (key) { b.dataset.key = key; b.setAttribute('aria-keyshortcuts', key === '.' ? 'Period' : key) }
  return b
}

export const mount: MountMode = (host_el, host, first) => {
  let state: ModeState = first
  let darkGround = memory.darkGround
  let steps = memory.steps
  let running = !first.reducedMotion
  let stepOnce = false
  let dead = false
  const sound = new Tone()
  const paint: Paint = { n: 0, colours: [], shares: [], order: [], ground: 0, darkPaper: darkGround, steps, version: 0, shown: [], shownVersion: 0 }

  // ---- Stage: the picture fills the mode's element; the app's glass panels float over it ----
  const ownClass = !host_el.classList.contains('mode-grow')
  if (ownClass) host_el.classList.add('mode-grow')
  const root = el('div', 'g-root')
  const colourRules = el('style')
  const pic = el('div', 'g-pic')
  pic.setAttribute('role', 'img')
  const canvas = el('canvas')
  const svg = document.createElementNS(NS, 'svg')
  svg.setAttribute('class', 'g-vec')
  svg.setAttribute('preserveAspectRatio', 'none')
  pic.append(canvas, svg)
  const ui = el('div', 'g-ui')
  root.append(colourRules, pic, ui)
  host_el.append(root)

  let gl: WebGL2RenderingContext | null = null
  try { gl = canvas.getContext('webgl2', { antialias: false, alpha: false, premultipliedAlpha: false, powerPreference: 'high-performance' }) } catch { gl = null }
  if (gl && !floatsOk(gl)) { gl.getExtension('WEBGL_lose_context')?.loseContext(); gl = null }
  if (gl) { try { gl.drawingBufferColorSpace = GAMUT === 'p3' ? 'display-p3' : 'srgb' } catch { /* older browsers draw in sRGB */ } }
  const sizeNow = () => ({ w: Math.max(1, pic.clientWidth || innerWidth), h: Math.max(1, pic.clientHeight || innerHeight), dpr: Math.min(3, devicePixelRatio || 1) })
  const stage: Stage = { ...sizeNow(), svg, gl, paint, reduced: first.reducedMotion }

  // Colour classes for the vector patterns: palette colour i is --g-c{i} on the root, set every frame a fade runs.
  let rulesFor = 0
  const ensureRules = (n: number) => {
    if (n <= rulesFor) return
    rulesFor = n
    colourRules.textContent = Array.from({ length: n }, (_, i) => `.mode-grow .g-vec .s${i}{stroke:var(--g-c${i})}.mode-grow .g-vec .f${i}{fill:var(--g-c${i})}`).join('')
  }

  // ---- Patterns ----
  const patterns = new Map<string, Pattern>()
  for (const m of MAKERS) {
    if (m.gpu && !gl) continue
    try { patterns.set(m.id, m.make(stage)) } catch (e) { console.warn(`Grow: ${m.label} could not start`, e) }
  }
  for (const [id, p] of patterns) { const pre = memory.presets[id]; if (pre) p.setPreset(pre) }
  const firstPattern = patterns.get(memory.pattern) ?? patterns.get('rd') ?? patterns.get('line')
  if (!firstPattern) {
    // Give back what was made before saying so: the GL context, and the patterns that did start.
    for (const p of patterns.values()) p.dispose()
    gl?.getExtension('WEBGL_lose_context')?.loseContext()
    root.replaceChildren()
    throw new Error('no pattern could start')
  }
  let active: Pattern = firstPattern
  const stale = new Set<string>()

  // ---- Controls: the look (top left) and the dock (bottom), inside the room the app's panels leave ----
  const look = el('div', 'g-panel g-look')
  const btnGround = pill('', 'Which end of the value ramp is the ground: the lightest colour or the darkest. Line pictures sit on light or dark paper.', 'G')
  const btnBlend = pill('', 'Fields (reaction–diffusion, slime mould) as smooth blends between colours, or as flat steps', 'B')
  const btnSound = pill('Sound: off', 'A chime when you seed, a thud when you clear')
  look.append(btnGround, btnBlend, btnSound)

  const dock = el('div', 'g-panel g-dock')
  const caption = el('p', 'g-caption')
  caption.setAttribute('aria-live', 'polite')
  const note = el('p', 'g-note')
  const picker = el('div', 'g-patterns')
  picker.setAttribute('role', 'group')
  picker.setAttribute('aria-label', 'Pattern')
  const tools = el('div', 'g-tools')
  const presetRow = el('div', 'g-presets')
  const btnPlay = pill('', 'Pause or play the growth', 'P')
  const btnStep = pill('Step', 'Grow a little, then stop', '.')
  const btnSeed = pill('Add seed', 'Seed the picture somewhere new', 'A')
  const btnClear = pill('Clear', 'Start the picture again', 'C')
  const actions = el('div', 'g-actions')
  actions.append(btnPlay, btnStep, btnSeed, btnClear)
  tools.append(presetRow, actions)
  const patternButtons = new Map<string, HTMLButtonElement>()
  for (const m of MAKERS) {
    const live = patterns.get(m.id)
    const b = pill(m.label, live ? `${live.caption.split('. ')[0] ?? ''}.` : NO_GPU)
    if (!live) b.disabled = true
    b.addEventListener('click', () => choose(m.id))
    patternButtons.set(m.id, b)
    picker.append(b)
  }
  // Phones: the picture comes first, so what it teaches, its presets and its tools fold away behind one button.
  const btnMore = pill('More', 'What this pattern teaches, its presets, and pause, step, seed and clear')
  btnMore.classList.add('g-more')
  btnMore.setAttribute('aria-expanded', 'false')
  btnMore.addEventListener('click', () => {
    const open = dock.classList.toggle('open')
    btnMore.textContent = open ? 'Less' : 'More'
    btnMore.setAttribute('aria-expanded', String(open))
  })
  picker.append(btnMore)
  dock.append(caption, note, picker, tools)
  ui.append(look, dock)

  const placeUi = (s: Insets) => {
    // On a phone held sideways the app's dock is a column on the right: the controls use the full height beside it.
    ui.style.inset = `${Math.round(s.top)}px ${Math.round(s.side || s.right)}px ${s.side ? 10 : Math.round(s.bottom)}px ${Math.round(s.left)}px`
    // A short stage (a phone with the sheet open) keeps the picture and the pattern buttons; the look row and caption step aside.
    ui.classList.toggle('cramped', !s.side && innerHeight - s.top - s.bottom < 340)
  }

  // ---- Colours on screen: the app's lens (squint, see as) and fades ----
  let fadeFrom: Lab[] = []
  let fadeTo: Lab[] = []
  let fadeStart = -1
  const throughLens = (p: Oklch): Oklch => {
    let q = p
    if (state.vision !== 'normal') q = rgbToOklch(simulate(fitted(q, 'srgb').rgb, state.vision), 'srgb')
    if (state.squint) q = { ...greyOf(q), h: 0 }
    return q
  }
  const shownLab = (p: Oklch): Lab => {
    const l = rgbToOklab(fitted(throughLens(p), GAMUT).rgb, GAMUT)
    return [l[0], l[1], l[2]]
  }
  const cssLab = (lab: Lab): string => {
    const rgb = oklabToRgb(lab, GAMUT).map((v) => clamp(v, 0, 1))
    if (GAMUT === 'p3') return `color(display-p3 ${rgb.map((v) => v.toFixed(4)).join(' ')})`
    return `rgb(${rgb.map((v) => Math.round(v * 255)).join(' ')})`
  }
  /** Fade every colour on screen to what the palette and lens say now (OKLab, 420 ms: never a flash). */
  const retarget = () => {
    const to = paint.colours.map(shownLab)
    fadeFrom = to.map((t, i) => paint.shown[i] ?? t)
    fadeTo = to
    fadeStart = performance.now()
  }
  const fadeTick = (now: number) => {
    if (fadeStart < 0) return
    const k = Math.min(1, (now - fadeStart) / FADE)
    const e = k * k * (3 - 2 * k)
    paint.shown = fadeTo.map((t, i) => {
      const f = fadeFrom[i] ?? t
      return [f[0] + (t[0] - f[0]) * e, f[1] + (t[1] - f[1]) * e, f[2] + (t[2] - f[2]) * e]
    })
    paint.shownVersion++
    paint.shown.forEach((lab, i) => root.style.setProperty(`--g-c${i}`, cssLab(lab)))
    root.style.setProperty('--g-paper', darkGround ? '#1e1e20' : '#f3f2ef')
    if (k >= 1) fadeStart = -1
  }

  // ---- The paint the patterns read, from the app's palette and shares ----
  let paletteKey = ''
  const keyOf = (s: ModeState) => s.colors.map((c) => `${c.lch.l.toFixed(5)},${c.lch.c.toFixed(5)},${c.lch.h.toFixed(3)}`).join('|') + '#' + s.shares.map((v) => v.toFixed(5)).join(',')
  function updatePaint() {
    const colours = state.colors.map((c) => c.lch)
    if (!colours.length) return
    const shares = normalShares(state.shares, colours.length)
    const { order, ground } = rampOrder(colours.map(valueOf), shares, darkGround)
    paint.n = colours.length
    paint.colours = colours
    paint.shares = shares
    paint.order = order
    paint.ground = ground
    paint.darkPaper = darkGround
    paint.steps = steps
    paint.version++
    ensureRules(paint.n)
    retarget()
    for (const p of patterns.values()) p.recolour()
    drawNote()
  }
  function applyPalette(): boolean {
    const key = keyOf(state)
    if (key === paletteKey) return false
    paletteKey = key
    updatePaint()
    return true
  }

  /** What the palette does in grey (with squint on) and for a colour-blind viewer (with see as on). Checks, not claims. */
  function noteText(): string {
    const parts: string[] = []
    if (state.squint) {
      const vals = paint.order.map((i) => valueOf(paint.colours[i] as Oklch))
      const close: string[] = []
      for (let k = 0; k + 1 < vals.length; k++) if (Math.abs((vals[k] as number) - (vals[k + 1] as number)) < 5) close.push(`${Math.round(vals[k] as number)} and ${Math.round(vals[k + 1] as number)}`)
      parts.push(close.length ? `Close in value: ${close.join(', ')}. In grey those look alike.` : 'Every value is at least 5 apart, so each colour keeps its own grey.')
    }
    if (state.vision !== 'normal') {
      const sim = paint.colours.map((p) => rgbToOklab(simulate(fitted(p, 'srgb').rgb, state.vision)))
      const name = (i: number) => state.colors[i]?.name || nameOf(paint.colours[i] as Oklch)
      const pairs: string[] = []
      for (let i = 0; i < sim.length; i++) for (let j = i + 1; j < sim.length; j++) if (deltaEOK(sim[i] as Lab, sim[j] as Lab) < 0.05) pairs.push(`${name(i)} and ${name(j)}`)
      const who = `Seen as ${VISION_NAMES[state.vision]}`
      const shown = pairs.slice(0, 4).join('; ') + (pairs.length > 4 ? `; and ${pairs.length - 4} more` : '')
      parts.push(!pairs.length ? `${who}, every pair still differs.` : pairs.length === 1 ? `${who}, ${shown} come out nearly the same.` : `${who}, ${pairs.length} pairs come out nearly the same: ${shown}.`)
    }
    return parts.join(' ')
  }
  function drawNote() {
    const t = noteText()
    note.textContent = t
    note.hidden = !t
  }

  // ---- Switching patterns ----
  function choose(id: string) {
    const next = patterns.get(id)
    if (!next) return
    if (next !== active) {
      active.show(false)
      active = next
      if (stale.has(id)) { stale.delete(id); active.resize() }
      active.show(true)
      if (!state.reducedMotion) pic.animate([{ opacity: 0.35 }, { opacity: 1 }], { duration: 360, easing: 'ease-out' })
    }
    memory.pattern = id
    canvas.style.display = active.kind === 'gl' ? '' : 'none'
    svg.style.display = active.kind === 'svg' ? '' : 'none'
    for (const [k, b] of patternButtons) { b.classList.toggle('on', k === id); b.setAttribute('aria-pressed', String(k === id)) }
    caption.innerHTML = `<b>${active.label}.</b> ${active.caption} <span class="hint">${active.hint}, or press A.</span>`
    pic.setAttribute('aria-label', `${active.label}, painted with the palette. ${active.hint}.`)
    presetRow.replaceChildren(...active.presets.map((p) => {
      const b = pill(p.label, `${p.label}: another setting of ${active.label.toLowerCase()}`)
      b.classList.toggle('on', p.id === active.preset)
      b.setAttribute('aria-pressed', String(p.id === active.preset))
      b.addEventListener('click', () => {
        active.setPreset(p.id)
        memory.presets[active.id] = p.id
        for (const o of presetRow.children) { o.classList.toggle('on', o === b); o.setAttribute('aria-pressed', String(o === b)) }
      })
      return b
    }))
    btnBlend.disabled = active.kind !== 'gl'
    lastAchieved = 0
  }
  const cycle = (dir: number) => {
    const live = MAKERS.filter((m) => patterns.has(m.id))
    const i = live.findIndex((m) => m.id === active.id)
    const m = live[(i + dir + live.length) % live.length]
    if (m) choose(m.id)
  }

  // ---- If the graphics card resets, rebuild the GPU patterns (their textures are gone) ----
  const onLost = (e: Event) => { e.preventDefault(); console.warn('Grow: WebGL context lost') }
  const onRestored = () => {
    console.warn('Grow: WebGL context restored')
    // A restored context starts with no extensions: float render targets must be asked for again.
    const floats = !!gl && floatsOk(gl)
    for (const m of MAKERS) {
      if (!m.gpu || !gl) continue
      const was = patterns.get(m.id)
      try {
        if (!floats) throw new Error('no float render targets after the restore')
        const p = m.make(stage)
        if (was) p.setPreset(was.preset)
        patterns.set(m.id, p)
        if (was === active) { active = p; p.resize() } else stale.add(m.id)
      } catch (err) {
        console.warn(`Grow: ${m.label} could not restart`, err)
        patterns.delete(m.id)
        const b = patternButtons.get(m.id)
        if (b) { b.disabled = true; b.dataset.tip = NO_GPU }
        const fallback = patterns.get('line')
        if (was === active && fallback) { active = fallback; stale.delete('line'); fallback.resize(); fallback.show(true) }
      }
    }
    updatePaint()
    choose(active.id)
  }
  canvas.addEventListener('webglcontextlost', onLost)
  canvas.addEventListener('webglcontextrestored', onRestored)

  // ---- Controls ----
  const setPlay = () => { btnPlay.textContent = running ? 'Pause' : 'Play'; btnPlay.classList.toggle('primary', !running) }
  const setGround = () => { btnGround.textContent = `Ground: ${darkGround ? 'dark' : 'light'}` }
  const setBlend = () => { btnBlend.textContent = `Blend: ${steps ? 'steps' : 'smooth'}` }
  const seed = () => { active.seed(); sound.chime(paint.colours[paint.order[paint.n - 1] ?? 0]) }
  const clear = () => { active.clear(); sound.thud() }
  btnPlay.addEventListener('click', () => { running = !running; setPlay() })
  btnStep.addEventListener('click', () => { stepOnce = true })
  btnSeed.addEventListener('click', seed)
  btnClear.addEventListener('click', clear)
  btnGround.addEventListener('click', () => { darkGround = !darkGround; memory.darkGround = darkGround; setGround(); updatePaint() })
  btnBlend.addEventListener('click', () => { steps = !steps; memory.steps = steps; setBlend(); updatePaint() })
  btnSound.addEventListener('click', () => { const on = sound.toggle(); btnSound.textContent = `Sound: ${on ? 'on' : 'off'}`; btnSound.classList.toggle('on', on); btnSound.setAttribute('aria-pressed', String(on)) })

  // One finger (or the mouse) draws on the picture.
  let pointerId = -1
  const local = (e: PointerEvent): [number, number] => { const r = pic.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top] }
  const onDown = (e: PointerEvent) => {
    if (pointerId >= 0) return
    pointerId = e.pointerId
    try { pic.setPointerCapture(e.pointerId) } catch { /* the pointer is already gone */ }
    const [x, y] = local(e)
    active.pointer('down', x, y)
    const small = paint.shares.reduce((b, s, i) => (s < (paint.shares[b] ?? 1) ? i : b), 0)
    sound.chime(paint.colours[small])
  }
  const onMove = (e: PointerEvent) => { if (e.pointerId !== pointerId) return; const [x, y] = local(e); active.pointer('move', x, y) }
  const onUp = (e: PointerEvent) => { if (e.pointerId !== pointerId) return; pointerId = -1; const [x, y] = local(e); active.pointer('up', x, y) }
  pic.addEventListener('pointerdown', onDown)
  pic.addEventListener('pointermove', onMove)
  pic.addEventListener('pointerup', onUp)
  pic.addEventListener('pointercancel', onUp)

  // ---- Size: fields re-render at the device pixel ratio, so they stay sharp ----
  let sizeDirty = false
  const ro = new ResizeObserver(() => { sizeDirty = true })
  ro.observe(pic)
  function applySize(force = false) {
    const now = sizeNow()
    if (!force && now.w === stage.w && now.h === stage.h && now.dpr === stage.dpr) return
    Object.assign(stage, now)
    canvas.width = Math.round(stage.w * stage.dpr)
    canvas.height = Math.round(stage.h * stage.dpr)
    svg.setAttribute('viewBox', `0 0 ${stage.w} ${stage.h}`)
    for (const [id, p] of patterns) {
      if (p === active) p.resize()
      else stale.add(id)
    }
  }

  // ---- What each colour really covers, to the app ----
  let sent: number[] | null | undefined
  function report(got: number[] | null) {
    if (!got) { if (sent !== null) { sent = null; host.achieved(null) } return }
    const was = sent
    if (was && was.length === got.length && got.every((v, i) => Math.abs(v - (was[i] ?? 0)) < 0.001)) return
    sent = [...got]
    host.achieved(sent, 'Real')
  }

  // ---- The loop ----
  let lastAchieved = 0
  let frames = 0
  let fpsAt = performance.now()
  let stepsAt = 0
  let raf = 0
  const stats = { fps: 0, stepsPerSecond: 0, pattern: active.id, frameMs: 0 }
  const w = window as unknown as { __grow?: typeof stats; __growPatterns?: typeof patterns }
  if (import.meta.env.DEV) { w.__grow = stats; w.__growPatterns = patterns }

  function frame(now: number) {
    if (dead) return
    if (Math.min(3, devicePixelRatio || 1) !== stage.dpr) sizeDirty = true
    if (sizeDirty) { sizeDirty = false; applySize() }
    const t0 = performance.now()
    fadeTick(now)
    if (running) active.tick(1)
    if (stepOnce) { stepOnce = false; active.tick(10) }
    active.draw()
    if (now - lastAchieved > 250) { lastAchieved = now; report(active.achieved()) }
    stats.frameMs = stats.frameMs * 0.9 + (performance.now() - t0) * 0.1
    frames++
    if (now - fpsAt >= 1000) {
      const dt = (now - fpsAt) / 1000
      stats.fps = Math.round((frames / dt) * 10) / 10
      stats.stepsPerSecond = Math.round((active.steps - stepsAt) / dt)
      stats.pattern = active.id
      frames = 0
      fpsAt = now
      stepsAt = active.steps
    }
    raf = requestAnimationFrame(frame)
  }

  // ---- Start ----
  root.classList.toggle('is-dark', first.dark)
  root.classList.toggle('is-still', first.reducedMotion)
  placeUi(first.insets)
  applySize(true)
  for (const p of patterns.values()) if (p !== active) p.resize()
  stale.clear()
  for (const p of patterns.values()) p.show(p === active)
  applyPalette()
  fadeTick(performance.now() + FADE)
  setGround()
  setBlend()
  choose(active.id)
  setPlay()
  if (first.reducedMotion) host.status('Reduced motion is on, so the patterns start still. Press Play, or Step to grow them a little at a time.')
  raf = requestAnimationFrame(frame)

  const KEYS: Record<string, () => void> = {
    n: () => cycle(1),
    N: () => cycle(-1),
    p: () => btnPlay.click(),
    '.': () => btnStep.click(),
    a: () => btnSeed.click(),
    c: () => btnClear.click(),
    g: () => btnGround.click(),
    b: () => { if (btnBlend.disabled) host.status('Blend works on the fields: reaction–diffusion and slime mould.'); else btnBlend.click() },
  }

  const view: ModeView = {
    update(next) {
      const prev = state
      state = next
      stage.reduced = next.reducedMotion
      if (next.reducedMotion && !prev.reducedMotion && running) { running = false; setPlay() }
      root.classList.toggle('is-dark', next.dark)
      root.classList.toggle('is-still', next.reducedMotion)
      placeUi(next.insets)
      if (!applyPalette() && (next.squint !== prev.squint || next.vision !== prev.vision)) { retarget(); drawNote() }
    },
    key(e) {
      if (e.metaKey || e.ctrlKey || e.altKey) return false
      const k = e.key.length === 1 ? e.key.toLowerCase() : e.key
      const act = KEYS[k === 'n' && e.shiftKey ? 'N' : k]
      if (!act) return false
      e.preventDefault()
      if (!e.repeat) act()
      return true
    },
    destroy() {
      if (dead) return
      dead = true
      cancelAnimationFrame(raf)
      ro.disconnect()
      canvas.removeEventListener('webglcontextlost', onLost)
      canvas.removeEventListener('webglcontextrestored', onRestored)
      pic.removeEventListener('pointerdown', onDown)
      pic.removeEventListener('pointermove', onMove)
      pic.removeEventListener('pointerup', onUp)
      pic.removeEventListener('pointercancel', onUp)
      for (const p of patterns.values()) p.dispose()
      patterns.clear()
      if (gl) {
        gl.getExtension('WEBGL_lose_context')?.loseContext()
        gl = null
      }
      canvas.width = 0
      canvas.height = 0
      sound.close()
      host.achieved(null)
      root.remove()
      if (ownClass) host_el.classList.remove('mode-grow')
      if (import.meta.env.DEV && w.__grow === stats) { delete w.__grow; delete w.__growPatterns }
    },
  }
  return view
}
