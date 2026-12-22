// Color Studio 0.3: one frame, many sources, one palette, many uses (brief: research note 25). A source is a law of
// nature with one knob (the sun's height, the season, the temperature) drawn full screen; whatever it makes lands in the
// palette strip at the bottom, each colour as wide as its share. Variations, checks, the colour card, Look inside (0.2's
// solid, Garden, Room, Grow, previews and bench) and Make (every export) all work on that one palette, from any source.
// One reducer holds the palette and its undo history, as in 0.2; the sources only ever hand it new palettes.
import { useCallback, useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState } from 'react'
import {
  cMax, CVD_MATRICES, docShares, docSwatches, lightnessFor, makeSwatch, nameOf, parseHex, parsePalette, parseShare, renamed, rgbToOklch, scorePalette, shareHash, toDoc, toHex, valueOf,
  type CmykOf, type HarmonyModel, type Oklch, type PaletteDoc, type PrintModel, type Reason, type Station, type Swatch, type Vision,
} from './engine'
import { ExportDialog } from './components/ExportDialog'
import { HelpDialog } from './components/Help'
import { TooltipLayer } from './components/Overlay'
import { undoTarget } from './lib/undo-name'
import { Dock, type Check, type Offer } from './components/Dock'
import { ColourCard } from './components/ColourCard'
import { INSIDE_IDS, InsideBar, type InsideId } from './components/InsideBar'
import { MoodPad } from './components/MoodPad'
import { Previews } from './views/Previews'
import { Bench } from './views/Bench'
import { screenP3, type Look } from './views/raster'
import { cutNote, fitDoc } from './lib/open-doc'
import { describeColor, initialState, keepLocked, MAX_COLORS, reducer, sharesOf, titleOf, UNTITLED, type Fit, type Palette, type SceneRef, type StudioState } from './state'
import { ModeStage } from './modes/ModeStage'
import type { Insets, ModeHost, ModeState, ModeView as MountedMode } from './modes/types'
import { printWall, rgbWall } from './lib/wall'
import { loadProfile, PROFILES, type PrintProfile } from './lib/print-profiles'
import { printColor, type PrintCheck } from './lib/print'
import { download, fileStem } from './lib/download'
import { DEFAULT_GRADIENT, type GradientSettings } from './lib/gradient-settings'
import { SourceStage } from './frame/stage'
import { arrowTo } from './lib/keys'
import type { Frame, Pal, Source, Why } from './frame/types'
import { offer, VAR, vary, type VarId } from './frame/variations'
import { makeByRule, RULES, type RuleId } from './frame/rules'
import { SkySource } from './sources/sky'
import { LeafSource } from './sources/leaf'
import { GlowSource } from './sources/glow'
import { PictureSource } from './sources/picture'

const SAVE_KEY = 'color-studio/state/v1'
const VISION_CYCLE: Vision[] = ['normal', 'deutan', 'protan', 'tritan']
const SOURCE_IDS = ['sky', 'leaf', 'glow', 'picture'] as const
const PICTURE = SOURCE_IDS.indexOf('picture')
const makeSources = (): Source[] => [new SkySource(), new LeafSource(), new GlowSource(), new PictureSource()]
const newSeed = () => (crypto.getRandomValues(new Uint32Array(1))[0] ?? 1) % 1_000_000
const now = () => Date.now()

const GRADIENT_NOTE: Record<string, string> = {
  sky: 'The sky’s own gradient, from the top of the view (about 47° up) down to just above the hills, below the sun.',
  leaf: 'One leaf of this tree through the seasons, summer to late autumn.',
  glow: 'The colour of a glowing body from 1,000 to 10,000 K: the black-body line.',
}
/** Everyday words for the variations: what a designer types first. */
const SYNONYMS: readonly (readonly [RegExp, VarId])[] = [
  [/^warm(th)?$|^cosy$|^cozy$/, 'warmer'], [/^cool$|^cold$|^icy$/, 'cooler'],
  [/^(muted|soft|dusty|vintage|faded|pastel|quiet|calm)$/, 'calmer'], [/^(vivid|bright|neon|bold|saturated|punchy)$/, 'bolder'],
  [/^(light|airy|high key)$/, 'lighter'], [/^(dark|moody|low key)$/, 'deeper'], [/^(simple|simpler|minimal)$/, 'fewer'],
  [/^(harmonious|unified|mother colou?r)$/, 'tint'], [/^(accent|pop)$/, 'accent'],
]

/** What New (and Space) makes on each source. */
const NEW_TIP: Record<string, string> = {
  sky: 'A new sky: another sun, haze and moment',
  leaf: 'Another tree, with its own pigments',
  glow: 'Another glow from nature: an ember, a candle, a lamp, a star',
  picture: 'A new palette from the rule',
}
const SOURCE_TIP: Record<string, string> = {
  sky: 'Sky: sunlight through the air. Drag the sun.',
  leaf: 'Leaf: three pigments through the seasons. Drag across the branch.',
  glow: 'Glow: the colour of heat. Drag up or down.',
  picture: 'Picture: your palette painted at its shares.',
}
/** Which action an undo or redo takes back, replayed from the log (the log also holds the Undo and Redo lines). */
/** Each check's tip in plain words: what it measures, what it found, and what tapping it shows. */
function checkTip(id: Reason['id'], r: Reason, colors: readonly Swatch[]): string {
  const nm = (i: number | undefined) => (i === undefined ? '' : colors[i]?.name ?? `colour ${i + 1}`)
  const [a, b] = r.pair ?? []
  if (id === 'red-green') {
    const who = /protanope/.test(r.sentence) ? 'red-weak (protan)' : 'green-weak (deutan)'
    const near = r.verdict === 'weak'
    return `About 1 in 12 men and 1 in 250 women see some reds and greens alike: one of their three cone types is missing or shifted. To a ${who} eye, the closest two of your colours are ${nm(a)} and ${nm(b)}${near ? ', and they may look the same. Make one lighter or darker, not only a different hue' : ', and they still look different'}. Tap to see your palette that way.`
  }
  if (id === 'value-steps') return `${r.sentence} Value is how light a colour is (0 black to 100 white): a picture reads in grey when its values differ. Tap to see everything in grey.`
  return `${r.label}: ${r.text}. ${r.sentence}`
}

/** Whole-screen seeing: grey at the same luminance (so the same value) and the engine's colour-blind matrices, applied
 *  in linear light like the engine (feColorMatrix in linearRGB). */
function SeeingFilters() {
  const row = (m: readonly (readonly number[])[]) => m.map((r) => `${r[0]} ${r[1]} ${r[2]} 0 0`).join(' ') + ' 0 0 0 1 0'
  return (
    <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden="true" focusable="false">
      <filter id="see-grey" colorInterpolationFilters="linearRGB"><feColorMatrix type="matrix" values="0.2126 0.7152 0.0722 0 0 0.2126 0.7152 0.0722 0 0 0.2126 0.7152 0.0722 0 0 0 0 0 1 0" /></filter>
      <filter id="see-protan" colorInterpolationFilters="linearRGB"><feColorMatrix type="matrix" values={row(CVD_MATRICES.VIENOT_PROTAN)} /></filter>
      <filter id="see-deutan" colorInterpolationFilters="linearRGB"><feColorMatrix type="matrix" values={row(CVD_MATRICES.VIENOT_DEUTAN)} /></filter>
    </svg>
  )
}


function paletteFromDoc(doc: PaletteDoc, opened = true): Palette {
  const colors = docSwatches(doc)
  return { colors, locked: doc.colors.map((c) => !!c.locked), recipe: doc.recipe ?? { rule: 'value-plan', seed: newSeed(), n: colors.length }, name: doc.name === UNTITLED ? '' : doc.name, shares: docShares(doc), ratio: null, ...(opened ? { opened: true } : {}) }
}

interface Saved { state: StudioState; source: number; rule: RuleId; path: Station[] | null; seen: boolean; older?: boolean }
const isScene = (x: unknown): x is SceneRef => {
  if (!x || typeof x !== 'object') return false
  const o = x as { source?: unknown; knobs?: unknown }
  return typeof o.source === 'string' && !!o.knobs && typeof o.knobs === 'object' && Object.values(o.knobs as object).every((v) => typeof v === 'number' && Number.isFinite(v))
}
/** The autosaved palette, its scene, the source on screen and the Picture rule, if there is a good save. */
function saved(): Saved | null {
  try {
    const raw = localStorage.getItem(SAVE_KEY)
    if (!raw) return null
    const j = JSON.parse(raw) as { doc: unknown; mode?: unknown; scene?: unknown; source?: unknown; rule?: unknown; path?: unknown; seen?: unknown }
    const p = parsePalette(JSON.stringify(j.doc))
    if (!p.ok) return null
    const pal = paletteFromDoc(p.doc, false)
    // A save from before 0.3 has no source: open it on the Picture, so the sky does not replace the palette.
    const older = j.source === undefined
    const source = older ? PICTURE : Math.max(0, SOURCE_IDS.indexOf(j.source as (typeof SOURCE_IDS)[number]))
    const rule = RULES.find((r) => r.id === j.rule)?.id ?? 'natural'
    const path = Array.isArray(j.path) && j.path.length > 0 && j.path.length <= 4 && j.path.every((s) => Array.isArray(s) && s.length === 3 && s.every((v) => typeof v === 'number' && Number.isFinite(v))) ? (j.path as Station[]) : null
    const state = { ...initialState({ ...pal, scene: isScene(j.scene) ? j.scene : null }, p.doc.gamut), mode: j.mode === 'cmyk' ? 'cmyk' as const : 'rgb' as const }
    return { state, source, rule, path, seen: j.seen === true, older }
  } catch { return null /* a broken save starts fresh */ }
}

interface Boot extends Saved { opened: string | null }
// Pure, so React may call it twice: the link is taken off the address bar in an effect after the first paint.
function boot(): Boot {
  const before = saved()
  try {
    const link = typeof location !== 'undefined' ? parseShare(location.hash) : null
    const f = link ? fitDoc(link, 'This link') : null
    if (f && !f.ok) return before ? { ...before, opened: f.error } : { state: initialState(), source: 0, rule: 'natural', path: null, seen: false, opened: f.error }
    if (f?.ok) {
      const shared = f.doc
      const s = initialState(paletteFromDoc(shared), shared.gamut)
      const past = before ? [{ palette: before.state.palette, gamut: before.state.gamut }] : []
      // A shared palette opens on the Picture, so the scene on screen does not replace it.
      return { state: { ...s, mode: before?.state.mode ?? s.mode, past }, source: PICTURE, rule: before?.rule ?? 'natural', path: before?.path ?? null, seen: true, opened: `Opened a shared palette: ${titleOf(shared.name)}${cutNote(f.cut)}${before ? '. ⌘Z brings back yours.' : ''}` }
    }
  } catch { /* a broken link opens what was saved */ }
  return before ? { ...before, opened: before.older ? 'Your palette from before, painted. Choose Sky, Leaf or Glow at the top for the scenes.' : null } : { state: initialState(), source: 0, rule: 'natural', path: null, seen: false, opened: null }
}

const watch = (q: string) => (typeof matchMedia === 'undefined' ? null : matchMedia(q))
/** A media query as state (dark mode, reduced motion), following the system setting live. */
function useMedia(q: string): boolean {
  const [on, setOn] = useState(() => watch(q)?.matches ?? false)
  useEffect(() => {
    const m = watch(q)
    if (!m) return
    const f = () => setOn(m.matches)
    m.addEventListener('change', f)
    return () => m.removeEventListener('change', f)
  }, [q])
  return on
}

const sameKnobs = (a: Readonly<Record<string, number>>, b: Readonly<Record<string, number>>) => {
  const ka = Object.keys(a)
  return ka.length === Object.keys(b).length && ka.every((k) => Math.abs((a[k] ?? NaN) - (b[k] ?? NaN)) < 1e-9)
}
const toPal = (colors: readonly Swatch[], shares: readonly number[]): Pal => ({ colors: colors.map((c) => c.lch), shares })
/** A short fingerprint of a palette (colours and shares, rounded), to tell a scene's own colours from an edited set. */
const palSig = (p: Pal): string => p.colors.map((c, i) => `${c.l.toFixed(3)},${c.c.toFixed(3)},${Math.round(c.h)},${(p.shares[i] ?? 0).toFixed(3)}`).join('|')

/** Which variation fixes a weak check, in the order most likely to help without breaking another check. */
const FIXES: Partial<Record<Reason['id'], readonly VarId[]>> = {
  'value-steps': ['contrast', 'fewer', 'deeper', 'lighter'],
  'red-green': ['contrast', 'fewer', 'calmer'],
  contrast: ['contrast', 'deeper', 'lighter'],
}
/** A check passes unless weak; value steps pass only when good, since a middling step's sentence says the two colours merge in grey. */
const passes = (id: Reason['id'], verdict: Reason['verdict'] | undefined) => !verdict || (id === 'value-steps' ? verdict === 'good' || verdict === 'info' : verdict !== 'weak')
const CHECKS: readonly { id: Reason['id']; label: string; short?: string }[] = [
  { id: 'value-steps', label: 'Reads in grey', short: 'In grey' },
  { id: 'red-green', label: 'Red–green safe', short: 'Red–green' },
  { id: 'contrast', label: 'Text contrast' },
]

export function App() {
  const [start] = useState(boot)
  // The sources exist from the first render (their pictures mount in an effect), so render can read their names.
  const [sources] = useState(makeSources)
  const [s, dispatch] = useReducer(reducer, start.state)
  const { palette, gamut, mode, selected } = s
  const colors = palette.colors
  const shares = useMemo(() => sharesOf(palette), [palette])
  const look: Look = useMemo(() => ({ vision: s.vision, squint: s.squint }), [s.vision, s.squint])
  const dark = useMedia('(prefers-color-scheme: dark)')
  const reducedMotion = useMedia('(prefers-reduced-motion: reduce)')
  const [p3Screen] = useState(screenP3)

  const [sourceIndex, setSourceIndex] = useState(start.source)
  const [previewOffer, setPreview] = useState<Offer | null>(null)
  const preview = previewOffer?.pal ?? null
  const [whisper, setWhisper] = useState<{ text: string; at: number } | null>(start.opened ? { text: start.opened, at: now() } : null)
  const [hold, setHold] = useState<{ why: Why; x: number; y: number } | null>(null)
  const [card, setCard] = useState<{ i: number; left: number } | null>(null)
  const [inside, setInside] = useState<InsideId | null>(null)
  const [exporting, setExporting] = useState(false)
  const [help, setHelp] = useState(false)
  // Phones: the search, Look inside and Help live in a ⋯ menu; the search opens as a full-width field.
  const [more, setMore] = useState(false)
  const [askOpen, setAskOpen] = useState(false)
  const askPhone = useRef<HTMLInputElement>(null)
  const [toast, setToast] = useState<{ text: string; at: number } | null>(null)
  const [rule, setRule] = useState<RuleId>(start.rule)
  const [moodPath, setMoodPath] = useState<Station[] | null>(start.path)
  const [seen, setSeen] = useState(start.seen)
  const [modeInfo, setModeInfo] = useState<{ label: string; keys: readonly (readonly [string, string])[] } | null>(null)
  const [harmony, setHarmony] = useState<HarmonyModel>('ou2018')
  const [grad, setGrad] = useState<GradientSettings>(DEFAULT_GRADIENT)
  const mounted = useRef<MountedMode | null>(null)

  const say = useCallback((text: string) => setWhisper({ text, at: now() }), [])
  useEffect(() => { if (!whisper) return; const t = setTimeout(() => setWhisper(null), 5200); return () => clearTimeout(t) }, [whisper])
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(null), 3500); return () => clearTimeout(t) }, [toast])
  // One voice: messages use the whisper; only while a dialog covers it do they show as a toast above the dialog.
  const covered = useRef(false)
  useEffect(() => { covered.current = exporting || help })
  const status = useCallback((text: string) => { if (covered.current) setToast({ text, at: now() }); else setWhisper({ text, at: now() }) }, [])
  const coarse = useMedia('(pointer: coarse)')

  // ---- Print: the press model is built from Fogra's data the first time "For print" needs it (as in 0.2).
  const [profile, setProfile] = useState<PrintProfile>(PROFILES[0]!)
  const [printData, setPrintData] = useState<{ id: string; model: PrintModel | null; error: string }>({ id: '', model: null, error: '' })
  useEffect(() => {
    if (mode !== 'cmyk' || printData.id === profile.id) return
    let live = true
    loadProfile(profile).then((m) => { if (live) setPrintData({ id: profile.id, model: m, error: '' }) }).catch((e: unknown) => {
      if (live) setPrintData({ id: profile.id, model: null, error: `${e instanceof Error ? e.message : 'The print data did not load.'} For print needs it; For screen still works.` })
    })
    return () => { live = false }
  }, [mode, profile, printData.id])
  const printState = mode !== 'cmyk' ? 'idle' : printData.id !== profile.id ? 'loading' : printData.model ? 'ready' : 'error'
  const printModelNow = printState === 'ready' ? printData.model : null
  const wall = useMemo(() => (printModelNow ? printWall(printModelNow, gamut, profile.name) : rgbWall(gamut)), [printModelNow, gamut, profile.name])
  const fitPrint: Fit | undefined = useMemo(() => (printModelNow ? (lch: Oklch) => printModelNow.fit(lch) : undefined), [printModelNow])
  const print: PrintCheck | null = useMemo(() => (printModelNow ? { profile: profile.name, colors: colors.map((c) => printColor(printModelNow, c)) } : null), [printModelNow, colors, profile.name])
  const cmykOf: CmykOf | undefined = useMemo(() => (print ? (sw: Swatch) => { const i = colors.indexOf(sw); return i >= 0 ? print.colors[i]?.cmyk ?? null : null } : undefined), [print, colors])

  // ---- The frame the sources talk to. It is made once; what it calls is kept current in `live`.
  const stageEl = useRef<HTMLDivElement>(null)
  const stage = useRef<SourceStage | null>(null)
  const listeners = useRef(new Set<(p: Pal, preview: boolean) => void>())
  const emitted = useRef<SceneRef | null>(null)
  const mute = useRef(false)
  /** The fingerprint of the last colours a scene handed over (null until one has, this visit). */
  const sceneMade = useRef<string | null>(null)
  const dragNo = useRef(0)
  const [, setKnobTick] = useState(0)
  const live = useRef({ pal: toPal(colors, shares), reduced: reducedMotion, fit: fitPrint, say, seen: () => setSeen(true) })
  useLayoutEffect(() => { live.current = { pal: toPal(colors, shares), reduced: reducedMotion, fit: fitPrint, say, seen: () => setSeen(true) } })
  const frame = useMemo<Frame>(() => ({
    setPalette: (p, quiet) => {
      if (mute.current) return
      const src = stage.current?.source
      const scene: SceneRef | null = src?.scene ? { source: src.id, knobs: src.scene() } : null
      emitted.current = scene
      const fit = live.current.fit
      dispatch({ type: 'set-palette', colors: p.colors, shares: p.shares, at: now(), text: src?.knob?.().text ?? src?.name ?? 'Scene', group: `scene-${src?.id ?? ''}-${dragNo.current}`, close: !quiet, keepLocked: true, scene, ...(fit ? { fit } : {}) })
      sceneMade.current = palSig(p)
      if (!quiet) { setPreview(null); dragNo.current++ }
      // A drag is the first thing the quick start teaches; once done, it is not needed.
      else live.current.seen()
    },
    whisper: (t) => live.current.say(t),
    get palette() { return live.current.pal },
    listen: (fn) => { listeners.current.add(fn); return () => { listeners.current.delete(fn) } },
    get reduced() { return live.current.reduced },
    get holding() { return stage.current?.holding ?? false },
  }), [])

  // Mount the sources once. The saved scene is put back first, and the first arrival is muted, so a reload keeps the
  // palette exactly as it was (a variation of a sunset stays that variation).
  const startRef = useRef(start)
  useEffect(() => {
    const el = stageEl.current
    if (!el) return
    const st = new SourceStage(el, sources, frame, {
      onGo: (i, quiet) => { setSourceIndex(i); setCard(null); setHold(null); if (!quiet) { const src = st.sources[i]; if (src) live.current.say(src.hint) } },
      onHold: (why, x, y) => setHold(why ? { why, x, y } : null),
      onDown: () => { dragNo.current++ },
    })
    stage.current = st
    const b = startRef.current
    const sc = b.state.palette.scene ?? null
    const target = st.sources[b.source]
    const mine = !!sc && !!target && sc.source === target.id
    if (mine) target.restore?.(sc.knobs)
    mute.current = true
    st.go(b.source, true)
    mute.current = false
    if (mine) target.restore?.(sc.knobs)
    emitted.current = sc
    // A first visit opens on a computed sky, so the strip starts with its colours.
    if (!b.seen && !b.opened && b.source === 0 && !sc) { st.source?.show(false); st.source?.show(true); dispatch({ type: 'clear-history' }) }
    return () => { st.destroy(); stage.current = null }
  }, [frame, sources])

  // The palette on screen goes to every source that listens (the Picture paints it; a hovered variation too).
  const pal = useMemo(() => toPal(colors, shares), [colors, shares])
  const shown = preview ?? pal
  useEffect(() => { for (const f of listeners.current) f(shown, !!preview) }, [shown, preview])

  // Undo, redo or a reload brought back a palette from another moment of this scene: put the scene's knobs back.
  useEffect(() => {
    const sc = palette.scene
    if (!sc || sc === emitted.current) return
    const st = stage.current
    emitted.current = sc
    if (!st) return
    const at = st.sources.findIndex((x) => x.id === sc.source)
    const src = st.sources[at]
    if (!src?.scene || !src.restore) return
    // Undo back across a source switch: that source comes back on screen, quietly, with its knobs as they were.
    if (at !== st.index) { src.restore(sc.knobs); mute.current = true; st.go(at, true); mute.current = false }
    if (!sameKnobs(src.scene(), sc.knobs)) src.restore(sc.knobs)
    // The knob was read while rendering, before this put it back: render once more so the slider value (keyboard,
    // screen readers) and the hold bubble follow the restored scene.
    const raf = requestAnimationFrame(() => setKnobTick((t) => t + 1))
    return () => cancelAnimationFrame(raf)
  }, [palette.scene])

  const source = sources[sourceIndex] ?? null
  const onPicture = sourceIndex === PICTURE
  // Looking at another scene never costs your work: when the strip holds colours you changed (a kept variation, an
  // edited colour or share), the next scene arrives without replacing them; touching it hands its colours over.
  const go = useCallback((i: number, quiet = false) => {
    const st = stage.current
    if (!st) return
    if (quiet || palSig(live.current.pal) === sceneMade.current) { st.go(i, quiet); return }
    mute.current = true
    st.go(i, true)
    mute.current = false
    const src = st.source
    if (src && st.index !== PICTURE) live.current.say(`${src.name}: your palette stays. Drag or tap the scene to take its colours.`)
  }, [])

  // ---- Variations and checks, from the palette (not a preview).
  // A variation's preview is exactly what Keep gives: locked colours stay where they are.
  const withLocks = useCallback((p: Pal): Pal => {
    if (!palette.locked.some(Boolean)) return p
    const k = keepLocked(p.colors, p.shares, palette)
    return { colors: k.list, shares: k.shares ?? p.shares }
  }, [palette])
  const offers: Offer[] = useMemo(() => offer(pal).map((id) => ({ id, name: VAR[id].name, lesson: VAR[id].lesson, pal: withLocks(vary(pal, id, gamut)) })), [pal, gamut, withLocks])
  const reasons = useMemo(() => scorePalette(colors, 'any', { harmony }), [colors, harmony])
  const checks: Check[] = useMemo(() => CHECKS.map(({ id, label, short }) => {
    const r = reasons.find((x) => x.id === id)
    const ok = passes(id, r?.verdict)
    let fixOffer: Offer | undefined
    if (!ok) {
      for (const v of FIXES[id] ?? []) {
        const p = withLocks(vary(pal, v, gamut))
        const sw = p.colors.map((c) => makeSwatch(c, gamut))
        if (passes(id, scorePalette(sw, 'any', { harmony }).find((x) => x.id === id)?.verdict)) { fixOffer = { id: v, name: VAR[v].name, lesson: VAR[v].lesson, pal: p }; break }
      }
    }
    return { id, label: id === 'contrast' && r ? `Text ${r.text}` : label, ...(short ? { short } : {}), ok, tip: r ? checkTip(id, r, colors) : label, ...(fixOffer ? { fix: fixOffer } : {}) }
  }), [reasons, pal, gamut, harmony, withLocks, colors])

  // A check is something to see, not only read: tapping "Reads in grey" shows everything in grey, "Red–green safe" shows
  // it as a red–green colour-blind eye may see it. Tapping again goes back to normal vision.
  const explain = useCallback((c: Check) => {
    const why = c.ok ? c.tip : c.fix ? `${c.tip} Fix tries ${c.fix.name}.` : `${c.tip} No one-step fix here: open a colour's card to move it, or Look inside → Values.`
    if (c.id === 'value-steps') {
      const on = !s.squint
      dispatch({ type: 'squint', on })
      say(on ? `Showing everything in grey, at the same values. ${why} Tap again for colour.` : 'Back to colour.')
      return
    }
    if (c.id === 'red-green') {
      const r = reasons.find((x) => x.id === 'red-green')
      const who: Vision = /protanope/.test(r?.sentence ?? '') ? 'protan' : 'deutan'
      const on = s.vision === 'normal'
      dispatch({ type: 'vision', vision: on ? who : 'normal' })
      say(on ? `Showing everything as a ${who === 'protan' ? 'protanope (red-blind eye)' : 'deuteranope (green-blind eye)'} may see it. ${why} Tap again for normal vision.` : 'Back to normal vision.')
      return
    }
    say(why)
  }, [say, s.squint, s.vision, reasons])
  const keep = useCallback((o: Offer) => {
    dispatch({ type: 'set-palette', colors: o.pal.colors, shares: o.pal.shares, at: now(), text: o.name, keepLocked: true, close: true, ...(fitPrint ? { fit: fitPrint } : {}) })
    setPreview(null)
    say(o.lesson)
  }, [say, fitPrint])

  // ---- Space: a new scene from the source, or (on the Picture and inside) a new palette from the rule.
  const generate = useCallback((r: RuleId = rule, path: Station[] | null = moodPath) => {
    const made = makeByRule(r, newSeed(), gamut, Math.max(3, Math.min(8, colors.length)), path ?? undefined)
    dispatch({ type: 'set-palette', colors: made.colors, shares: made.shares, at: now(), text: RULES.find((x) => x.id === r)?.name ?? 'New palette', keepLocked: true, close: true, scene: null, ...(fitPrint ? { fit: fitPrint } : {}) })
    setPreview(null)
    say(made.text)
  }, [rule, moodPath, gamut, colors.length, say, fitPrint])
  const renew = useCallback(() => {
    const src = stage.current?.source
    if (src?.renew && !inside) src.renew()
    else generate()
  }, [generate, inside])

  // ---- Your colour: a typed hex becomes a locked colour that Space, the scenes and the variations keep.
  const yourColour = useCallback((rgb: readonly [number, number, number]) => {
    const lch = rgbToOklch([rgb[0], rgb[1], rgb[2]])
    const made = makeByRule(rule === 'mood' ? 'natural' : rule, newSeed(), gamut)
    const v = valueOf(lch)
    let at = 0
    made.colors.forEach((c, i) => { if (Math.abs(valueOf(c) - v) < Math.abs(valueOf(made.colors[at]!) - v)) at = i })
    const mine = makeSwatch(lch, gamut)
    const sw = renamed(made.colors.map((c, i) => (i === at ? mine : makeSwatch(fitPrint ? fitPrint(c) : c, gamut))), made.colors.map((_, i) => (i === at ? mine : null)))
    const next: Palette = { colors: sw, locked: sw.map((_, i) => i === at), recipe: palette.recipe, name: palette.name, shares: made.shares, ratio: null, scene: null }
    const hex = toHex([rgb[0], rgb[1], rgb[2]]).toUpperCase()
    dispatch({ type: 'load', palette: next, at: now(), text: `Your colour ${hex}` })
    go(PICTURE, true)
    say(`Your colour ${hex} is locked. Space builds new palettes around it, and the scenes keep it too.`)
  }, [rule, gamut, fitPrint, palette.recipe, palette.name, go, say])

  // ---- "Say what you want": a colour code, a scene word, a rule or a variation.
  const ask = useRef<HTMLInputElement>(null)
  const onAsk = useCallback((raw: string): boolean => {
    const w = raw.trim().toLowerCase()
    if (!w) return false
    const rgb = parseHex(w.startsWith('#') ? w : /^[0-9a-f]{3}([0-9a-f]{3})?$/.test(w) ? `#${w}` : '')
    if (rgb) { yourColour(rgb); return true }
    const st = stage.current
    if (st) for (let i = 0; i < st.sources.length; i++) {
      const line = st.sources[i]!.tune?.(w)
      if (line) { st.go(i, true); say(line); return true }
    }
    const r = RULES.find((x) => w === x.name.toLowerCase() || w === x.id || (x.id === 'mood' && /\bmood\b/.test(w)))
    if (r) { setRule(r.id); go(PICTURE, true); generate(r.id); return true }
    const v = (Object.keys(VAR) as VarId[]).find((k) => w === VAR[k].name.toLowerCase() || w === k || (k === 'contrast' && /contrast/.test(w))) ?? SYNONYMS.find(([re]) => re.test(w))?.[1]
    if (v) { keep({ id: v, name: VAR[v].name, lesson: VAR[v].lesson, pal: withLocks(vary(pal, v, gamut)) }); return true }
    say('Not yet. Try a time of day (dawn, sunset, dusk), a season or a tree (autumn, ginkgo), a light (candle, daylight), a rule (chord, sunflower), a feeling (warm, muted, vivid, moody), or a hex code like #E4572E.')
    return false
  }, [yourColour, say, go, generate, keep, pal, gamut, withLocks])

  // ---- Files: open, paste, drop, save, share (as in 0.2). Opened colours show on the Picture.
  const fileInput = useRef<HTMLInputElement>(null)
  const loadText = useCallback((text: string, from: string) => {
    const t = text.trim()
    if ((t.startsWith('{') || t.startsWith('[')) && /color-studio\/palette/.test(t)) {
      try { JSON.parse(t) } catch { status('This palette file is damaged (it may have been cut short). Nothing was changed.'); return }
    }
    const p = parsePalette(text)
    if (!p.ok) { status(p.error); return }
    const f = fitDoc(p.doc, from)
    if (!f.ok) { status(f.error); return }
    const n = f.doc.colors.length
    dispatch({ type: 'load', palette: paletteFromDoc(f.doc), gamut: f.doc.gamut, at: now(), text: `Opened ${from}: ${n} colours` })
    go(PICTURE, true)
    say(`Opened ${from}: ${n} colours${cutNote(f.cut)}. Undo brings back the last palette.${p.note ? ` ${p.note}` : ''}`)
  }, [status, go, say])
  const openFile = useCallback((f: File) => {
    if (f.size > 2_000_000) { status('That file is too large for a palette (over 2 MB).'); return }
    if (f.type.startsWith('image/')) { status('This is an image. Color Studio opens palette files, CSS, GIMP palettes and text with hex codes.'); return }
    f.text().then((t) => loadText(t, f.name)).catch(() => status('The file could not be read.'))
  }, [loadText, status])
  const docNow = useCallback(() => toDoc(colors, { name: titleOf(palette.name), gamut, recipe: palette.recipe, locked: palette.locked, shares }), [colors, palette, gamut, shares])
  const saveFile = useCallback(() => {
    const name = `${fileStem(palette.name)}.json`
    download(new Blob([`${JSON.stringify(docNow(), null, 2)}\n`], { type: 'application/json' }), name)
    status(`Saved ${name}`)
  }, [docNow, palette.name, status])
  const share = useCallback(() => {
    const url = `${location.origin}${location.pathname}#${shareHash(docNow())}`
    navigator.clipboard.writeText(url).then(() => status('Link copied: it opens this palette with its shares.'), () => status('The browser did not allow copying the link.'))
  }, [docNow, status])
  const savePicture = useCallback(async () => {
    const src = stage.current?.source
    const name = `${fileStem(palette.name)}-${src?.id ?? 'picture'}.png`
    try {
      const blob = await snapshot(stageEl.current, src)
      if (!blob) { status('This picture could not be saved in this browser.'); return }
      download(blob, name)
      status(`Saved ${name}`)
    } catch { status('This picture could not be saved in this browser.') }
  }, [palette.name, status])

  useEffect(() => {
    const open = (first: boolean) => {
      const shared = parseShare(location.hash)
      if (!location.hash) return
      history.replaceState(null, '', location.pathname + location.search)
      if (first) return
      if (!shared) { status('This link holds no palette Color Studio can read. Nothing was changed.'); return }
      const f = fitDoc(shared, 'This link')
      if (!f.ok) { status(f.error); return }
      dispatch({ type: 'load', palette: paletteFromDoc(f.doc), gamut: f.doc.gamut, at: now(), text: `Opened a shared palette: ${titleOf(f.doc.name)}` })
      go(PICTURE, true)
      say(`Opened a shared palette: ${titleOf(f.doc.name)}${cutNote(f.cut)}. ⌘Z brings back yours.`)
    }
    open(true)
    const onHash = () => open(false)
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [go, status, say])
  useEffect(() => {
    const paste = (e: ClipboardEvent) => {
      const t = e.target instanceof Element ? e.target : null
      if (t && (t.closest('input, textarea, select, [contenteditable]'))) return
      const text = e.clipboardData?.getData('text') ?? ''
      if (text.trim()) { e.preventDefault(); loadText(text, 'pasted text') }
    }
    const over = (e: DragEvent) => { if (e.dataTransfer?.types.includes('Files')) e.preventDefault() }
    const drop = (e: DragEvent) => { const f = e.dataTransfer?.files[0]; if (f) { e.preventDefault(); openFile(f) } }
    document.addEventListener('paste', paste)
    window.addEventListener('dragover', over)
    window.addEventListener('drop', drop)
    return () => { document.removeEventListener('paste', paste); window.removeEventListener('dragover', over); window.removeEventListener('drop', drop) }
  }, [loadText, openFile])

  // Autosave, so a reload keeps the palette, its scene, the source and the rule.
  useEffect(() => {
    const t = setTimeout(() => {
      try {
        localStorage.setItem(SAVE_KEY, JSON.stringify({
          doc: toDoc(colors, { name: titleOf(palette.name), gamut, recipe: palette.recipe, locked: palette.locked, ...(palette.shares ? { shares: palette.shares } : {}) }),
          mode, scene: palette.scene ?? null, source: SOURCE_IDS[sourceIndex], rule, path: moodPath, seen, version: 3,
        }))
      } catch { /* storage full or blocked */ }
    }, 300)
    return () => clearTimeout(t)
  }, [colors, palette, gamut, mode, sourceIndex, rule, moodPath, seen])

  // ---- Look inside: 0.2's views over the scene. The scene sleeps meanwhile and wakes without replacing the palette.
  const openInside = useCallback((v: InsideId) => {
    setCard(null)
    setWhisper(null)
    setInside(v)
    stage.current?.sleep(true)
  }, [])
  const closeInside = useCallback(() => {
    setInside(null)
    setModeInfo(null)
    mounted.current = null
    mute.current = true
    stage.current?.sleep(false)
    mute.current = false
    // Back on the scene: focus returns to the colour that was selected.
    requestAnimationFrame(() => document.querySelector<HTMLElement>('.f-seg[aria-current="true"], .f-seg')?.focus({ preventScroll: true }))
  }, [])

  // Layout: the dock's top edge, so views inside keep their controls clear of it.
  const dockRef = useRef<HTMLDivElement>(null)
  const [insets, setInsets] = useState<Insets>({ top: 76, right: 12, bottom: 160, left: 12 })
  const [win, setWin] = useState({ w: window.innerWidth, h: window.innerHeight })
  useLayoutEffect(() => {
    const measure = () => {
      setWin((o) => (o.w === window.innerWidth && o.h === window.innerHeight ? o : { w: window.innerWidth, h: window.innerHeight }))
      const d = dockRef.current?.querySelector('.f-dock')?.getBoundingClientRect()
      const bottom = d ? Math.round(window.innerHeight - d.top + 10) : 160
      setInsets((o) => (o.bottom === bottom ? o : { top: 76, right: 12, bottom, left: 12 }))
    }
    measure()
    const ro = new ResizeObserver(measure)
    const d = dockRef.current?.querySelector('.f-dock')
    if (d) ro.observe(d)
    window.addEventListener('resize', measure)
    return () => { ro.disconnect(); window.removeEventListener('resize', measure) }
  }, [])

  // The host 0.2's modes use: every call becomes the same undoable action the frame uses.
  const latestColors = useRef(colors)
  useEffect(() => { latestColors.current = colors })
  const whispered = useRef(false)
  const host: ModeHost = useMemo(() => ({
    select: (i) => dispatch({ type: 'select', index: i }),
    begin: () => { whispered.current = false; dispatch({ type: 'begin' }) },
    move: (i, lch) => {
      dispatch({ type: 'move', index: i, lch })
      const atWall = lch.c >= wall.cMax(lch.l, Number.isFinite(lch.h) ? lch.h : 0) - 1e-3
      if (atWall && !whispered.current) {
        whispered.current = true
        const pressStops = printModelNow !== null && printModelNow.cMax(lch.l, lch.h) <= cMax(lch.l, lch.h, gamut)
        const more = pressStops ? `${profile.short} cannot print` : `${printModelNow ? (gamut === 'p3' ? 'Display P3' : 'sRGB') : wall.label} cannot show`
        say(`${nameOf(lch)} is at the wall. ${more} more chroma at value ${Math.round(valueOf(lch))} and this hue, so it stops here.`)
      }
    },
    end: (_i, text) => dispatch({ type: 'end', at: now(), text }),
    setColor: (i, lch, text) => dispatch({ type: 'set-color', index: i, lch: fitPrint ? fitPrint(lch) : lch, at: now(), text }),
    setPalette: (c, sh, text, group) => dispatch({ type: 'set-palette', colors: c, shares: sh, at: now(), text, ...(group ? { group } : {}), ...(fitPrint ? { fit: fitPrint } : {}) }),
    setShares: (sh, text, group) => dispatch({ type: 'shares', shares: sh, ratio: null, at: now(), text, ...(group ? { group } : {}) }),
    keep: (lch, text) => { if (latestColors.current.length >= MAX_COLORS) status(`A palette holds ${MAX_COLORS} colours. Remove one first (open its card in the strip).`); else dispatch({ type: 'keep', lch, at: now(), text, ...(fitPrint ? { fit: fitPrint } : {}) }) },
    achieved: () => {},
    status,
  }), [wall, printModelNow, gamut, profile.short, fitPrint, say, status])
  const modeState: ModeState = useMemo(() => ({
    colors, shares, ratio: palette.ratio ?? null, selected, locked: palette.locked, gamut, wall, vision: s.vision, squint: s.squint, dark, reducedMotion, insets,
  }), [colors, shares, palette.ratio, palette.locked, selected, gamut, wall, s.vision, s.squint, dark, reducedMotion, insets])
  const area = { x: insets.left, y: insets.top, w: Math.max(40, win.w - insets.left - insets.right), h: Math.max(40, win.h - insets.top - insets.bottom) }
  const onMove = useCallback((i: number, lch: Oklch) => host.move(i, lch), [host])
  const onEnd = useCallback((i: number) => { const sw = latestColors.current[i]; dispatch({ type: 'end', at: now(), text: sw ? describeColor(sw) : 'Moved a colour' }) }, [])

  // ---- Undo names what it undid.
  const undo = useCallback((redo = false) => {
    if (redo ? !s.future.length : !s.past.length) { say(redo ? 'Nothing to redo.' : 'Nothing to undo yet.'); return }
    const what = undoTarget(s.log, redo)
    dispatch({ type: redo ? 'redo' : 'undo', at: now() })
    setPreview(null)
    say(what ? `${redo ? 'Redid' : 'Undid'}: ${what}.` : redo ? 'Redone.' : 'Back one step.')
  }, [s.log, s.past.length, s.future.length, say])

  // ---- The colour card's focus and removal (the keyboard uses them too).
  const focusSeg = useCallback((i: number) => { requestAnimationFrame(() => document.querySelector<HTMLElement>(`.f-seg[data-i="${i}"]`)?.focus({ preventScroll: true })) }, [])
  const closeCard = useCallback((restore: boolean) => { if (card && restore) focusSeg(card.i); setCard(null) }, [card, focusSeg])
  const removeColour = useCallback((i: number) => {
    const name = colors[i]?.name ?? 'The colour'
    dispatch({ type: 'remove', index: i, at: now() })
    setCard(null)
    say(`Removed ${name}. Undo brings it back.`)
    focusSeg(Math.max(0, Math.min(i, colors.length - 2)))
  }, [colors, say, focusSeg])
  // While a card is open, a tap on the scene only closes it: it must not move the sun and replace the palette. The
  // card closes itself on the same press (its own window listener), and React may commit that before the stage hears
  // the press, so whether a card was open is read first: this window listener is added at mount, before any card's.
  const cardOpen = useRef(false)
  useLayoutEffect(() => { cardOpen.current = card !== null })
  const eatTap = useRef(false)
  useEffect(() => {
    const el = stageEl.current
    if (!el) return
    const first = () => { eatTap.current = cardOpen.current }
    const eat = (e: PointerEvent) => { if (eatTap.current) e.stopPropagation() }
    window.addEventListener('pointerdown', first, true)
    el.addEventListener('pointerdown', eat, true)
    return () => { window.removeEventListener('pointerdown', first, true); el.removeEventListener('pointerdown', eat, true) }
  }, [])
  // Undo can take the open colour away: the card closes with it.
  if (card && card.i >= colors.length) setCard(null)
  // ---- Keyboard.
  const nudge = useRef<number | undefined>(undefined)
  // Space presses the focused button only when Tab put focus there; after a click or a closed dialog (which hands focus
  // back to Make), Space makes a new scene, as it promises.
  const tabbed = useRef(false)
  useEffect(() => {
    const down = () => { tabbed.current = false }
    window.addEventListener('pointerdown', down, true)
    return () => window.removeEventListener('pointerdown', down, true)
  }, [])
  useEffect(() => { if (!exporting && !help) tabbed.current = false }, [exporting, help])
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const t = e.target instanceof Element ? e.target : null
      if (e.key === 'Tab') tabbed.current = true
      if (help || exporting || (t && t.closest('input:not([type="range"]):not([type="checkbox"]):not([type="radio"]), textarea, select, [contenteditable], .dialog'))) return
      const mod = e.metaKey || e.ctrlKey
      if (mod) {
        const k = e.key.toLowerCase()
        if (k === 'z') { e.preventDefault(); undo(e.shiftKey) }
        else if (k === 'y') { e.preventDefault(); undo(true) }
        else if (k === 's') { e.preventDefault(); saveFile() }
        else if (k === 'o') { e.preventDefault(); fileInput.current?.click() }
        else if (k === 'e') { e.preventDefault(); setExporting(true) }
        return
      }
      if (e.altKey) return
      const onButton = !!t?.closest('button, [role="radio"], [role="tab"], [role="slider"]')
      if (e.key === 'Escape') {
        tabbed.current = false
        if (hold) { setHold(null); return }
        if (card) { closeCard(true); return }
        // Inside, a view's own Esc (leave an experiment, unpin a colour) comes first; then Esc closes Look inside.
        if (inside) { if (mounted.current?.key?.(e)) e.preventDefault(); else closeInside() }
        return
      }
      // Space on a button reached with Tab presses it; otherwise Space always makes a new one.
      if (e.key === ' ' && !(onButton && tabbed.current && t?.matches(':focus-visible'))) { e.preventDefault(); renew(); return }
      if (e.key === '?') { setHelp(true); return }
      if (!inside) {
        if (e.key === '/') { e.preventDefault(); ask.current?.focus(); return }
        if (onButton && t?.closest('[role="slider"], [role="tab"], [role="radio"]')) return
        const at = stage.current?.index ?? sourceIndex
        if (e.key === 'ArrowRight') { go(at + 1); return }
        if (e.key === 'ArrowLeft') { go(at - 1); return }
        if ((e.key === 'l' || e.key === 'L') && card) { dispatch({ type: 'lock', index: card.i, at: now() }); return }
        if ((e.key === 'Delete' || e.key === 'Backspace') && card && colors.length > 2) { removeColour(card.i); return }
        return
      }
      // Inside, 1 to 6 pick a view, in the order of the bar (also while the bar's own tab has focus, as it does when
      // Look inside opens).
      if (/^[1-6]$/.test(e.key) && (!onButton || t?.closest('.f-inside-bar'))) { const v = INSIDE_IDS[Number(e.key) - 1]; if (v) { setInside(v); return } }
      // Inside: 0.2's keys for the selected colour, then the view's own keys.
      const sel = colors[selected]
      const arrow = e.key === 'ArrowUp' || e.key === 'ArrowDown' || e.key === 'ArrowLeft' || e.key === 'ArrowRight'
      if (arrow && sel && !t?.closest('input[type="range"], [role="radiogroup"], [role="tablist"], [role="slider"]')) {
        e.preventDefault()
        if (nudge.current === undefined) dispatch({ type: 'begin' }); else clearTimeout(nudge.current)
        const p = sel.lch, h = Number.isFinite(p.h) ? p.h : 0
        let next: Oklch = p
        if (e.shiftKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) next = { ...p, h, c: Math.max(0, p.c + (e.key === 'ArrowUp' ? 0.01 : -0.01)) }
        else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') next = { ...p, l: Math.min(0.995, Math.max(0.01, lightnessFor(p, valueOf(p) + (e.key === 'ArrowUp' ? 2 : -2)))) }
        else next = { ...p, h: (h + (e.key === 'ArrowRight' ? 5 : -5) + 360) % 360 }
        const w = wall.cMax(next.l, Number.isFinite(next.h) ? next.h : 0)
        dispatch({ type: 'move', index: selected, lch: { ...next, c: Math.min(next.c, w) } })
        const i = selected
        nudge.current = window.setTimeout(() => { nudge.current = undefined; const sw = latestColors.current[i]; dispatch({ type: 'end', at: now(), text: sw ? describeColor(sw) : 'Nudged a colour' }) }, 700)
        return
      }
      switch (e.key) {
        case 'l': case 'L': dispatch({ type: 'lock', index: selected, at: now() }); break
        case 'Delete': if (colors.length > 2) { e.preventDefault(); removeColour(selected) } break
        case '[': dispatch({ type: 'select', index: (selected - 1 + colors.length) % colors.length }); break
        case ']': dispatch({ type: 'select', index: (selected + 1) % colors.length }); break
        case 's': case 'S': dispatch({ type: 'squint', on: !s.squint }); break
        case 'v': case 'V': dispatch({ type: 'vision', vision: VISION_CYCLE[(VISION_CYCLE.indexOf(s.vision) + 1) % VISION_CYCLE.length] ?? 'normal' }); break
        default: if (mounted.current?.key?.(e)) e.preventDefault()
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [help, exporting, card, hold, inside, colors, selected, s.squint, s.vision, sourceIndex, wall, undo, saveFile, renew, go, closeInside, closeCard, removeColour])

  // ---- The colour card, opened from the strip.
  const openCard = useCallback((i: number) => {
    if (i < 0) { setCard(null); return }
    const seg = document.querySelector<HTMLElement>(`.f-seg[data-i="${i}"]`)?.getBoundingClientRect()
    const w = Math.min(360, window.innerWidth - 24)
    const left = seg ? Math.min(window.innerWidth - w - 12, Math.max(12, seg.left + seg.width / 2 - w / 2)) : 12
    setCard({ i, left })
    dispatch({ type: 'select', index: i })
  }, [])
  const cardSwatch = card ? colors[card.i] : undefined

  // The natural gradient of the scene, or the palette blended light to dark.
  const natural = !inside && source ? source.gradient() : null
  const shownColors = useMemo(() => (preview ? preview.colors.map((c) => makeSwatch(c, gamut, nameOf(c))) : colors), [preview, colors, gamut])
  const shownShares = preview ? preview.shares : shares
  const gradLine = natural && natural.length > 1 ? natural : [...colors].sort((a, b) => valueOf(b.lch) - valueOf(a.lch)).map((c) => c.lch)
  const gradTip = natural && natural.length > 1 && source ? GRADIENT_NOTE[source.id] ?? '' : 'Your colours blended from light to dark in OKLab.'

  const fitAll = useCallback(() => {
    if (!printModelNow || !print) return
    const moved = colors.filter((_, i) => !print.colors[i]?.fits && !palette.locked[i]).length
    if (!moved) { status('The colours the press cannot print are locked. Unlock them to fit them.'); return }
    dispatch({ type: 'set-palette', colors: colors.map((c, i) => (print.colors[i]?.fits || palette.locked[i] ? c.lch : printModelNow.fit(c.lch))), shares, at: now(), text: `Fitted ${moved} colour${moved === 1 ? '' : 's'} to ${profile.short}`, keepLocked: true, close: true })
  }, [printModelNow, print, colors, palette.locked, shares, profile.short, status])
  const outOfPress = print ? print.colors.filter((c) => !c.fits).length : 0

  const sourceName = source?.name ?? ''
  const quickStart = !seen && !inside && sourceIndex === 0
  // The scene's knob for the keyboard and screen readers (the stage is a slider while a source has one).
  const knob = !inside && source?.knob ? source.knob() : null
  // A light scene in dark mode gets dense glass, so the text on it stays readable.
  const lightScene = !inside && !!source?.light?.(shown)
  const newTip = NEW_TIP[source?.id ?? ''] ?? 'New'
  const onStageKey = (e: React.KeyboardEvent<HTMLElement>) => {
    if (e.target !== e.currentTarget) return
    const src = stage.current?.source
    if (!src) return
    if (e.key === ' ') { e.preventDefault(); e.stopPropagation(); renew(); return }
    if (!src.step) return
    const up = e.key === 'ArrowUp' || e.key === 'ArrowRight' || e.key === 'PageUp'
    const down = e.key === 'ArrowDown' || e.key === 'ArrowLeft' || e.key === 'PageDown'
    if (up || down) { e.preventDefault(); e.stopPropagation(); setHold(null); src.step(up ? 1 : -1, e.shiftKey || e.key.startsWith('Page')); setSeen(true); return }
    if (e.key === 'Enter' || e.key === 'h' || e.key === 'H') {
      e.preventDefault(); e.stopPropagation()
      const k = src.knob?.()
      const w = k ? src.why(k.at[0], k.at[1]) : null
      setHold((h) => (h || !w || !k ? null : { why: w, x: k.at[0], y: k.at[1] }))
    }
  }

  return (
    <div className={`studio f-studio${s.squint ? ' squint' : ''}${s.vision !== 'normal' ? ` cvd-${s.vision}` : ''}${inside ? ' inside' : ''}${lightScene ? ' scene-light' : ''}`}>
      <SeeingFilters />
      {/* One element always: the sources live inside it. It is a slider while the source has a knob. */}
      <main className="f-stage" ref={stageEl} onKeyDown={onStageKey} onBlur={() => setHold(null)}
        {...(knob
          ? { role: 'slider', tabIndex: 0, 'aria-label': `${sourceName}: ${knob.label}. Arrow keys turn it; Enter shows why.`, 'aria-valuemin': knob.min, 'aria-valuemax': knob.max, 'aria-valuenow': knob.value, 'aria-valuetext': knob.text }
          : { 'aria-label': `Scene: ${sourceName}` })} />

      {!inside ? (
        <nav className="f-nav glass pill" aria-label="Sources">
          {/* Where the colours come from, by name: a segmented control, or the system picker on phones. */}
          <div className="f-sources" role="tablist" aria-label="Where the colours come from" onKeyDown={(e) => arrowTo(e, (i) => go(i))}>
            {SOURCE_IDS.map((id, i) => (
              <button key={id} type="button" role="tab" aria-selected={i === sourceIndex} tabIndex={i === sourceIndex ? 0 : -1} className={i === sourceIndex ? 'on' : ''}
                data-tip={`${SOURCE_TIP[id] ?? id}${coarse ? '' : ' (← →)'}`} onClick={() => go(i)}>{sources[i]?.name ?? id}</button>
            ))}
          </div>
          <label className="f-source-pick">
            <span className="visually-hidden">Where the colours come from</span>
            <select value={sourceIndex} onChange={(e) => go(Number(e.target.value))}>
              {SOURCE_IDS.map((id, i) => <option key={id} value={i}>{sources[i]?.name ?? id}</option>)}
            </select>
          </label>
          <button type="button" className="f-new" onClick={renew} aria-label={`New: ${newTip}`} data-tip={newTip} data-key={coarse ? undefined : 'Space'}>
            <svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true"><path d="M3 6h3.2c1.7 0 2.6.6 3.6 2l2.4 4c.9 1.4 1.9 2 3.6 2H17M3 14h3.2c1.4 0 2.3-.4 3.1-1.3M12.7 7.3c.8-.9 1.7-1.3 3.1-1.3H17M14.5 3.5 17 6l-2.5 2.5M14.5 11.5 17 14l-2.5 2.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg>
            <span className="f-new-label">New</span>
          </button>
          <input ref={ask} className="f-ask" type="search" placeholder="dusk, autumn, candle…" aria-label="Say what you want: a time of day, a season, a light, a rule or a colour code"
            data-tip={`Say what you want: dusk, autumn ginkgo, candle, chord, warmer, or a hex code.${coarse ? '' : ' Press / to type.'}`}
            onKeyDown={(e) => { if (e.key === 'Enter') { if (onAsk(e.currentTarget.value)) { e.currentTarget.value = ''; e.currentTarget.blur() } } else if (e.key === 'Escape') e.currentTarget.blur() }} />
          {s.past.length ? (
            <button type="button" className="icon f-undo" aria-label="Undo" data-tip="Undo" data-key={coarse ? undefined : '⌘Z'} onClick={() => undo()}>
              <svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true"><path d="M7.5 4.5 4 8l3.5 3.5M4.5 8h7a4.5 4.5 0 0 1 0 9H9" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" /></svg>
            </button>
          ) : null}
        </nav>
      ) : (
        <InsideBar view={inside} onView={(v) => setInside(v)} onDone={closeInside} />
      )}

      {quickStart ? (
        <div className="f-quick glass" role="note" aria-label="Quick start">
          <ol>
            <li><b>Drag the sun.</b> The palette below follows it.</li>
            <li><b>Hold anywhere</b> to see why the colours are what they are.</li>
            <li>{coarse ? <><b>Pick Leaf, Glow or Picture</b> at the top for other light.</> : <><b>Press ← →</b>, or pick Leaf, Glow or Picture at the top, for other light.</>}</li>
          </ol>
          <button type="button" onClick={() => setSeen(true)}>Got it</button>
        </div>
      ) : null}

      {askOpen ? (
        <input ref={askPhone} className="f-ask-phone glass" type="search" placeholder="dusk, autumn, candle, #E4572E…" aria-label="Say what you want: a time of day, a season, a light, a rule or a colour code" autoFocus
          onBlur={() => setAskOpen(false)}
          onKeyDown={(e) => { if (e.key === 'Enter') { if (onAsk(e.currentTarget.value)) setAskOpen(false) } else if (e.key === 'Escape') setAskOpen(false) }} />
      ) : null}

      <div className="f-top-right">
        {!inside ? (
          <button type="button" className="glass f-inside-btn" onClick={() => openInside('explore')} data-tip="Look inside: where your colours sit among all colours, and five more ways to see them" aria-label="Look inside">
            <svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true"><path d="M10 2.5 17 6.3v7.4L10 17.5 3 13.7V6.3L10 2.5Zm0 0v7.6m0 0 7-3.8M10 10.1 3 6.3m7 3.8v7.4" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" /></svg>
            <span className="f-inside-label">Look inside</span>
          </button>
        ) : null}
        <button type="button" className="icon glass f-help" aria-label="Help" data-tip="Help and shortcuts" data-key="?" onClick={() => setHelp(true)}>?</button>
        <button type="button" className="icon glass f-more" aria-label="More" aria-haspopup="menu" aria-expanded={more} onClick={() => setMore((m) => !m)}>
          <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true"><circle cx="4.5" cy="10" r="1.6" fill="currentColor" /><circle cx="10" cy="10" r="1.6" fill="currentColor" /><circle cx="15.5" cy="10" r="1.6" fill="currentColor" /></svg>
        </button>
        <button type="button" className="f-make" onClick={() => setExporting(true)} data-tip="Take your palette out: CSS and Tailwind, Figma tokens, Adobe and Procreate swatches, print inks, a picture, a link" data-key={coarse ? undefined : '⌘E'}>Make</button>
      </div>
      {more ? (
        <div className="f-more-menu glass" role="menu" aria-label="More" onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); setMore(false) } }}>
          {!inside ? <button type="button" role="menuitem" autoFocus onClick={() => { setMore(false); setAskOpen(true) }}>Say what you want…</button> : null}
          {!inside ? <button type="button" role="menuitem" onClick={() => { setMore(false); openInside('explore') }}>Look inside</button> : null}
          <button type="button" role="menuitem" onClick={() => { setMore(false); setHelp(true) }}>Help</button>
        </div>
      ) : null}

      {onPicture && !inside ? (
        <div className="f-rules glass pill">
          <label>
            <span className="visually-hidden">Rule for Space</span>
            <select value={rule} onChange={(e) => { const r = e.target.value as RuleId; setRule(r); generate(r) }} data-tip={`${RULES.find((x) => x.id === rule)?.tip ?? ''} Space makes another.`}>
              {RULES.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
            </select>
          </label>
        </div>
      ) : null}
      {onPicture && !inside && rule === 'mood' ? (
        <div className="f-mood glass">
          <MoodPad path={moodPath ?? []} colors={colors} gamut={gamut} onPath={(path, text) => { setMoodPath(path); generate('mood', path); say(text) }} />
        </div>
      ) : null}

      {inside ? (
        <div className="f-inside">
          {inside === 'previews' || inside === 'bench' ? (
            <div className="overlay-view" style={{ left: area.x, top: area.y, width: area.w, height: area.h }}>
              {inside === 'previews'
                ? <Previews colors={colors} look={look} gamut={gamut} print={print} onPick={(i) => dispatch({ type: 'select', index: i })} gradient={grad} onGradient={setGrad} harmony={harmony} onHarmony={setHarmony} wall={wall} onBegin={host.begin} onMove={onMove} onEnd={onEnd} />
                : <Bench colors={colors} selected={selected} locked={palette.locked} look={look} gamut={gamut} onSelect={(i) => dispatch({ type: 'select', index: i })} onSwap={(i, lch, text) => dispatch({ type: 'set-color', index: i, lch: fitPrint ? fitPrint(lch) : lch, at: now(), text })} />}
            </div>
          ) : (
            <ModeStage mode={inside} state={modeState} host={host} onView={(v, info) => { mounted.current = v; setModeInfo(info ? { label: info.label, keys: info.keys } : null) }} />
          )}
        </div>
      ) : null}

      <div ref={dockRef}>
        <Dock colors={shownColors} shares={shownShares} locked={preview ? [] : palette.locked} previewing={previewOffer?.id ?? null} open={card?.i ?? -1} selected={selected} look={look} gamut={gamut}
          gradient={gradLine} gradientTip={gradTip} offers={offers} showVariations={!inside} checks={checks} whisper={card === null ? whisper?.text ?? null : null}
          showing={{ 'value-steps': s.squint, 'red-green': s.vision !== 'normal' }}
          onPreview={setPreview} onKeep={keep} onOpen={openCard} onExplain={explain} onGradient={() => setExporting(true)}
          onShares={(sh, text, group) => dispatch({ type: 'shares', shares: sh, ratio: null, at: now(), text, group })} />
      </div>


      {hold ? <HoldBubble why={hold.why} x={hold.x} y={hold.y} /> : null}

      {card && cardSwatch ? (
        <ColourCard swatch={cardSwatch} index={card.i} shares={shares} locked={!!palette.locked[card.i]} canRemove={colors.length > 2} gamut={gamut} left={card.left} bottom={insets.bottom}
          onSet={(lch, text) => dispatch({ type: 'set-color', index: card.i, lch: fitPrint ? fitPrint(lch) : lch, at: now(), text })}
          onLock={() => dispatch({ type: 'lock', index: card.i, at: now() })}
          onRemove={() => removeColour(card.i)}
          onInside={() => { dispatch({ type: 'select', index: card.i }); openInside('explore') }}
          onCopy={(text, what) => { navigator.clipboard.writeText(text).then(() => status(`Copied the ${what} ${text}`), () => status('The browser did not allow copying.')) }}
          onClose={closeCard} />
      ) : null}

      {toast ? <div className="toast" role="status">{toast.text}</div> : null}
      <input ref={fileInput} type="file" accept=".json,.gpl,.txt,.css,.scss,.hex,text/plain,application/json" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) openFile(f); e.target.value = '' }} />

      {exporting ? (
        <ExportDialog title="Make" palette={{ name: palette.name, colors, gamut }} gradient={grad} recipe={palette.recipe} locked={palette.locked} shares={shares} {...(cmykOf ? { cmyk: cmykOf } : {})}
          natural={natural && natural.length > 1 && source ? { colors: natural, note: GRADIENT_NOTE[source.id] ?? '' } : null}
          onRename={(name) => dispatch({ type: 'rename', name, at: now() })} onClose={() => setExporting(false)} onStatus={status}
          top={
            <div className="f-make-top">
              <div className="seg" role="radiogroup" aria-label="For screen or for print">
                <button type="button" role="radio" aria-checked={mode === 'rgb'} onClick={() => dispatch({ type: 'mode', mode: 'rgb' })} data-tip="Colours for screens: sRGB or Display P3">For screen</button>
                <button type="button" role="radio" aria-checked={mode === 'cmyk'} onClick={() => dispatch({ type: 'mode', mode: 'cmyk' })} data-tip="Colours a press can print, with CMYK inks (approximate, from Fogra reference data)">For print</button>
              </div>
              {mode === 'rgb' ? (
                <div className="seg" role="radiogroup" aria-label="Screen gamut">
                  <button type="button" role="radio" aria-checked={gamut === 'srgb'} onClick={() => dispatch({ type: 'gamut', gamut: 'srgb', at: now() })} data-tip="Every screen shows these">sRGB</button>
                  <button type="button" role="radio" aria-checked={gamut === 'p3'} onClick={() => dispatch({ type: 'gamut', gamut: 'p3', at: now() })} data-tip={p3Screen ? 'Wider colours that recent Apple screens show' : 'Wider colours; this screen shows them clipped'}>Display P3</button>
                </div>
              ) : (
                <>
                  <select value={profile.id} onChange={(e) => { const p = PROFILES.find((x) => x.id === e.target.value); if (p) setProfile(p) }} aria-label="Press" data-tip="The press condition the inks are for">
                    {PROFILES.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </select>
                  {printState === 'loading' ? <span className="note">Loading the press data…</span> : null}
                  {printState === 'error' ? <span className="note warn">{printData.error} <button type="button" className="linkish" onClick={() => setPrintData({ id: '', model: null, error: '' })}>Try again</button></span> : null}
                  {printState === 'ready' && outOfPress ? <button type="button" onClick={fitAll} data-tip="Move the colours the press cannot print to the nearest colour it can">Fit {outOfPress} to the press</button> : null}
                  {printState === 'ready' && !outOfPress ? <span className="note">Every colour prints on {profile.short}.</span> : null}
                </>
              )}
              <span className="f-make-gap" />
              <button type="button" onClick={share} data-tip="Copy a link that opens this palette, with its shares">Copy link</button>
              <button type="button" onClick={() => void savePicture()} data-tip="Save the scene on screen as a PNG">Save picture</button>
              <button type="button" onClick={() => fileInput.current?.click()} data-tip="Open a palette file, CSS, a GIMP palette or hex codes (⌘O)">Open…</button>
            </div>
          } />
      ) : null}
      {help ? <HelpDialog version={__APP_VERSION__} mode={inside && inside !== 'previews' && inside !== 'bench' ? modeInfo : null} onClose={() => setHelp(false)} /> : null}
      <TooltipLayer />
    </div>
  )
}

/** The hold bubble: what is under the finger, as a small chart and a sentence. */
function HoldBubble(props: { why: Why; x: number; y: number }) {
  const ref = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const w = el.offsetWidth, h = el.offsetHeight
    const left = Math.min(window.innerWidth - w - 12, Math.max(12, props.x - w / 2))
    const top = props.y - h - 28 >= 12 ? props.y - h - 28 : Math.min(window.innerHeight - h - 12, props.y + 28)
    setPos({ left, top })
  }, [props.x, props.y, props.why])
  return (
    <div ref={ref} className="f-bubble glass" role="status" style={pos ? { left: pos.left, top: pos.top } : { visibility: 'hidden' }}>
      <b>{props.why.title}</b>
      <div dangerouslySetInnerHTML={{ __html: props.why.svg }} />
      <p>{props.why.text}</p>
    </div>
  )
}

/** The scene on screen as a PNG: a WebGL canvas is copied into a 2D canvas; an SVG scene is drawn at twice its size. */
async function snapshot(stageEl: HTMLElement | null, src: Source | undefined): Promise<Blob | null> {
  const host = stageEl?.querySelector<HTMLElement>(`.source[data-id="${src?.id ?? ''}"]`)
  if (!host) return null
  const toBlob = (c: HTMLCanvasElement) => new Promise<Blob | null>((res) => c.toBlob((b) => res(b), 'image/png'))
  // Every picture layer, bottom to top: WebGL or 2D canvases (the sky, its birds) and SVG scenes (leaf shadows, leaves, Picture).
  const layers = [...host.children].filter((e): e is HTMLCanvasElement | SVGSVGElement => e instanceof HTMLCanvasElement || (e instanceof SVGSVGElement && e.classList.contains('scene')))
  if (!layers.length) return null
  // A WebGL canvas is cleared once its frame is shown: draw it again now and copy it in this same task.
  src?.drawNow?.()
  const w = host.clientWidth, h = host.clientHeight
  const first = layers.find((e): e is HTMLCanvasElement => e instanceof HTMLCanvasElement)
  const out = document.createElement('canvas')
  out.width = first ? first.width : w * 2; out.height = first ? first.height : h * 2
  const g = out.getContext('2d')
  if (!g) return null
  // Canvases are copied first, in this task, before any await lets the browser clear them.
  const copies = new Map<Element, HTMLCanvasElement>()
  for (const e of layers) if (e instanceof HTMLCanvasElement && e.width && e.height) { const c = document.createElement('canvas'); c.width = out.width; c.height = out.height; c.getContext('2d')?.drawImage(e, 0, 0, out.width, out.height); copies.set(e, c) }
  const cs = getComputedStyle(host)
  if (!first) { g.fillStyle = cs.backgroundColor || '#fff'; g.fillRect(0, 0, out.width, out.height) }
  for (const e of layers) {
    if (e instanceof HTMLCanvasElement) { const c = copies.get(e); if (c) g.drawImage(c, 0, 0); continue }
    const img = await svgImage(e, w, h)
    if (img) g.drawImage(img, 0, 0, out.width, out.height)
  }
  return await toBlob(out)
}

/** An SVG scene as a standalone image: classes and palette variables written into each shape, so the file stands alone. */
async function svgImage(svg: SVGSVGElement, w: number, h: number): Promise<HTMLImageElement | null> {
  const clone = svg.cloneNode(true) as SVGSVGElement
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
  clone.setAttribute('width', String(w))
  clone.setAttribute('height', String(h))
  // The Picture paints through classes, palette variables and a stylesheet that live outside the SVG; write each
  // shape's real paint, line shape and visibility in, or the saved file loses round ends, widths and see-through
  // layers. Gradient stops and filters keep their own attributes.
  const from = svg.querySelectorAll<SVGElement>('*'), to = clone.querySelectorAll<SVGElement>('*')
  const num = (v: string) => v.replace(/px/g, '')
  from.forEach((e, i) => {
    const c = to[i]
    if (!c || e.closest('defs')) return
    const st = getComputedStyle(e)
    c.removeAttribute('class')
    c.setAttribute('fill', st.fill)
    c.setAttribute('stroke', st.stroke)
    if (st.stroke !== 'none') {
      c.setAttribute('stroke-width', num(st.strokeWidth))
      if (st.strokeLinecap !== 'butt') c.setAttribute('stroke-linecap', st.strokeLinecap)
      if (st.strokeLinejoin !== 'miter') c.setAttribute('stroke-linejoin', st.strokeLinejoin)
      if (st.strokeDasharray !== 'none') c.setAttribute('stroke-dasharray', num(st.strokeDasharray))
      if (st.strokeOpacity !== '1') c.setAttribute('stroke-opacity', st.strokeOpacity)
    }
    if (st.fillOpacity !== '1') c.setAttribute('fill-opacity', st.fillOpacity)
    if (st.opacity !== '1') c.setAttribute('opacity', st.opacity)
    if (st.mixBlendMode !== 'normal') c.setAttribute('style', `mix-blend-mode:${st.mixBlendMode}`)
    if (st.display === 'none') c.setAttribute('display', 'none')
  })
  const text = new XMLSerializer().serializeToString(clone)
  const img = new Image()
  const url = URL.createObjectURL(new Blob([text], { type: 'image/svg+xml' }))
  try {
    await new Promise<void>((ok, bad) => { img.onload = () => ok(); img.onerror = () => bad(new Error('draw')); img.src = url })
    return img
  } catch { return null } finally { URL.revokeObjectURL(url) }
}
