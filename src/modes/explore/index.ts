// Explore: step inside colour. The home view of Color Studio 0.2.
//   The solid of every screen colour, drawn in seven colour models. Its skin is exact: smooth surfaces from each model's
//   own formula, coloured per pixel with no shading. Three knives open it: Level (one height), Page (one hue and its
//   opposite) and Lens (a cut that faces you and goes deeper as you scroll). Scan moves the knife on its own. Hover
//   anywhere on the skin or the cut to read that exact colour; click to pin it and Keep it. Drag a palette bead to move a colour.
//   Looks: Cells (Voronoi cells in colour space, weighted by the palette's shares), Smooth (true colours) and Blocks
//   (the textbook picture). The slice card lays the knife's plane flat, as vector cells or the classic map.
import './explore.css'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { fitted, oklchToRgb, rgbToOklab, rgbToOklch, simulate, solveWeights, valueGray, valueOf, type Oklch, type Rgb } from '../../engine'
import { clamp, el, hexOf, lerp } from '../shared/kit'
import { valueText } from '../../lib/value-text'
import type { ModeInfo, ModeState, MountMode } from '../types'
import { cellMaterial, ColourMesh, evenSeeds, hueSkin, METRIC_INDEX, METRICS, metricOf, placeSeeds, setVision, skinGrid, type Metric, type Seed } from './cells'
import { hslOf, hsvOf, inside, MODEL_INDEX, MODELS, posOf, rgbAt, type ModelId, type V3 } from './models'
import { buildCellMap, type CellMap } from './cellmap'
import { fieldLayer, loopPath, mapBox, s } from './svg'
import { Cloud } from './cloud'
import { cellSize } from './cloud-math'
import { rollUp, unroll, wallGrid, WIDE } from './unroll'
import { MAP_TABS, renderMap, seg, type MapTab } from './maps'

export const info: ModeInfo = {
  id: 'explore',
  label: 'Explore',
  tip: 'Step inside colour: the solid of every colour in seven models.',
  about: `<p>Step inside the solid of every screen colour, in seven colour models.</p>
<ul><li><b>Knives</b>: <b>Level</b> cuts one height, <b>Page</b> one hue and its opposite, <b>Lens</b> faces you and goes deeper as you scroll. <b>Scan</b> moves the knife for you. <b>Map</b> unrolls the solid like a globe.</li>
<li><b>Hover</b> anywhere on the skin or the cut to read that exact colour; <b>click or tap</b> to pin it, then <b>Keep</b> adds it to your palette. <b>Drag a bead</b> to move a palette colour; it stops at the wall.</li>
<li><b>Cells</b> are Voronoi cells in colour space. With <b>My palette</b>, each colour claims room sized by its share in the palette bar.</li>
<li>The card shows the cut flat: <b>Cells</b> or <b>Classic</b> (true colours, value lines). All of it is vector or exact per pixel, so it stays sharp at any zoom.</li></ul>`,
  keys: [['M', 'Next model (Shift+M back)'], ['K', 'Next cut, then the map'], ['C', 'Cloud, Cells, Smooth or Blocks'], ['N', 'Scan on or off'], ['I', 'Value lines'], ['G', 'Charts'], [', .', 'Move the knife'], ['Enter', 'Keep the pinned colour'], ['Esc', 'Close the colour card, the charts and the look settings']],
}

type Look = 'cloud' | 'cells' | 'smooth' | 'blocks'
type Knife = 'off' | 'level' | 'page' | 'lens' | 'map'
const LOOKS: readonly Look[] = ['cloud', 'cells', 'smooth', 'blocks']
const KNIVES: readonly Knife[] = ['off', 'level', 'page', 'lens', 'map']
/** Above this many even seeds, cells come from a jittered grid, not a list. */
const LISTED = 64
type Card = 'cells' | 'classic'

const STEPS = 12
const SAMPLES: Rgb[] = []
for (let i = 0; i < STEPS; i++) for (let j = 0; j < STEPS; j++) for (let k = 0; k < STEPS; k++) SAMPLES.push([i / (STEPS - 1), j / (STEPS - 1), k / (STEPS - 1)])
const CANDS3: Rgb[] = []
for (let i = 0; i <= 20; i++) for (let j = 0; j <= 20; j++) for (let k = 0; k <= 20; k++) CANDS3.push([i / 20, j / 20, k / 20])
// An even sample of the gamut in OKLab, so "share of colour space" means share of what the eye can tell apart.
let EVEN_SAMPLE: Rgb[] | null = null
function evenSample(): Rgb[] {
  if (EVEN_SAMPLE) return EVEN_SAMPLE
  const out: Rgb[] = []
  for (let L = 0.02; L < 1; L += 0.04) for (let a = -0.4; a <= 0.4; a += 0.025) for (let b = -0.4; b <= 0.4; b += 0.025) {
    const c = oklchToRgb({ l: L, c: Math.hypot(a, b), h: (Math.atan2(b, a) * 180) / Math.PI }, 'srgb')
    if (inside(c) >= 0) out.push(c)
  }
  EVEN_SAMPLE = out
  return out
}
const rgbOfP = (p: Oklch): Rgb => fitted(p, 'srgb').rgb
const clamp3 = (c: Rgb): Rgb => [clamp(c[0], 0, 1), clamp(c[1], 0, 1), clamp(c[2], 0, 1)]
const ease = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2)
const KNIFE_TIPS: Record<Knife, string> = {
  off: 'Turn it, or pick a knife below to look inside.',
  level: 'Level: every colour at one height. Drag the rail or press Scan.',
  page: 'Page: one hue and its opposite, light at the top. Scan turns the pages.',
  lens: 'Lens: the cut faces you. Turn the solid; scroll to go deeper.',
  map: 'Map: the solid unrolled like a globe. Hue across, height as before, colourfulness toward you.',
}

/** How the space was left, so coming back finds it: the model, the look, the knife and the view. */
let left: { st: object; camera: [number, number, number] } | null = null

export const mount: MountMode = (root, host, state0) => {
  let S: ModeState = state0
  const st = {
    model: 'oklab' as ModelId,
    look: 'cloud' as Look,
    knife: 'off' as Knife,
    dots: 1000, near: 0.65,
    level: 0.18, page: 40, lens: 0,
    lines: false, scan: false,
    metric: 'oklab' as Metric, seeds: 'even' as 'even' | 'palette', count: 36, stretch: 1, fill: 'seed' as 'seed' | 'true',
    card: 'classic' as Card,
    ...(left?.st ?? {}),
  }
  /** Fine cells have no list of seeds, so the flat card shows true colours for them. */
  const fineCells = () => st.seeds === 'even' && st.count > LISTED
  const cardCells = () => st.card === 'cells' && !fineCells()
  let pal: Oklch[] = S.colors.map((c) => c.lch)
  let palKey = ''
  let solvedW: number[] | null = null
  let solvedGot: number[] | null = null
  let dragging = -1
  let alive = true
  const reduced = () => S.reducedMotion
  const gapRgb = (): Rgb => (S.dark ? [0.2, 0.2, 0.2] : [0.9, 0.9, 0.9])
  /** A colour as the user is looking at it: through the colour-vision simulation, then squinted. */
  const look = (c: Rgb): Rgb => { let x = clamp3(c); if (S.vision !== 'normal') x = simulate(x, S.vision); if (S.squint) x = valueGray(x); return x }
  const cssLook = (c: Rgb) => `rgb(${look(c).map((v) => Math.round(v * 255)).join(',')})`

  // ---- Stage ----
  const stage = el('div', 'x-stage')
  root.append(stage)
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true })
  renderer.setPixelRatio(Math.min(2, devicePixelRatio))
  renderer.outputColorSpace = THREE.SRGBColorSpace
  stage.append(renderer.domElement)
  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 50)
  if (left) camera.position.set(...left.camera); else camera.position.set(3.5, 2.7, 4.5)
  const controls = new OrbitControls(camera, renderer.domElement)
  controls.enableDamping = true
  controls.enablePan = false
  controls.minDistance = 2.6
  controls.maxDistance = 30
  controls.autoRotate = !reduced()
  controls.autoRotateSpeed = 0.45
  let camMoved = true
  let glide: { from: THREE.Vector3; to: THREE.Vector3; t: number; d0: number; d1: number } | null = null
  controls.addEventListener('start', () => { controls.autoRotate = false; glide = null })
  controls.addEventListener('change', () => { camMoved = true })

  // The skin: every colour on the gamut's surface, sampled by hue, carried into each model by its exact formula.
  const skin = new ColourMesh(hueSkin(360, 128))
  scene.add(skin.mesh)
  // The knife: one plane whose every pixel is coloured by the model's inverse map, so a cut at any angle is exact.
  const planeMat = cellMaterial(true)
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(3.8, 3.8), planeMat)
  plane.frustumCulled = false
  scene.add(plane)
  // The map's paper: the solid's wall, cut at the back and unrolled. Made for a model the first time it is a map.
  const wallMat = cellMaterial(false)
  const wallGeo = new Map<ModelId, THREE.BufferGeometry>()
  const wall = new THREE.Mesh(new THREE.BufferGeometry(), wallMat)
  wall.frustumCulled = false; wall.visible = false
  scene.add(wall)
  function wallOf(m: ModelId): THREE.BufferGeometry {
    let g = wallGeo.get(m)
    if (!g) { const w = wallGrid(m); g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(w.pos, 3)); g.setAttribute('rgb', new THREE.BufferAttribute(w.rgb, 3)); g.setIndex(new THREE.BufferAttribute(w.index, 1)); wallGeo.set(m, g) }
    return g
  }
  const cloud = new Cloud()
  scene.add(cloud.points)
  const mats = [skin.mat, planeMat, wallMat]
  // 0 the solid, 1 the flat map; it moves between them when Map is picked.
  let flat = st.knife === 'map' ? 1 : 0, flatT = flat
  const isMap = () => st.knife === 'map'
  const U = (m: THREE.ShaderMaterial, k: string) => m.uniforms[k] as THREE.IUniform

  // Blocks: 1,728 sRGB colours, the textbook picture.
  const blockMat = new THREE.MeshBasicMaterial()
  const blockGeo = new THREE.BoxGeometry(0.082, 0.082, 0.082)
  const blocks = new THREE.InstancedMesh(blockGeo, blockMat, SAMPLES.length)
  scene.add(blocks)
  const bFrom = new Float32Array(SAMPLES.length * 3), bTo = new Float32Array(SAMPLES.length * 3), bNow = new Float32Array(SAMPLES.length * 3)
  const tmp = new THREE.Object3D(), col = new THREE.Color()

  // Palette beads ride along in every model. Each is a sphere with a halo of the page colour (a gap, not an outline).
  const beadGroup = new THREE.Group()
  scene.add(beadGroup)
  const beadGeo = new THREE.SphereGeometry(0.07, 28, 18), haloGeo = new THREE.SphereGeometry(0.09, 28, 18)
  let beadsFrom: V3[] = [], beadsTo: V3[] = [], beadsNow: V3[] = []

  // ---- Seeds, weights and the composition ratio ----
  let evenCache: Rgb[] = [], evenKey = ''
  function seedList(): Seed[] {
    if (st.seeds === 'palette') return pal.map((p) => ({ rgb: rgbOfP(p), pull: 0 }))
    const n = Math.min(LISTED, st.count), key = `${st.metric}|${n}`
    if (key !== evenKey) { evenCache = evenSeeds(CANDS3, st.metric, n); evenKey = key }
    return evenCache.map((rgb) => ({ rgb, pull: 0 }))
  }
  /** Palette seeds get weights that make each colour's territory in colour space match its share of the picture. */
  function solveRatio() {
    if (st.seeds !== 'palette' || !pal.length) { solvedW = null; solvedGot = null; host.achieved(null); return }
    const { at } = placeSeeds(seedList(), st.metric, st.stretch)
    const pts = evenSample().map((c) => { const m = metricOf(st.metric, c); return [m[0] * st.stretch, m[1], m[2]] })
    const r = solveWeights(at, pts, S.shares, { iterations: 80, tol: 0.003, ...(solvedW && solvedW.length === at.length ? { start: solvedW } : {}) })
    solvedW = r.w; solvedGot = r.got
    host.achieved(r.got, 'In the solid')
  }

  function sync() {
    const list = seedList()
    const placed = placeSeeds(list, st.metric, st.stretch)
    const w = st.seeds === 'palette' && solvedW ? solvedW : placed.w
    for (const m of mats) {
      const seedsU = U(m, 'uSeed').value as THREE.Vector4[], colsU = U(m, 'uCol').value as THREE.Vector3[]
      list.forEach((sd, i) => { const p = placed.at[i] as V3; seedsU[i]?.set(p[0], p[1], p[2], w[i] ?? 0); colsU[i]?.set(sd.rgb[0], sd.rgb[1], sd.rgb[2]) })
      U(m, 'uCount').value = list.length
      U(m, 'uMetric').value = METRIC_INDEX[st.metric]
      U(m, 'uModel').value = MODEL_INDEX[st.model]
      U(m, 'uStretch').value = st.stretch
      U(m, 'uFlat').value = st.look === 'cells' && st.fill === 'seed' ? 1 : 0
      U(m, 'uSeams').value = st.look === 'cells' ? 1 : 0
      U(m, 'uIso').value = st.lines ? 1 : 0
      U(m, 'uSquint').value = S.squint ? 1 : 0
      ;(U(m, 'uGap').value as THREE.Vector3).set(...gapRgb())
      U(m, 'uGrid').value = st.look === 'cells' && fineCells() ? cellSize(st.metric, st.stretch, st.count) : 0
      U(m, 'uSeamPx').value = 0.95 * renderer.getPixelRatio() // about 2 CSS pixels of gap on any screen
      setVision(m, S.vision)
    }
    cloud.fill(st.dots, (c) => posOf(st.model, c))
    cloud.paint(look)
    swell()
    showSurface()
    colourBlocks()
    updateKnife(true)
  }

  const swell = () => cloud.near(pal.map(rgbOfP), st.near)
  function showSurface() {
    const skinned = st.look === 'cells' || st.look === 'smooth'
    skin.mesh.visible = skinned && flat === 0
    wall.visible = skinned && flat > 0
    if (wall.visible) wall.geometry = wallOf(st.model)
    cloud.points.visible = st.look === 'cloud'
    blocks.visible = st.look === 'blocks'
    for (const m of [skin.mat, wallMat, cloud.mat]) U(m, 'uUnroll').value = flat
  }

  // ---- The knife ----
  interface Kp { n: THREE.Vector3; w: number; c: THREE.Vector3; e1: THREE.Vector3; e2: THREE.Vector3 }
  const target0 = new THREE.Vector3()
  function knifePlane(): Kp {
    if (st.knife === 'page') {
      const a = (st.page * Math.PI) / 180
      const u = new THREE.Vector3(Math.cos(a), 0, Math.sin(a))
      return { n: new THREE.Vector3(-Math.sin(a), 0, Math.cos(a)), w: 0, c: new THREE.Vector3(), e1: u, e2: new THREE.Vector3(0, 1, 0) }
    }
    if (st.knife === 'lens') {
      const n = camera.position.clone().sub(target0).normalize()
      const e1 = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0).normalize()
      const e2 = new THREE.Vector3().crossVectors(n, e1).normalize()
      return { n, w: st.lens, c: n.clone().multiplyScalar(st.lens), e1, e2 }
    }
    return { n: new THREE.Vector3(0, 1, 0), w: st.level, c: new THREE.Vector3(0, st.level, 0), e1: new THREE.Vector3(1, 0, 0), e2: new THREE.Vector3(0, 0, 1) }
  }
  let morphing = false
  const cutOn = () => st.knife !== 'off' && !isMap() && !morphing && flat === 0
  const zAxis = new THREE.Vector3(0, 0, 1)
  function updateKnife(fine: boolean) {
    // Turning the solid (or a new model) changes how deep the Lens may go; keep it inside.
    if (st.knife === 'lens') { const [a, b] = lensRange(); st.lens = clamp(st.lens, a, b) }
    const kp = knifePlane()
    const on = cutOn()
    for (const m of [...mats, cloud.mat]) { U(m, 'uCut').value = on ? 1 : 0; (U(m, 'uPlane').value as THREE.Vector4).set(kp.n.x, kp.n.y, kp.n.z, kp.w) }
    plane.visible = on && st.look !== 'blocks'
    plane.position.copy(kp.c)
    plane.quaternion.setFromUnitVectors(zAxis, kp.n)
    if (st.look === 'blocks') placeBlocks(1)
    beadGroup.children.forEach((g, i) => {
      const p = beadsNow[i]
      const solid = i === dragging || !on || !p || p[0] * kp.n.x + p[1] * kp.n.y + p[2] * kp.n.z <= kp.w + 0.03
      const [core, halo] = g.children
      // Nothing hides a colour in the cloud or on the map, so it is drawn whole there; the ghost is for what a skin covers.
      const open = st.look === 'cloud' || isMap()
      if (core) core.visible = solid || open
      if (halo) halo.visible = solid || open
      g.children.forEach((m, j) => {
        const mat = (m as THREE.Mesh).material as THREE.MeshBasicMaterial
        if (j < 2) { mat.depthTest = !open; mat.transparent = open; m.renderOrder = open ? 20 + i * 2 + (j ? 0 : 1) : 0 } else m.visible = !open
      })
    })
    drawRail(kp)
    scheduleCard(fine)
  }

  // ---- Model morphs ----
  let morphT = 1
  function targetBlocks() { SAMPLES.forEach((rgb, i) => { const p = posOf(st.model, rgb); bTo[i * 3] = p[0]; bTo[i * 3 + 1] = p[1]; bTo[i * 3 + 2] = p[2] }) }
  function placeBlocks(e: number) {
    const kp = knifePlane(), on = cutOn()
    for (let i = 0; i < SAMPLES.length; i++) {
      for (let a = 0; a < 3; a++) bNow[i * 3 + a] = lerp(bFrom[i * 3 + a] as number, bTo[i * 3 + a] as number, e)
      const x = bNow[i * 3] as number, y = bNow[i * 3 + 1] as number, z = bNow[i * 3 + 2] as number
      tmp.position.set(...unroll([x, y, z], flat))
      tmp.scale.setScalar(on && x * kp.n.x + y * kp.n.y + z * kp.n.z > kp.w ? 0 : 1)
      tmp.updateMatrix()
      blocks.setMatrixAt(i, tmp.matrix)
    }
    blocks.instanceMatrix.needsUpdate = true
  }
  function colourBlocks() {
    SAMPLES.forEach((rgb, i) => {
      const c = look(rgb)
      col.setRGB(c[0], c[1], c[2], THREE.SRGBColorSpace)
      blocks.setColorAt(i, col)
    })
    if (blocks.instanceColor) blocks.instanceColor.needsUpdate = true
  }
  function morph(m: ModelId) {
    if (m === st.model && !morphing) return
    unpin()
    bFrom.set(bNow)
    st.model = m
    targetBlocks()
    skin.aim((rgb) => posOf(m, rgb), reduced())
    cloud.aim((rgb) => posOf(m, rgb), reduced())
    if (wall.visible) wall.geometry = wallOf(m)
    beadsFrom = beadsNow.map((p) => [...p] as V3)
    beadsTo = pal.map((p) => posOf(m, rgbOfP(p)))
    morphT = reduced() ? 1 : 0
    morphing = !reduced()
    if (reduced()) { placeBlocks(1); beadsNow = beadsTo.map((p) => [...p] as V3) }
    for (const mt of mats) U(mt, 'uModel').value = MODEL_INDEX[m]
    updateKnife(!morphing)
    showModel()
  }
  /** Beads follow the palette: rebuilt when the count changes, recoloured and moved otherwise. */
  function syncBeads() {
    if (beadGroup.children.length !== pal.length) {
      for (const g of beadGroup.children) g.traverse((o) => { if (o instanceof THREE.Mesh) (o.material as THREE.Material).dispose() })
      beadGroup.clear()
      pal.forEach((_, i) => {
        const g = new THREE.Group()
        g.userData.index = i
        const core = new THREE.Mesh(beadGeo, new THREE.MeshBasicMaterial())
        core.userData.index = i
        // A ghost twin drawn through the solid, like a hidden line in a technical drawing: a palette colour inside the
        // solid, or in the part a knife cut away, still shows and can still be grabbed. Its dot is smaller but opaque,
        // so it shows the true colour, not a blend with what lies behind; only the ring around it is see-through.
        const ghostHalo = new THREE.Mesh(haloGeo, new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.42, depthTest: false, depthWrite: false, side: THREE.BackSide }))
        const ghost = new THREE.Mesh(beadGeo, new THREE.MeshBasicMaterial({ depthTest: false, depthWrite: false }))
        ghost.scale.setScalar(0.55)
        ghostHalo.renderOrder = 10; ghost.renderOrder = 11
        ghost.userData.index = i; ghostHalo.userData.index = i
        g.add(core, new THREE.Mesh(haloGeo, new THREE.MeshBasicMaterial({ side: THREE.BackSide })), ghostHalo, ghost)
        beadGroup.add(g)
      })
    }
    const gp = gapRgb()
    pal.forEach((p, i) => {
      const g = beadGroup.children[i]
      if (!g) return
      const c = look(rgbOfP(p))
      ;((g.children[0] as THREE.Mesh).material as THREE.MeshBasicMaterial).color.setRGB(c[0], c[1], c[2], THREE.SRGBColorSpace)
      ;((g.children[1] as THREE.Mesh).material as THREE.MeshBasicMaterial).color.setRGB(gp[0], gp[1], gp[2], THREE.SRGBColorSpace)
      ;((g.children[2] as THREE.Mesh).material as THREE.MeshBasicMaterial).color.setRGB(gp[0], gp[1], gp[2], THREE.SRGBColorSpace)
      ;((g.children[3] as THREE.Mesh).material as THREE.MeshBasicMaterial).color.setRGB(c[0], c[1], c[2], THREE.SRGBColorSpace)
      g.scale.setScalar(i === S.selected ? 1.4 : 1)
    })
    const to3 = pal.map((p) => posOf(st.model, rgbOfP(p)))
    if (beadsNow.length !== pal.length || !morphing) beadsNow = to3.map((p) => [...p] as V3)
    beadsFrom = beadsNow.map((p) => [...p] as V3)
    beadsTo = to3
  }

  // ---- Camera glides (so a new knife is seen from where it makes sense) ----
  function glideTo(dir: THREE.Vector3, d = camera.position.length()) {
    const to = dir.clone().normalize().multiplyScalar(d)
    if (reduced()) { camera.position.copy(to); camMoved = true; return }
    glide = { from: camera.position.clone(), to, t: 0, d0: camera.position.length(), d1: d }
  }

  // ---- Glass controls ----
  // The model: one menu, like a pill (the app's .menu style), so seven names don't crowd the stage.
  const modelMenu = el('span', 'menu x-model-menu')
  modelMenu.dataset.key = 'M'
  const modelText = el('span', 'menu-text')
  modelText.setAttribute('aria-hidden', 'true')
  const modelSel = el('select') as HTMLSelectElement
  modelSel.setAttribute('aria-label', 'Colour model')
  for (const m of MODELS) { const o = el('option') as HTMLOptionElement; o.value = m.id; o.textContent = m.label; modelSel.append(o) }
  modelSel.addEventListener('change', () => { morph(modelSel.value as ModelId); modelSel.blur() })
  modelMenu.append(modelText, modelSel)
  // The model's note speaks when the model changes, then quiets to its title; hover or focus brings the text back.
  const note = el('div', 'x-glass x-note')
  note.tabIndex = 0
  note.dataset.tip = 'About this colour model. Hover or focus to read it all.'
  let noteTimer = 0
  root.append(note)

  // The rail: the knife's track, showing what it passes through.
  const rail = el('div', 'x-glass x-rail')
  const railTrack = el('div', 'x-rail-track')
  const railThumb = el('div', 'x-rail-thumb')
  const railLabel = el('div', 'x-rail-label')
  const railScan = el('button', 'x-pill x-rail-scan', 'Scan') as HTMLButtonElement
  railScan.type = 'button'
  railScan.dataset.tip = 'Move the knife on its own'
  railScan.dataset.key = 'N'
  railTrack.append(railThumb)
  railTrack.setAttribute('role', 'slider')
  railTrack.setAttribute('aria-label', 'Knife position')
  railTrack.dataset.tip = 'Drag to move the knife through the solid, or use the arrow keys'
  railTrack.tabIndex = 0
  rail.append(railLabel, railTrack, railScan)
  root.append(rail)

  const railRange = (): [number, number] => (st.knife === 'page' ? [0, 360] : st.knife === 'lens' ? lensRange() : [-0.99, 0.99])
  const knifeValue = (): number => (st.knife === 'page' ? st.page : st.knife === 'lens' ? st.lens : st.level)
  function setKnifeValue(v: number) {
    const [a, b] = railRange()
    if (st.knife === 'page') st.page = ((v % 360) + 360) % 360
    else if (st.knife === 'lens') st.lens = clamp(v, a, b)
    else st.level = clamp(v, a, b)
  }
  const lstar = (c: Rgb) => valueOf(rgbToOklch(clamp3(c)))
  let railKey = ''
  function drawRail(kp: Kp) {
    rail.hidden = st.knife === 'off' || isMap()
    if (rail.hidden) return
    const [a, b] = railRange()
    const t = (knifeValue() - a) / (b - a)
    // Page turns all the way round, so its track runs top to bottom; the others rise from bottom to top.
    railThumb.style.top = `${(st.knife === 'page' ? t : 1 - t) * 100}%`
    railTrack.setAttribute('aria-valuenow', String(Math.round(knifeValue() * 100) / 100))
    railTrack.setAttribute('aria-valuemin', String(a))
    railTrack.setAttribute('aria-valuemax', String(b))
    const key = `${st.knife}|${st.model}|${S.squint}|${S.vision}|${st.knife === 'lens' ? kp.n.toArray().map((v) => v.toFixed(2)).join() : ''}`
    if (key !== railKey) {
      railKey = key
      const stops: string[] = []
      for (let i = 0; i <= 24; i++) {
        const u = i / 24
        let p: V3
        if (st.knife === 'page') { const ang = u * 360; p = [Math.cos((ang * Math.PI) / 180) * 0.55, 0.15, Math.sin((ang * Math.PI) / 180) * 0.55] }
        else if (st.knife === 'lens') { const d = lerp(b, a, u); p = [kp.n.x * d, kp.n.y * d, kp.n.z * d] }
        else { const y = lerp(b, a, u); p = [0, y, 0] }
        const c = rgbAt(st.model, p)
        stops.push(inside(c) >= -0.002 ? `${cssLook(c)} ${(u * 100).toFixed(1)}%` : `rgba(128,128,128,.12) ${(u * 100).toFixed(1)}%`)
      }
      railTrack.style.background = `linear-gradient(to bottom, ${stops.join(',')})`
    }
    if (st.knife === 'page') railLabel.innerHTML = `<b>${Math.round(st.page)}°</b><small>hue</small>`
    else if (st.knife === 'lens') railLabel.innerHTML = `<b>${st.lens >= 0 ? '+' : '−'}${Math.abs(st.lens).toFixed(2)}</b><small>depth</small>`
    else railLabel.innerHTML = `<b>${Math.round(lstar(rgbAt(st.model, [0, st.level, 0])))}</b><small>grey value</small>`
  }
  function railAt(e: PointerEvent) {
    const r = railTrack.getBoundingClientRect()
    const t = clamp((e.clientY - r.top) / r.height, 0, 1)
    const [a, b] = railRange()
    setKnifeValue(st.knife === 'page' ? lerp(a, b, t) : lerp(b, a, t))
    updateKnife(false)
  }
  railTrack.addEventListener('pointerdown', (e) => {
    e.preventDefault(); railTrack.setPointerCapture(e.pointerId); stopScan(); railAt(e)
    const mv = (ev: PointerEvent) => railAt(ev)
    const up = () => { railTrack.removeEventListener('pointermove', mv); railTrack.removeEventListener('pointerup', up); railTrack.removeEventListener('pointercancel', up); updateKnife(true) }
    railTrack.addEventListener('pointermove', mv); railTrack.addEventListener('pointerup', up); railTrack.addEventListener('pointercancel', up)
  })
  const nudge = (k: number) => { const [a, b] = railRange(); setKnifeValue(knifeValue() + k * (b - a) / 60); updateKnife(true) }
  railTrack.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowUp' || e.key === 'ArrowRight') { e.preventDefault(); e.stopPropagation(); nudge(1) }
    if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') { e.preventDefault(); e.stopPropagation(); nudge(-1) }
  })
  let scanDir = 1
  function stopScan() { st.scan = false; railScan.classList.remove('on'); railScan.textContent = 'Scan' }
  function toggleScan() { if (st.knife === 'off' || isMap()) setKnife('level'); st.scan = !st.scan; railScan.classList.toggle('on', st.scan); railScan.textContent = st.scan ? 'Stop' : 'Scan' }
  railScan.addEventListener('click', toggleScan)

  // The dock: the few controls that matter. The palette and its shares are the app's, in the bar below.
  const dock = el('div', 'x-glass x-dock')
  const knifeSeg = seg<Knife>([['off', 'Whole'], ['level', 'Level'], ['page', 'Page'], ['lens', 'Lens'], ['map', 'Map']], st.knife, (v) => setKnife(v))
  knifeSeg.dataset.tip = 'Open the solid: one height, one hue, a cut that faces you, or the whole of it unrolled into a map'
  knifeSeg.dataset.key = 'K'
  const btnCellsSet = el('button', 'x-pill', 'Look') as HTMLButtonElement
  btnCellsSet.dataset.tip = 'How the space is drawn: a cloud, cells from a few to thousands, true colours or blocks; value lines'
  btnCellsSet.dataset.key = 'C, I'
  const btnMaps = el('button', 'x-pill', 'Charts') as HTMLButtonElement
  btnMaps.dataset.tip = 'Two flat charts: how far apart your colours are, and where they sit among all light (CIE xy)'
  btnMaps.dataset.key = 'G'
  for (const b of [btnCellsSet, btnMaps]) { b.type = 'button'; b.setAttribute('aria-pressed', 'false') }
  dock.append(modelMenu, knifeSeg, btnCellsSet, btnMaps)
  root.append(dock)

  function markSeg(box: HTMLElement, i: number) { [...box.children].forEach((c, j) => { c.classList.toggle('on', j === i); c.setAttribute('aria-checked', String(j === i)) }) }
  function setLook(l: Look) {
    st.look = l
    if (!pop.hidden) buildPop()
    sync(); showModel()
  }
  function setKnife(k: Knife) {
    const was = st.knife
    st.knife = k
    if (k !== was) unpin() // the pinned colour's place has moved
    markSeg(knifeSeg, KNIVES.indexOf(k))
    if (k === 'off' || k === 'map') stopScan()
    // The map is read from the front; it can be tilted to see the colourfulness stand up, not turned away.
    controls.minAzimuthAngle = k === 'map' ? -0.7 : -Infinity; controls.maxAzimuthAngle = k === 'map' ? 0.7 : Infinity
    controls.minPolarAngle = k === 'map' ? 0.9 : 0; controls.maxPolarAngle = k === 'map' ? 2.2 : Math.PI
    if (k !== was && (k === 'map' || was === 'map')) {
      controls.autoRotate = false
      if (reduced()) flat = flatT = k === 'map' ? 1 : 0
      showSurface()
      if (k === 'map') glideTo(new THREE.Vector3(0, 0.02, 1), mapDistance()); else if (k !== 'page') glideTo(new THREE.Vector3(3.5, 2.7, 4.5), solidDistance())
      resize() // the map is centred in the whole free width, the solid beside its knives
    }
    controls.enableZoom = k !== 'lens'
    if (k !== was) {
      railKey = ''
      if (k === 'page') { const a = (st.page * Math.PI) / 180; glideTo(new THREE.Vector3(-Math.sin(a), 0.42, Math.cos(a)), was === 'map' ? solidDistance() : undefined) }
      if (k === 'level' && was !== 'map') { const p = camera.position.clone(); glideTo(new THREE.Vector3(p.x, Math.hypot(p.x, p.z) * 0.95, p.z)) }
    }
    card.hidden = k === 'off' || k === 'map'
    // The map is as wide as the stage: its note keeps to the line about the map, so no blue at the map's left edge lies under it.
    note.classList.toggle('x-short', k === 'map')
    updateKnife(true)
    showModel()
  }
  function setLines(on: boolean) { st.lines = on; if (!pop.hidden) buildPop(); sync() }

  // Cells popover
  const pop = el('div', 'x-glass x-pop')
  pop.hidden = true
  root.append(pop)
  btnCellsSet.addEventListener('click', () => { pop.hidden = !pop.hidden; btnCellsSet.classList.toggle('on', !pop.hidden); btnCellsSet.setAttribute('aria-pressed', String(!pop.hidden)); if (!pop.hidden) buildPop() })
  function slider(min: number, max: number, step: number, value: number, label: string, onInput: (v: number) => void, onDone: () => void) {
    const r = el('input') as HTMLInputElement
    r.type = 'range'; r.min = String(min); r.max = String(max); r.step = String(step); r.value = String(value); r.setAttribute('aria-label', label)
    const fill = () => r.style.setProperty('--fill', `${((Number(r.value) - min) / (max - min)) * 100}%`)
    fill()
    r.addEventListener('input', () => { fill(); onInput(Number(r.value)) })
    r.addEventListener('change', onDone)
    return r
  }
  function buildPop() {
    const row = (label: string, ...kids: HTMLElement[]) => { const r = el('div', 'x-row'); r.append(el('span', 'x-lbl', label), ...kids); return r }
    const lookSeg = seg<Look>([['cloud', 'Cloud'], ['cells', 'Cells'], ['smooth', 'Smooth'], ['blocks', 'Blocks']], st.look, (v) => setLook(v))
    lookSeg.dataset.tip = 'Cloud: dots you can see through. Cells: each holds the colours nearest one seed. Smooth: every colour. Blocks: the textbook picture.'
    lookSeg.dataset.key = 'C'
    const linesSeg = seg<'off' | 'on'>([['off', 'Off'], ['on', 'Every 10']], st.lines ? 'on' : 'off', (v) => setLines(v === 'on'))
    linesSeg.dataset.tip = 'Draw a line every 10 steps of value (CIELAB L*)'
    linesSeg.dataset.key = 'I'
    const head = [row('Surface', lookSeg), row('Value lines', linesSeg)]
    /** A slider from a to b where each step multiplies, so 30 and 30,000 are both easy to reach. */
    const many = (a: number, b: number, value: number, unit: string, set: (n: number) => void) => {
      const nl = el('span', 'x-lbl', `${value.toLocaleString('en')} ${unit}`)
      const tidy = (v: number) => { const n = 2 ** v, q = n < 100 ? 1 : n < 1000 ? 10 : 100; return Math.round(n / q) * q }
      const r = slider(Math.log2(a), Math.log2(b), 0.05, Math.log2(value), `How many ${unit}`, (v) => { const n = tidy(v); nl.textContent = `${n.toLocaleString('en')} ${unit}`; set(n) }, () => sync())
      const w = el('div', 'x-row'); w.append(nl, r); return w
    }
    if (st.look === 'cloud') {
      const nr = el('div', 'x-row'), nl = el('span', 'x-lbl', 'Near mine')
      nl.dataset.tip = 'Dots close to your palette swell and the others step back, so what lies round your colours stands out.'
      nr.append(nl, slider(0, 1, 0.01, st.near, 'Swell the dots near your palette', (v) => { st.near = v; swell() }, () => undefined))
      pop.replaceChildren(...head, many(200, 12000, st.dots, 'dots', (n) => { st.dots = n; if (cloud.fill(n, (c) => posOf(st.model, c))) { cloud.paint(look); swell() } }), nr, el('p', 'x-cap', 'Dots are packed like oranges by OKLab: in that space each is the same distance from its twelve neighbours. Another model bends the packing, which shows how it stretches colour.'))
      return
    }
    if (st.look !== 'cells') { pop.replaceChildren(...head, el('p', 'x-cap', st.look === 'smooth' ? 'Every colour this solid holds, exact at every point.' : '1,728 colours at even steps of red, green and blue.')); return }
    const metricSeg = seg<Metric>(METRICS, st.metric, (v) => { st.metric = v; solveRatio(); sync(); showModel() })
    metricSeg.dataset.tip = 'What "near" means. Cells hold the colours nearest their seed by this measure.'
    const seedSeg = seg<'even' | 'palette'>([['even', 'Even'], ['palette', 'My palette']], st.seeds, (v) => { st.seeds = v; solveRatio(); sync(); buildPop(); showModel() })
    seedSeg.dataset.tip = 'Even: seeds spread evenly by the chosen measure (seeds even by OKLab are even in OKLab by design: a picture of the space, not a test of it). My palette: each colour claims its room, sized by its share in the palette.'
    const fillSeg = seg<'seed' | 'true'>([['seed', 'Seed colour'], ['true', 'True colours']], st.fill, (v) => { st.fill = v; sync() })
    const sl = el('span', 'x-lbl', `Lightness ×${st.stretch.toFixed(2)}`)
    sl.dataset.tip = 'How much lightness counts against hue and colourfulness. High: cells lie in layers of value. Low: columns of hue.'
    const ss = slider(-2, 2, 0.05, Math.log2(st.stretch), 'How much lightness counts', (v) => { st.stretch = 2 ** v; sl.textContent = `Lightness ×${st.stretch.toFixed(2)}`; sync() }, () => { solveRatio(); sync() })
    const kids = [row('Measured by', metricSeg), row('Seeds', seedSeg), row('Fill', fillSeg)]
    const r2 = el('div', 'x-row'); r2.append(sl, ss); kids.push(r2)
    if (st.seeds === 'even') {
      kids.push(many(6, 32000, st.count, 'cells', (n) => { st.count = n; if (n > LISTED) sync() }))
      if (fineCells()) kids.push(el('p', 'x-cap', 'More cells, more colours told apart: the count is about right, since the edge cuts some cells.'))
    } else kids.push(el('p', 'x-cap', 'Each palette colour claims the colours nearest it. Drag the borders in the palette bar: rooms grow and shrink to match (a weighted, or power, Voronoi).'))
    pop.replaceChildren(...head, ...kids)
  }

  // Charts drawer
  const drawer = el('aside', 'x-glass x-drawer')
  drawer.hidden = true
  drawer.setAttribute('aria-label', 'Charts')
  const drawerTabs = el('div', 'x-tabs')
  drawerTabs.setAttribute('role', 'tablist')
  const drawerBody = el('div', 'x-drawer-body')
  const drawerClose = el('button', 'x-pill x-drawer-close', 'Close') as HTMLButtonElement
  drawerClose.type = 'button'
  drawer.append(drawerClose, drawerTabs, drawerBody)
  root.append(drawer)
  let mapTab: MapTab = 'Distances'
  let mapStop: (() => void) | null = null
  MAP_TABS.forEach((t) => {
    const b = el('button', t === mapTab ? 'on' : '', t) as HTMLButtonElement
    b.type = 'button'; b.setAttribute('role', 'tab')
    b.addEventListener('click', () => { mapTab = t; markSeg(drawerTabs, MAP_TABS.indexOf(t)); renderDrawer() })
    drawerTabs.append(b)
  })
  function renderDrawer() {
    mapStop?.()
    mapStop = renderMap(mapTab, drawerBody, {
      pal: () => pal,
      metric: () => st.metric,
      count: () => Math.min(LISTED, st.count),
    })
  }
  function toggleDrawer(on = drawer.hidden) {
    drawer.hidden = !on
    root.classList.toggle('x-drawer-open', on)
    fitPanels()
    btnMaps.classList.toggle('on', on)
    btnMaps.setAttribute('aria-pressed', String(on))
    if (on) renderDrawer(); else { mapStop?.(); mapStop = null }
    resize()
  }
  btnMaps.addEventListener('click', () => toggleDrawer())
  drawerClose.addEventListener('click', () => toggleDrawer(false))

  // ---- The slice card: the knife's plane laid flat ----
  const card = el('div', 'x-glass x-card')
  const cardHead = el('div', 'x-card-head')
  const cardTitle = el('div', 'x-card-title')
  const cardSeg = seg<Card>([['cells', 'Cells'], ['classic', 'Classic']], st.card, (v) => { st.card = v; scheduleCard(true) })
  cardSeg.dataset.tip = 'Cells: the knife cuts through the cells. Classic: true colours with value lines, like a textbook page.'
  cardHead.append(cardTitle, cardSeg)
  const { box: cardBox, svg: cardSvg } = mapBox(100, 100, 'x-map2d')
  const cardCap = el('p', 'x-cap')
  card.append(cardHead, cardBox, cardCap)
  root.append(card)
  // The card's window fits the whole solid for this knife (not just this cut), so a slice that shrinks looks smaller.
  const win = { cx: 0, cy: 0, r: 1.18 }
  const boundsCache = new Map<ModelId, { min: V3; max: V3; rad: number; rxz: number }>()
  /** The solid's surface points in a model, for how far it reaches in any direction. */
  const surfCache = new Map<ModelId, V3[]>()
  function surfacePoints(m: ModelId): V3[] {
    let pts = surfCache.get(m)
    if (pts) return pts
    const G = skinGrid(24).rgb
    pts = []
    for (let i = 0; i < G.length; i += 3) pts.push(posOf(m, [G[i] as number, G[i + 1] as number, G[i + 2] as number]))
    surfCache.set(m, pts)
    return pts
  }
  /** How deep the Lens can go: from just inside the solid's near side to just inside its far side, seen from here. A
   *  lens past the solid would cut away everything (or nothing), so the stage would go blank with no way back. */
  function lensRange(): [number, number] {
    const n = camera.position.clone().sub(target0).normalize()
    let lo = Infinity, hi = -Infinity
    for (const p of surfacePoints(st.model)) { const d = p[0] * n.x + p[1] * n.y + p[2] * n.z; if (d < lo) lo = d; if (d > hi) hi = d }
    // Keep at least an eighth of the solid at the deep end, so there is always something to see and turn.
    return [lo + (hi - lo) * 0.12, hi - (hi - lo) * 0.03]
  }
  function modelBounds(m: ModelId) {
    let b = boundsCache.get(m)
    if (b) return b
    const min: V3 = [9, 9, 9], max: V3 = [-9, -9, -9]
    let rad = 0, rxz = 0
    const G = skinGrid(24).rgb
    for (let i = 0; i < G.length; i += 3) {
      const p = posOf(m, [G[i] as number, G[i + 1] as number, G[i + 2] as number])
      for (let a = 0; a < 3; a++) { min[a] = Math.min(min[a] as number, p[a] as number); max[a] = Math.max(max[a] as number, p[a] as number) }
      rad = Math.max(rad, Math.hypot(p[0], p[1], p[2])); rxz = Math.max(rxz, Math.hypot(p[0], p[2]))
    }
    b = { min, max, rad, rxz }
    boundsCache.set(m, b)
    return b
  }
  function fitWindow() {
    const b = modelBounds(st.model), pad = 1.05
    if (st.knife === 'page') { win.cx = 0; win.cy = (b.min[1] + b.max[1]) / 2; win.r = Math.max(b.rxz, (b.max[1] - b.min[1]) / 2) * pad }
    else if (st.knife === 'lens') { win.cx = 0; win.cy = 0; win.r = b.rad * pad }
    else { win.cx = (b.min[0] + b.max[0]) / 2; win.cy = (b.min[2] + b.max[2]) / 2; win.r = Math.max(b.max[0] - b.min[0], b.max[2] - b.min[2]) / 2 * pad }
  }
  let kpCard: Kp = knifePlane()
  const at3 = (u: number, v: number): V3 => {
    const X = win.cx + (2 * u - 1) * win.r, Y = win.cy + (1 - 2 * v) * win.r, k = kpCard
    return [k.c.x + k.e1.x * X + k.e2.x * Y, k.c.y + k.e1.y * X + k.e2.y * Y, k.c.z + k.e1.z * X + k.e2.z * Y]
  }
  const field = fieldLayer(cardBox, (img, W, H) => {
    if (cardCells() && st.fill === 'seed') { img.data.fill(0); return }
    // First the colour and "how far inside" at every pixel, then a soft edge exactly one pixel wide from the local slope.
    const E = new Float32Array(W * H), C = new Float32Array(W * H * 3)
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      const k = j * W + i, c = rgbAt(st.model, at3((i + 0.5) / W, (j + 0.5) / H)), e = inside(c)
      E[k] = Number.isFinite(e) ? e : -1
      const show = look(c)
      C[k * 3] = show[0]; C[k * 3 + 1] = show[1]; C[k * 3 + 2] = show[2]
    }
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      const k = j * W + i, o = k * 4, e = E[k] as number
      const gx = ((E[i < W - 1 ? k + 1 : k] as number) - (E[i > 0 ? k - 1 : k] as number)) / 2, gy = ((E[j < H - 1 ? k + W : k] as number) - (E[j > 0 ? k - W : k] as number)) / 2
      const a = clamp(0.5 + e / Math.max(1e-6, Math.hypot(gx, gy)), 0, 1)
      img.data[o] = (C[k * 3] as number) * 255; img.data[o + 1] = (C[k * 3 + 1] as number) * 255; img.data[o + 2] = (C[k * 3 + 2] as number) * 255; img.data[o + 3] = a * 255
    }
  })
  let cardRaf = 0, cardTimer = 0
  function scheduleCard(fine: boolean) {
    if (card.hidden) return
    cancelAnimationFrame(cardRaf)
    cardRaf = requestAnimationFrame(() => drawCard(false))
    clearTimeout(cardTimer)
    cardTimer = window.setTimeout(() => drawCard(true), fine ? 0 : 220)
  }
  // Each mount gets its own ids, so two cards (or a later remount) never share a clip path or mask.
  const uid = Math.random().toString(36).slice(2, 8)
  function drawCard(fine: boolean) {
    if (!alive || card.hidden || morphing) return
    kpCard = knifePlane()
    fitWindow()
    const list = seedList()
    const map: CellMap = buildCellMap((u, v) => { const c = rgbAt(st.model, at3(u, v)); return c.some(Number.isNaN) ? null : c }, list, st.metric, st.stretch, fine ? 150 : 70,
      { cells: cardCells(), values: !cardCells() || st.lines, ...(st.seeds === 'palette' && solvedW ? { w: solvedW } : {}) })
    field.redraw(fine ? 1 : 0.4)
    cardSvg.replaceChildren()
    const P = (pts: [number, number][]) => pts.map(([x, y]) => [x * 100, y * 100] as [number, number])
    const gamutD = map.gamut.map((l) => loopPath(P(l.pts), l.corner)).join('')
    const defs = s('defs', {}, cardSvg)
    const cp = s('clipPath', { id: `gclip-${uid}` }, defs)
    s('path', { d: gamutD, 'clip-rule': 'evenodd' }, cp)
    // Gaps: a mask cuts a thin channel along every cell wall, so the card shows through.
    const mask = s('mask', { id: `gaps-${uid}`, maskUnits: 'userSpaceOnUse', x: -10, y: -10, width: 120, height: 120 }, defs)
    s('rect', { x: -10, y: -10, width: 120, height: 120, fill: '#fff' }, mask)
    if (cardCells()) {
      const g = s('g', { 'clip-path': `url(#gclip-${uid})` }, cardSvg)
      const cg = s('g', { mask: `url(#gaps-${uid})` }, g)
      map.cells.forEach((loops, k) => {
        if (!loops.length) return
        const d = loops.map((l) => loopPath(P(l.pts), l.corner)).join('')
        const sd = list[k] as Seed
        if (st.fill === 'seed') s('path', { d, fill: cssLook(sd.rgb) }, cg)
        s('path', { d, fill: 'none', stroke: '#000', 'stroke-width': 1.8, 'vector-effect': 'non-scaling-stroke', 'stroke-linejoin': 'round' }, mask)
        if (st.fill !== 'seed') s('path', { d, fill: 'none', stroke: 'var(--x-gap)', 'stroke-width': 1.8, 'vector-effect': 'non-scaling-stroke', 'stroke-linejoin': 'round' }, g)
      })
    }
    if (map.value.length) {
      const g = s('g', { 'clip-path': `url(#gclip-${uid})` }, cardSvg)
      map.value.forEach((loops, k) => {
        const lv = map.levels[k] as number
        const d = loops.map((l) => loopPath(P(l.pts), l.corner)).join('')
        s('path', { d, fill: 'none', stroke: lv >= 60 ? 'rgba(0,0,0,.42)' : 'rgba(255,255,255,.6)', 'stroke-width': lv === 50 ? 1.4 : 0.8, 'vector-effect': 'non-scaling-stroke' }, g)
      })
    }
    s('path', { d: gamutD, fill: 'none', stroke: 'var(--label-3)', 'stroke-width': 0.8, 'vector-effect': 'non-scaling-stroke', 'stroke-linejoin': 'round' }, cardSvg)
    // Palette colours near the plane, as dots; the farther from the cut, the fainter.
    pal.forEach((p, i) => {
      const q = posOf(st.model, rgbOfP(p))
      const dx = q[0] - kpCard.c.x, dy = q[1] - kpCard.c.y, dz = q[2] - kpCard.c.z
      const X = dx * kpCard.e1.x + dy * kpCard.e1.y + dz * kpCard.e1.z, Y = dx * kpCard.e2.x + dy * kpCard.e2.y + dz * kpCard.e2.z
      const D = Math.abs(dx * kpCard.n.x + dy * kpCard.n.y + dz * kpCard.n.z)
      const u = ((X - win.cx) / win.r + 1) / 2, v = (1 - (Y - win.cy) / win.r) / 2
      if (u < 0 || u > 1 || v < 0 || v > 1) return
      s('circle', { cx: u * 100, cy: v * 100, r: i === S.selected ? 3.2 : 2.4, fill: cssLook(rgbOfP(p)), stroke: 'var(--x-gap)', 'stroke-width': 2.2, 'vector-effect': 'non-scaling-stroke', opacity: clamp(1 - D * 3, 0.18, 1) }, cardSvg)
    })
    // Words: what this plane is.
    const mname = MODELS.find((m) => m.id === st.model)?.label ?? ''
    if (st.knife === 'page') cardTitle.innerHTML = `<b>Page</b> · hue ${Math.round(st.page)}° and ${Math.round((st.page + 180) % 360)}°`
    else if (st.knife === 'lens') cardTitle.innerHTML = '<b>Lens</b> · the cut facing you'
    else cardTitle.innerHTML = `<b>Level</b> · grey at value ${Math.round(lstar(rgbAt(st.model, [0, st.level, 0])))}`
    if (cardCells() && st.seeds === 'palette') {
      const sh = map.share.map((v) => Math.round(v * 100)).join(' · ')
      cardCap.innerHTML = `On this cut each colour has <b>${sh}</b> %. In the whole solid: <b>${solvedGot ? solvedGot.map((v) => Math.round(v * 100)).join(' · ') : '…'}</b> %.`
    } else if (cardCells()) {
      const innerShares = map.share.filter((v, k) => v > 0 && !map.edge[k])
      const spread = innerShares.length >= 3 ? Math.max(...innerShares) / Math.min(...innerShares) : NaN
      cardCap.innerHTML = `${list.length} seeds, even by <b>${METRICS.find((m) => m[0] === st.metric)?.[1]}</b>, cut in <b>${mname}</b>.${Number.isFinite(spread) ? ` The biggest inner cell is <b>${spread < 10 ? spread.toFixed(1) : Math.round(spread)}</b> times the smallest${spread < 2 ? ', so the spacing stays nearly even in this model' : ', so spacing that is even in that measure is uneven in this model'}.` : ''}${st.fill === 'seed' ? ' Each cell shows its seed’s colour, not the true colour on the cut: Classic shows that.' : ''}`
    } else {
      cardCap.innerHTML = st.knife === 'level' && (st.model === 'lab' || st.model === 'oklab')
        ? `Lines mark value every 10. Here the whole level is ${st.model === 'lab' ? 'one value: CIELAB height is L*' : `close to one value: ${mname} height is lightness`}.`
        : `Lines mark value every 10 (CIELAB L*). ${st.knife === 'level' ? `In ${mname}, one level holds many values: count the lines.` : 'Light at the top, more colour away from the middle.'}`
    }
  }

  // ---- Hover: read any colour, on the skin or the cut; click to pin it, then Keep. Drag a bead to move a colour. ----
  const hover = el('div', 'x-glass x-hover')
  hover.hidden = true
  root.append(hover)
  const ray = new THREE.Raycaster()
  const ndc = new THREE.Vector2()
  const toNdc = (x: number, y: number) => { const r = renderer.domElement.getBoundingClientRect(); ndc.set(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1); ray.setFromCamera(ndc, camera) }
  function pick(x: number, y: number): { p: V3; rgb: Rgb } | null {
    if (morphing || st.look === 'blocks' || flat !== (isMap() ? 1 : 0)) return null
    const kp0 = knifePlane()
    if (st.look === 'cloud' && !cutOn()) { const q = renderer.domElement.getBoundingClientRect(); return cloud.hit(x - q.left, y - q.top, q.width, q.height, camera, flat, null) }
    toNdc(x, y)
    const o = ray.ray.origin, d = ray.ray.direction, reach = flat ? 3.4 : 1.9
    const b = o.dot(d), c = o.lengthSq() - reach * reach, disc = b * b - c
    if (disc < 0) return null
    const t0 = Math.max(0, -b - Math.sqrt(disc)), t1 = -b + Math.sqrt(disc)
    const kp = kp0, cut = cutOn()
    const at = (t: number): V3 | null => { const p: V3 = [o.x + d.x * t, o.y + d.y * t, o.z + d.z * t]; return flat ? rollUp(p) : p }
    const ok = (t: number) => {
      const p = at(t)
      if (!p) return false
      if (cut && p[0] * kp.n.x + p[1] * kp.n.y + p[2] * kp.n.z > kp.w) return false
      return inside(rgbAt(st.model, p)) >= 0
    }
    const N = 180
    let prev = t0
    for (let i = 1; i <= N; i++) {
      const t = t0 + ((t1 - t0) * i) / N
      if (ok(t)) {
        let lo = prev, hi = t
        for (let k = 0; k < 14; k++) { const m = (lo + hi) / 2; if (ok(m)) hi = m; else lo = m }
        const p = at(hi)
        if (!p) return null
        return { p, rgb: clamp3(rgbAt(st.model, p)) }
      }
      prev = t
    }
    return null
  }
  function beadAt(x: number, y: number): number {
    toNdc(x, y)
    // The ghost's ring is the grab target: it is as big as the bead, though the ghost's dot is smaller.
    const cores = beadGroup.children.map((g) => g.children[2]).filter((m): m is THREE.Mesh => m instanceof THREE.Mesh)
    const hit = ray.intersectObjects(cores, false)[0]
    const i = hit?.object.userData.index
    return typeof i === 'number' ? i : -1
  }
  function labOf(rgb: Rgb): [number, number, number] { const m = metricOf('lab', rgb); return [m[0] * 100, m[1] * 100, m[2] * 100] }
  function coordsText(rgb: Rgb): string {
    const pc = (v: number) => `${Math.round(v * 100)}`
    switch (st.model) {
      case 'rgb': return `R ${Math.round(rgb[0] * 255)} · G ${Math.round(rgb[1] * 255)} · B ${Math.round(rgb[2] * 255)}`
      case 'cmy': return `C ${pc(1 - rgb[0])} · M ${pc(1 - rgb[1])} · Y ${pc(1 - rgb[2])} %`
      case 'hsv': case 'cone': { const [h, s2, v] = hsvOf(rgb); return `H ${Math.round(h)}° · S ${pc(s2)} · V ${pc(v)} %` }
      case 'hsl': { const [h, s2, l] = hslOf(rgb); return `H ${Math.round(h)}° · S ${pc(s2)} · L ${pc(l)} %` }
      case 'lab': { const lab = labOf(rgb); return `L* ${lab[0].toFixed(0)} · a* ${lab[1].toFixed(0)} · b* ${lab[2].toFixed(0)}` }
      case 'oklab': { const [L, a, b] = rgbToOklab(rgb); return `L ${L.toFixed(2)} · a ${a.toFixed(3)} · b ${b.toFixed(3)}` }
    }
  }
  /** A model point to a palette colour: pulled back to the solid's surface along its level when it is outside, then
   *  held at the app's wall (the press, in CMYK mode). */
  function colourAt(p: V3): Oklch {
    const b = modelBounds(st.model)
    const q: V3 = [p[0], clamp(p[1], b.min[1] + 1e-3, b.max[1] - 1e-3), p[2]]
    let rgb = rgbAt(st.model, q)
    if (!(inside(rgb) >= 0)) {
      let lo = 0, hi = 1 // fraction of the way from the grey axis to q
      for (let k = 0; k < 24; k++) { const m = (lo + hi) / 2; if (inside(rgbAt(st.model, [q[0] * m, q[1], q[2] * m])) >= 0) lo = m; else hi = m }
      rgb = rgbAt(st.model, [q[0] * lo, q[1], q[2] * lo])
    }
    const lch = rgbToOklch(clamp3(rgb))
    const h = Number.isFinite(lch.h) ? lch.h : 0
    return { l: lch.l, c: Math.min(lch.c, S.wall.cMax(lch.l, h)), h: lch.h }
  }
  let hoverRaf = 0
  const canvas = renderer.domElement
  // Dev-only test hook: each bead's screen position, so headless checks can drag a real bead. Stripped from builds.
  if (import.meta.env.DEV) {
    const w = new THREE.Vector3()
    ;(root as HTMLElement & { __beads?: () => [number, number][] }).__beads = () => beadGroup.children.map((g) => {
      g.getWorldPosition(w).project(camera)
      const r = canvas.getBoundingClientRect()
      return [r.left + ((w.x + 1) / 2) * r.width, r.top + ((1 - w.y) / 2) * r.height]
    })
    ;(root as HTMLElement & { __probe?: (x: number, y: number) => unknown }).__probe = (x, y) => ({ bead: beadAt(x, y), pick: pick(x, y), morphing, look: st.look, dragging, origin: ray.ray.origin.toArray(), dir: ray.ray.direction.toArray(), beadDist: beadGroup.children.map((g) => { const c = g.children[0] as THREE.Mesh; const wp = new THREE.Vector3().setFromMatrixPosition(c.matrixWorld); const gp = g.getWorldPosition(new THREE.Vector3()); return { vis: g.visible, coreWorld: wp.toArray().map((v) => +v.toFixed(3)), groupWorld: gp.toArray().map((v) => +v.toFixed(3)), d: +ray.ray.distanceToPoint(gp).toFixed(4), parent: g.parent?.type, gparent: g.parent?.parent?.type } }) })
  }
  // A click or tap pins the card where it landed, with a Keep button: reading a colour never adds it by itself.
  let pinned: Oklch | null = null
  const unpin = () => { pinned = null; hover.classList.remove('pinned'); hover.hidden = true }
  function pinAt(lch: Oklch, rgb: Rgb, cx: number, cy: number) {
    pinned = lch
    hover.innerHTML = `<span class="x-sw" style="background:${cssLook(rgb)}"></span><div><b>${hexOf(lch)}</b> · ${valueText(lch)}<br><small>${coordsText(rgb)}</small><br></div>`
    const keep = el('button', 'pill x-keep', 'Keep this colour') as HTMLButtonElement
    keep.type = 'button'
    keep.dataset.tip = 'Add it to your palette, locked so Shuffle keeps it. Enter does the same.'
    keep.addEventListener('click', () => { if (pinned) host.keep(pinned, `Kept ${hexOf(pinned)}`); unpin() })
    hover.querySelector('div')?.append(keep)
    hover.classList.add('pinned')
    hover.hidden = false
    const r = root.getBoundingClientRect()
    const x = Math.min(r.width - 250, cx - r.left + 14), y = Math.min(r.height - S.insets.bottom - 110, cy - r.top + 14)
    hover.style.transform = `translate(${x}px, ${y}px)`
  }
  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch' || dragging >= 0 || pinned) return
    cancelAnimationFrame(hoverRaf)
    hoverRaf = requestAnimationFrame(() => {
      // A click may have pinned a colour since this move was queued: the pinned card (with Keep) stays as it is.
      if (pinned || dragging >= 0) return
      if (e.buttons) { hover.hidden = true; return }
      const bead = beadAt(e.clientX, e.clientY)
      if (bead >= 0) {
        const sw = S.colors[bead]
        canvas.style.cursor = 'grab'
        hover.innerHTML = `<span class="x-sw" style="background:${sw ? cssLook(rgbOfP(sw.lch)) : ''}"></span><div><b>${sw?.name ?? ''}</b> · ${sw?.hex ?? ''}<br><small class="x-hint">Drag to move it; it stops at the wall</small></div>`
      } else {
        const hit = pick(e.clientX, e.clientY)
        if (!hit) { hover.hidden = true; canvas.style.cursor = ''; return }
        canvas.style.cursor = 'crosshair'
        const lch = rgbToOklch(hit.rgb)
        hover.innerHTML = `<span class="x-sw" style="background:${cssLook(hit.rgb)}"></span><div><b>${hexOf(lch)}</b> · ${valueText(lch)}<br><small>${coordsText(hit.rgb)}</small><br><small class="x-hint">Click to pin it, then Keep</small></div>`
      }
      hover.hidden = false
      const r = root.getBoundingClientRect()
      const x = Math.min(r.width - 240, e.clientX - r.left + 18), y = Math.min(r.height - S.insets.bottom - 90, e.clientY - r.top + 18)
      hover.style.transform = `translate(${x}px, ${y}px)`
    })
  })
  canvas.addEventListener('pointerleave', () => { if (!pinned) hover.hidden = true })
  let downAt: { x: number; y: number; t: number } | null = null
  const dragPlane = new THREE.Plane()
  const hitPt = new THREE.Vector3()
  canvas.addEventListener('pointerdown', (e) => {
    unpin(); pop.hidden = true; btnCellsSet.classList.remove('on')
    const bead = e.button === 0 ? beadAt(e.clientX, e.clientY) : -1
    if (bead >= 0) {
      // Drag a bead on the plane through it that faces the camera; the colour follows, held inside the solid.
      e.preventDefault()
      e.stopPropagation()
      dragging = bead
      controls.enabled = false
      canvas.setPointerCapture(e.pointerId)
      const p = beadsNow[bead] ?? [0, 0, 0]
      dragPlane.setFromNormalAndCoplanarPoint(camera.getWorldDirection(new THREE.Vector3()).negate(), new THREE.Vector3(...unroll(p, flat)))
      host.select(bead)
      host.begin()
      canvas.style.cursor = 'grabbing'
      return
    }
    downAt = { x: e.clientX, y: e.clientY, t: performance.now() }
  }, { capture: true })
  canvas.addEventListener('pointermove', (e) => {
    if (dragging < 0) return
    toNdc(e.clientX, e.clientY)
    if (!ray.ray.intersectPlane(dragPlane, hitPt)) return
    // On the map a drag slides across it: hue and height change, colourfulness stays, and it stops at the map's sides.
    const z = unroll(beadsNow[dragging] ?? [0, 0, 0], 1)[2], side = WIDE * Math.PI - 1e-3
    const to = flat ? rollUp([clamp(hitPt.x, -side, side), hitPt.y, z]) : ([hitPt.x, hitPt.y, hitPt.z] as V3)
    if (!to) return
    const lch = colourAt(to)
    host.move(dragging, lch)
  })
  const endDrag = () => {
    if (dragging < 0) return
    const i = dragging
    dragging = -1
    controls.enabled = true
    canvas.style.cursor = ''
    const sw = S.colors[i]
    host.end(i, sw ? `${sw.name}, value ${Math.round(valueOf(sw.lch))}` : 'Moved a colour')
    if (st.seeds === 'palette') { solveRatio(); sync() }
  }
  canvas.addEventListener('pointerup', (e) => {
    if (dragging >= 0) { endDrag(); return }
    if (!downAt) return
    const moved = Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y), quick = performance.now() - downAt.t < 450
    downAt = null
    if (moved > 5 || !quick) return
    const hit = pick(e.clientX, e.clientY)
    if (!hit) return
    pinAt(rgbToOklch(hit.rgb), hit.rgb, e.clientX, e.clientY)
  })
  canvas.addEventListener('pointercancel', endDrag)
  // Lens: scroll goes deeper instead of zooming.
  canvas.addEventListener('wheel', (e) => {
    if (st.knife !== 'lens') return
    e.preventDefault(); stopScan()
    hover.hidden = true // the colour under the pointer has changed; the old card would be wrong
    setKnifeValue(st.lens - e.deltaY * 0.0025)
    updateKnife(false)
  }, { passive: false })

  // ---- Words ----
  const labelLayer = el('div', 'x-labels')
  root.append(labelLayer)
  let labelEls: { e: HTMLDivElement; p: THREE.Vector3 }[] = []
  function showModel() {
    const m = MODELS.find((x) => x.id === st.model) as (typeof MODELS)[number]
    modelSel.value = st.model; modelText.textContent = m.label; modelMenu.dataset.tip = `${m.title}. M for the next model.`
    const text = `<h3>${m.title}</h3><p>${m.text}</p><p class="x-tip-line">${KNIFE_TIPS[st.knife]}</p>`
    if (note.innerHTML !== text) {
      note.innerHTML = text
      note.classList.remove('quiet')
      clearTimeout(noteTimer)
      noteTimer = window.setTimeout(() => note.classList.add('quiet'), 7000)
    }
    labelLayer.replaceChildren()
    labelEls = m.labels.map(([text, p]) => { const e = el('div', 'x-axis-label', text); labelLayer.append(e); return { e, p: new THREE.Vector3(...p) } })
  }


  // ---- Layout: keep clear of the app's panels ----
  let resized = false
  function place() {
    const ins = S.insets
    root.style.setProperty('--x-top', `${ins.top}px`)
    root.style.setProperty('--x-right', `${ins.right}px`)
    root.style.setProperty('--x-bottom', `${ins.bottom}px`)
    root.style.setProperty('--x-left', `${ins.left}px`)
    // A phone held sideways: the dock is a column on the right, so the knives go to the bottom left (see explore.css).
    root.classList.toggle('x-sideways', !!ins.side)
    root.style.setProperty('--x-side', `${ins.side ?? 0}px`)
    root.style.setProperty('--x-gap', S.dark ? 'rgb(51, 51, 51)' : 'rgb(230, 230, 230)')
  }
  /** The map spans the stage, so it starts below the note's short form, where the stage is wide enough for a note (explore.css).
   *  Not measured: the note may be stepped aside at this moment, and it is lower once it has gone quiet. */
  const underNote = () => (isMap() && !S.insets.side && innerWidth > 900 && !cramped() ? 84 : 0)
  /** Too short for everything: the note, the card and the rail step aside. */
  const cramped = () => root.clientHeight - S.insets.top - S.insets.bottom < 340
  /** The map is as wide as the stage lets it be, and never taller than the free height. */
  function mapDistance(): number {
    const w = root.clientWidth || innerWidth, h = root.clientHeight || innerHeight, ins = S.insets, tan = Math.tan((camera.fov * Math.PI) / 360) * 2
    const freeW = Math.max(120, w - ins.left - ins.right - (ins.side ?? 0) - 24), freeH = Math.max(100, h - ins.top - underNote() - (ins.side ? 90 : ins.bottom + dock.offsetHeight + 24))
    return Math.min(controls.maxDistance, Math.max((2 * Math.PI * WIDE * 1.04 * h) / (tan * freeW), (2.15 * h) / (tan * freeH)) + 0.5)
  }
  function solidDistance(): number {
    const w = root.clientWidth || innerWidth, h = root.clientHeight || innerHeight, ins = S.insets
    const free = Math.max(140, h - ins.top - ins.bottom - (w > 700 ? 0 : dock.offsetHeight + 16))
    return Math.max(6.2, 4.7 / Math.min(1, w / h), w > 700 ? 0 : (FIT * h) / free)
  }
  /** How far back the camera stands, in stage heights, for the solid to fill the free height. */
  const FIT = 3.4
  function resize() {
    const w = root.clientWidth || innerWidth, h = root.clientHeight || innerHeight
    renderer.setSize(w, h)
    camera.aspect = w / h
    // A narrow screen needs the camera farther back so the solid's width still fits.
    const ins = S.insets
    if (ins.side) { resizeSideways(w, h, ins.side); return }
    // On a phone the knives' panel sits across the stage, above the dock: the solid lives in what is left above it.
    const under = w > 700 ? 0 : dock.offsetHeight + 16
    const want = isMap() ? mapDistance() : solidDistance()
    if (Math.abs(camera.position.length() - want) > 0.3 && !resized) camera.position.setLength(want)
    resized = true
    // Keep the solid centred in the space the panels leave free.
    const drawerW = !drawer.hidden && w > 900 ? 448 : 0
    const ox = (ins.left - ins.right - drawerW) / 2, oy = (ins.top + underNote() - ins.bottom - under) / 2
    camera.setViewOffset(w, h, -ox, -oy, w, h)
    camera.updateProjectionMatrix()
  }
  /** On a phone held sideways the solid takes the bigger free room: beside the knives' panel, or above it. */
  function resizeSideways(w: number, h: number, side: number) {
    const ins = S.insets, edge = 10
    const beside = { l: ins.left + dock.offsetWidth + edge, t: ins.top, r: w - side, b: h - edge }
    const above = { l: ins.left, t: ins.top, r: w - side, b: h - edge - dock.offsetHeight - edge }
    const size = (r: typeof beside) => Math.min(r.r - r.l, r.b - r.t)
    const room = !isMap() && size(beside) >= size(above) ? beside : above
    const want = isMap() ? mapDistance() : Math.min(14, (FIT * h) / Math.max(90, size(room)))
    if (Math.abs(camera.position.length() - want) > 0.3 && !resized) camera.position.setLength(want)
    resized = true
    camera.setViewOffset(w, h, (w - room.l - room.r) / 2, (h - room.t - room.b) / 2, w, h)
    camera.updateProjectionMatrix()
  }
  const ro = new ResizeObserver(() => { resized = false; resize() })
  ro.observe(root)
  // Panels make room for each other. The dock wraps to two rows on phones, so what sits above it reads its real
  // height; the note never runs under the slice card; a stage too short for everything keeps the solid and the dock.
  function fitPanels() {
    if (!alive) return
    root.style.setProperty('--x-dock-h', `${dock.offsetHeight}px`)
    root.classList.toggle('x-cramped', cramped())
    // When the dock (centred on the free stage) reaches over the slice card, the card narrows to clear it; if that
    // would leave it too small, it rises above the dock instead.
    const wide = innerWidth > 640
    const natural = Math.min(280, root.clientWidth / 2 - 40)
    const dr = dock.getBoundingClientRect(), c0 = card.getBoundingClientRect()
    const room = dr.left - c0.left - 12
    const hits = wide && c0.height > 0 && c0.left + natural > dr.left - 12 && c0.left < dr.right
    card.style.width = hits && room >= 200 ? `${Math.floor(room)}px` : ''
    root.classList.toggle('x-card-up', hits && room < 200)
    // The note gets the room above the card; with too little, it steps aside until there is.
    // Measured from where the note is placed, not its box, which is empty while it is stepped aside.
    const rr = root.getBoundingClientRect(), cr = card.getBoundingClientRect()
    const nLeft = rr.left + S.insets.left, nTop = rr.top + S.insets.top, nRight = nLeft + Math.min(320, rr.width - 28)
    const overlaps = cr.height > 0 && cr.left < nRight && nLeft < cr.right
    const above = cr.top - nTop - 8
    note.style.maxHeight = overlaps ? `${Math.max(44, above)}px` : ''
    note.classList.toggle('x-no-room', overlaps && above < 44)
  }
  const dockRo = new ResizeObserver(fitPanels)
  dockRo.observe(dock)
  dockRo.observe(card)
  dockRo.observe(root)

  // ---- The palette's own path, from its lightest colour to its darkest ----
  const path = new THREE.Group()
  scene.add(path)
  const pathMats = [new THREE.MeshBasicMaterial({ depthTest: false, depthWrite: false }), new THREE.MeshBasicMaterial({ depthTest: false, depthWrite: false })] as const
  let pathKey = ''
  const clearPath = () => { path.children.forEach((m) => (m as THREE.Mesh).geometry.dispose()); path.clear() }
  function drawPath() {
    const key = `${flat.toFixed(4)}|${S.dark}|${beadsNow.map((p) => p.map((v) => v.toFixed(4)).join()).join('|')}`
    if (key === pathKey) return
    pathKey = key
    clearPath()
    const v = pal.map(valueOf), order = beadsNow.map((_, i) => i).sort((a, b) => (v[b] ?? 0) - (v[a] ?? 0) || a - b)
    const pts = order.map((i) => new THREE.Vector3(...(beadsNow[i] ?? [0, 0, 0]))).filter((p, i, all) => !i || p.distanceTo(all[i - 1]!) > 1e-3)
    if (pts.length < 2) return
    const gp = gapRgb(), ink = S.dark ? 0.92 : 0.16
    pathMats[0].color.setRGB(gp[0], gp[1], gp[2], THREE.SRGBColorSpace); pathMats[1].color.setRGB(ink, ink, ink, THREE.SRGBColorSpace)
    // A path that leaves the map at one side comes back at the other: it is cut there, not drawn across.
    const runs: THREE.Vector3[][] = [[]]
    for (const q of new THREE.CatmullRomCurve3(pts, false, 'centripetal').getPoints(24 * pts.length)) {
      const w = new THREE.Vector3(...unroll([q.x, q.y, q.z], flat)), last = runs[runs.length - 1]!, prev = last[last.length - 1]
      if (prev && flat > 0.3 && Math.abs(prev.x - w.x) > 1) runs.push([w]); else last.push(w)
    }
    for (const run of runs) if (run.length > 1) [0.02, 0.0085].forEach((r, i) => { const m = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(run), run.length * 2, r, 6), pathMats[i as 0 | 1]); m.renderOrder = 8 + i; path.add(m) })
  }

  // ---- Loop ----
  const v3 = new THREE.Vector3()
  let last = performance.now()
  let raf = 0
  function frame(t: number) {
    if (!alive) return
    const dt = Math.min(0.05, (t - last) / 1000); last = t
    if (morphT < 1) {
      morphT = Math.min(1, morphT + dt / 1.1)
      const e = ease(morphT)
      skin.place(e); placeBlocks(e); cloud.place(e)
      beadsNow = beadsTo.map((p, i) => { const f = beadsFrom[i] ?? p; return [lerp(f[0], p[0], e), lerp(f[1], p[1], e), lerp(f[2], p[2], e)] as V3 })
      if (morphT >= 1) { morphing = false; railKey = ''; updateKnife(true) }
    }
    const goal = isMap() ? 1 : 0
    if (flatT !== goal) {
      flatT = goal ? Math.min(1, flatT + dt / 1.2) : Math.max(0, flatT - dt / 1.2)
      flat = flatT <= 0 ? 0 : flatT >= 1 ? 1 : ease(flatT)
      showSurface()
      if (st.look === 'blocks') placeBlocks(1)
      if (flat === goal) updateKnife(true)
    }
    ;(cloud.mat.uniforms.uPx as THREE.IUniform).value = renderer.domElement.height / (2 * Math.tan((camera.fov * Math.PI) / 360))
    beadGroup.children.forEach((g, i) => { const p = beadsNow[i]; if (p) g.position.set(...unroll(p, flat)) })
    drawPath()
    if (glide) {
      glide.t = Math.min(1, glide.t + dt / 0.9)
      const e = ease(glide.t)
      camera.position.copy(glide.from).lerp(glide.to, e).normalize().multiplyScalar(lerp(glide.d0, glide.d1, e))
      camMoved = true
      if (glide.t >= 1) glide = null
    }
    if (st.scan && st.knife !== 'off' && !isMap()) {
      const [a, b] = railRange()
      if (st.knife === 'page') setKnifeValue(st.page + dt * 30)
      else { let v = knifeValue() + scanDir * dt * (b - a) / 5.5; if (v > b) { v = b; scanDir = -1 } if (v < a) { v = a; scanDir = 1 } setKnifeValue(v) }
      updateKnife(false)
    }
    controls.update()
    if (camMoved && st.knife === 'lens') updateKnife(false)
    camMoved = false
    renderer.render(scene, camera)
    const far = camera.position.length()
    const W = renderer.domElement.clientWidth, H = renderer.domElement.clientHeight
    for (const { e: lab, p } of labelEls) {
      v3.copy(p).project(camera)
      lab.style.opacity = p.distanceTo(camera.position) > far + 0.15 ? '0.3' : '1'
      lab.style.transform = `translate(${(v3.x * 0.5 + 0.5) * W}px, ${(-v3.y * 0.5 + 0.5) * H}px) translate(-50%, -50%)`
      lab.style.display = v3.z < 1 && flat === 0 ? '' : 'none'
    }
    raf = requestAnimationFrame(frame)
  }

  // ---- Palette from the app ----
  function takePalette(next: ModeState, first = false) {
    const key = next.colors.map((c) => `${c.lch.l.toFixed(5)},${c.lch.c.toFixed(5)},${Number.isFinite(c.lch.h) ? c.lch.h.toFixed(3) : 'n'}`).join('|')
    const shareKey = next.shares.map((v) => v.toFixed(4)).join(',')
    const changed = key !== palKey
    const sharesChanged = shareKey !== lastShares
    palKey = key; lastShares = shareKey
    pal = next.colors.map((c) => c.lch)
    if (changed || first) { syncBeads(); if (cloud.count) swell() }
    // A drag solves the shares once, when it ends; during it the beads just follow.
    if ((changed && dragging < 0) || sharesChanged || first) { if (st.seeds === 'palette') solveRatio() }
    return changed || sharesChanged
  }
  let lastShares = ''

  targetBlocks(); bFrom.set(bTo); bNow.set(bTo)
  skin.aim((rgb) => posOf(st.model, rgb), true)
  place()
  takePalette(S, true)
  setLook(st.look)
  setKnife(st.knife)
  resize()
  showModel()
  raf = requestAnimationFrame(frame)

  return {
    update(next) {
      const prev = S
      S = next
      const palChanged = takePalette(next)
      const lookChanged = prev.squint !== next.squint || prev.vision !== next.vision || prev.dark !== next.dark
      if (prev.insets !== next.insets) { place(); resize(); fitPanels() }
      if (prev.dark !== next.dark) place()
      if (prev.reducedMotion !== next.reducedMotion && next.reducedMotion) controls.autoRotate = false
      if (lookChanged || prev.selected !== next.selected) { railKey = ''; syncBeads() }
      if (palChanged || lookChanged) sync()
      else if (prev.selected !== next.selected) scheduleCard(true)
      if (palChanged && !drawer.hidden) renderDrawer()
    },
    key(e) {
      const k = e.key
      if (k === 'm' || k === 'M') { const i = MODELS.findIndex((m) => m.id === st.model); const n = MODELS[(i + (e.shiftKey ? -1 : 1) + MODELS.length) % MODELS.length]; if (n) morph(n.id); return true }
      if (k === 'k' || k === 'K') { setKnife(KNIVES[(KNIVES.indexOf(st.knife) + 1) % KNIVES.length] as Knife); return true }
      if (k === 'c' || k === 'C') { setLook(LOOKS[(LOOKS.indexOf(st.look) + 1) % LOOKS.length] as Look); return true }
      if (k === 'n' || k === 'N') { toggleScan(); return true }
      if (k === 'i' || k === 'I') { setLines(!st.lines); return true }
      if (k === 'g' || k === 'G') { toggleDrawer(); return true }
      if (k === ',' || k === '.') { if (st.knife !== 'off' && !isMap()) { stopScan(); nudge(k === '.' ? 1 : -1) } return true }
      if (k === 'Escape' && pinned) { unpin(); return true }
      if (k === 'Enter' && pinned) { host.keep(pinned, `Kept ${hexOf(pinned)}`); unpin(); return true }
      if (k === 'Escape' && (!pop.hidden || !drawer.hidden)) { pop.hidden = true; btnCellsSet.classList.remove('on'); toggleDrawer(false); return true }
      return false
    },
    destroy() {
      endDrag()
      left = { st: { ...st, scan: false }, camera: camera.position.toArray() }
      alive = false
      cloud.dispose(); clearPath(); pathMats.forEach((m) => m.dispose()); wallGeo.forEach((g) => g.dispose()); wallMat.dispose()
      cancelAnimationFrame(raf); cancelAnimationFrame(hoverRaf); cancelAnimationFrame(cardRaf); clearTimeout(cardTimer)
      mapStop?.()
      field.stop()
      ro.disconnect()
      dockRo.disconnect()
      controls.dispose()
      skin.mesh.geometry.dispose(); skin.mat.dispose()
      plane.geometry.dispose(); planeMat.dispose()
      blockGeo.dispose(); blockMat.dispose(); blocks.dispose()
      beadGeo.dispose(); haloGeo.dispose()
      for (const g of beadGroup.children) g.traverse((o) => { if (o instanceof THREE.Mesh) (o.material as THREE.Material).dispose() })
      renderer.dispose()
      renderer.forceContextLoss()
      root.replaceChildren()
    },
  }
}
