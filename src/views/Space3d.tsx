// The 3D view: the solid of every colour the gamut can show, in OKLab with lightness up, and the palette as beads on a
// line from light to dark. Drag empty space to turn it, scroll or pinch to zoom, 0 to reset. Drag a bead and it moves
// on a plane facing you, stopping at the wall. Loaded only when 3D is shown, so the flat views never download three.js.
import { useEffect, useRef } from 'react'
import {
  BufferAttribute, BufferGeometry, Color, FrontSide, Line, LineBasicMaterial, Mesh, MeshBasicMaterial, PerspectiveCamera, Plane,
  Raycaster, Scene, SphereGeometry, SRGBColorSpace, Vector2, Vector3, WebGLRenderer,
} from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { oklchToOklab, toLinear, type Gamut, type Oklch, type Swatch } from '../engine'
import type { Wall } from '../lib/wall'
import { clampToWall } from '../state'
import { displayRgb, isLight, rgbOf, type Look } from './raster'

export interface Space3dProps {
  colors: readonly Swatch[]
  selected: number
  gamut: Gamut
  wall: Wall
  look: Look
  area: { x: number; y: number; w: number; h: number }
  resetKey: number
  onSelect: (i: number) => void
  onBegin: (i: number) => void
  onMove: (i: number, lch: Oklch, atWall: boolean) => void
  onEnd: (i: number) => void
  /** A second finger landed during a bead drag: put the colour back, the two fingers zoom instead. */
  onCancel: () => void
}

const S = 2 // world units per OKLab unit: lightness 0 to 1 is 2 units tall
const toWorld = (p: Oklch): Vector3 => { const [l, a, b] = oklchToOklab(p); return new Vector3(a * S, (l - 0.5) * S, -b * S) }
const fromWorld = (v: Vector3): Oklch => {
  const l = v.y / S + 0.5, a = v.x / S, b = -v.z / S
  return { l, c: Math.hypot(a, b), h: ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360 }
}

export default function Space3d(props: Space3dProps) {
  const host = useRef<HTMLDivElement>(null)
  const labels = useRef<HTMLDivElement>(null)
  const latest = useRef(props)
  const api = useRef<{ update: () => void; recolor: () => void; rebuild: () => void; reset: () => void; refit: () => void } | null>(null)
  useEffect(() => { latest.current = props })

  useEffect(() => {
    const el = host.current
    if (!el) return
    const renderer = new WebGLRenderer({ antialias: true, alpha: true })
    renderer.outputColorSpace = SRGBColorSpace
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1))
    el.appendChild(renderer.domElement)
    renderer.domElement.setAttribute('role', 'img')
    renderer.domElement.setAttribute('aria-label', 'The palette in 3D colour space: lightness up, hue around, chroma out. Drag a bead to move a colour; drag elsewhere to turn.')
    const scene = new Scene()
    const camera = new PerspectiveCamera(30, 1, 0.1, 100)
    const controls = new OrbitControls(camera, renderer.domElement)
    controls.enablePan = false
    controls.minDistance = 2.5
    controls.maxDistance = 18
    controls.rotateSpeed = 0.8

    let solid: Mesh | null = null
    let labs: Float32Array | null = null
    const axis = new Line(new BufferGeometry().setFromPoints([new Vector3(0, -S / 2, 0), new Vector3(0, S / 2, 0)]), new LineBasicMaterial({ color: 0x8e8e93, depthTest: false, transparent: true, opacity: 0.8 }))
    axis.renderOrder = 2
    scene.add(axis)
    const link = new Line(new BufferGeometry(), new LineBasicMaterial({ color: 0x3c3c43, depthTest: false, transparent: true, opacity: 0.75 }))
    link.renderOrder = 3
    scene.add(link)
    const beadGeo = new SphereGeometry(1, 20, 14)
    const beads: Mesh[] = []
    const rings: Mesh[] = []

    const rebuild = () => {
      const p = latest.current
      if (solid) { scene.remove(solid); solid.geometry.dispose(); (solid.material as MeshBasicMaterial).dispose() }
      const m = p.wall.mesh()
      const g = new BufferGeometry()
      const pos = new Float32Array(m.positions.length)
      labs = new Float32Array(m.positions.length)
      for (let i = 0; i < m.positions.length; i += 3) {
        const a = m.positions[i] as number, l = m.positions[i + 1] as number, b = m.positions[i + 2] as number
        labs.set([l, a, b], i)
        pos.set([a * S, (l - 0.5) * S, -b * S], i)
      }
      g.setAttribute('position', new BufferAttribute(pos, 3))
      g.setAttribute('color', new BufferAttribute(new Float32Array(m.positions.length), 3))
      g.setIndex(new BufferAttribute(m.indices, 1))
      solid = new Mesh(g, new MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.62, side: FrontSide, depthWrite: false }))
      solid.renderOrder = 1
      scene.add(solid)
      recolor()
    }
    const recolor = () => {
      const p = latest.current
      if (!solid || !labs) return
      const col = solid.geometry.getAttribute('color') as BufferAttribute
      for (let i = 0; i < labs.length; i += 3) {
        const rgb = displayRgb([labs[i] as number, labs[i + 1] as number, labs[i + 2] as number], 'srgb', p.look)
        const lin = toLinear(rgb)
        col.setXYZ(i / 3, lin[0], lin[1], lin[2])
      }
      col.needsUpdate = true
      update()
    }
    const update = () => {
      const p = latest.current
      while (beads.length < p.colors.length) {
        const m = new Mesh(beadGeo, new MeshBasicMaterial({ depthTest: false }))
        m.renderOrder = 5
        const r = new Mesh(beadGeo, new MeshBasicMaterial({ depthTest: false, color: 0xffffff }))
        r.renderOrder = 4
        scene.add(r, m)
        beads.push(m)
        rings.push(r)
      }
      beads.forEach((m, i) => {
        const sw = p.colors[i]
        const r = rings[i] as Mesh
        m.visible = r.visible = !!sw
        if (!sw) return
        const v = toWorld(sw.lch)
        const on = i === p.selected
        const size = on ? 0.065 : 0.048
        m.position.copy(v)
        m.scale.setScalar(size)
        r.position.copy(v)
        r.scale.setScalar(size * (on ? 1.45 : 1.3))
        const rgb = rgbOf(sw, p.look)
        ;(m.material as MeshBasicMaterial).color = new Color().setRGB(...toLinear(rgb))
        ;(r.material as MeshBasicMaterial).color = new Color(on ? 0x1d1d1f : isLight(rgb) ? 0x3c3c43 : 0xffffff)
      })
      link.geometry.dispose()
      link.geometry = new BufferGeometry().setFromPoints(p.colors.map((sw) => toWorld(sw.lch)))
      render()
    }
    const size = () => {
      const W = el.clientWidth, H = el.clientHeight
      if (!W || !H) return
      renderer.setSize(W, H, false)
      renderer.domElement.style.width = `${W}px`
      renderer.domElement.style.height = `${H}px`
      camera.aspect = W / H
      // Centre the solid in the free area between the panels.
      const a = latest.current.area
      camera.setViewOffset(W, H, W / 2 - (a.x + a.w / 2), H / 2 - (a.y + a.h / 2), W, H)
      camera.updateProjectionMatrix()
      render()
    }
    // How far back the camera sits so the solid fits the free area between the panels.
    const fitOf = () => {
      const W = el.clientWidth || 1, H = el.clientHeight || 1
      const a = latest.current.area
      return Math.max(H / Math.max(80, a.h), (W / Math.max(80, a.w)) * (H / W) * 1.2)
    }
    let lastFit = 1
    // The panels or the window changed size: keep the user's turn and zoom, only scale the distance to fit.
    const refit = () => {
      const f = fitOf()
      camera.position.sub(controls.target).multiplyScalar(f / lastFit).add(controls.target)
      lastFit = f
      controls.update()
      size()
    }
    const reset = () => {
      const fit = fitOf()
      lastFit = fit
      const d = 4.6 * fit
      const yaw = 0.8, pitch = 0.32
      camera.position.set(Math.sin(yaw) * Math.cos(pitch) * d, Math.sin(pitch) * d, Math.cos(yaw) * Math.cos(pitch) * d)
      controls.target.set(0, 0, 0)
      controls.update()
      size()
    }
    const tmp = new Vector3()
    const render = () => {
      renderer.render(scene, camera)
      const box = labels.current
      if (!box) return
      const W = el.clientWidth, H = el.clientHeight
      const put = (node: Element | undefined, v: Vector3): [number, number] => {
        tmp.copy(v).project(camera)
        const x = ((tmp.x + 1) / 2) * W, y = ((1 - tmp.y) / 2) * H
        if (node instanceof HTMLElement) node.style.transform = `translate(${x}px, ${y}px)`
        return [x, y]
      }
      const p = latest.current
      const white = put(box.children[0], new Vector3(0, S / 2 + 0.08, 0))
      const black = put(box.children[1], new Vector3(0, -S / 2 - 0.08, 0))
      const sw = p.colors[p.selected]
      const name = box.children[2]
      let at: [number, number] | null = null
      if (sw && name instanceof HTMLElement) { name.textContent = sw.name; at = put(name, toWorld(sw.lch)) }
      // The selected colour's name wins: an axis label it would cover steps aside (the name chip sits about 19 px
      // above its point, the axis chips about 13 px above theirs).
      const clear = (node: Element | undefined, q: [number, number]) => {
        if (node instanceof HTMLElement) node.style.opacity = at && Math.abs(at[0] - q[0]) < 110 && Math.abs(at[1] - 19 - (q[1] - 13)) < 26 ? '0' : '1'
      }
      clear(box.children[0], white)
      clear(box.children[1], black)
    }
    controls.addEventListener('change', render)

    // Bead dragging, before the orbit controls see the press.
    const ray = new Raycaster()
    const plane = new Plane()
    const ndc = new Vector2()
    let dragging = -1
    let pid = -1
    // Where each finger is, so a pinch that starts on a bead can hand the first finger to the camera controls.
    const touches = new Map<number, { x: number; y: number }>()
    let replaying = false
    const pick = (e: PointerEvent): number => {
      const r = renderer.domElement.getBoundingClientRect()
      const p = latest.current
      let best = -1, d = e.pointerType === 'touch' ? 28 : 18
      p.colors.forEach((sw, i) => {
        tmp.copy(toWorld(sw.lch)).project(camera)
        const x = ((tmp.x + 1) / 2) * r.width, y = ((1 - tmp.y) / 2) * r.height
        const e2 = Math.hypot(x - (e.clientX - r.left), y - (e.clientY - r.top))
        if (e2 < d) { d = e2; best = i }
      })
      return best
    }
    const down = (e: PointerEvent) => {
      if (replaying) return
      if (e.pointerType === 'touch') touches.set(e.pointerId, { x: e.clientX, y: e.clientY })
      if (dragging >= 0 && e.pointerType === 'touch' && e.pointerId !== pid) {
        // Second finger: undo the bead drag and give both fingers to OrbitControls, which zooms on a pinch. The first
        // finger's press was kept from the controls, so it is replayed to them before this one reaches them.
        const first = touches.get(pid)
        dragging = -1
        if (renderer.domElement.hasPointerCapture(pid)) renderer.domElement.releasePointerCapture(pid)
        latest.current.onCancel()
        if (first) {
          replaying = true
          renderer.domElement.dispatchEvent(new PointerEvent('pointerdown', { pointerId: pid, pointerType: 'touch', isPrimary: true, clientX: first.x, clientY: first.y, button: 0, buttons: 1, bubbles: true }))
          replaying = false
        }
        pid = -1
        return
      }
      const i = pick(e)
      if (i < 0) return
      e.stopImmediatePropagation()
      e.preventDefault()
      dragging = i
      pid = e.pointerId
      renderer.domElement.setPointerCapture(e.pointerId)
      const sw = latest.current.colors[i]
      if (sw) plane.setFromNormalAndCoplanarPoint(camera.getWorldDirection(new Vector3()).negate(), toWorld(sw.lch))
      latest.current.onSelect(i)
      latest.current.onBegin(i)
    }
    const move = (e: PointerEvent) => {
      if (e.pointerType === 'touch' && touches.has(e.pointerId)) touches.set(e.pointerId, { x: e.clientX, y: e.clientY })
      if (dragging < 0) { renderer.domElement.style.cursor = pick(e) >= 0 ? 'grab' : ''; return }
      if (e.pointerId !== pid) return
      e.stopImmediatePropagation()
      const r = renderer.domElement.getBoundingClientRect()
      ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1)
      ray.setFromCamera(ndc, camera)
      const hitPoint = ray.ray.intersectPlane(plane, new Vector3())
      if (!hitPoint) return
      const c = clampToWall(fromWorld(hitPoint), latest.current.wall)
      latest.current.onMove(dragging, c.lch, c.atWall)
    }
    const up = (e: PointerEvent) => {
      touches.delete(e.pointerId)
      if (dragging < 0 || e.pointerId !== pid) return
      e.stopImmediatePropagation()
      const i = dragging
      dragging = -1
      latest.current.onEnd(i)
    }
    renderer.domElement.addEventListener('pointerdown', down, { capture: true })
    renderer.domElement.addEventListener('pointermove', move, { capture: true })
    renderer.domElement.addEventListener('pointerup', up, { capture: true })
    renderer.domElement.addEventListener('pointercancel', up, { capture: true })

    const ro = new ResizeObserver(size)
    ro.observe(el)
    api.current = { update, recolor, rebuild, reset, refit }
    rebuild()
    reset()
    return () => {
      ro.disconnect()
      controls.dispose()
      renderer.dispose()
      beadGeo.dispose()
      el.removeChild(renderer.domElement)
      api.current = null
    }
  }, [])

  useEffect(() => { api.current?.rebuild() }, [props.wall.id])
  useEffect(() => { api.current?.recolor() }, [props.look])
  useEffect(() => { api.current?.update() }, [props.colors, props.selected])
  useEffect(() => { api.current?.reset() }, [props.resetKey])
  useEffect(() => { api.current?.refit() }, [props.area])

  return (
    <div className="space3d" ref={host}>
      <div className="labels3d" ref={labels} aria-hidden="true">
        <span className="chip">White</span>
        <span className="chip">Black</span>
        <span className="chip name3d" />
      </div>
    </div>
  )
}
