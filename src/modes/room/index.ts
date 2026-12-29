// Room: the screen becomes the selected colour and you stand inside it. Drag sideways to turn the hue, up and down for
// lighter or darker, scroll or pinch for calm to vivid. Push past the wall and the room stops you. The palette is a row
// of doors. "Feel it" runs three experiments with your own eyes: an afterimage, one chip in two rooms (Albers) and
// "which is lighter?" (Helmholtz–Kohlrausch). Sound is off until asked; tilt works only after a tap.
// The palette, undo, squint and See as belong to the app: walking edits the selected colour, one undo step per gesture.
import './room.css'
import { nameOf, valueOf, type Gamut, type Oklch } from '../../engine'
import { buzz, el, P3, Tone, wrap } from '../shared/kit'
import type { ModeInfo, ModeState, MountMode } from '../types'
import { shownCss, shownInk, type Look } from './look'
import {
  AFTER_GREY, afterimageSource, afterimageText, ALBERS_ASK, ALBERS_TURN, albersColors, albersText, greyAt, HK_ASK, HK_TURN,
  hkColor, hkDrag, hkResult, hkStartGrey, hkText, hkWheel, STARE_SECONDS, STARE_TEXT,
} from './science'
import {
  arrival, C_PER_KEY, C_PER_PINCH, C_PER_WHEEL, dragStep, HUE_PER_TILT, neighbour, readout, settle, standIn, step, walkText,
  alreadyKept, wallNote, type CMax, type Walk,
} from './walk'

export const info: ModeInfo = {
  id: 'room',
  label: 'Room',
  tip: 'The screen becomes one colour. Drag to change it, and try experiments your own eyes run.',
  about: `<p>The screen is the colour you picked. You stand inside it and walk.</p>
<ul><li><b>Drag sideways</b>: turn the hue. <b>Up and down</b>: lighter, darker. <b>Scroll or pinch</b>: muted to vivid. Each walk is one step to undo.</li>
<li>Push too far and the room stops you: that is the wall, the edge of what this screen can show (in CMYK, what the press can print).</li>
<li>The doors are your palette. Walk through one to stand in it.</li>
<li><b>Feel it</b>: three short experiments where your own eyes show the science.</li></ul>`,
  keys: [
    ['A', 'Afterimage'],
    ['C', 'One chip, two rooms'],
    ['W', 'Which is lighter?'],
    ['K', 'Keep a copy of this colour, then walk on'],
    ['M', 'Sound on or off'],
    ['T', 'Tilt on or off (phones)'],
    ['+ −', 'More or less vivid (in "Which is lighter?", a lighter or darker grey)'],
  ],
}

type Cover = { el: HTMLDivElement; anim: Animation }

export const mount: MountMode = (stage, host, initial) => {
  let state: ModeState = initial
  let dead = false
  const addedClass = !stage.classList.contains('mode-room')
  if (addedClass) stage.classList.add('mode-room')

  const cMax: CMax = (l, h) => state.wall.cMax(l, h)
  const look = (): Look => ({ squint: state.squint, vision: state.vision })
  const shownGamut = (): Gamut => (state.gamut === 'p3' && P3 ? 'p3' : 'srgb')
  const paint = (p: Oklch) => shownCss(p, look(), shownGamut())
  const inkOf = (p: Oklch) => shownInk(p, look(), shownGamut())
  const tone = new Tone()

  /** The colour you stand in, smoothed locally while you walk; the app's state wins whenever it changes. */
  let walk: Walk = standIn(state.colors[state.selected]?.lch ?? { l: 0.7, c: 0, h: 0 })
  /** The last colour sent to the app, to tell its echo from a change made elsewhere. */
  let sent: Oklch = walk.here
  /** The palette index the room stands in. */
  let roomIndex = state.selected
  /** An experiment covers the room; walking pauses. */
  let expOpen = false
  let expTimer = 0
  let expRepaint: (() => void) | null = null
  let expPlusMinus: ((dir: number) => void) | null = null
  let opener: HTMLButtonElement | null = null

  // ---- Layout ----
  const root = el('div', 'room')
  const floor = el('div', 'room-floor')
  floor.setAttribute('role', 'img')
  floor.setAttribute('aria-label', 'The colour room. Drag sideways to turn the hue, up and down for lighter or darker, scroll or pinch for muted to vivid.')
  const peek = { l: el('div', 'room-peek l'), r: el('div', 'room-peek r'), t: el('div', 'room-peek t'), b: el('div', 'room-peek b') }
  const hint = { l: el('div', 'room-hint l', '← hue'), r: el('div', 'room-hint r', 'hue →'), t: el('div', 'room-hint t', 'lighter ↑'), b: el('div', 'room-hint b', 'darker ↓') }
  for (const h of Object.values(hint)) h.setAttribute('aria-hidden', 'true')
  const dot = el('div', 'room-dot')

  const pill = (label: string, tip: string, key?: string): HTMLButtonElement => {
    const b = el('button', 'room-pill')
    b.type = 'button'
    b.textContent = label
    b.dataset.tip = tip
    if (key) b.dataset.key = key
    return b
  }
  const hud = el('div', 'room-hud')
  const herePanel = el('div', 'room-panel room-here')
  const hereName = el('b'), hereNums = el('span')
  herePanel.append(hereName, hereNums)
  const tools = el('div', 'room-panel room-bar')
  const btnKeep = pill('+ Keep a copy', 'Walking changes the palette colour you stand in. Keep a copy leaves this one in the palette and walks on with the copy.', 'K')
  const btnSound = pill('Sound', 'Sound: lighter colours play higher notes, more vivid ones play louder', 'M')
  const btnTilt = pill('Tilt', 'Tilt: turn the phone left and right to turn the hue', 'T')
  btnSound.setAttribute('aria-pressed', 'false')
  btnTilt.setAttribute('aria-pressed', 'false')
  tools.append(btnKeep, btnSound, btnTilt)
  const lab = el('div', 'room-panel room-bar room-lab')
  lab.setAttribute('role', 'group')
  lab.setAttribute('aria-label', 'Feel it')
  const btnAfter = pill('Afterimage', 'Stare at the colour, then see your own eyes paint its near-opposite', 'A')
  const btnAlbers = pill('One chip, two rooms', 'The same colour on two grounds', 'C')
  const btnHk = pill('Which is lighter?', 'Match a grey to a vivid colour by eye', 'W')
  lab.append(el('span', 'room-kicker', 'Feel it'), btnAfter, btnAlbers, btnHk)
  hud.append(herePanel, tools, lab)

  const wallBox = el('div', 'room-panel room-wall')
  wallBox.setAttribute('role', 'status')
  const wallLead = el('b'), wallRest = el('span')
  wallBox.append(wallLead, ' ', wallRest)

  const doors = el('div', 'room-doors')
  const doorRow = el('div', 'room-door-row')
  doorRow.setAttribute('role', 'group')
  doorRow.setAttribute('aria-label', 'Doors: your palette')
  doors.append(hint.b, doorRow)
  let doorEls: HTMLButtonElement[] = []
  let doorKeys: string[] = []

  const exp = el('div', 'room-exp')
  root.append(floor, peek.l, peek.r, peek.t, peek.b, hint.l, hint.r, hint.t, dot, doors, hud, wallBox, exp)
  stage.append(root)

  function applyInsets() {
    const i = state.insets
    root.style.setProperty('--t', `${i.top}px`)
    root.style.setProperty('--r', `${i.right}px`)
    // A phone held sideways: the dock is a column on the right, so the floor is free down to the screen's edge.
    root.style.setProperty('--b', i.side ? 'env(safe-area-inset-bottom, 0px)' : `${i.bottom}px`)
    root.style.setProperty('--side', `${i.side ?? 0}px`)
    root.classList.toggle('sideways', !!i.side)
    // Its top can reach the first rows of controls (a Fix button adds a line to it): then they all keep to its left.
    root.classList.toggle('tall-dock', !!i.side && innerHeight - i.bottom < i.top + 66)
    root.style.setProperty('--l', `${i.left}px`)
    // A short stage (a phone with the sheet open): the experiments bar steps aside so the room keeps the space.
    root.classList.toggle('cramped', !i.side && (root.clientHeight || innerHeight) - i.top - i.bottom < 340)
    layoutHud()
  }
  function layoutHud() { root.style.setProperty('--hud-b', `${state.insets.top + 10 + hud.offsetHeight}px`) }
  const ro = new ResizeObserver(layoutHud)
  ro.observe(hud)

  // ---- Drawing ----
  let cover: Cover | null = null
  function draw() {
    const p = walk.here
    if (!cover) floor.style.background = paint(p)
    root.style.setProperty('--room-ink', inkOf(p))
    peek.l.style.background = `linear-gradient(to right, ${paint(neighbour(p, -28, 0, cMax))}, transparent)`
    peek.r.style.background = `linear-gradient(to left, ${paint(neighbour(p, 28, 0, cMax))}, transparent)`
    peek.t.style.background = `linear-gradient(to bottom, ${paint(neighbour(p, 0, 0.12, cMax))}, transparent)`
    peek.b.style.background = `linear-gradient(to top, ${paint(neighbour(p, 0, -0.12, cMax))}, transparent)`
    hereName.textContent = nameOf(p)
    hereNums.textContent = readout(p)
    drawDoors()
    tone.set(p)
  }

  function drawDoors() {
    const n = state.colors.length
    if (doorEls.length !== n) {
      doorEls = state.colors.map((_, i) => {
        const d = el('button', 'room-door')
        d.type = 'button'
        d.append(el('small'))
        d.addEventListener('click', () => goTo(i))
        return d
      })
      doorKeys = doorEls.map(() => '')
      doorRow.replaceChildren(...doorEls)
    }
    const lookKey = `${state.squint}|${state.vision}|${shownGamut()}`
    doorEls.forEach((d, i) => {
      const isHere = i === state.selected
      const p = isHere ? walk.here : state.colors[i]?.lch
      if (!p) return
      const key = `${isHere}|${p.l}|${p.c}|${p.h}|${lookKey}`
      if (doorKeys[i] === key) return
      doorKeys[i] = key
      const v = Math.round(valueOf(p))
      const label = `${nameOf(p)}, value ${v}`
      d.classList.toggle('here', isHere)
      d.style.background = isHere ? '' : paint(p)
      const small = d.firstElementChild as HTMLElement
      small.textContent = String(v)
      small.style.color = isHere ? '' : inkOf(p)
      d.setAttribute('aria-label', isHere ? `${label} (you are here)` : label)
      d.dataset.tip = isHere ? `You are here: ${label}` : `Walk into ${label}`
      if (isHere) d.setAttribute('aria-current', 'true')
      else d.removeAttribute('aria-current')
    })
  }

  // ---- Walking: one undo step per gesture ----
  let walking = false
  let walkIndex = -1
  let raf = 0
  let burstTimer = 0

  function frame() {
    raf = 0
    if (dead) return
    draw()
    if (walking && sent !== walk.here) { sent = walk.here; host.move(walkIndex, sent) }
  }
  const schedule = () => { if (!raf) raf = requestAnimationFrame(frame) }

  function showWall(on: boolean) { wallBox.classList.toggle('show', on) }

  function bump(p: Oklch) {
    tone.thud()
    buzz(18)
    if (!state.reducedMotion) floor.animate([{ transform: 'translateX(0)' }, { transform: 'translateX(6px)' }, { transform: 'translateX(-4px)' }, { transform: 'translateX(0)' }], { duration: 220 })
    const [lead, rest] = wallNote(p, state.wall.label)
    wallLead.textContent = lead
    wallRest.textContent = rest
  }

  /** Walk: dh degrees of hue, dl lightness, dc more chroma asked for. */
  function go(dh: number, dl: number, dc: number) {
    if (dead || expOpen || !state.colors[state.selected]) return
    const next = step(walk, dh, dl, dc, cMax)
    const moved = next.here.l !== walk.here.l || next.here.c !== walk.here.c || next.here.h !== walk.here.h
    if (next.bumped) bump(next.here)
    showWall(next.pushing)
    walk = { here: moved ? next.here : walk.here, want: next.want, pushing: next.pushing }
    if (moved && !walking) { finishCover(); walking = true; walkIndex = state.selected; host.begin() }
    schedule()
  }

  /** Let go: settle onto the wall, send the final colour and close the undo step. */
  function endWalk() {
    walk = settle(walk, cMax)
    showWall(false)
    if (!walking) return
    if (raf) { cancelAnimationFrame(raf); raf = 0 }
    walking = false
    const final = walk.here, index = walkIndex
    const needMove = sent !== final
    sent = final
    draw()
    if (needMove) host.move(index, final)
    host.end(index, walkText(final))
  }

  /** Wheel, keys and tilt come in bursts: the walk ends when they pause. */
  function burst(ms: number) {
    clearTimeout(burstTimer)
    burstTimer = window.setTimeout(() => { burstTimer = 0; if (pts.size === 0) endWalk() }, ms)
  }

  // Pointer: one finger moves hue and lightness; two fingers pinch chroma.
  const pts = new Map<number, { x: number; y: number }>()
  let pinch0 = 0
  const spread = () => { const [a, b] = [...pts.values()]; return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0 }
  floor.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return
    finishCover()
    floor.setPointerCapture(e.pointerId)
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (pts.size === 2) pinch0 = spread()
  })
  floor.addEventListener('pointermove', (e) => {
    const p = pts.get(e.pointerId)
    if (!p) return
    if (pts.size === 1) { const s = dragStep(e.clientX - p.x, e.clientY - p.y); go(s.dh, s.dl, 0) }
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (pts.size === 2) { const d = spread(); go(0, 0, (d - pinch0) * C_PER_PINCH); pinch0 = d }
  })
  const release = (e: PointerEvent) => {
    if (!pts.delete(e.pointerId)) return
    walk = settle(walk, cMax)
    showWall(false)
    if (pts.size === 0) { clearTimeout(burstTimer); endWalk() }
  }
  floor.addEventListener('pointerup', release)
  floor.addEventListener('pointercancel', release)
  floor.addEventListener('lostpointercapture', release)

  const onWheel = (e: WheelEvent) => {
    e.preventDefault()
    if (expOpen) return
    const k = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? root.clientHeight : 1
    go(0, 0, -e.deltaY * k * C_PER_WHEEL)
    burst(260)
  }
  root.addEventListener('wheel', onWheel, { passive: false })

  // ---- Doors ----
  function goTo(i: number) {
    if (i === state.selected) return
    endWalk()
    host.select(i)
  }

  function cancelCover() {
    if (!cover) return
    cover.anim.onfinish = null
    cover.anim.cancel()
    cover.el.remove()
    cover = null
  }
  /** End a door's fade at once (a new walk starts). */
  function finishCover() { if (cover) { cancelCover(); draw() } }

  /** Walk through the selected colour's door (a circle opening from it), or fade when the colour changed elsewhere. */
  function openCover(kind: 'door' | 'fade') {
    cancelCover()
    const c = el('div', 'room-cover')
    c.style.background = paint(walk.here)
    floor.after(c)
    let anim: Animation
    if (kind === 'door') {
      const box = root.getBoundingClientRect()
      const r = doorEls[state.selected]?.getBoundingClientRect()
      // The cover reaches 12 px past the room on every side, like the floor.
      const cx = (r ? r.left + r.width / 2 - box.left : box.width / 2) + 12
      const cy = (r ? r.top + r.height / 2 - box.top : box.height) + 12
      const far = Math.hypot(box.width, box.height) + 24
      anim = c.animate([{ clipPath: `circle(0px at ${cx}px ${cy}px)` }, { clipPath: `circle(${far}px at ${cx}px ${cy}px)` }], { duration: 520, easing: 'cubic-bezier(.2,.7,.2,1)' })
    } else {
      anim = c.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 320, easing: 'ease-out' })
    }
    const me: Cover = { el: c, anim }
    cover = me
    anim.onfinish = () => { if (cover === me) { cancelCover(); draw() } }
  }

  // ---- Controls ----
  function keepHere() {
    endWalk()
    if (alreadyKept(walk.here, state.colors, roomIndex, state.gamut)) { host.status('This colour is already in the palette. Walk somewhere new first.'); return }
    host.keep({ ...walk.here }, `Kept a copy of ${nameOf(walk.here)}`)
  }
  function toggleSound() {
    const on = tone.toggle()
    btnSound.setAttribute('aria-pressed', String(on))
    tone.set(walk.here)
  }

  let tiltOn = false
  let tiltLast: number | null = null
  const onTilt = (e: DeviceOrientationEvent) => {
    if (e.gamma === null || expOpen) return
    const d = tiltLast === null ? 0 : e.gamma - tiltLast
    if (tiltLast === null || Math.abs(d) > 45) { tiltLast = e.gamma; return } // first reading, or a jump at ±90°
    if (Math.abs(d) < 0.3) return // a resting hand
    tiltLast = e.gamma
    go(d * HUE_PER_TILT, 0, 0)
    burst(500)
  }
  async function toggleTilt() {
    if (tiltOn) {
      removeEventListener('deviceorientation', onTilt)
      tiltOn = false
      btnTilt.setAttribute('aria-pressed', 'false')
      return
    }
    if (typeof DeviceOrientationEvent === 'undefined') { host.status('This device has no tilt sensor.'); return }
    const D = DeviceOrientationEvent as unknown as { requestPermission?: () => Promise<string> }
    if (D.requestPermission) {
      const answer = await D.requestPermission().catch(() => 'denied')
      if (answer !== 'granted') { if (!dead) host.status('Tilt needs permission to read the phone’s motion.'); return }
    }
    if (dead || tiltOn) return
    tiltOn = true
    tiltLast = null
    addEventListener('deviceorientation', onTilt)
    btnTilt.setAttribute('aria-pressed', 'true')
    host.status('Turn the phone left and right to turn the hue.')
  }

  btnKeep.addEventListener('click', keepHere)
  btnSound.addEventListener('click', toggleSound)
  btnTilt.addEventListener('click', () => { void toggleTilt() })
  btnAfter.addEventListener('click', () => afterimage(false))
  btnAlbers.addEventListener('click', () => albers(walk.here.h, false))
  btnHk.addEventListener('click', () => hk(walk.here.h, false))

  // ---- Experiments: the science, felt. They never change the palette. ----

  function openExp(from: HTMLButtonElement) {
    clearInterval(expTimer)
    expTimer = 0
    endWalk()
    expOpen = true
    expRepaint = null
    expPlusMinus = null
    opener = from
    exp.classList.add('on')
  }
  function leave() {
    const hadFocus = exp.contains(document.activeElement)
    clearInterval(expTimer)
    expTimer = 0
    expOpen = false
    expRepaint = null
    expPlusMinus = null
    exp.classList.remove('on')
    exp.replaceChildren()
    if (hadFocus) opener?.focus({ preventScroll: true })
  }
  function card(html: string, buttons: [string, () => void][]): HTMLDivElement {
    const c = el('div', 'room-panel room-card')
    const p = el('p', '', html)
    const row = el('div', 'room-row')
    for (const [label, fn] of buttons) { const b = el('button', 'room-pill', label); b.type = 'button'; b.addEventListener('click', fn); row.append(b) }
    c.append(p, row)
    return c
  }
  const focusFirst = (c: HTMLElement) => c.querySelector('button')?.focus({ preventScroll: true })
  function swapCard(old: HTMLElement, next: HTMLElement) {
    const hadFocus = old.contains(document.activeElement)
    old.replaceWith(next)
    if (hadFocus) focusFirst(next)
  }

  /** Afterimage: stare at a vivid colour, then at grey, and see roughly the opposite hue. */
  function afterimage(byKey: boolean) {
    openExp(btnAfter)
    const src = afterimageSource(walk.here, cMax)
    let flipped = false
    const field = el('div', 'room-field')
    const fix = el('div', 'room-fix')
    const ring = el('div', 'room-ring', '<svg viewBox="0 0 120 120" aria-hidden="true"><circle class="track" cx="60" cy="60" r="56"/><circle class="prog" cx="60" cy="60" r="56" stroke-dasharray="352" stroke-dashoffset="352" transform="rotate(-90 60 60)"/></svg>')
    const prog = ring.querySelector<SVGCircleElement>('.prog')
    const c = card(STARE_TEXT, [['Skip', () => flip()], ['Back to the room', leave]])
    const count = el('span', 'room-count')
    c.querySelector('p')?.append(' ', count)
    const repaint = () => {
      const shown = flipped ? AFTER_GREY : src
      field.style.background = paint(shown)
      exp.style.setProperty('--exp-ink', inkOf(shown))
    }
    exp.replaceChildren(field, ring, fix, c)
    repaint()
    expRepaint = repaint
    if (byKey) focusFirst(c)
    const t0 = performance.now()
    const tick = () => {
      const t = (performance.now() - t0) / 1000
      if (state.reducedMotion) { ring.hidden = true; count.textContent = `${Math.max(0, Math.ceil(STARE_SECONDS - t))} seconds left.` }
      else { ring.hidden = false; count.textContent = ''; prog?.setAttribute('stroke-dashoffset', String(352 * Math.max(0, 1 - t / STARE_SECONDS))) }
      if (t >= STARE_SECONDS) flip()
    }
    tick()
    expTimer = window.setInterval(tick, 100)
    function flip() {
      if (flipped || dead) return
      flipped = true
      clearInterval(expTimer)
      expTimer = 0
      repaint()
      ring.remove()
      swapCard(c, card(afterimageText(src), [['Again', () => afterimage(byKey)], ['Back to the room', leave]]))
    }
  }

  /** One chip, two rooms (Albers): the same colour looks different on two grounds. */
  function albers(h: number, byKey: boolean) {
    openExp(btnAlbers)
    const { chip, left, right } = albersColors({ ...walk.here, h }, cMax)
    const split = el('div', 'room-split')
    const a = el('div'), b = el('div')
    const chips = [el('div', 'room-chip'), el('div', 'room-chip')] as const
    a.append(chips[0])
    b.append(chips[1])
    split.append(a, b)
    const bridge = el('div', 'room-bridge')
    const repaint = () => {
      a.style.background = paint(left)
      b.style.background = paint(right)
      const ch = paint(chip)
      for (const x of [...chips, bridge]) x.style.background = ch
    }
    const answer = (said: string) => {
      bridge.classList.add('show')
      swapCard(c, card(albersText(said), [['Try another', () => albers(wrap(h + ALBERS_TURN), byKey)], ['Back to the room', leave]]))
    }
    const c = card(ALBERS_ASK, [['Same', () => answer('Yes.')], ['Different', () => answer('Most people say so.')], ['Back to the room', leave]])
    exp.replaceChildren(split, bridge, c)
    repaint()
    expRepaint = repaint
    if (byKey) focusFirst(c)
  }

  /** Which is lighter? Match a grey to a vivid colour by eye, then compare with its measured value. */
  function hk(h: number, byKey: boolean) {
    openExp(btnHk)
    const col = hkColor({ ...walk.here, h }, cMax)
    let grey = hkStartGrey(Math.random())
    const split = el('div', 'room-split')
    const a = el('div'), b = el('div', 'room-grey')
    b.setAttribute('aria-label', 'The grey to match. Drag up or down, scroll, or press + and −.')
    split.append(a, b)
    const repaint = () => { a.style.background = paint(col); b.style.background = paint(greyAt(grey)) }
    let y0: number | null = null
    b.addEventListener('pointerdown', (e) => { y0 = e.clientY; b.setPointerCapture(e.pointerId) })
    b.addEventListener('pointermove', (e) => { if (y0 === null) return; grey = hkDrag(grey, e.clientY - y0); y0 = e.clientY; repaint() })
    b.addEventListener('pointerup', () => { y0 = null })
    b.addEventListener('pointercancel', () => { y0 = null })
    b.addEventListener('wheel', (e) => { e.preventDefault(); grey = hkWheel(grey, e.deltaY); repaint() }, { passive: false })
    const done = () => {
      swapCard(c, card(hkText(hkResult(grey, col)), [['Try another hue', () => hk(wrap(h + HK_TURN), byKey)], ['Back to the room', leave]]))
    }
    const c = card(HK_ASK, [['Done', done], ['Back to the room', leave]])
    exp.replaceChildren(split, c)
    repaint()
    expRepaint = repaint
    expPlusMinus = (dir) => { grey = hkDrag(grey, -dir * 8); repaint() }
    if (byKey) focusFirst(c)
  }

  // ---- Start ----
  root.classList.toggle('reduced', state.reducedMotion)
  applyInsets()
  draw()

  return {
    update(next) {
      if (dead) return
      const prev = state
      state = next
      if (next.insets !== prev.insets) applyInsets()
      root.classList.toggle('reduced', next.reducedMotion)
      // Another colour selected mid-walk: finish the walk on the colour it started on.
      if (walking && next.selected !== walkIndex) endWalk()
      if (dead) return
      const s = state // host calls above may have brought a newer state
      const incoming = s.colors[s.selected]?.lch
      if (!incoming) { draw(); return }
      const kind = arrival(roomIndex, s.selected, sent, incoming, walking)
      roomIndex = s.selected
      if (kind !== 'none') {
        walk = standIn(incoming, walk.here.h)
        sent = walk.here
        showWall(false)
        if (kind === 'jump' || s.reducedMotion) cancelCover()
        else { drawDoors(); openCover(kind) }
        if (kind === 'door') tone.chime(walk.here)
      }
      draw()
      if (prev.squint !== s.squint || prev.vision !== s.vision || prev.gamut !== s.gamut) expRepaint?.()
    },

    key(e) {
      if (dead || e.metaKey || e.ctrlKey || e.altKey) return false
      const k = e.key
      const once = (fn: () => void) => { if (!e.repeat) fn(); return true }
      switch (k) {
        case 'a': case 'A': return once(() => afterimage(true))
        case 'c': case 'C': return once(() => albers(walk.here.h, true))
        case 'w': case 'W': return once(() => hk(walk.here.h, true))
        case 'k': case 'K': return expOpen ? false : once(keepHere)
        case 'Escape': if (!expOpen) return false; leave(); return true
        case 'm': case 'M': return once(toggleSound)
        case 't': case 'T': return once(() => { void toggleTilt() })
        case '+': case '=': case '-': case '_': case '−': {
          const dir = k === '+' || k === '=' ? 1 : -1
          if (expOpen) { if (!expPlusMinus) return false; expPlusMinus(dir); return true }
          go(0, 0, dir * C_PER_KEY)
          burst(400)
          return true
        }
        default: return false
      }
    },

    destroy() {
      if (dead) return
      clearTimeout(burstTimer)
      endWalk() // keeps the app's undo steps whole if the room closes mid-walk
      dead = true
      if (raf) cancelAnimationFrame(raf)
      clearInterval(expTimer)
      cancelCover()
      for (const a of root.getAnimations({ subtree: true })) a.cancel()
      if (tiltOn) removeEventListener('deviceorientation', onTilt)
      root.removeEventListener('wheel', onWheel)
      ro.disconnect()
      tone.close()
      root.remove()
      if (addedClass) stage.classList.remove('mode-room')
    },
  }
}
