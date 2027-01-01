// Color Studio 0.3: one frame, many sources, one palette, many uses (brief: research note 25). A source is a law of
// nature with one knob (the sun's height, the season, the temperature) drawn full screen; whatever it makes lands in the
// palette strip at the bottom, each colour as wide as its share. Variations, checks, the colour card, Look inside (0.2's
// solid, Garden, Room, Grow, previews and bench) and Make (every export) all work on that one palette, from any source.
// One reducer holds the palette and its undo history, as in 0.2; the sources only ever hand it new palettes.
import { useCallback, useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState } from 'react'
import {
  cMax, CVD_MATRICES, DEFAULT_PATH, type CurveChannel, lightnessFor, makeSwatch, nameOf, parseHex, parsePalette, parseShare, renamed, rgbToOklch, scorePalette, shareHash, toDoc, toHex, valueOf,
  type CmykOf, type HarmonyModel, type Oklch, type PrintModel, type Reason, type Station, type Swatch, type Vision, fitted, oklabToOklch,
} from './engine'
import { ExportDialog, type Format } from './components/ExportDialog'
import { Tip, type TipSpec } from './components/Tip'
import { insetsFor, safeArea } from './lib/insets'
import { readSave, writeSave } from './lib/autosave'
import type { YourPicture } from './components/YourPicture'
import type { Apart } from './components/Apart'
import type { Hum } from './components/Hum'
import type { Recall } from './components/Recall'
import type { StepBack } from './components/StepBack'
import type { Thing } from './components/Thing'
import { freshMemory, markDone, nextTip, noteShown, readMemory, snoozes, SNOOZE_S, splitWhisper, TIPS_KEY, whisperMs, type TipId, type TipMemory } from './lib/tips'
import { HelpDialog } from './components/Help'
import { childWord, PICTURE_WORDS, type ChildWord } from './lib/child-words'
import { countIn, hueIn, ideaFor, plainWord } from './lib/idea-words'
import { READ_KEY, speak, stopSpeaking } from './lib/read-aloud'
import { TooltipLayer } from './components/Overlay'
import { undoTarget } from './lib/undo-name'
import { LOW_CONTROLS, restingBox, whisperLift } from './lib/whisper-lift'
import { docWithScene, linkHash, sceneFromHash, sceneFromText, withScene } from './lib/scene-link'
import { Dock, type Check, type Offer } from './components/Dock'
import { ColourCard } from './components/ColourCard'
import { InsideBar } from './components/InsideBar'
import { nextStep, PATH_STEPS, stepOf, type InsideId, type StepId } from './lib/path'
import { MoodPad } from './components/MoodPad'
import { Previews } from './views/Previews'
import { Bench } from './views/Bench'
import { CurvesView } from './views/Curves'
import { screenP3, type Look } from './views/raster'
import { cutNote, fitDoc } from './lib/open-doc'
import { BackSteps, type Layer } from './lib/back'
import { CHECKS, passes } from './lib/checks'
import { isScene, paletteFromDoc } from './lib/palette-doc'
import { curvesFromHash, curvesFromText, curvesOut, giveCurves, withCurves } from './lib/curves-doc'
import { addKept, colourLabel, dropKept, findKept, isShelf, mergeShelf, putBack, readShelf, renameKept, samePalette, SHELF_KEY, writeShelf, type Kept } from './lib/shelf'
import { Shelf, SHELF_VIEWS, type ShelfView } from './components/Shelf'
import { exactPlace, guessPlace, type Place } from './nature/place'
import { animalFor, PATH } from './nature/coat-path'
import { fetchWeather, weatherAir, weatherLine, type Weather } from './nature/weather'
import { describeColor, initialState, keepLocked, MAX_COLORS, reducer, sharesOf, titleOf, UNTITLED, type Fit, type Palette, type SceneRef, type StudioState } from './state'
import { ModeStage } from './modes/ModeStage'
import type { Insets, ModeHost, ModeState, ModeView as MountedMode } from './modes/types'
import { printWall, rgbWall } from './lib/wall'
import { loadProfile, PROFILES, type PrintProfile } from './lib/print-profiles'
import { printColor, type PrintCheck } from './lib/print'
import { download, fileStem, shortName } from './lib/download'
import { DEFAULT_GRADIENT, type GradientSettings } from './lib/gradient-settings'
import { SourceStage } from './frame/stage'
import { arrowTo } from './lib/keys'
import type { Frame, Pal, Source, Why } from './frame/types'
import { didNothing, nothingLeft, offer, VAR, vary, type VarId } from './frame/variations'
import { MAX_COUNT, MIN_COUNT, toCount } from './frame/count'
import { keepsApart, leadColour, makeByRule, RULE_GROUPS, RULES, type RuleId } from './frame/rules'
import { SkySource } from './sources/sky'
import { LeafSource } from './sources/leaf'
import { GlowSource } from './sources/glow'
import { PictureSource } from './sources/picture'

const SHELF_VIEW_KEY = 'color-studio/shelf-view/v1'
const VISION_CYCLE: Vision[] = ['normal', 'deutan', 'protan', 'tritan']
const SOURCE_IDS = ['sky', 'leaf', 'glow', 'picture'] as const
const PICTURE = SOURCE_IDS.indexOf('picture')
const makeSources = (): Source[] => [new SkySource(), new LeafSource(), new GlowSource(), new PictureSource()]
const newSeed = () => (crypto.getRandomValues(new Uint32Array(1))[0] ?? 1) % 1_000_000
const now = () => Date.now()

const GRADIENT_NOTE: Record<string, string> = {
  sky: 'The sky’s own gradient, from the top of the view (about 39° up) down to just above the hills, beside the sun.',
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

/** Words under the search box, after the pictures: a job or a colour idea to start from. */
const QUICK_WORDS = ['Festival', 'Poster', 'App', 'Diagram', 'Triad', 'Hue'] as const

/** What New (and Space) makes on each source. */
const NEW_TIP: Record<string, string> = {
  sky: 'A new sky: another sun, haze and moment',
  leaf: 'Another tree, with its own pigments',
  glow: 'Another glow: an ember, a candle, a lamp, the Sun, a star',
  picture: 'A new palette from the rule',
}
const SOURCE_TIP: Record<string, string> = {
  sky: 'Sky: sunlight through the air. Drag the sun.',
  leaf: 'Leaf: three pigments through the seasons. Drag across the branch.',
  glow: 'Glow: the colour of heat. Drag up or down.',
  picture: 'Skin: your colours grown into animal patterns.',
}
/** The first tips, by scene: what to drag, and what to hold to see why. */
const DRAG_TIP: Record<string, string> = { sky: 'Drag the sun', leaf: 'Drag across the branch', glow: 'Drag up or down to heat it' }
/** The gesture the ghost fingertip shows first, before any words: pull the sun down, sweep across the branch, push the heat up. */
const GHOST: Record<string, readonly [number, number]> = { sky: [0, 64], leaf: [110, 0], glow: [0, -64] }
const HOLD_WHAT: Record<string, string> = { sky: 'the sun to see why', leaf: 'a leaf to see why', glow: 'the light to see why', picture: 'the pattern to see why' }
/** The gradient bar's name, by scene (a palette without a scene is blended light to dark). */
const GRAD_LABEL: Record<string, string> = { sky: 'The sky’s gradient', leaf: 'One leaf through the year', glow: 'The heat line' }
/** Which action an undo or redo takes back, replayed from the log (the log also holds the Undo and Redo lines). */
/** Each check's tip in plain words: what it measures, what it found, and what tapping it shows. */
function checkTip(id: Reason['id'], r: Reason, colors: readonly Swatch[]): string {
  const nm = (i: number | undefined) => (i === undefined ? '' : colors[i]?.name ?? `colour ${i + 1}`)
  const [a, b] = r.pair ?? []
  if (id === 'red-green') {
    const who = /protanope/.test(r.sentence) ? 'protan (red-sensitive cones missing, the strongest form)' : 'deutan (green-sensitive cones missing, the strongest form)'
    const near = r.verdict === 'weak'
    return `About 1 in 12 men of European ancestry (fewer elsewhere) and about 1 in 250 women see some reds and greens alike: one of their three cone types is missing or shifted. To a ${who} eye, the closest two of your colours are ${nm(a)} and ${nm(b)}${near ? ', and they may look the same. Make one lighter or darker, not only a different hue' : ', and they still look different'}. Tap to see your palette that way.`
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


/** A shared link that cannot be read. */
const NO_PALETTE = 'This link holds no palette Color Studio can read. Nothing was changed.'
/** A part of the app that did not arrive: no connection, or a new version went live while this tab was open. Only a reload helps then. */
const NOT_LOADED = 'could not load. Check the connection, then reload the page.'

interface Saved { state: StudioState; source: number; rule: RuleId; path: Station[] | null; seen: boolean; older?: boolean }
/** The autosaved palette, its scene, the source on screen and the Picture rule, if there is a good save. */
const saved = (): Saved | null => readSave(fromSave)
function fromSave(raw: string): Saved | null {
  try {
    const j = JSON.parse(raw) as { doc: unknown; curves?: unknown; mode?: unknown; scene?: unknown; fromScene?: unknown; counted?: unknown; source?: unknown; rule?: unknown; path?: unknown; seen?: unknown }
    const p = parsePalette(JSON.stringify(j.doc))
    if (!p.ok) return null
    const pal = giveCurves(paletteFromDoc(p.doc, newSeed(), false), j.curves, p.doc.gamut)
    // A save from before 0.3 has no source: open it on the Picture, so the sky does not replace the palette.
    const older = j.source === undefined
    const source = older ? PICTURE : Math.max(0, SOURCE_IDS.indexOf(j.source as (typeof SOURCE_IDS)[number]))
    const rule = RULES.find((r) => r.id === j.rule)?.id ?? 'natural'
    const path = Array.isArray(j.path) && j.path.length > 0 && j.path.length <= 4 && j.path.every((s) => Array.isArray(s) && s.length === 3 && s.every((v) => typeof v === 'number' && Number.isFinite(v))) ? (j.path as Station[]) : null
    // Saves from 0.4 and before have no fromScene: a palette saved with its scene is taken as that scene's own.
    const scene = isScene(j.scene) ? j.scene : null
    const fromScene = typeof j.fromScene === 'boolean' ? j.fromScene : !!scene
    const state = { ...initialState({ ...pal, scene, fromScene, counted: j.counted === true, ...(path ? { mood: path } : {}) }, p.doc.gamut), mode: j.mode === 'cmyk' ? 'cmyk' as const : 'rgb' as const }
    return { state, source, rule, path, seen: j.seen === true, older }
  } catch { return null /* a broken save starts fresh */ }
}

/** `fresh`: nothing was saved and nothing was opened, so the first scene may set the palette. */
interface Boot extends Saved { opened: string | null; fresh?: boolean }
// Pure, so React may call it twice: the link is taken off the address bar in an effect after the first paint.
function boot(): Boot {
  const before = saved()
  try {
    const link = typeof location !== 'undefined' ? parseShare(location.hash) : null
    const f = link ? fitDoc(link, 'This link') : null
    // A link cut short on its way here: say so, and open as usual.
    if (!link && /[#&]p=/.test(location.hash)) return before ? { ...before, opened: NO_PALETTE } : { state: initialState(), source: 0, rule: 'natural', path: null, seen: false, opened: NO_PALETTE, fresh: true }
    if (f && !f.ok) return before ? { ...before, opened: f.error } : { state: initialState(), source: 0, rule: 'natural', path: null, seen: false, opened: f.error }
    if (f?.ok) {
      const shared = f.doc
      const s = initialState({ ...giveCurves(paletteFromDoc(shared, newSeed()), curvesFromHash(location.hash), shared.gamut), scene: sceneFromHash(location.hash), ...(before?.path ? { mood: before.path } : {}) }, shared.gamut)
      const past = before ? [{ palette: before.state.palette, gamut: before.state.gamut }] : []
      // A shared palette opens on the Picture, so the scene on screen does not replace it.
      return { state: { ...s, mode: before?.state.mode ?? s.mode, past }, source: PICTURE, rule: before?.rule ?? 'natural', path: before?.path ?? null, seen: true, opened: `Opened a shared palette: ${titleOf(shared.name)}${cutNote(f.cut)}${before ? '. ⌘Z brings back yours.' : ''}` }
    }
  } catch { /* a broken link opens what was saved */ }
  return before ? { ...before, opened: before.older ? 'Your palette from before, painted. Choose Sky, Leaf or Glow at the top for the scenes.' : null } : { state: initialState(), source: 0, rule: 'natural', path: null, seen: false, opened: null, fresh: true }
}

/** Focus a control on the next frame, once it is drawn. Not while a dialog is open: focus would land behind it. */
const focusSoon = (selector: string) => {
  requestAnimationFrame(() => { if (!document.querySelector('.dialog')) document.querySelector<HTMLElement>(selector)?.focus({ preventScroll: true }) })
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

/** `f`, worked out once for each key. */
function once<K, V>(f: (k: K) => V): (k: K) => V {
  const had = new Map<K, V>()
  return (k) => { const v = had.get(k) ?? f(k); had.set(k, v); return v }
}
/** No kept variations: one list, so nothing that depends on it runs again. */
const NO_CHIPS: readonly VarId[] = []
/** Which variation fixes a weak check, in the order most likely to help without breaking another check. */
const FIXES: Partial<Record<Reason['id'], readonly VarId[]>> = {
  'value-steps': ['contrast', 'fewer', 'deeper', 'lighter'],
  'red-green': ['contrast', 'fewer', 'calmer'],
  contrast: ['contrast', 'deeper', 'lighter'],
}
/** The shelf stored in this browser. If part of it is damaged, the text is set aside before anything is written over it. */
function readShelfHere(): readonly Kept[] {
  try {
    const raw = localStorage.getItem(SHELF_KEY), { list, bad } = readShelf(raw)
    if (raw && (bad || (!list.length && !isShelf(raw)))) localStorage.setItem(`${SHELF_KEY}/damaged`, raw)
    return list
  } catch { return [] }
}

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

  // ---- The first-use sequence (Gil's pick A): one tip at a time beside what it names, gone when it is done. A short
  // list in storage remembers what each person has done, so a tip shows once.
  const [tipMem, setTipMem] = useState<TipMemory>(() => { let raw: string | null = null; try { raw = localStorage.getItem(TIPS_KEY) } catch { /* storage blocked */ } return readMemory(raw, start.seen) })
  const [returning, setReturning] = useState(() => tipMem.done.length > 0)
  const [today] = useState(() => new Date().toLocaleDateString('en-CA'))
  const tipDone = useCallback((id: TipId) => setTipMem((m) => markDone(m, id)), [])
  useEffect(() => { try { localStorage.setItem(TIPS_KEY, JSON.stringify(tipMem)) } catch { /* storage full or blocked */ } }, [tipMem])

  const [sourceIndex, setSourceIndex] = useState(start.source)
  const [previewOffer, setPreview] = useState<Offer | null>(null)
  const preview = previewOffer?.pal ?? null
  const [whisper, setWhisper] = useState<{ text: string; at: number; why?: boolean } | null>(() => {
    if (start.opened) return { text: start.opened, at: now() }
    if (!returning) return null
    const left = !tipMem.done.includes('sources') ? ' Not tried yet: Leaf and Glow.' : !tipMem.done.includes('picture') ? ' Not tried yet: Skin.' : ''
    return { text: `Welcome back. Your palette is here.${left}`, at: now() }
  })
  const [hold, setHold] = useState<{ why: Why; x: number; y: number } | null>(null)
  const holdOff = useRef(0)
  const [card, setCard] = useState<{ i: number; left: number } | null>(null)
  /** Now: where the time and place came from, and whether a place or the weather is loading. */
  const [nowCard, setNowCard] = useState<{ place: Place; weather: Weather | null; busy: '' | 'place' | 'weather' } | null>(null)
  const nowPlace = useRef<Place | null>(null)
  const nowWeather = useRef<Weather | null>(null)
  const [inside, setInside] = useState<InsideId | null>(null)
  const insideRef = useRef(inside)
  useLayoutEffect(() => { insideRef.current = inside })
  const [exporting, setExporting] = useState(false)
  const [help, setHelp] = useState(false)
  const [shelfOpen, setShelfOpen] = useState(false)
  // Phones: the search, Look inside and Help live in a ⋯ menu; the search opens as a full-width field.
  const [more, setMore] = useState(false)
  // Your picture: open, and the file dropped, pasted or picked (null: the sample print).
  const [yours, setYours] = useState<{ file: File | null } | null>(null)
  /** Its code comes with the first opening; the first screen doesn't need it. */
  const [yoursKeep, setYoursKeep] = useState(false)
  const [YoursCard, setYoursCard] = useState<typeof YourPicture | null>(null)
  /** Take it apart is open, over the card its picture comes from. */
  const [apart, setApart] = useState(false)
  const [ApartView, setApartView] = useState<typeof Apart | null>(null)
  /** Hum a palette is open, over the scene. */
  const [humming, setHumming] = useState(false)
  const [HumView, setHumView] = useState<typeof Hum | null>(null)
  /** What stays is open: the palette is being put back from memory. */
  const [recalling, setRecalling] = useState(false)
  const [RecallView, setRecallView] = useState<typeof Recall | null>(null)
  /** Step back is open: the colours as stripes, to be looked at from across the room. */
  const [stepping, setStepping] = useState(false)
  const [bringing, setBringing] = useState(false)
  const [StepBackView, setStepBackView] = useState<typeof StepBack | null>(null)
  const [ThingView, setThingView] = useState<typeof Thing | null>(null)
  const [askOpen, setAskOpen] = useState(false)
  const [askFocus, setAskFocus] = useState(false)
  // Read to me: whispers and tips spoken by the browser's own voice (kept on this device).
  const [readAloud, setReadAloud] = useState(() => { try { return localStorage.getItem(READ_KEY) === '1' } catch { return false } })
  useEffect(() => { try { localStorage.setItem(READ_KEY, readAloud ? '1' : '0') } catch { /* storage blocked */ } if (!readAloud) stopSpeaking() }, [readAloud])
  const askPhone = useRef<HTMLInputElement>(null)
  const [toast, setToast] = useState<{ text: string; at: number } | null>(null)
  const [rule, setRule] = useState<RuleId>(start.rule)
  const [seen, setSeen] = useState(start.seen)
  const [modeInfo, setModeInfo] = useState<{ label: string; keys: readonly (readonly [string, string])[] } | null>(null)
  const [harmony, setHarmony] = useState<HarmonyModel>('ou2018')
  const [grad, setGrad] = useState<GradientSettings>(DEFAULT_GRADIENT)
  const mounted = useRef<MountedMode | null>(null)

  const say = useCallback((text: string) => setWhisper({ text, at: now() }), [])
  // A whisper stays long enough to read (about 2 s plus 0.35 s a word), and while the pointer rests on it. Only its first
  // sentence shows until "Why?" opens the rest.
  const [whisperHeld, setWhisperHeld] = useState<string | null>(null)
  // Read to me: say the whisper's first sentence (all of it once Why? opens it).
  useEffect(() => {
    if (!readAloud || !whisper) return
    const [first, rest] = splitWhisper(whisper.text)
    speak(whisper.why || !rest ? whisper.text : first)
  }, [readAloud, whisper])
  useEffect(() => {
    if (!whisper || whisperHeld === whisper.text) return
    const [first, rest] = splitWhisper(whisper.text)
    const t = setTimeout(() => setWhisper(null), whisperMs(whisper.why || !rest ? whisper.text : first))
    return () => clearTimeout(t)
  }, [whisper, whisperHeld])
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(null), 3500); return () => clearTimeout(t) }, [toast])
  // One voice: messages use the whisper; only while a dialog covers it do they show as a toast above the dialog.
  const covered = useRef(false)
  useEffect(() => { covered.current = exporting || help || shelfOpen })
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
  const cmykOf: CmykOf | undefined = useMemo(() => (print ? (sw: Swatch) => { const i = colors.indexOf(sw); return i >= 0 ? print.colors[i]?.cmyk ?? null : printModelNow ? printColor(printModelNow, sw).cmyk : null } : undefined), [print, colors, printModelNow])

  // ---- The frame the sources talk to. It is made once; what it calls is kept current in `live`.
  const stageEl = useRef<HTMLDivElement>(null)
  const uiEl = useRef<HTMLDivElement>(null)
  const stage = useRef<SourceStage | null>(null)
  const listeners = useRef(new Set<(p: Pal, preview: boolean) => void>())
  const emitted = useRef<SceneRef | null>(null)
  const mute = useRef(false)
  const dragNo = useRef(0)
  const [, setKnobTick] = useState(0)
  // The tips' clock: when the first drag of this visit came, whether a finger is down on the scene, how many drags.
  const firstDrag = useRef<number | null>(null)
  const pressed = useRef(false)
  const pressedAt = useRef(0)
  const [drags, setDrags] = useState(0)
  // Kept variations stay on as chips ("Warmer ×"): the next scene palette gets them too, until they are turned off.
  const chips = palette.chips ?? NO_CHIPS
  const sawDrag = useCallback(() => { setSeen(true); if (firstDrag.current === null) firstDrag.current = now(); tipDone('drag') }, [tipDone])
  const dragged = useCallback(() => setDrags((d) => d + 1), [])
  // Only the moments the tips wait for are kept: 20 s after the first drag, and 8 s without doing anything.
  const [clock, setClock] = useState<{ sinceDrag: number | null; idle: number }>({ sinceDrag: null, idle: 0 })
  const lastAct = useRef(now())
  useEffect(() => {
    const act = () => { lastAct.current = now() }
    window.addEventListener('pointerdown', act, true)
    window.addEventListener('keydown', act, true)
    const t = window.setInterval(() => {
      const n = now()
      const sinceDrag = firstDrag.current === null ? null : n - firstDrag.current >= 20000 ? 20 : 0
      const idle = n - lastAct.current >= 8000 ? 8 : 0
      setClock((c) => (c.sinceDrag === sinceDrag && c.idle === idle ? c : { sinceDrag, idle }))
    }, 1000)
    return () => { clearInterval(t); window.removeEventListener('pointerdown', act, true); window.removeEventListener('keydown', act, true) }
  }, [])
  const [snoozed, setSnoozed] = useState<ReadonlySet<TipId>>(() => new Set())
  const [shownTip, setShownTip] = useState<TipId | null>(null)
  // The number of colours, when the person chose it: every scene and rule after that gives as many.
  const count = palette.counted ? colors.length : null
  const liveNow = { pal: toPal(colors, shares), fromScene: !!palette.fromScene, reduced: reducedMotion, fit: fitPrint, say, seen: sawDrag, dragged, gamut, chips, count, tip: tipDone }
  const live = useRef(liveNow)
  useLayoutEffect(() => { live.current = liveNow })
  /** What the next scene palette is called in the undo list, when a − or + asked for it and not the scene. */
  const stepName = useRef('')
  const frame = useMemo<Frame>(() => ({
    setPalette: (raw, quiet, step) => {
      if (mute.current) return
      const L = live.current
      const src = stage.current?.source
      const scene: SceneRef | null = src?.scene ? { source: src.id, knobs: src.scene() } : null
      emitted.current = scene
      const fit = L.fit
      const varied = L.chips.reduce((acc, id) => vary(acc, id, L.gamut), raw)
      // The scene gave as many colours as it could find; steps between them make up the number asked for.
      const p = L.count ? toCount(varied, L.count, L.gamut) : varied
      const names = L.chips.map((id) => VAR[id].name).join(' · ')
      const text = stepName.current || (src?.knob?.()?.text ?? src?.name ?? 'Scene')
      dispatch({ type: 'set-palette', colors: p.colors, shares: p.shares, at: now(), text: names ? `${text} · ${names}` : text, group: `scene-${src?.id ?? ''}-${dragNo.current}`, close: !quiet, keepLocked: true, scene, counted: !!L.count, ...(step ? { step: true } : {}), ...(fit ? { fit } : {}) })
      // A drag (or a tap) on the scene is the first thing the tips teach.
      if (!quiet) { setPreview(null); dragNo.current++; if (pressed.current) { L.dragged(); L.seen() } }
      else {
        L.seen()
        // The drag moves on from what the caption said (a candle's line over a blue star): the old one goes, and letting go says the new one.
        if (pressed.current) setWhisper((w) => (w && w.at < pressedAt.current ? null : w))
      }
    },
    stepScene: (before) => {
      const src = stage.current?.source
      if (mute.current || !src?.scene) return
      const scene: SceneRef = { source: src.id, knobs: src.scene() }
      emitted.current = scene
      dispatch({ type: 'step-scene', before: { source: src.id, knobs: before }, scene, text: src.knob?.()?.text ?? src.name, at: now() })
      if (pressed.current) { live.current.dragged(); live.current.seen() }
    },
    whisper: (t) => live.current.say(t),
    get palette() { return live.current.pal },
    get count() { return live.current.count },
    listen: (fn) => { listeners.current.add(fn); return () => { listeners.current.delete(fn) } },
    get reduced() { return live.current.reduced },
    get holding() { return stage.current?.holding ?? false },
    did: (what) => { if (what === 'walk' || what === 'shrink') live.current.tip(what); else if (what === 'gene' || what === 'invent') live.current.tip('gene') },
  }), [])

  // Looking at another scene never costs your work: when the strip holds colours you changed (a kept variation, an
  // edited colour or share), the next scene arrives without replacing them; touching it hands its colours over.
  const go = useCallback((i: number, quiet = false) => {
    const st = stage.current
    if (!st) return
    if (quiet || live.current.fromScene) { st.go(i, quiet); return }
    mute.current = true
    st.go(i, true)
    mute.current = false
    const src = st.source
    if (src && st.index !== PICTURE) live.current.say(`${src.name}: ${splitWhisper(src.hint)[0].replace(/^(.+?[.!?])\s.*$/, '$1')} Your palette stays until you drag the scene.`)
  }, [])

  // Mount the sources once. The saved scene is put back first, and the first arrival is muted, so a reload keeps the
  // palette exactly as it was (a variation of a sunset stays that variation).
  const startRef = useRef(start)
  const prevGo = useRef<number | null>(null)
  useEffect(() => {
    // A finger or button down on the scene: the next scene palette is the person's own drag or tap.
    const up = () => { window.setTimeout(() => { pressed.current = false }, 0) }
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', up)
    return () => { window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up) }
  }, [])
  useEffect(() => {
    const el = stageEl.current
    if (!el) return
    const st = new SourceStage(el, sources, frame, {
      onGo: (i, quiet) => {
        setSourceIndex(i); setCard(null); setHold(null)
        if (!st.sources[i]?.now) setNowCard(null)
        if (!quiet) { const src = st.sources[i]; if (src) live.current.say(src.hint) }
        // Seeing another light is what the "Leaf · Glow" and "Picture" tips teach (the first arrival is not a visit).
        const id = st.sources[i]?.id
        if (prevGo.current !== null && prevGo.current !== i) { if (id === 'leaf' || id === 'glow') tipDone('sources'); if (id === 'picture') tipDone('picture') }
        prevGo.current = i
      },
      // On touch the hand covers the screen while it holds, so the bubble stays 2.5 s after lifting; the next touch closes it.
      onHold: (why, x, y) => {
        clearTimeout(holdOff.current)
        if (why) { setHold({ why, x, y }); tipDone('hold') }
        else if (matchMedia('(pointer: coarse)').matches) holdOff.current = window.setTimeout(() => setHold(null), 2500)
        else setHold(null)
      },
      onDown: () => { dragNo.current++; pressed.current = true; pressedAt.current = now(); if (holdOff.current) { clearTimeout(holdOff.current); holdOff.current = 0; setHold(null) } },
      // A trackpad swipe goes through the same door as the tabs and arrow keys, so an edited palette stays.
      onSwipe: (i) => go(i),
    }, uiEl.current ?? undefined)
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
    // Only then: a saved palette with no scene is the person's own (typed, pasted, from a rule), and a reload keeps it.
    if (b.fresh) { st.source?.show(false); st.source?.show(true); dispatch({ type: 'clear-history' }) }
    return () => { st.destroy(); stage.current = null }
  }, [frame, sources, go, tipDone])

  // The palette on screen goes to every source that listens (the Picture paints it; a hovered variation too).
  const pal = useMemo(() => toPal(colors, shares), [colors, shares])
  const shown = preview ?? pal
  useEffect(() => { for (const f of listeners.current) f(shown, !!preview) }, [shown, preview])
  // The Picture may move to another animal for these colours, after this render read its knob: render once more if the
  // words changed, so a screen reader hears the animal on screen and not the one before.
  const knobSaid = useRef('')
  useEffect(() => { knobSaid.current = stageEl.current?.getAttribute('aria-valuetext') ?? '' })
  useEffect(() => {
    const raf = requestAnimationFrame(() => {
      const k = insideRef.current ? null : stage.current?.source?.knob?.()
      if (k && (k.spoken ?? k.text) !== knobSaid.current) setKnobTick((n) => n + 1)
    })
    return () => cancelAnimationFrame(raf)
  }, [pal])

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
    // The Picture paints any palette, so on the Picture undo stays put: the coat takes the earlier colours back,
    // and the other scene's knobs are put back out of sight for when you return to it.
    if (at !== st.index && st.index === PICTURE) { mute.current = true; src.restore(sc.knobs); mute.current = false; return }
    if (at !== st.index) { src.restore(sc.knobs); mute.current = true; st.go(at, true); mute.current = false }
    if (!sameKnobs(src.scene(), sc.knobs)) src.restore(sc.knobs)
    // The knob was read while rendering, before this put it back: render once more so the slider value (keyboard,
    // screen readers) and the hold bubble follow the restored scene.
    const raf = requestAnimationFrame(() => setKnobTick((t) => t + 1))
    return () => cancelAnimationFrame(raf)
  }, [palette.scene])

  const source = sources[sourceIndex] ?? null
  const onPicture = sourceIndex === PICTURE

  // ---- Variations and checks, from the palette (not a preview).
  // A variation's preview is exactly what Keep gives: locked colours stay where they are.
  const withLocks = useCallback((p: Pal): Pal => {
    if (!palette.locked.some(Boolean)) return p
    const k = keepLocked(p.colors, p.shares, palette)
    return { colors: k.list, shares: k.shares ?? p.shares }
  }, [palette])
  // A variation as it will land: inside the press's range when For print is on, and around the locked colours. So the
  // preview, the check and the click all have the same colours.
  // Fitting to the press takes about a tenth of a second for all of them, so it waits until the palette rests: never in a drag.
  const land = useCallback((id: VarId): Pal => {
    const p = vary(pal, id, gamut, palette.locked)
    return withLocks(fitPrint ? { ...p, colors: p.colors.map(fitPrint) } : p)
  }, [pal, gamut, palette.locked, withLocks, fitPrint])
  const [rested, setRested] = useState<Pal | null>(null)
  useEffect(() => {
    if (!fitPrint) return
    let t = 0
    const rest = () => { t = window.setTimeout(() => { 
      if (pressed.current) { rest(); return }
      setRested(pal)
      // A preview that came up while it waited shows the fitted colours now.
      setPreview((o) => (o ? { ...o, pal: land(o.id as VarId) } : o))
    }, 150) }
    rest()
    return () => clearTimeout(t)
  }, [pal, fitPrint, land])
  const waits = !!fitPrint && rested !== pal
  const varied = useMemo(() => once((id: VarId): Pal => (waits ? withLocks(vary(pal, id, gamut, palette.locked)) : land(id))), [pal, gamut, palette.locked, withLocks, waits, land])
  /** The first variation that mends this check, measured on the colours `make` gives. */
  const fixFor = useCallback((id: Reason['id'], make: (v: VarId) => Pal): Offer | undefined => {
    for (const v of FIXES[id] ?? []) {
      const p = make(v), sw = p.colors.map((c) => makeSwatch(c, gamut))
      if (passes(id, scorePalette(sw, 'any', { harmony }).find((x) => x.id === id)?.verdict)) return { id: v, name: VAR[v].name, lesson: VAR[v].lesson, pal: p, check: id }
    }
    return undefined
  }, [gamut, harmony])
  const offers: Offer[] = useMemo(() => offer(pal).map((id) => ({ id, name: VAR[id].name, lesson: VAR[id].lesson, pal: varied(id) })), [pal, varied])
  const reasons = useMemo(() => scorePalette(colors, 'any', { harmony }), [colors, harmony])
  const checks: Check[] = useMemo(() => CHECKS.map(({ id, label, short }) => {
    const r = reasons.find((x) => x.id === id)
    const ok = passes(id, r?.verdict)
    const fixOffer = ok ? undefined : fixFor(id, varied)
    return { id, label: id === 'contrast' && r ? `Text ${r.text}` : label, ...(short ? { short } : {}), ok, tip: r ? checkTip(id, r, colors) : label, ...(fixOffer ? { fix: fixOffer } : {}) }
  }), [reasons, varied, fixFor, colors])

  // A check is something to see, not only read: tapping "Reads in grey" shows everything in grey, "Red–green safe" shows
  // it as a red–green colour-blind eye may see it. Tapping again goes back to normal vision.
  const explain = useCallback((c: Check) => {
    const why = c.ok ? c.tip : c.fix ? `${c.tip} Fix tries ${c.fix.name}.` : `${c.tip} No one-step fix here: open a colour's card to move it, or space the values in Look inside → Shape.`
    if (c.id === 'value-steps') {
      const on = !s.squint
      dispatch({ type: 'squint', on })
      if (on) tipDone('grey')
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
  }, [say, s.squint, s.vision, reasons, tipDone])
  // ---- How many colours: − and + under the strip, "6 colours", and Fewer colours. The number stays on, like a kept
  // variation, until its chip is turned off.
  const lockedCount = palette.locked.filter(Boolean).length
  // A run of − and + walks back through the same palettes, so + then − gives exactly what was there.
  const ladder = useRef<{ at: string; steps: Map<number, Pal> }>({ at: '', steps: new Map() })
  // `exact`: the palette that was offered and previewed (Fewer colours, and Fix), so exactly that one lands.
  const setCount = useCallback((asked: number, line?: string, exact?: Pal) => {
    const least = Math.max(MIN_COUNT, lockedCount), want = Math.min(MAX_COUNT, Math.max(least, asked))
    const n = colors.length
    if (want === n) {
      if (asked > MAX_COUNT) say(`A palette holds ${MAX_COUNT} colours at most.`)
      else if (asked < least) say(lockedCount > MIN_COUNT ? `${lockedCount} colours are locked, so ${lockedCount} is the fewest. Unlock one in its card first.` : `A palette needs at least ${MIN_COUNT} colours.`)
      else say(`${n} colours, and the next scenes and rules give ${n} too.`)
      if (asked < least || asked > MAX_COUNT) return
    }
    setPreview(null)
    const src = stage.current?.source
    // A scene's own palette is read again from the same scene: more of its real colours, or fewer.
    if (!exact && palette.fromScene && !inside && src?.again && palette.scene?.source === src.id) {
      live.current.count = want
      stepName.current = `${want} colours`
      src.again()
      stepName.current = ''
      const read = src.id === 'sky' || src.id === 'leaf'
      if (want !== n) say(line ?? `${want} colours${read ? `, read again from this ${src.id === 'leaf' ? 'branch' : 'sky'}` : want > n ? ': a new step between two of its own' : ': of the two closest, one went'}. The next scenes give ${want} too, until you turn that off above the strip.`)
      return
    }
    // Same colours, shares and locks as the last step left: still on the same run. Any edit or lock starts a new one.
    const held = colors.filter((_, i) => palette.locked[i]).map((c) => c.hex).sort().join()
    const key = (hexes: readonly string[], sh: readonly number[]) => `${hexes.join()}|${sh.map((v) => v.toFixed(3)).join()}|${held}`
    if (ladder.current.at !== key(colors.map((c) => c.hex), shares)) ladder.current = { at: '', steps: new Map([[n, pal]]) }
    const how = keepsApart(rule) ? 'apart' as const : 'between' as const
    const next = exact ?? ladder.current.steps.get(want) ?? toCount(pal, want, gamut, palette.locked, how, fitPrint && wall.cMax)
    ladder.current.steps.set(want, next)
    ladder.current.at = key(next.colors.map((c) => makeSwatch(fitPrint ? fitPrint(c) : c, gamut).hex), next.shares)
    dispatch({ type: 'set-palette', colors: next.colors, shares: next.shares, at: now(), text: `${want} colours`, keepLocked: true, close: true, counted: true, ...(palette.varied || (exact && palette.fromScene) ? { chips } : {}), ...(fitPrint ? { fit: fitPrint } : {}) })
    if (want === n) return
    const fresh = want === n + 1 ? next.colors.find((c) => !pal.colors.includes(c)) : undefined
    say(line ?? (want < n ? `${want} colours: ${n - want === 1 ? 'of the two closest, one went and the other took its room' : 'the closest ones became one'}.`
      : fresh ? `${want} colours: ${nameOf(fresh)} is ${how === 'apart' ? 'as far from the others as it can be, for colour-blind eyes too' : 'a step between two of yours'}.` : `${want} colours: the new ones are ${how === 'apart' ? 'as far from the others as they can be' : 'steps between yours'}.`))
  }, [colors, shares, pal, palette, chips, lockedCount, inside, rule, gamut, fitPrint, wall, say])

  const keep = useCallback((offered: Offer) => {
    // Clicked before the press fit was ready: worked out now, so it lands as it should and a Fix still mends its check.
    const o = !waits ? offered : offered.check ? fixFor(offered.check as Reason['id'], land) : { ...offered, pal: land(offered.id as VarId) }
    if (!o) { say('No one-step fix with colours a press can print. Open a colour’s card to move it, or space the values in Look inside → Shape.'); return }
    // Nothing to change (every value is the same, or as vivid as it gets): say so, and leave no empty step in Undo.
    const same = !o.check && o.id in VAR && didNothing(o.id as VarId, o.pal.colors.map((c, i) => (fitPrint && !palette.locked[i] ? fitPrint(c) : c)), pal.colors, !!fitPrint)
    if (same && (o.id === 'fewer' || onPicture || !!inside || chips.includes(o.id as VarId))) { setPreview(null); say(nothingLeft(o.id as VarId, pal, palette.locked)); return }
    if (o.id === 'fewer') { tipDone('vary'); setCount(o.pal.colors.length, o.lesson, o.pal); return }
    // On a scene, a kept variation stays on as a chip, so the next drag keeps it (Picture and Look inside have no drag).
    // Up to three: the second one starts from colours that only the first has changed.
    const id = o.id in VAR && (palette.fromScene || palette.varied) && !onPicture && !inside ? o.id as VarId : null
    dispatch({ type: 'set-palette', colors: o.pal.colors, shares: o.pal.shares, at: now(), text: o.name, keepLocked: true, close: true, counted: !!live.current.count, ...(id ? { chips: chips.includes(id) ? chips : [...chips, id].slice(-3) } : {}), ...(fitPrint ? { fit: fitPrint } : {}) })
    setPreview(null)
    tipDone('vary')
    const line = same ? nothingLeft(o.id as VarId, pal, palette.locked) : o.lesson
    say(id ? `${line} ${o.name} stays on for the next drag.` : line)
  }, [say, fitPrint, palette.fromScene, palette.varied, palette.locked, pal, chips, onPicture, inside, tipDone, setCount, waits, fixFor, land])

  // ---- Space: a new scene from the source, or (on the Picture and inside) a new palette from the rule.
  // `first`: the rule was just picked or typed. A colour idea then starts from the hue on screen ("complementary" shows
  // the opposite of your own colour); New turns the wheel. A locked colour's hue always leads.
  const setNo = useRef(0)
  // Mood flow's path is kept with the palette, so Undo moves the map's stations with the colours.
  const padPath = palette.mood ?? null
  const generate = useCallback((r: RuleId = rule, path: readonly Station[] | null = padPath, first?: { hue?: number | null; line?: string | undefined; group?: string }): boolean => {
    const info = RULES.find((x) => x.id === r)
    // The primaries come in three sets (paint, light, ink), one after the other, paint first.
    const sets = r === 'primary' || r === 'secondary'
    setNo.current = first ? 0 : setNo.current + 1
    const hue = first?.hue ?? (first && info?.group === 'idea' ? leadColour(colors)?.lch.h : undefined)
    const n = live.current.count
    const made = makeByRule(r, sets ? setNo.current : newSeed(), gamut, { count: n, now: Math.max(3, Math.min(8, colors.length)), locked: colors.filter((_, i) => palette.locked[i]), ...(path ? { path } : {}), ...(hue !== undefined ? { hue } : {}), ...(fitPrint ? { wall: wall.cMax } : {}) })
    dispatch({ type: 'set-palette', colors: made.colors, shares: made.shares, at: now(), text: info?.name ?? 'New palette', keepLocked: true, close: !first?.group, scene: null, counted: !!n, ...(r === 'mood' ? { mood: path ?? DEFAULT_PATH } : {}), ...(first?.group ? { group: first.group } : {}), ...(fitPrint ? { fit: fitPrint } : {}) })
    setPreview(null)
    say(made.clash ?? first?.line ?? (r === 'mood' && !first && made.colors.length === colors.length && made.colors.every((c, i) => makeSwatch(c, gamut).hex === colors[i]?.hex) ? 'Same path, same colours. Move a station on the map to change them.' : made.text))
    // True when the line is a warning that must stay.
    return !!made.clash
  }, [rule, padPath, gamut, colors, palette.locked, say, fitPrint, wall])
  // New swaps the whole picture: at most about twice a second, so mashing Space never flashes the screen (WCAG 2.3.1).
  const lastRenew = useRef(0)
  const renew = useCallback(() => {
    const t = performance.now()
    if (t - lastRenew.current < 450) return
    lastRenew.current = t
    const src = stage.current?.source
    if (src?.renew && !inside) src.renew()
    else generate()
  }, [generate, inside])

  // ---- Now: the scene for your time and place. The place is guessed from the clock's time zone (no permission);
  // your exact place and today's weather come only when you ask, and nothing about them is saved.
  const runNow = useCallback(async (want: 'guess' | 'exact' | 'weather' = 'guess') => {
    const st = stage.current
    if (!st) return
    const busy = want === 'exact' ? 'place' : want === 'weather' ? 'weather' : ''
    if (busy) setNowCard((c) => (c ? { ...c, busy } : c))
    let error = ''
    if (want === 'exact') {
      try { nowPlace.current = await exactPlace(); nowWeather.current = null } catch (e) { error = (e as Error).message }
    }
    if (!nowPlace.current) { try { nowPlace.current = await guessPlace() } catch { /* no table: say so below */ } }
    const place = nowPlace.current
    if (!place) { setNowCard(null); say('Your place could not be guessed in this browser.'); return }
    if (want === 'weather') {
      try { nowWeather.current = await fetchWeather(place.lat, place.lon) } catch (e) { error = `Today's weather could not be loaded (${(e as Error).message}). The clear-day air is kept.` }
    }
    // A source without a time (Glow, Picture) hands over to the Sky; the switch and the new scene are one undo step.
    if (!st.source?.now) { mute.current = true; st.go(0, true); mute.current = false }
    const src = st.source
    if (!src?.now) return
    const w = src.id === 'sky' ? nowWeather.current : null
    const line = src.now(new Date(), place, w ? weatherAir(w) : null)
    say(`${line}${w ? ` ${weatherLine(w)}` : ''}${error ? ` ${error}` : ''}`)
    setNowCard({ place, weather: w, busy: '' })
  }, [say])

  // ---- Your colour: a typed hex becomes a locked colour that Space, the scenes and the variations keep.
  /** A new palette round one colour, which is locked in it; `others` are locked ones that stay too. */
  const around = useCallback((lch: Oklch, what: string, line: string, others: readonly Swatch[] = []) => {
    const mine = makeSwatch(lch, gamut)
    const n = live.current.count
    const made = makeByRule(rule === 'mood' ? 'natural' : rule, newSeed(), gamut, { count: n, locked: [mine, ...others], ...(fitPrint ? { wall: wall.cMax } : {}) })
    const v = valueOf(lch)
    let at = 0
    made.colors.forEach((c, i) => { if (Math.abs(valueOf(c) - v) < Math.abs(valueOf(made.colors[at]!) - v)) at = i })
    const all = [mine, ...others]
    const k = others.length ? keepLocked(made.colors, made.shares, { colors: all, locked: all.map(() => true) }) : { list: made.colors, shares: made.shares, fixed: made.colors.map((_, i) => (i === at ? mine : null)) }
    const sw = renamed(k.list.map((c, i) => k.fixed[i] ?? makeSwatch(fitPrint ? fitPrint(c) : c, gamut)), k.fixed)
    const next: Palette = { colors: sw, locked: k.fixed.map(Boolean), recipe: palette.recipe, name: palette.name, shares: k.shares, ratio: null, scene: null, counted: !!n }
    dispatch({ type: 'load', palette: next, at: now(), text: what })
    go(PICTURE, true)
    say(line)
  }, [rule, gamut, fitPrint, wall, palette.recipe, palette.name, go, say])
  const yourColour = useCallback((rgb: readonly [number, number, number], line?: string) => {
    const hex = toHex([rgb[0], rgb[1], rgb[2]]).toUpperCase()
    around(rgbToOklch([rgb[0], rgb[1], rgb[2]]), `Your colour ${hex}`, line ?? `Your colour ${hex} is locked. Space builds new palettes around it, and the scenes keep it too.`)
  }, [around])

  const squintRef = useRef(s.squint)
  useLayoutEffect(() => { squintRef.current = s.squint })
  // Each step opens on the view last used in it, so stepping back finds things as they were left.
  const [curveChannel, setCurveChannel] = useState<CurveChannel>('value')
  const lastView = useRef<Partial<Record<StepId, InsideId>>>({})
  const setView = useCallback((v: InsideId) => { lastView.current[stepOf(v).id] = v; setInside(v) }, [])
  /** Go to another view by hand: what was said about the last one goes with it. */
  const visit = useCallback((v: InsideId) => { setWhisper(null); setView(v) }, [setView])
  const goStep = useCallback((id: StepId) => { const st = PATH_STEPS.find((x) => x.id === id); if (st) visit(lastView.current[id] ?? st.views[0]!.id) }, [visit])
  // ---- Look inside: 0.2's views over the scene. The scene sleeps meanwhile and wakes without replacing the palette.
  const openInside = useCallback((v0: InsideId) => {
    // Seeing in grey asks about values: Look inside opens on Values then.
    const v = v0 === 'explore' && squintRef.current ? 'bench' : v0
    setCard(null)
    setWhisper(null)
    setView(v)
    stage.current?.sleep(true)
  }, [setView])

  // ---- "Say what you want": a colour code, a scene word, a rule or a variation.
  const ask = useRef<HTMLInputElement>(null)
  const wordsEl = useRef<HTMLDivElement>(null)
  /** Hum a palette: the scene sleeps meanwhile, as under Look inside. */
  const openHum = useCallback(() => {
    import('./components/Hum').then((m) => {
      setHumView(() => m.Hum)
      setCard(null); setWhisper(null); setMore(false); setHelp(false); setNowCard(null); setPreview(null)
      setHumming(true)
      if (!insideRef.current) stage.current?.sleep(true)
    }, () => status(`This ${NOT_LOADED}`))
  }, [status])
  /** What stays: the palette goes, and is put back from memory. */
  const openRecall = useCallback(() => {
    import('./components/Recall').then((m) => {
      setRecallView(() => m.Recall)
      setCard(null); setWhisper(null); setMore(false); setHelp(false); setNowCard(null); setPreview(null)
      setRecalling(true)
      if (!insideRef.current) stage.current?.sleep(true)
    }, () => status(`This ${NOT_LOADED}`))
  }, [status])
  /** Step back: which colours melt together from far away. */
  const openStepBack = useCallback(() => {
    import('./components/StepBack').then((m) => {
      setStepBackView(() => m.StepBack)
      setCard(null); setWhisper(null); setMore(false); setHelp(false); setNowCard(null); setPreview(null)
      setStepping(true)
      if (!insideRef.current) stage.current?.sleep(true)
    }, () => status(`This ${NOT_LOADED}`))
  }, [status])
  /** Bring a thing: a real object in front of the screen is the pointer. */
  const openThing = useCallback(() => {
    import('./components/Thing').then((m) => {
      setThingView(() => m.Thing)
      setCard(null); setWhisper(null); setMore(false); setHelp(false); setNowCard(null); setPreview(null)
      setBringing(true)
      if (!insideRef.current) stage.current?.sleep(true)
    }, () => status(`This ${NOT_LOADED}`))
  }, [status])
  /** Go to the scene that knows this word, and say the plain line instead of the scene's own. */
  const landOn = useCallback((cw: ChildWord): boolean => {
    if (cw.colour) { const rgb = parseHex(cw.colour); if (rgb) { yourColour(rgb, cw.line); return true } }
    if (cw.rule) { setRule(cw.rule); go(PICTURE, true); generate(cw.rule); say(cw.line); return true }
    const st = stage.current
    if (st) for (let i = 0; i < st.sources.length; i++) {
      if (st.sources[i]!.tune?.(cw.to)) { st.go(i, true); say(cw.line); return true }
    }
    return false
  }, [say, yourColour, go, generate])
  /** Open a shared link's palette, its shares and its animal (`hash` is the part from #). False when it holds no palette. */
  const openLink = useCallback((hash: string): boolean => {
    const shared = parseShare(hash)
    if (!shared) return false
    const f = fitDoc(shared, 'This link')
    if (!f.ok) { status(f.error); return true }
    dispatch({ type: 'load', palette: { ...giveCurves(paletteFromDoc(f.doc, newSeed()), curvesFromHash(hash), f.doc.gamut), scene: sceneFromHash(hash) }, gamut: f.doc.gamut, at: now(), text: `Opened a shared palette: ${titleOf(f.doc.name)}` })
    go(PICTURE, true)
    say(`Opened a shared palette: ${titleOf(f.doc.name)}${cutNote(f.cut)}. ⌘Z brings back yours.`)
    return true
  }, [go, status, say])
  /** One word or a short line, without a number of colours in it. */
  const findExact = useCallback((w: string): boolean => {
    const st = stage.current
    if (/^(hum|humming|sing|singing|whistle)( a palette| a tune)?$/.test(w)) { openHum(); return true }
    if (/^(memory|remember|from memory|recall|forget|what stays)$/.test(w)) { openRecall(); return true }
    if (/^(step back|stand back|far|far away|from far( away)?|from afar|distance|from a distance|across the room)$/.test(w)) { openStepBack(); return true }
    if (/^(things?|bring a thing|objects?|real things?|match)$/.test(w)) { openThing(); return true }
    // A child's first words ("pink", "ocean", "rainbow") land on the nearest real thing, with a short line of their own.
    const cw = childWord(w)
    if (cw && landOn(cw)) return true
    // An animal's full name is an animal, even with a colour or a leaf in it ("blue poison frog", "leafhopper").
    if (st && animalFor(w) >= 0) { const line = st.sources[PICTURE]?.tune?.(w); if (line) { st.go(PICTURE, true); say(line); return true } }
    const r = RULES.find((x) => x.group === 'rule' && (w === x.name.toLowerCase() || w === x.id || (x.id === 'mood' && /\bmood\b/.test(w))))
    if (r) { setRule(r.id); go(PICTURE, true); generate(r.id, undefined, {}); return true }
    // A job or a colour idea, anywhere in the line ("music festival branding"). It comes before the scenes: a "summer
    // festival" is a festival. A job is shown at work, in In use.
    const idea = ideaFor(w)
    if (idea && 'room' in idea) { openInside('room'); say(idea.line); return true }
    if (idea) {
      setRule(idea.rule)
      go(PICTURE, true)
      if (idea.job) openInside('previews')
      generate(idea.rule, undefined, { hue: hueIn(w), line: idea.line })
      return true
    }
    if (st) for (let i = 0; i < st.sources.length; i++) {
      const line = st.sources[i]!.tune?.(w)
      if (line) { st.go(i, true); say(line); return true }
    }
    const v = (Object.keys(VAR) as VarId[]).find((k) => w === VAR[k].name.toLowerCase() || w === k || (k === 'contrast' && /contrast/.test(w))) ?? SYNONYMS.find(([re]) => re.test(w))?.[1]
    if (v) {
      const n = live.current.count
      const from = n && n !== colors.length ? toCount(pal, n, gamut, palette.locked, keepsApart(rule) ? 'apart' : 'between', fitPrint && wall.cMax) : pal
      keep({ id: v, name: VAR[v].name, lesson: VAR[v].lesson, pal: withLocks(vary(from, v, gamut, palette.locked)) })
      return true
    }
    return false
  }, [say, go, generate, keep, pal, colors.length, palette.locked, rule, gamut, fitPrint, wall, withLocks, landOn, openInside, openHum, openRecall, openStepBack, openThing])
  /** The words as typed, then without what people put around them: "autumn palette", "warm colours". */
  const find = useCallback((w: string): boolean => {
    if (findExact(w)) return true
    const plain = plainWord(w)
    return !!plain && plain !== w && findExact(plain)
  }, [findExact])
  const onAsk = useCallback((raw: string): boolean => {
    const w = raw.trim().toLowerCase().replace(/[!?.]+$/, '')
    if (!w) return false
    const link = linkHash(raw)
    if (link && openLink(link)) return true
    const rgb = parseHex(w.startsWith('#') ? w : /^[0-9a-f]{3}([0-9a-f]{3})?$/.test(w) ? `#${w}` : '')
    if (rgb) { yourColour(rgb); return true }
    if (/^(now|right now|today|here|outside|my sky|where i am)$/.test(w)) { void runNow(); return true }
    // "6 colours for a diagram": the number first, then the word. The number alone changes the palette on screen.
    const some = countIn(w)
    if (some) {
      if (!some.rest) { setCount(some.asked); return true }
      const before = live.current.count
      live.current.count = Math.max(some.count, lockedCount)
      if (find(some.rest)) return true
      live.current.count = before
      setCount(some.asked, `${some.count} colours. “${some.rest}” is a word I don’t know yet, so your palette only changed its number.`)
      return true
    }
    if (find(w)) return true
    say('Try a picture or a word under the search box, a time of day (night), a season (autumn), a light (candle), a job (festival), an idea (triad), a colour (pink) or a code like #E4572E.')
    return false
  }, [yourColour, say, runNow, openLink, find, setCount, lockedCount])
  const asked = useCallback((raw: string) => { const ok = onAsk(raw); if (ok) tipDone('type'); return ok }, [onAsk, tipDone])

  // ---- Make opens on the format for where it was opened from (the gradient bar: the CSS gradient).
  const [makeFrom, setMakeFrom] = useState<Format | null>(null)
  const closeYours = useCallback(() => setYours(null), [])
  /** A dialog takes over from an open card: the card closes, and its colour gets the focus back when the dialog closes. */
  const leaveCard = useCallback(() => {
    document.querySelector<HTMLElement>('.f-seg[aria-expanded="true"]')?.focus({ preventScroll: true })
    setCard(null)
  }, [])
  const openMake = useCallback((from: Format | null = null) => { leaveCard(); setMakeFrom(from); setExporting(true); tipDone('make') }, [leaveCard, tipDone])
  const openHelp = useCallback(() => { leaveCard(); setHelp(true) }, [leaveCard])

  // ---- The shelf: palettes kept in this browser, side by side. Written as each one is kept, not later, so a closed tab
  // loses nothing; another tab's shelf arrives here through the storage event.
  const [shelf, setShelf] = useState<readonly Kept[]>(readShelfHere)
  const [removed, setRemoved] = useState<{ k: Kept; index: number } | null>(null)
  const [shelfView, setShelfView] = useState<ShelfView>(() => { let v: string | null = null; try { v = localStorage.getItem(SHELF_VIEW_KEY) } catch { /* storage blocked */ } return SHELF_VIEWS.find((x) => x === v) ?? 'painting' })
  useEffect(() => {
    const f = (e: StorageEvent) => { if (e.key === SHELF_KEY) setShelf(readShelf(e.newValue).list) }
    window.addEventListener('storage', f)
    return () => window.removeEventListener('storage', f)
  }, [])
  /** Shows and stores a new shelf. False when the browser would not store it: it then lasts as long as this page. */
  const changeShelf = useCallback((list: readonly Kept[]): boolean => {
    setShelf(list)
    try { localStorage.setItem(SHELF_KEY, writeShelf(list)); return true } catch { return false }
  }, [])
  const NOT_STORED = 'This browser could not store it, so it lasts until you close the page. Save the shelf as a file to keep it.'
  const kept = useMemo(() => findKept(shelf, palette) ?? null, [shelf, palette])
  /** A name for the palette on screen: yours, the scene's own words, the rule that just made it, or its two strongest colours. */
  const nameNow = useCallback((): string => {
    if (palette.name.trim()) return palette.name.trim()
    const src = stage.current?.source
    if (palette.fromScene && palette.scene) {
      const said = src?.id === palette.scene.source ? src.knob?.()?.text : undefined
      // "Glow, 1900 kelvin, Candle flame": what it glows with is for the caption, not for a name.
      return src && said ? (src.id === 'picture' ? said : sceneWords(src, said).split(':')[0]!) : stage.current?.sources.find((x) => x.id === palette.scene?.source)?.name ?? colourLabel(palette)
    }
    return RULES.find((r) => r.name === s.log[0]?.text)?.name ?? colourLabel(palette)
  }, [palette, s.log])
  const takeOff = useCallback((id: string) => {
    const index = shelf.findIndex((k) => k.id === id), k = shelf[index]
    if (!k) return
    setRemoved({ k, index })
    changeShelf(dropKept(shelf, id))
  }, [shelf, changeShelf])
  const undoRemove = useCallback(() => {
    if (!removed) return
    changeShelf(putBack(shelf, removed.k, removed.index))
    setRemoved(null)
  }, [removed, shelf, changeShelf])
  const keepNow = useCallback(() => {
    tipDone('keep')
    if (kept) { takeOff(kept.id); status(`${kept.label} is off the shelf. Press again to put it back.`); return }
    // The one just taken off goes back to its own place, with its name.
    if (removed && samePalette(removed.k.palette, palette)) { undoRemove(); status(`${removed.k.label} is back on the shelf.`); return }
    const r = addKept(shelf, { id: `k${now().toString(36)}${newSeed().toString(36)}`, at: now(), label: nameNow(), palette, gamut, rule })
    if (r.error) { status(r.error); return }
    setRemoved(null)
    const stored = changeShelf(r.list), n = r.list.length, name = r.list[0]!.label
    status(!stored ? NOT_STORED : n === 1 ? `Kept: ${name}. Change the palette and keep another, then open the shelf to see them side by side.` : `Kept: ${name}. ${n} palettes are on your shelf.`)
  }, [kept, removed, palette, shelf, gamut, rule, nameNow, takeOff, undoRemove, changeShelf, status, tipDone])
  const shelfCards = useMemo(() => shelf.map((k) => ({ ...k, shares: sharesOf(k.palette) })), [shelf])
  /** The name the palette on screen would get, read when the shelf opens. */
  const [shelfName, setShelfName] = useState('')
  const openShelf = useCallback(() => { leaveCard(); setPreview(null); setRemoved(null); setShelfName(nameNow()); setShelfOpen(true) }, [leaveCard, nameNow])
  const takeShelfFile = useCallback((text: string, from: string) => {
    const r = readShelf(text), m = mergeShelf(shelf, r.list)
    const left = r.bad + m.full
    if (!r.list.length) { status(`${from} is a shelf with no palette Color Studio can read. Nothing was changed.`); return }
    const stored = changeShelf(m.list)
    openShelf()
    const words = [m.added ? `${m.added} ${m.added === 1 ? 'palette' : 'palettes'} from ${from} joined your shelf.` : m.same ? `Every palette in ${from} is already on your shelf.` : '', m.added && m.same ? `${m.same} ${m.same === 1 ? 'was' : 'were'} already here.` : '', left ? `${left} could not be added.` : '', stored ? '' : NOT_STORED]
    setToast({ text: words.filter(Boolean).join(' '), at: now() })
  }, [shelf, changeShelf, openShelf, status])

  // ---- Files: open, paste, drop, save, share (as in 0.2). Opened colours show on the Picture.
  const fileInput = useRef<HTMLInputElement>(null)
  const loadText = useCallback((text: string, from: string) => {
    const t = text.trim()
    // A pasted Color Studio link opens as the link itself would, not as a text with hex codes in it.
    const link = linkHash(t)
    if (link && openLink(link)) return
    if (isShelf(t)) { takeShelfFile(t, from); return }
    if ((t.startsWith('{') || t.startsWith('[')) && /color-studio\/palette/.test(t)) {
      try { JSON.parse(t) } catch { status('This palette file is damaged (it may have been cut short). Nothing was changed.'); return }
    }
    const p = parsePalette(text)
    if (!p.ok) { status(p.error); return }
    const f = fitDoc(p.doc, from)
    if (!f.ok) { status(f.error); return }
    const n = f.doc.colors.length
    dispatch({ type: 'load', palette: { ...giveCurves(paletteFromDoc(f.doc, newSeed()), curvesFromText(text), f.doc.gamut), scene: sceneFromText(text) }, gamut: f.doc.gamut, at: now(), text: `Opened ${from}: ${n} colours` })
    go(PICTURE, true)
    say(`Opened ${from}: ${n} colours${cutNote(f.cut)}. Undo brings back the last palette.${p.note ? ` ${p.note}` : ''}`)
  }, [status, go, say, openLink, takeShelfFile])
  /** Wake the scene after Look inside. It keeps the palette it finds, instead of writing its own over it. */
  const wakeScene = useCallback(() => {
    mounted.current = null
    mute.current = true
    stage.current?.sleep(false)
    mute.current = false
  }, [])
  const showYours = useCallback((file: File | null) => {
    if (file && file.size > 60_000_000) { status('That picture is too large (over 60 MB).'); return }
    import('./components/YourPicture').then((m) => {
      setYoursCard(() => m.YourPicture)
      if (insideRef.current) wakeScene()
      setInside(null); setModeInfo(null); setNowCard(null); setCard(null); setExporting(false); setHelp(false); setMore(false)
      setYours({ file })
      tipDone('yours')
      say(file ? `${shortName(file.name)}, in your palette’s colours: press and hold it to see it as it was. It stays on this device.` : 'Your palette, on a real picture: press and hold it to see it as it was. Change the colours and it follows.')
    }, () => status(`Your picture ${NOT_LOADED}`))
  }, [say, status, tipDone, wakeScene])
  /** Take it apart: Your picture's own pixels, sorted. The scene sleeps meanwhile, as under Look inside. */
  const openApart = useCallback(() => {
    import('./components/Apart').then((m) => {
      setApartView(() => m.Apart)
      setCard(null); setWhisper(null); setMore(false)
      setApart(true)
      stage.current?.sleep(true)
    }, () => status(`Take it apart ${NOT_LOADED}`))
  }, [status])
  const closeApart = useCallback(() => { setApart(false); wakeScene() }, [wakeScene])
  /** Closes it. A scene it put to sleep wakes; under Look inside the scene sleeps on. */
  const closeHum = useCallback(() => { setHumming(false); if (!insideRef.current) wakeScene() }, [wakeScene])
  const closeRecall = useCallback(() => { setRecalling(false); if (!insideRef.current) wakeScene() }, [wakeScene])
  const closeStepBack = useCallback(() => { setStepping(false); if (!insideRef.current) wakeScene() }, [wakeScene])
  const closeThing = useCallback(() => { setBringing(false); if (!insideRef.current) wakeScene() }, [wakeScene])
  const openFile = useCallback((f: File) => {
    if (f.type.startsWith('image/') || /\.(jpe?g|png|webp|gif|svg|avif|heic|heif|tiff?)$/i.test(f.name)) { showYours(f); return }
    if (f.size > 2_000_000) { status('That file is too large for a palette (over 2 MB).'); return }
    f.text().then((t) => loadText(t, f.name)).catch(() => status('The file could not be read.'))
  }, [loadText, status, showYours])
  const docNow = useCallback(() => toDoc(colors, { name: titleOf(palette.name), gamut, recipe: palette.recipe, locked: palette.locked, shares }), [colors, palette, gamut, shares])
  const saveFile = useCallback(() => {
    const name = `${fileStem(palette.name)}.json`
    download(new Blob([`${JSON.stringify({ ...docWithScene(docNow(), palette.scene), curves: curvesOut(palette) }, null, 2)}\n`], { type: 'application/json' }), name)
    status(`Saved ${name}`)
  }, [docNow, palette, status])
  const saveShelf = useCallback(() => {
    download(new Blob([`${JSON.stringify(JSON.parse(writeShelf(shelf)), null, 2)}\n`], { type: 'application/json' }), 'color-studio-shelf.json')
    status('Saved color-studio-shelf.json')
  }, [shelf, status])
  /** Back to a kept palette: its colours, room, locks and scene, as one step Undo can take back. */
  const bringBack = useCallback((id: string) => {
    const k = shelf.find((x) => x.id === id)
    if (!k) return
    setShelfOpen(false)
    dispatch({ type: 'load', palette: k.palette, gamut: k.gamut, at: now(), text: `${k.label}, from the shelf` })
    // A palette without a scene is worn by Skin, as an opened file is, and New goes on with its rule.
    if (!k.palette.scene) { setRule(k.rule); go(PICTURE, true) }
    say(`${k.label}, from your shelf. Undo returns to the palette you had.`)
  }, [shelf, go, say])
  const share = useCallback(() => {
    const url = `${location.origin}${location.pathname}#${withCurves(withScene(shareHash(docNow()), palette.scene), palette)}`
    navigator.clipboard.writeText(url).then(() => status('Link copied: it opens this palette with its shares.'), () => status('The browser did not allow copying the link.'))
  }, [docNow, palette, status])
  // Make's first format: a postcard of the scene with its colours underneath.
  /** An untitled palette is named by the scene's own words: "Leopard", "Sky, sun 7° up", "Leaf, autumn". */
  const sceneTitle = (): string | null => {
    const src = stage.current?.source
    const said = src?.knob?.()?.text
    return src && said ? sceneWords(src, said) : null
  }
  const makePostcard = useCallback(async () => {
    const blob = await snapshot(stageEl.current, stage.current?.source)
    const title = palette.name.trim() && palette.name !== UNTITLED ? titleOf(palette.name) : sceneTitle() ?? titleOf(palette.name)
    return blob ? await postcardOf(blob, colors, shares, title) : null
  }, [colors, shares, palette.name])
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
      const hash = location.hash
      if (!hash) return
      history.replaceState(null, '', location.pathname + location.search)
      if (first) return
      if (!openLink(hash)) status(NO_PALETTE)
    }
    open(true)
    const onHash = () => open(false)
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [openLink, status])
  useEffect(() => {
    const paste = (e: ClipboardEvent) => {
      const t = e.target instanceof Element ? e.target : null
      if (t && (t.closest('input, textarea, select, [contenteditable]'))) return
      // Under Hum a palette, What stays, Step back and Bring a thing the palette is in use: nothing may change it from behind.
      if (document.querySelector('.hum')) return
      const shot = [...(e.clipboardData?.files ?? [])].find((f) => f.type.startsWith('image/'))
      const text = e.clipboardData?.getData('text') ?? ''
      // A spreadsheet copies its cells as text and as a picture: colours in the text come first.
      if (shot && !linkHash(text.trim()) && !parsePalette(text).ok) { e.preventDefault(); openFile(shot); return }
      if (text.trim()) { e.preventDefault(); loadText(text, 'pasted text') }
    }
    const over = (e: DragEvent) => { if (e.dataTransfer?.types.includes('Files')) e.preventDefault() }
    const drop = (e: DragEvent) => { const f = e.dataTransfer?.files[0]; if (f) { e.preventDefault(); if (!document.querySelector('.hum')) openFile(f) } }
    document.addEventListener('paste', paste)
    window.addEventListener('dragover', over)
    window.addEventListener('drop', drop)
    return () => { document.removeEventListener('paste', paste); window.removeEventListener('dragover', over); window.removeEventListener('drop', drop) }
  }, [loadText, openFile])

  // Autosave, so a reload keeps the palette, its scene, the source and the rule.
  const toldUnkept = useRef(false)
  const changed = s.past.length > start.state.past.length
  useEffect(() => {
    const t = setTimeout(() => {
      const where = writeSave(JSON.stringify({
        doc: toDoc(colors, { name: titleOf(palette.name), gamut, recipe: palette.recipe, locked: palette.locked, ...(palette.shares ? { shares: palette.shares } : {}) }),
        curves: curvesOut(palette), mode, scene: palette.scene ?? null, fromScene: !!palette.fromScene, counted: !!palette.counted, source: SOURCE_IDS[sourceIndex], rule, path: padPath, seen, version: 3,
      }))
      // Said once, and only when there is something of the person's own to lose.
      if (where === 'kept' || !changed || toldUnkept.current) return
      toldUnkept.current = true
      status(`This browser could not store your palette, so it goes when you ${where === 'tab' ? 'close this tab' : 'reload or close the page'}. Make can save it as a palette file.`)
    }, 300)
    return () => clearTimeout(t)
  }, [colors, palette, gamut, mode, sourceIndex, rule, padPath, seen, changed, status])

  /** `focus`: where the keyboard goes next, instead of the colour that was selected. */
  const closeInside = useCallback((focus?: 'ask') => {
    setInside(null)
    setModeInfo(null)
    wakeScene()
    // Back on the scene: focus returns to the colour that was selected.
    if (focus === 'ask') requestAnimationFrame(() => { if (ask.current?.offsetParent) ask.current.focus(); else setAskOpen(true) })
    else focusSoon('.f-seg[aria-current="true"], .f-seg')
  }, [wakeScene])

  // ---- The browser's Back button closes what covers the scene, one layer at a time, and Forward opens it again.
  const layers = useMemo<readonly Layer[]>(() => [...(inside ? ['inside' as const] : []), ...(apart ? ['apart' as const] : []), ...(humming ? ['hum' as const] : []), ...(recalling ? ['recall' as const] : []), ...(stepping ? ['far' as const] : []), ...(bringing ? ['thing' as const] : []), ...(shelfOpen ? ['shelf' as const] : []), ...(exporting ? ['make' as const] : []), ...(help ? ['help' as const] : [])], [inside, apart, humming, recalling, stepping, bringing, shelfOpen, exporting, help])
  const lastInside = useRef<InsideId>('explore')
  const showLayers = (to: readonly Layer[]) => {
    if (!to.includes('help')) setHelp(false)
    if (!to.includes('make')) setExporting(false)
    if (!to.includes('shelf')) setShelfOpen(false)
    if (humming && !to.includes('hum')) closeHum()
    if (recalling && !to.includes('recall')) closeRecall()
    if (stepping && !to.includes('far')) closeStepBack()
    if (bringing && !to.includes('thing')) closeThing()
    if (apart && !to.includes('apart')) closeApart()
    if (inside && !to.includes('inside')) closeInside()
    if (!inside && to.includes('inside')) openInside(lastInside.current)
    if (!apart && to.includes('apart')) { if (!yours) showYours(null); openApart() }
    if (!humming && to.includes('hum')) openHum()
    if (!recalling && to.includes('recall')) openRecall()
    if (!stepping && to.includes('far')) openStepBack()
    if (!bringing && to.includes('thing')) openThing()
    if (!shelfOpen && to.includes('shelf')) openShelf()
    if (!exporting && to.includes('make')) openMake()
    if (!help && to.includes('help')) openHelp()
  }
  const showLayersNow = useRef(showLayers)
  useLayoutEffect(() => { showLayersNow.current = showLayers; if (inside) lastInside.current = inside })
  const backSteps = useRef<BackSteps | null>(null)
  useEffect(() => {
    const steps = new BackSteps(window.history, (to) => showLayersNow.current(to))
    const moved = (e: PopStateEvent) => steps.moved(e.state)
    backSteps.current = steps
    window.addEventListener('popstate', moved)
    steps.start()
    return () => { window.removeEventListener('popstate', moved); steps.stop(); backSteps.current = null }
  }, [])
  useEffect(() => { backSteps.current?.now(layers) }, [layers])

  // Layout: the dock's top edge, so views inside keep their controls clear of it.
  const dockRef = useRef<HTMLDivElement>(null)
  const [insets, setInsets] = useState<Insets>({ top: 76, right: 12, bottom: 160, left: 12 })
  const [win, setWin] = useState({ w: window.innerWidth, h: window.innerHeight })
  useLayoutEffect(() => {
    const measure = () => {
      setWin((o) => (o.w === window.innerWidth && o.h === window.innerHeight ? o : { w: window.innerWidth, h: window.innerHeight }))
      const d = dockRef.current?.querySelector('.f-dock')?.getBoundingClientRect()
      const bottom = d ? Math.round(window.innerHeight - d.top + 10) : 160
      // On a phone held sideways the dock is a column on the right, not a bar along the bottom.
      const side = d && window.innerHeight <= 500 ? Math.round(window.innerWidth - d.left + 10) : 0
      const n = insetsFor(safeArea(), bottom, side)
      setInsets((o) => (o.bottom === n.bottom && o.top === n.top && o.left === n.left && o.right === n.right && o.side === n.side ? o : n))
    }
    measure()
    const ro = new ResizeObserver(measure)
    const d = dockRef.current?.querySelector('.f-dock')
    if (d) ro.observe(d)
    window.addEventListener('resize', measure)
    return () => { ro.disconnect(); window.removeEventListener('resize', measure) }
  }, [])
  // In Look inside, the whisper stands above the view's own controls (Solid's knives, Grow's patterns, Room's colours,
  // Split's panel on a phone).
  // It is placed when it appears, when the view or the window changes, and after a click in the view (which can open or
  // fold the controls).
  useLayoutEffect(() => {
    const dock = dockRef.current?.querySelector<HTMLElement>('.f-dock')
    if (!dock) return
    const view = inside ? document.querySelector<HTMLElement>('.f-inside') : null
    const place = () => {
      const low = view?.querySelector<HTMLElement>(LOW_CONTROLS)
      dock.style.setProperty('--whisper-lift', `${whisperLift(low ? restingBox(low) : null, dock.getBoundingClientRect(), window.innerHeight)}px`)
    }
    let raf = 0
    const soon = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(place) }
    place()
    soon()
    view?.addEventListener('click', soon)
    return () => { cancelAnimationFrame(raf); view?.removeEventListener('click', soon) }
  }, [inside, modeInfo, insets, win, whisper])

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
    setPalette: (c, sh, text, group) => dispatch({ type: 'set-palette', colors: c, shares: sh, at: now(), text, keepLocked: true, ...(group ? { group } : {}), ...(fitPrint ? { fit: fitPrint } : {}) }),
    setShares: (sh, text, group) => dispatch({ type: 'shares', shares: sh, ratio: null, at: now(), text, ...(group ? { group } : {}) }),
    keep: (lch, text) => { if (latestColors.current.length >= MAX_COLORS) status(`A palette holds ${MAX_COLORS} colours. Remove one first (open its card in the strip).`); else dispatch({ type: 'keep', lch, at: now(), text, ...(fitPrint ? { fit: fitPrint } : {}) }) },
    achieved: () => {},
    status,
  }), [wall, printModelNow, gamut, profile.short, fitPrint, say, status])
  const modeState: ModeState = useMemo(() => ({
    colors, shares, ratio: palette.ratio ?? null, selected, locked: palette.locked, gamut, wall, vision: s.vision, squint: s.squint, dark, reducedMotion, insets,
  }), [colors, shares, palette.ratio, palette.locked, selected, gamut, wall, s.vision, s.squint, dark, reducedMotion, insets])
  // Beside the dock on a phone held sideways, above it everywhere else.
  const area = insets.side ? { x: insets.left, y: insets.top, w: Math.max(40, win.w - insets.left - insets.side), h: Math.max(40, win.h - insets.top - 6) }
    : { x: insets.left, y: insets.top, w: Math.max(40, win.w - insets.left - insets.right), h: Math.max(40, win.h - insets.top - insets.bottom) }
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
  const focusSeg = useCallback((i: number) => { focusSoon(`.f-seg[data-i="${i}"]`) }, [])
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
    const ui = uiEl.current
    window.addEventListener('pointerdown', first, true)
    el.addEventListener('pointerdown', eat, true)
    ui?.addEventListener('pointerdown', eat, true)
    return () => { window.removeEventListener('pointerdown', first, true); el.removeEventListener('pointerdown', eat, true); ui?.removeEventListener('pointerdown', eat, true) }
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
  useEffect(() => { if (!exporting && !help && !shelfOpen) tabbed.current = false }, [exporting, help, shelfOpen])
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const t = e.target instanceof Element ? e.target : null
      if (e.key === 'Tab') tabbed.current = true
      if (help || exporting || shelfOpen || apart || humming || recalling || stepping || bringing || (t && t.closest('input:not([type="range"]):not([type="checkbox"]):not([type="radio"]), textarea, select, [contenteditable], .dialog'))) return
      const mod = e.metaKey || e.ctrlKey
      if (mod) {
        const k = e.key.toLowerCase()
        if (k === 'z') { e.preventDefault(); undo(e.shiftKey) }
        else if (k === 'y') { e.preventDefault(); undo(true) }
        else if (k === 's') { e.preventDefault(); saveFile() }
        else if (k === 'o') { e.preventDefault(); fileInput.current?.click() }
        else if (k === 'e') { e.preventDefault(); openMake() }
        return
      }
      if (e.altKey) return
      const onButton = !!t?.closest('button, [role="radio"], [role="tab"], [role="slider"]')
      if (e.key === 'Escape') {
        tabbed.current = false
        if (hold) { setHold(null); return }
        if (card) { closeCard(true); return }
        if (nowCard) { setNowCard(null); return }
        if (yours && !inside) { closeYours(); return }
        // Inside, a view's own Esc (leave an experiment, unpin a colour) comes first; then Esc closes Look inside.
        if (inside) { if (mounted.current?.key?.(e)) e.preventDefault(); else closeInside() }
        return
      }
      // Space on a button reached with Tab presses it; otherwise Space always makes a new one.
      if (e.key === ' ' && !(onButton && tabbed.current && t?.matches(':focus-visible'))) { e.preventDefault(); renew(); return }
      if (e.key === '?') { openHelp(); return }
      if (e.key === 'F' && e.shiftKey) { openShelf(); return }
      if (e.key === 'f' || e.key === 'F') { keepNow(); return }
      if (!inside) {
        if (e.key === '/') { e.preventDefault(); if (ask.current?.offsetParent) ask.current.focus(); else setAskOpen(true); return }
        if (onButton && t?.closest('[role="slider"], [role="tab"], [role="radio"]')) return
        const at = stage.current?.index ?? sourceIndex
        if (e.key === 'ArrowRight') { go(at + 1); return }
        if (e.key === 'ArrowLeft') { go(at - 1); return }
        if ((e.key === 'l' || e.key === 'L') && card) { dispatch({ type: 'lock', index: card.i, at: now() }); return }
        if ((e.key === 'Delete' || e.key === 'Backspace') && card && colors.length > 2) { removeColour(card.i); return }
        return
      }
      // Inside, 1 to 4 pick a step, in the order of the bar. Also while a button has the focus, as it does after a click:
      // a number does nothing on a button.
      if (/^[1-4]$/.test(e.key)) { const st = PATH_STEPS[Number(e.key) - 1]; if (st) { goStep(st.id); return } }
      // The word field is on the scene's bar: / goes back there to type the next word.
      if (e.key === '/') { e.preventDefault(); closeInside('ask'); return }
      // Inside: 0.2's keys for the selected colour, then the view's own keys.
      const sel = colors[selected]
      const arrow = e.key === 'ArrowUp' || e.key === 'ArrowDown' || e.key === 'ArrowLeft' || e.key === 'ArrowRight'
      if (arrow && sel && !t?.closest('input[type="range"], [role="radiogroup"], [role="tablist"]:not(.f-inside-bar *), [role="slider"]')) {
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
  }, [help, exporting, apart, humming, recalling, stepping, bringing, card, hold, nowCard, inside, colors, selected, s.squint, s.vision, sourceIndex, wall, undo, saveFile, renew, go, goStep, closeInside, closeCard, closeYours, yours, removeColour, openMake, openHelp, shelfOpen, openShelf, keepNow])

  // ---- The colour card, opened from the strip.
  const openCard = useCallback((i: number) => {
    if (i < 0) { setCard(null); return }
    const seg = document.querySelector<HTMLElement>(`.f-seg[data-i="${i}"]`)?.getBoundingClientRect()
    const w = Math.min(360, window.innerWidth - 24)
    const left = seg ? Math.min(window.innerWidth - w - 12, Math.max(12, seg.left + seg.width / 2 - w / 2)) : 12
    setCard({ i, left })
    dispatch({ type: 'select', index: i })
    tipDone('card')
  }, [tipDone])
  const cardSwatch = card ? colors[card.i] : undefined

  // The natural gradient of the scene, or the palette blended light to dark.
  const natural = !inside && source ? source.gradient() : null
  // Colours a coat shifts to that the palette doesn't list: read when Make opens, named beside the palette's own.
  const makeExtra = useMemo(() => {
    const far = exporting && !inside && onPicture ? sources[PICTURE]?.extra?.() ?? [] : []
    return far.length ? renamed([...colors, ...far.map((c) => makeSwatch(c, gamut))], colors).slice(colors.length) : []
  }, [exporting, inside, onPicture, sources, colors, gamut])
  const shownColors = useMemo(() => (preview ? preview.colors.map((c) => makeSwatch(c, gamut, nameOf(c))) : colors), [preview, colors, gamut])
  const shownLch = useMemo(() => shownColors.map((c) => c.lch), [shownColors])
  const shownShares = preview ? preview.shares : shares
  const gradLine = natural && natural.length > 1 ? natural : [...colors].sort((a, b) => valueOf(b.lch) - valueOf(a.lch)).map((c) => c.lch)
  const gradTip = natural && natural.length > 1 && source ? GRADIENT_NOTE[source.id] ?? '' : 'Your colours blended from light to dark in OKLab.'

  const fitAll = useCallback(() => {
    if (!printModelNow || !print) return
    const moved = colors.filter((_, i) => !print.colors[i]?.fits && !palette.locked[i]).length
    if (!moved) { status('The colours the press cannot print are locked. Unlock them to fit them.'); return }
    dispatch({ type: 'set-palette', colors: colors.map((c, i) => (print.colors[i]?.fits || palette.locked[i] ? c.lch : printModelNow.fit(c.lch))), shares, at: now(), text: `Fitted ${moved} colour${moved === 1 ? '' : 's'} to ${profile.short}`, keepLocked: true, close: true, edit: false })
  }, [printModelNow, print, colors, palette.locked, shares, profile.short, status])
  const outOfPress = print ? print.colors.filter((c) => !c.fits).length : 0

  const sourceName = source?.name ?? ''
  // The scene's knob for the keyboard and screen readers (the stage is a slider while a source has one).
  const knob = !inside && source?.knob ? source.knob() : null
  const scenePhrase = source && knob ? sceneWords(source, knob.text) : null
  // A light scene in dark mode gets dense glass, so the text on it stays readable.
  const lightScene = !inside && !!source?.light?.(shown)
  const newTip = NEW_TIP[source?.id ?? ''] ?? 'New'
  const narrow = useMedia('(max-width: 1100px)')

  // ---- The one tip on screen now, and where it points.
  const tipBusy = !!inside || !!card || !!hold || help || exporting || shelfOpen || humming || recalling || stepping || bringing || more || askOpen || !!nowCard || !!previewOffer || !!yours || (onPicture && rule === 'mood')
  const tip = nextTip(tipMem, { source: source?.id ?? '', busy: tipBusy, returning, today, sinceDrag: clock.sinceDrag, idle: clock.idle, drags, snoozed, showing: shownTip })
  // A new tip came on screen: a returning visit counts it against its one a day.
  if (tip && tip !== shownTip) { setShownTip(tip); if (returning) setTipMem((m) => noteShown(m, true, today)) }
  useEffect(() => {
    if (!tip || !snoozes(tip)) return
    const t = window.setTimeout(() => setSnoozed((x) => new Set(x).add(tip)), SNOOZE_S * 1000)
    return () => clearTimeout(t)
  }, [tip])
  const press = coarse ? 'Touch and hold' : 'Press and hold'
  const tap = coarse ? 'Tap' : 'Click'
  const widest = shares.reduce((b, v, i, a) => (v > (a[b] ?? 0) ? i : b), 0)
  const sid = source?.id ?? ''
  const tipSpec: TipSpec | null = !tip ? null
    : tip === 'drag' ? (knob ? { text: DRAG_TIP[sid] ?? 'Drag the scene', at: knob.at, side: 'above', ring: true, ghost: GHOST[sid] ?? [0, 56] } : null)
    : tip === 'walk' ? (knob ? { text: 'Drag along the animals', at: knob.at, side: 'below', ghost: [96, 0] } : null)
    : tip === 'gene' ? { text: `${tap} a gene to change it`, at: '.coatgenes .cg-gene', side: 'below' }
    : tip === 'shrink' ? { text: coarse ? 'Pinch the pattern to shrink it' : 'Scroll on the pattern to shrink it', at: [window.innerWidth / 2, window.innerHeight * 0.42], side: 'above', ring: true }
    : tip === 'hold' ? (knob ? { text: `${press} ${HOLD_WHAT[sid] ?? 'the scene to see why'}`, at: knob.at, side: 'above' } : null)
    : tip === 'vary' ? { text: coarse ? 'Hold to try · tap to keep' : 'Hover to try · click to keep', at: '.f-vars', side: 'above' }
    : tip === 'grey' ? { text: `${tap} to see it in grey`, at: '[data-check="value-steps"]', side: 'above' }
    : tip === 'sources' ? { text: 'More pictures: Leaf · Glow', at: '.f-sources, .f-source-pick', side: 'below' }
    : tip === 'type' ? { text: 'Or type: pink, festival, zebra', at: '.f-ask, .f-ask-door, .f-more', side: 'below' }
    : tip === 'card' ? { text: `${tap} a colour for its card`, at: `.f-seg[data-i="${widest}"]`, side: 'above' }
    : tip === 'seam' ? { text: 'Drag a line to give a colour more room', at: '.f-seam', side: 'above' }
    : tip === 'picture' ? { text: 'Grow it as animal patterns: Skin', at: '.f-sources [role="tab"]:nth-child(4), .f-source-pick', side: 'below' }
    : tip === 'yours' ? { text: 'Try them on a drawing', at: '.f-yours-btn, .f-more', side: 'below' }
    : tip === 'keep' ? { text: 'Keep it, and compare it later', at: '.f-keep', side: 'above' }
    : { text: 'Take it out: Make', at: '.f-make', side: 'below' }
  const tipText = tipSpec?.text ?? ''
  useEffect(() => {
    if (!readAloud || !tipText) return
    // The wordless first hint speaks when its words appear.
    const t = window.setTimeout(() => speak(tipText), tip === 'drag' && !reducedMotion ? 3200 : 300)
    return () => clearTimeout(t)
  }, [readAloud, tipText, tip, reducedMotion])
  // Before the first hold (or 20 s after the first drag), the variations wait at 60 %; before the first drag, the checks
  // show no warnings.
  const quietVariations = !returning && !tipMem.done.includes('hold') && !tipMem.done.includes('vary') && (clock.sinceDrag ?? 0) < 20 && !onPicture
  const calmChecks = !tipMem.done.includes('drag') && !!palette.fromScene
  const onStageKey = (e: React.KeyboardEvent<HTMLElement>) => {
    if (e.target !== e.currentTarget) return
    const src = stage.current?.source
    if (!src) return
    if (e.key === ' ') { e.preventDefault(); e.stopPropagation(); renew(); return }
    // Left and right change the scene everywhere (as the tabs and a trackpad swipe do); up and down turn its knob.
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); e.stopPropagation(); setHold(null); go((stage.current?.index ?? sourceIndex) + (e.key === 'ArrowRight' ? 1 : -1)); return }
    if (!src.step) return
    const up = e.key === 'ArrowUp' || e.key === 'PageUp'
    const down = e.key === 'ArrowDown' || e.key === 'PageDown'
    if (up || down) { e.preventDefault(); e.stopPropagation(); setHold(null); src.step(up ? 1 : -1, e.shiftKey || e.key.startsWith('Page')); sawDrag(); dragged(); return }
    if (src.toEnd && (e.key === 'Home' || e.key === 'End')) { e.preventDefault(); e.stopPropagation(); setHold(null); src.toEnd(e.key === 'End'); sawDrag(); dragged(); return }
    if (src.zoom && (e.key === '+' || e.key === '=' || e.key === '-' || e.key === '_' || e.key === '0') && !e.metaKey && !e.ctrlKey) {
      e.preventDefault(); e.stopPropagation()
      src.zoom(e.key === '0' ? 0 : e.key === '-' || e.key === '_' ? -1 : 1)
      return
    }
    if (e.key === 'Enter' || e.key === 'h' || e.key === 'H') {
      e.preventDefault(); e.stopPropagation()
      const k = src.knob?.()
      // A source whose knob sits away from the picture (Picture's animal walk) says where its explanation opens.
      const at = src.whyAt?.() ?? k?.at
      const w = at ? src.why(at[0], at[1]) : null
      if (w) tipDone('hold')
      setHold((h) => (h || !w || !at ? null : { why: w, x: at[0], y: at[1] }))
    }
  }

  return (
    <div className={`studio f-studio${s.squint ? ' squint' : ''}${s.vision !== 'normal' ? ` cvd-${s.vision}` : ''}${inside ? ' inside' : ''}${onPicture ? ' on-skin' : ''}${lightScene ? ' scene-light' : ''}${hold ? ' holding' : ''}`}>
      <SeeingFilters />
      {/* One element always: the sources live inside it. It is a slider while the source has a knob. */}
      <main className="f-stage" ref={stageEl} onKeyDown={onStageKey} onBlur={() => setHold(null)}
        {...(knob
          ? { role: 'slider', tabIndex: 0, 'aria-label': `${sourceName}: ${knob.label}`, 'aria-describedby': 'stage-keys', 'aria-valuemin': knob.min, 'aria-valuemax': knob.max, 'aria-valuenow': knob.value, 'aria-valuetext': knob.spoken ?? knob.text }
          : { 'aria-label': `Scene: ${sourceName}` })} />
      <span id="stage-keys" className="visually-hidden">Up and down arrows turn it. Left and right arrows change the scene. Enter shows why.</span>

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
          {source?.now ? (
            <button type="button" className="f-new f-now" onClick={() => void runNow()} aria-label={`Now: ${source.id === 'sky' ? 'the sky for your time and place' : 'the season where you are'}`}
              data-tip={source.id === 'sky' ? 'Now: the sun where it is for you, from your clock and time zone' : 'Now: the season where you are, from the date'}>
              <svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true"><circle cx="10" cy="10" r="6.5" fill="none" stroke="currentColor" strokeWidth="1.6" /><path d="M10 6.2V10l2.6 1.8" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg>
              <span className="f-new-label">Now</span>
            </button>
          ) : null}
          <button type="button" className="f-ask-door" aria-label="Say what you want, or type a colour code" onClick={() => setAskOpen(true)}>
            <svg viewBox="0 0 20 20" width="17" height="17" aria-hidden="true"><circle cx="8.5" cy="8.5" r="5" fill="none" stroke="currentColor" strokeWidth="1.7" /><path d="m12.3 12.3 4.2 4.2" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" /></svg>
          </button>
          <input ref={ask} className="f-ask" type="search" onFocus={() => setAskFocus(true)} onBlur={(e) => { if (!inWords(e.relatedTarget)) setAskFocus(false) }} placeholder={narrow ? 'dusk, festival…' : 'dusk, festival, #E4572E…'} aria-label="Say what you want: a time of day, a season, a light, a job, a colour idea, a number of colours or a colour code"
            data-tip={`Say what you want: dusk, candle, festival, diagram, triad, 6 colours, warmer, or a hex code.${coarse ? '' : ' Press / to type.'}`}
            onKeyDown={(e) => { if (e.key === 'Enter') { if (asked(e.currentTarget.value)) { e.currentTarget.value = ''; e.currentTarget.blur() } } else if (e.key === 'Escape') e.currentTarget.blur(); else if (e.key === 'ArrowDown') { e.preventDefault(); wordsEl.current?.querySelector('button')?.focus() } }} />
          {s.past.length ? (
            <button type="button" className="icon f-undo" aria-label="Undo" data-tip="Undo" data-key={coarse ? undefined : '⌘Z'} onClick={() => undo()}>
              <svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true"><path d="M7.5 4.5 4 8l3.5 3.5M4.5 8h7a4.5 4.5 0 0 1 0 9H9" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" /></svg>
            </button>
          ) : null}
        </nav>
      ) : (
        <InsideBar view={inside} onStep={goStep} onView={visit} onDone={() => closeInside()} />
      )}

      {nowCard && !inside ? (
        <div className="f-now-card glass" role="group" aria-label="Now">
          <p>
            <b>{nowCard.place.from === 'exact' ? 'Your place' : nowCard.place.from === 'zone' ? `Near ${nowCard.place.label.replace(/^near /, '')}` : 'Your time zone'}</b>
            {nowCard.place.from === 'zone' ? ', from your time zone' : nowCard.place.from === 'exact' ? ', to about 10 km' : ''}
            {nowCard.weather ? <> · <a href="https://open-meteo.com/" target="_blank" rel="noreferrer">Weather by Open-Meteo</a></> : null}
          </p>
          <div className="f-now-actions">
            {nowCard.place.from !== 'exact' ? <button type="button" disabled={!!nowCard.busy} onClick={() => void runNow('exact')} data-tip="The browser asks first. Rounded to 0.1° and not saved.">{nowCard.busy === 'place' ? 'Finding…' : 'Use my exact place'}</button> : null}
            {source?.id === 'sky' ? <button type="button" disabled={!!nowCard.busy} onClick={() => void runNow('weather')} data-tip="Asks Open-Meteo for today's haze and fog at your rounded place. Clouds are not drawn yet.">{nowCard.busy === 'weather' ? 'Loading…' : nowCard.weather ? 'Update the weather' : "Add today's weather"}</button> : null}
            <button type="button" className="icon" aria-label="Close" onClick={() => setNowCard(null)}>×</button>
          </div>
        </div>
      ) : null}

      {tipSpec && tip ? <Tip key={tip} spec={tipSpec} onClose={() => tipDone(tip)} /> : null}

      {askOpen ? (
        <input ref={askPhone} className="f-ask-phone glass" type="search" placeholder="dusk, festival, triad, #E4572E…" aria-label="Say what you want: a time of day, a season, a light, a job, a colour idea, a number of colours or a colour code" autoFocus
          onBlur={(e) => { if (!inWords(e.relatedTarget)) setAskOpen(false) }}
          onKeyDown={(e) => { if (e.key === 'Enter') { if (asked(e.currentTarget.value)) setAskOpen(false) } else if (e.key === 'Escape') setAskOpen(false); else if (e.key === 'ArrowDown') { e.preventDefault(); wordsEl.current?.querySelector('button')?.focus() } }} />
      ) : null}
      {(askFocus || askOpen) && !inside ? (
        // Picture buttons for children who can't spell yet: each is a word the scenes know. Pressing one keeps the field's focus.
        // From the keyboard: ↓ in the field, then the arrow keys; Escape goes back to the field.
        <div ref={wordsEl} className={askOpen ? 'f-words phone glass' : 'f-words glass'} role="group" aria-label="Or pick a picture"
          onBlur={(e) => { if (!inWords(e.relatedTarget) && e.relatedTarget !== ask.current && e.relatedTarget !== askPhone.current) { setAskFocus(false); setAskOpen(false) } }}
          onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); (askOpen ? askPhone : ask).current?.focus() } }}>
          <div className="f-words-row" onKeyDown={(e) => arrowTo(e, () => {})}>
          {onPicture ? SKIN_WORDS.map((a) => (
            <button key={a.id} type="button" aria-label={a.name} data-tip={a.name} onPointerDown={(e) => e.preventDefault()}
              onClick={(e) => { asked(a.name); e.currentTarget.blur(); ask.current?.blur(); setAskFocus(false); setAskOpen(false) }}>
              <i aria-hidden="true" style={{ background: a.pie }} />
              <span>{a.short}</span>
            </button>
          )) : PICTURE_WORDS.map((p) => (
            <button key={p.label} type="button" aria-label={p.label} data-tip={p.label} onPointerDown={(e) => e.preventDefault()}
              onClick={(e) => { if (landOn(p.word)) tipDone('type'); e.currentTarget.blur(); ask.current?.blur(); setAskFocus(false); setAskOpen(false) }}>
              <svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true">{WORD_ICONS[p.icon]}</svg>
              <span>{p.label}</span>
            </button>
          ))}
          </div>
          {/* A job or a colour idea to start from. Any other word can be typed. */}
          <div className="f-words-row text" role="group" aria-label="Or start from a job or a colour idea" onKeyDown={(e) => arrowTo(e, () => {})}>
            {QUICK_WORDS.map((w) => (
              <button key={w} type="button" onPointerDown={(e) => e.preventDefault()}
                onClick={(e) => { asked(w); e.currentTarget.blur(); ask.current?.blur(); setAskFocus(false); setAskOpen(false) }}>{w}</button>
            ))}
          </div>
        </div>
      ) : null}

      <div className="f-top-right">
        {!inside ? (
          <button type="button" className="glass f-inside-btn" onClick={() => openInside('explore')} data-tip="Look inside: where your colours sit among all colours, then how to order them, feel them and use them" aria-label="Look inside">
            <svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true"><path d="M10 2.5 17 6.3v7.4L10 17.5 3 13.7V6.3L10 2.5Zm0 0v7.6m0 0 7-3.8M10 10.1 3 6.3m7 3.8v7.4" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" /></svg>
            <span className="f-inside-label">Look inside</span>
            <span className="f-inside-short">Inside</span>
          </button>
        ) : null}
        {!inside ? (
          <button type="button" className={yours ? 'glass f-inside-btn f-yours-btn on' : 'glass f-inside-btn f-yours-btn'} aria-pressed={!!yours} onClick={() => (yours ? setYours(null) : showYours(null))} data-tip="See your palette on your own drawing or photo. It stays on this device." aria-label="Your picture">
            <svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true"><rect x="2.8" y="4" width="14.4" height="12" rx="2.4" fill="none" stroke="currentColor" strokeWidth="1.5" /><path d="m3.4 14 4-4.2 3 3 2.4-2.2 3.8 3.6" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="round" /><circle cx="13" cy="7.6" r="1.2" fill="currentColor" /></svg>
            <span className="f-inside-label">Your picture</span>
          </button>
        ) : null}
        <button type="button" className="icon glass f-help" aria-label="Help" data-tip="Help and shortcuts" data-key="?" onClick={openHelp}>?</button>
        <button type="button" className="icon glass f-more" aria-label="More" aria-haspopup="menu" aria-expanded={more} onClick={() => setMore((m) => !m)}>
          <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true"><circle cx="4.5" cy="10" r="1.6" fill="currentColor" /><circle cx="10" cy="10" r="1.6" fill="currentColor" /><circle cx="15.5" cy="10" r="1.6" fill="currentColor" /></svg>
        </button>
        <button type="button" className="f-make" onClick={() => openMake()} data-tip="Take your palette out: CSS and Tailwind, Figma tokens, Adobe and Procreate swatches, print inks, a picture, a link" data-key={coarse ? undefined : '⌘E'}>Make</button>
      </div>
      {more ? (
        <div className="f-more-menu glass" role="menu" aria-label="More" onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); setMore(false) } }}>
          {!inside ? <button type="button" role="menuitem" autoFocus onClick={() => { setMore(false); setAskOpen(true) }}>Say what you want…</button> : null}
          {!inside ? <button type="button" role="menuitem" className="f-more-now" onClick={() => { setMore(false); void runNow() }}>Now: your time and place</button> : null}
          {!inside ? <button type="button" role="menuitem" onClick={() => { setMore(false); showYours(null) }}>Your picture…</button> : null}
          {!inside ? <button type="button" role="menuitem" onClick={() => { setMore(false); openInside('explore') }}>Look inside</button> : null}
          <button type="button" role="menuitemcheckbox" aria-checked={readAloud} onClick={() => { setMore(false); setReadAloud((r) => { if (!r) speak('I will read the short lines aloud.'); return !r }) }}>{readAloud ? 'Read to me: on' : 'Read to me'}</button>
          <button type="button" role="menuitem" onClick={() => { setMore(false); fileInput.current?.click() }}>Open a palette…</button>
          <button type="button" role="menuitem" onClick={() => { setMore(false); openHelp() }}>Help</button>
        </div>
      ) : null}

      {onPicture && !inside ? (
        <div className="f-rules glass pill">
          <label>
            <span className="visually-hidden">Rule for Space</span>
            <select value={rule} onChange={(e) => { const r = e.target.value as RuleId; setRule(r); generate(r, undefined, {}) }} data-tip={`${RULES.find((x) => x.id === rule)?.tip ?? ''} Space makes another.`}>
              {RULE_GROUPS.map((g) => <optgroup key={g.id} label={g.name}>{RULES.filter((r) => r.group === g.id).map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</optgroup>)}
            </select>
          </label>
        </div>
      ) : null}
      {/* The source's own controls (Skin's animals and genes): beside the slider, in reading order. */}
      <div className="f-scene-ui" ref={uiEl} />
      {onPicture && !inside && rule === 'mood' ? (
        <div className="f-mood glass" style={{ ['--dock-top' as string]: `${insets.bottom}px` }}>
          <MoodPad path={padPath ?? []} colors={colors} gamut={gamut} onPath={(path, text, group) => { if (generate('mood', path, group ? { group } : {})) return; if (win.w <= 860) setWhisper(null); else say(text) }} />
        </div>
      ) : null}

      {inside ? (
        <div className="f-inside">
          {inside === 'previews' || inside === 'bench' || inside === 'curves' ? (
            /* Keyed by view: a shared box would keep the last view's scroll, and Curves would open with its tabs out of sight. */
            <div key={inside} className={inside === 'curves' ? 'overlay-view cv-view' : 'overlay-view'} style={{ left: area.x, top: area.y, width: area.w, height: area.h }}>
              {inside === 'previews'
                ? <Previews colors={colors} look={look} gamut={gamut} print={print} onPick={(i) => dispatch({ type: 'select', index: i })} gradient={grad} onGradient={setGrad} harmony={harmony} onHarmony={setHarmony} wall={wall} onBegin={host.begin} onMove={onMove} onEnd={onEnd} />
                : inside === 'curves' ? <CurvesView colors={colors} shares={shares} curves={palette.curves ?? null} locked={palette.locked} look={look} gamut={gamut} wall={wall.cMax} reads={checks.find((c) => c.id === 'value-steps')?.ok ?? true} phone={win.w < 700} channel={curveChannel} onChannel={setCurveChannel}
                  onSelect={(i) => dispatch({ type: 'select', index: i })}
                  onCurves={(set, text, group) => { setPreview(null); dispatch({ type: 'curves', set, text, at: now(), wall: wall.cMax, ...(group ? { group } : {}) }) }} />
                : <Bench colors={colors} selected={selected} locked={palette.locked} look={look} gamut={gamut} law={palette.curves?.set.value ?? null} onSelect={(i) => dispatch({ type: 'select', index: i })} onSwap={(i, lch, text) => dispatch({ type: 'set-color', index: i, lch: fitPrint ? fitPrint(lch) : lch, at: now(), text })} />}
            </div>
          ) : (
            <ModeStage mode={inside} state={modeState} host={host} onView={(v, info) => { mounted.current = v; setModeInfo(info ? { label: info.label, keys: info.keys } : null) }} />
          )}
        </div>
      ) : null}

      {apart && ApartView ? (
        <ApartView file={yours?.file ?? null} dark={dark} touch={coarse} reducedMotion={reducedMotion} onFile={(f) => showYours(f)} onClose={closeApart}
          onTake={(cols, sh, from) => {
            closeApart()
            dispatch({ type: 'set-palette', colors: cols.map((c) => fitted(oklabToOklch(c), gamut).lch), shares: sh, at: now(), text: `Colours from ${from}`, keepLocked: true, ...(fitPrint ? { fit: fitPrint } : {}) })
            say(palette.locked.some(Boolean) ? `The colours of ${from}, around the ones you locked.` : `${cols.length} colours from ${from}, each with the room it takes there. Undo brings back your last palette.`)
          }} />
      ) : null}

      {humming && HumView ? (
        <HumView colors={colors} shares={shares} look={look} gamut={gamut} wall={wall.cMax} touch={coarse} onClose={closeHum}
          onTake={(list, sh) => {
            closeHum()
            dispatch({ type: 'set-palette', colors: list, shares: sh, at: now(), text: 'A hummed tune', keepLocked: true, ...(fitPrint ? { fit: fitPrint } : {}) })
            say(palette.locked.some(Boolean) ? 'Your tune, around the colours you locked.' : `Your tune is your palette: ${list.length} colours. Undo brings back the last one.`)
          }} />
      ) : null}

      {recalling && RecallView ? (
        <RecallView colors={colors} shares={shares} locked={palette.locked} gamut={gamut} wall={wall.cMax} fit={fitPrint} touch={coarse} onClose={closeRecall}
          onTake={(list, sh) => {
            closeRecall()
            dispatch({ type: 'set-palette', colors: list, shares: sh, at: now(), text: 'What you remembered', keepLocked: true, ...(fitPrint ? { fit: fitPrint } : {}) })
            say(palette.locked.some(Boolean) ? 'What you remembered, with the colours you locked. Undo brings back the last palette.' : `What you remembered is your palette: ${list.length} colours. Undo brings back the last one.`)
          }} />
      ) : null}

      {stepping && StepBackView ? (
        <StepBackView colors={colors} locked={palette.locked} gamut={gamut} fit={fitPrint} touch={coarse} onClose={closeStepBack}
          onTake={(list) => {
            closeStepBack()
            // The two that moved are fitted to the press already, and the others stay exactly as they were.
            dispatch({ type: 'set-palette', colors: list, shares: [...shares], at: now(), text: 'Two colours moved apart', keepLocked: true, counted: !!live.current.count })
            say('Two of your colours moved apart in value, so they can be told apart from farther away. Undo brings back the last palette.')
          }} />
      ) : null}

      {bringing && ThingView ? (
        <ThingView gamut={gamut} wall={wall.cMax} kept={palette.locked.filter(Boolean).length} touch={coarse} onClose={closeThing}
          onTake={(list) => {
            closeThing()
            const [one] = list
            const held = colors.filter((_, i) => palette.locked[i])
            if (one && list.length === 1) { around(one, 'The colour of your thing', `A new palette around ${nameOf(one)}, the colour of your thing. It is locked${held.length ? ', like the ones before' : ''}. Undo brings back the last palette.`, held); return }
            // A locked colour joins them, so that it takes the place of none.
            const all = [...held.map((c) => c.lch), ...list]
            dispatch({ type: 'set-palette', colors: all, shares: all.map(() => 1 / all.length), at: now(), text: 'The colours of your things', keepLocked: true, ...(fitPrint ? { fit: fitPrint } : {}) })
            say(palette.locked.some(Boolean) ? 'The colours of your things, with the ones you locked. Undo brings back the last palette.' : `Your ${list.length} things are your palette. Undo brings back the last one.`)
          }} />
      ) : null}

      {yours && YoursCard && !inside ? (
        <YoursCard colors={shownLch} file={yours.file} touch={coarse} room={win.h - insets.top - insets.bottom - (onPicture ? 258 : 192)} onFile={(f) => showYours(f)} onSay={say} onClose={closeYours}
          onSaved={(b, name) => { download(b, name); status(`Saved ${name}`) }}
          keep={yoursKeep} onKeep={setYoursKeep} onApart={openApart}
          onTake={(cols, sh, from) => {
            if (cols.length < 2) { say(cols.length ? 'This picture has only one colour, and a palette needs two. Your palette stays as it was.' : 'This picture is empty: there is no colour to take.'); return }
            dispatch({ type: 'set-palette', colors: cols.map((c) => fitted(oklabToOklch(c), gamut).lch), shares: sh, at: now(), text: `Colours from ${from}`, keepLocked: true, ...(fitPrint ? { fit: fitPrint } : {}) })
            say(palette.locked.some(Boolean) ? `The main colours of ${from}, around the ones you locked.` : `The main colours of ${from}, each with the room it takes. The picture now wears its own colours.`)
          }} />
      ) : null}

      <div ref={dockRef}>
        <Dock colors={shownColors} shares={shownShares} locked={preview ? [] : palette.locked} previewing={previewOffer?.id ?? null} open={card?.i ?? -1} selected={selected} look={look} gamut={gamut}
          gradient={gradLine} gradientTip={gradTip} gradientLabel={natural && natural.length > 1 && source ? GRAD_LABEL[source.id] ?? 'The scene’s gradient' : 'Light to dark'}
          next={inside ? nextStep(inside, { grey: checks.find((c) => c.id === 'value-steps')?.ok ?? true, redGreen: checks.find((c) => c.id === 'red-green')?.ok ?? true, count: colors.length, even: palette.curves?.set.value.law === 'even' && palette.curves.set.value.amt === 1 }) : null}
          onNext={(to) => (to === 'make' ? openMake() : visit(to))}
          offers={offers} showVariations={!inside} quietVariations={quietVariations} checks={checks} calmChecks={calmChecks} whisper={card === null ? whisper?.text ?? null : null}
          chips={inside ? [] : [...chips.map((id) => ({ id, name: VAR[id].name })), ...(count ? [{ id: 'count', name: `${count} colours`, tip: 'Turn this off: the next scene or rule chooses its own number of colours' }] : [])]}
          kept={!!kept} shelf={shelf.length} onShelve={keepNow} onShelf={openShelf}
          count={colors.length} fewest={Math.max(MIN_COUNT, lockedCount)} most={MAX_COUNT} onCount={(n) => setCount(n)}
          onChipOff={(id) => { if (id === 'count') { dispatch({ type: 'free-count' }); say('The number is free again. The next scene or rule chooses its own.'); return } const v = VAR[id as VarId]; dispatch({ type: 'drop-chip', id: id as VarId }); const on = chips.filter((x) => x !== id).map((x) => VAR[x].name); if (v) say(on.length ? `${v.name} is off. ${on.join(' and ')} ${on.length > 1 ? 'stay' : 'stays'} on.` : `${v.name} is off. The next drag gives the scene’s own colours.`) }}
          natural={!!palette.fromScene} onWhisperHold={(h) => setWhisperHeld(h ? whisper?.text ?? null : null)} onWhy={() => setWhisper((w) => (w ? { ...w, at: now(), why: true } : w))}
          showing={{ 'value-steps': s.squint, 'red-green': s.vision !== 'normal' }}
          onPreview={setPreview} onKeep={keep} onOpen={openCard} onExplain={explain} onGradient={() => openMake('grad-css')}
          onShares={(sh, text, group) => { dispatch({ type: 'shares', shares: sh, ratio: null, at: now(), text, group }); tipDone('seam') }} />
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
        <ExportDialog title="Make" initial={makeFrom} postcard={makePostcard} suggested={scenePhrase ?? undefined} palette={{ name: palette.name, colors, gamut }} gradient={grad} recipe={palette.recipe} locked={palette.locked} shares={shares} {...(cmykOf ? { cmyk: cmykOf } : {})}
          natural={natural && natural.length > 1 && source ? { colors: natural, note: GRADIENT_NOTE[source.id] ?? '' } : null}
          extra={makeExtra} scene={palette.scene ?? null} curves={curvesOut(palette)}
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
      {shelfOpen ? (
        <Shelf list={shelfCards} now={{ colors, shares, gamut, natural: !!palette.fromScene, label: shelfName }} nowId={kept?.id ?? null} look={look} harmony={harmony} view={shelfView} removed={removed ? { id: removed.k.id, label: removed.k.label } : null}
          onView={(v) => { setShelfView(v); try { localStorage.setItem(SHELF_VIEW_KEY, v) } catch { /* storage blocked */ } }}
          onGrey={() => dispatch({ type: 'squint', on: !s.squint })} onColourBlind={() => dispatch({ type: 'vision', vision: s.vision === 'normal' ? 'deutan' : 'normal' })}
          onKeep={keepNow} onUse={bringBack} onRemove={takeOff} onUndo={undoRemove} onRename={(id, label) => changeShelf(renameKept(shelf, id, label))}
          onSave={saveShelf} onOpen={() => fileInput.current?.click()} onClose={() => setShelfOpen(false)} />
      ) : null}
      {help ? <HelpDialog version={__APP_VERSION__} readAloud={readAloud} onReadAloud={(on) => { setReadAloud(on); if (on) speak('I will read the short lines aloud.') }} onHum={openHum} onRecall={openRecall} onStepBack={openStepBack} onThing={openThing} mode={inside && inside !== 'previews' && inside !== 'bench' && inside !== 'curves' ? modeInfo : null} onClose={() => setHelp(false)}
        onTipsAgain={() => { setTipMem(freshMemory()); setReturning(false); setSnoozed(new Set()); setShownTip(null); firstDrag.current = null; setHelp(false) }} /> : null}
      <TooltipLayer />
    </div>
  )
}

/** A scene's knob words as a title: "Leopard" on the Picture, "Sky, sun 7° up" elsewhere. */
function sceneWords(src: { id: string; name: string }, said: string): string {
  return src.id === 'picture' ? said : `${src.name}, ${said.charAt(0).toLowerCase()}${said.slice(1)}`
}

/** The hold bubble: what is under the finger, as a small chart and a sentence. */
function HoldBubble(props: { why: Why; x: number; y: number }) {
  const ref = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const w = el.offsetWidth, h = el.offsetHeight
    // On a short screen the dock is a column on the right: the bubble stays to its left.
    const d = document.querySelector('.f-dock')?.getBoundingClientRect()
    const right = d && matchMedia('(max-height: 500px)').matches ? d.left - 12 : window.innerWidth - 12
    const left = Math.min(right - w, Math.max(12, props.x - w / 2))
    // Above the finger, unless that covers the controls along the top (the Picture's animals sit there): then below it.
    const covers = (t: number) => Array.from(document.querySelectorAll('.f-nav, .f-top-right, .f-rules, .coatwalk')).some((n) => {
      const r = n.getBoundingClientRect()
      return r.width > 0 && r.bottom > t && r.top < t + h && r.right > left && r.left < left + w
    })
    // Clear of a notch and of the home bar.
    const safe = safeArea(), first = Math.max(12, safe.top + 4), last = window.innerHeight - h - Math.max(12, safe.bottom + 4)
    const above = props.y - h - 28, below = Math.min(last, props.y + 28)
    // A finger hides what is under it: on touch the bubble goes above even over the top controls (it is brief).
    const touch = matchMedia('(pointer: coarse)').matches
    const top = above >= first && (touch || !covers(above)) ? above : below >= props.y + 12 || above < first ? below : above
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

/** Line icons for the picture buttons under the search box. */
/** Whether focus is moving into the picture buttons (then the search stays open). */
const inWords = (x: EventTarget | null) => x instanceof Element && !!x.closest('.f-words')
/** On Skin the picture buttons are animals, each a small pie of its colours at their shares (as on the walk). */
const SKIN_WORDS = ['zebra', 'giraffe', 'leopard', 'azureus', 'turtle', 'mandarin'].flatMap((id) => {
  const a = PATH.find((x) => x.id === id)
  if (!a) return []
  let acc = 0
  const pie = a.colours.map((c, i) => { const from = acc * 100; acc += a.shares[i] ?? 0; return `${c} ${from.toFixed(0)}% ${(acc * 100).toFixed(0)}%` }).join(', ')
  return [{ id, name: a.name, short: a.short, pie: `conic-gradient(${pie})` }]
})
const WORD_ICONS: Record<string, React.ReactNode> = {
  sunset: <g fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round"><path d="M3 17h18M7 17a5 5 0 0 1 10 0M12 7.5v2M6.3 10.3l1.4 1.4M17.7 10.3l-1.4 1.4M8 20.5h8" /></g>,
  sun: <g fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round"><circle cx="12" cy="12" r="4" /><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6 7 7M17 17l1.4 1.4M5.6 18.4 7 17M17 7l1.4-1.4" /></g>,
  moon: <path d="M15 4a8 8 0 1 0 5 13.5A6.5 6.5 0 0 1 15 4Z" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />,
  leaf: <g fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M5 19C5 11 10 5.5 19.5 5 19 14 13.5 19 5 19Z" /><path d="M5 19l8-8" /></g>,
  flame: <path d="M12 3c3.2 4 5.5 6.3 5.5 10.2a5.5 5.5 0 0 1-11 0c0-2.2 1-3.8 2.2-4.9 0 2 .9 3.2 2 3.2 0-3.2 0-5.3 1.3-8.5Z" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />,
  star: <path d="m12 3.5 2.5 5.3 5.8.7-4.3 4 1.1 5.7L12 16.4l-5.1 2.8L8 13.5l-4.3-4 5.8-.7L12 3.5Z" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />,
}

/** A postcard: the scene on top, the palette at its shares underneath (with small gaps), and its name in the margin. */
async function postcardOf(scene: Blob, colors: readonly Swatch[], shares: readonly number[], title: string): Promise<Blob | null> {
  const img = await createImageBitmap(scene)
  const W = 1600, pad = 48, gap = 6
  // The picture keeps its shape; a tall phone screen is cropped to 4:5 round its middle.
  const ratio = Math.min(img.height / img.width, 1.25)
  const ph = Math.round((W - pad * 2) * ratio), sh = Math.round(W * 0.07)
  const H = pad + ph + 18 + sh + 96
  const c = document.createElement('canvas')
  c.width = W; c.height = H
  const g = c.getContext('2d')
  if (!g) return null
  g.fillStyle = '#fbfaf7'; g.fillRect(0, 0, W, H)
  const srcH = img.width * ratio
  g.drawImage(img, 0, (img.height - srcH) / 2, img.width, srcH, pad, pad, W - pad * 2, ph)
  const total = colors.reduce((a, _, i) => a + (shares[i] ?? 1 / colors.length), 0) || 1
  const inner = W - pad * 2 - gap * (colors.length - 1)
  let x = pad
  colors.forEach((col, i) => { const w = (inner * (shares[i] ?? 1 / colors.length)) / total; g.fillStyle = col.hex; g.fillRect(x, pad + ph + 18, w, sh); x += w + gap })
  g.textBaseline = 'alphabetic'
  g.fillStyle = '#1d1d1f'; g.font = '600 34px -apple-system, BlinkMacSystemFont, system-ui, sans-serif'
  g.fillText(title, pad, H - 40)
  g.fillStyle = '#8a8a8e'; g.font = '500 24px -apple-system, BlinkMacSystemFont, system-ui, sans-serif'; g.textAlign = 'right'
  g.fillText('Color Studio', W - pad, H - 40)
  img.close()
  return await new Promise<Blob | null>((res) => c.toBlob((b) => res(b), 'image/png'))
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
