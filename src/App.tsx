// Color Studio: the palette lives where colour lives. The stage shows colour space (3D, top or side) or the palette in
// use (previews, bench); glass panels float over it. One reducer holds the palette; everything else derives from it.
import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState } from 'react'
import {
  cMax, docSwatches, fit, parsePalette, parseShare, ruleNote, scorePalette, lightnessFor, shareHash, toDoc, toHex, valueOf,
  type CmykOf, type HarmonyModel, type Oklch, type PaletteDoc, type PrintModel, type Reason, type Recipe, type Swatch, type Use, type Vision,
} from './engine'
import { Dock, Inspector, TopBar, type TryThis } from './components/Panels'
import { ExportDialog } from './components/ExportDialog'
import { HelpDialog, QuickStart } from './components/Help'
import { Dialog, TooltipLayer } from './components/Overlay'
import { defaultStrength, usesLightDark } from './lib/recipe-defaults'
import { Plane } from './views/Plane'
import { Previews } from './views/Previews'
import { Bench } from './views/Bench'
import { screenP3, type Look } from './views/raster'
import { describeColor, initialState, makePalette, reducer, titleOf, UNTITLED, VIEWS, type Fit, type Palette, type StudioState } from './state'
import { printWall, rgbWall } from './lib/wall'
import { loadProfile, PROFILES, type PrintProfile } from './lib/print-profiles'
import { printColor, type PrintCheck } from './lib/print'
import { download, fileStem } from './lib/download'
import { DEFAULT_GRADIENT, effectiveGradient, type GradientSettings } from './lib/gradient-settings'

const Space3d = lazy(() => import('./views/Space3d'))
const SAVE_KEY = 'color-studio/state/v1'
const SEEN_KEY = 'color-studio/seen'
const VISION_CYCLE: Vision[] = ['normal', 'deutan', 'protan', 'tritan']
const newSeed = () => (crypto.getRandomValues(new Uint32Array(1))[0] ?? 1) % 1_000_000

function paletteFromDoc(doc: PaletteDoc, opened = true): Palette {
  const colors = docSwatches(doc)
  return { colors, locked: doc.colors.map((c) => !!c.locked), recipe: doc.recipe ?? { rule: 'value-plan', seed: newSeed(), n: colors.length }, name: doc.name === UNTITLED ? '' : doc.name, ...(opened ? { opened: true } : {}) }
}

/** The autosaved palette, view and mode, if there is a good one. */
function saved(): StudioState | null {
  try {
    const raw = localStorage.getItem(SAVE_KEY)
    if (!raw) return null
    const j = JSON.parse(raw) as { doc: unknown; view?: unknown; mode?: unknown }
    const p = parsePalette(JSON.stringify(j.doc))
    if (!p.ok) return null
    // A view from a later version, or a typo, falls back to 3D rather than an empty stage.
    const view = VIEWS.find((v) => v === j.view) ?? '3d'
    return { ...initialState(paletteFromDoc(p.doc, false), p.doc.gamut), view, mode: j.mode === 'cmyk' ? 'cmyk' : 'rgb' }
  } catch { return null /* a broken save starts fresh */ }
}

// Pure, so React may call it twice: the link is taken off the address bar in an effect after the first paint.
function boot(): StudioState {
  const before = saved()
  try {
    const shared = typeof location !== 'undefined' ? parseShare(location.hash) : null
    if (shared) {
      const s = initialState(paletteFromDoc(shared), shared.gamut)
      // The palette that was here before the link is one Undo away, not lost to the autosave.
      const past = before ? [{ palette: before.palette, gamut: before.gamut }] : []
      const text = `Opened a shared palette: ${titleOf(shared.name)}${before ? '. Undo brings back yours.' : ''}`
      return { ...s, view: before?.view ?? s.view, mode: before?.mode ?? s.mode, past, log: [{ text, at: Date.now() }] }
    }
  } catch { /* a broken link opens what was saved */ }
  return before ?? initialState()
}

interface Area { x: number; y: number; w: number; h: number }

export function App() {
  const [s, dispatch] = useReducer(reducer, undefined, boot)
  const { palette, gamut, mode, selected, view } = s
  const colors = palette.colors
  const look: Look = useMemo(() => ({ vision: s.vision, squint: s.squint }), [s.vision, s.squint])
  const [help, setHelp] = useState(false)
  const [quick, setQuick] = useState(() => { try { return !localStorage.getItem(SEEN_KEY) } catch { return false } })
  const [exporting, setExporting] = useState(false)
  const [confirm, setConfirm] = useState<{ run: () => void } | null>(null)
  const [quiet, setQuiet] = useState(false)
  const [whisper, setWhisper] = useState<{ text: string; at: number } | null>(null)
  const [toast, setToast] = useState<{ text: string; at: number } | null>(null)
  const [resetKey, setResetKey] = useState(0)
  // Phones start with the recipe sheet folded, so the stage shows; wider windows have room for it.
  const [sheet, setSheet] = useState(() => typeof window === 'undefined' || (window.innerWidth > 560 && window.innerHeight > 500))
  const [p3Screen] = useState(screenP3)
  const [harmony, setHarmony] = useState<HarmonyModel>(() => {
    try { return (JSON.parse(localStorage.getItem(SAVE_KEY) ?? '{}') as { harmony?: string }).harmony === 'ou2006' ? 'ou2006' : 'ou2018' } catch { return 'ou2018' }
  })
  const [grad, setGrad] = useState<GradientSettings>(() => {
    try {
      const g = (JSON.parse(localStorage.getItem(SAVE_KEY) ?? '{}') as { gradient?: Partial<GradientSettings> }).gradient
      const space = g?.space && ['srgb', 'linear', 'oklab', 'oklch'].includes(g.space) ? g.space : DEFAULT_GRADIENT.space
      return { space, order: g?.order === 'palette' ? 'palette' : 'value' }
    } catch { return DEFAULT_GRADIENT }
  })
  const now = () => Date.now()

  // Print: the model is built from Fogra's data the first time CMYK mode needs it.
  const [profile, setProfile] = useState<PrintProfile>(PROFILES[0]!)
  // What has loaded so far, keyed by profile; loading is derived, so the effect only sets state when data arrives.
  const [printData, setPrintData] = useState<{ id: string; model: PrintModel | null; error: string }>({ id: '', model: null, error: '' })
  useEffect(() => {
    if (mode !== 'cmyk' || printData.id === profile.id) return
    let live = true
    loadProfile(profile).then((m) => { if (live) setPrintData({ id: profile.id, model: m, error: '' }) }).catch((e: unknown) => {
      if (live) setPrintData({ id: profile.id, model: null, error: `${e instanceof Error ? e.message : 'The print data did not load.'} CMYK mode needs it; RGB still works.` })
    })
    return () => { live = false }
  }, [mode, profile, printData.id])
  const printState = mode !== 'cmyk' ? 'idle' : printData.id !== profile.id ? 'loading' : printData.model ? 'ready' : 'error'
  const printError = printData.error
  const printModelNow = printState === 'ready' ? printData.model : null
  const wall = useMemo(() => (printModelNow ? printWall(printModelNow, gamut, profile.name) : rgbWall(gamut)), [printModelNow, gamut, profile.name])
  const fitPrint: Fit | undefined = useMemo(() => (printModelNow ? (lch: Oklch) => printModelNow.fit(lch) : undefined), [printModelNow])
  const print: PrintCheck | null = useMemo(() => {
    if (!printModelNow) return null
    return { profile: profile.name, colors: colors.map((c) => printColor(printModelNow, c)) }
  }, [printModelNow, colors, profile.name])
  const cmykOf: CmykOf | undefined = useMemo(() => (print ? (sw: Swatch) => { const i = colors.indexOf(sw); return i >= 0 ? print.colors[i]?.cmyk ?? null : null } : undefined), [print, colors])

  // Reasons, the rule's own note, and one-click fixes for weak checks.
  const r = palette.recipe
  const use: Use = r.rule === 'data' ? 'data' : r.rule === 'value-series' ? 'paint' : r.rule === 'accent' ? 'design' : 'any'
  const diverging = r.rule === 'data' && r.data === 'diverging'
  const reasons = useMemo(() => scorePalette(colors, use, { diverging, harmony }), [colors, use, diverging, harmony])
  const note = useMemo(() => ruleNote(r), [r])
  const grade = useMemo(() => effectiveGradient(grad, r), [grad, r])
  // Colours opened from a file or pasted are the user's own: replacing them with a rule asks first.
  const guard = useCallback((run: () => void) => { if (palette.opened && palette.locked.some((l) => !l)) setConfirm({ run }); else run() }, [palette.opened, palette.locked])
  // Edits of the same field close together (one slider drag) are one undo step.
  const recipe = useCallback((patch: Partial<Recipe>, text?: string) => guard(() => dispatch({ type: 'recipe', patch, at: now(), group: Object.keys(patch).sort().join('+'), ...(text ? { text } : {}), ...(fitPrint ? { fit: fitPrint } : {}) })), [fitPrint, guard])
  const tries = useMemo(() => {
    const t: Partial<Record<Reason['id'], TryThis>> = {}
    const lightDark = usesLightDark(r)
    if (lightDark) t['value-range'] = { label: 'widen the values', tip: 'Lightest 96, darkest 18', run: () => recipe({ light: 96, dark: 18 }, 'Tried: wider values, 96 to 18') }
    t['value-steps'] = r.rule === 'value-plan' || r.rule === 'value-series' || diverging
      ? { label: 'widen the values', tip: 'Lightest 96, darkest 18: more room between steps', run: () => recipe({ light: 96, dark: 18 }, 'Tried: wider values') }
      : { label: 'a value plan', tip: 'Even value steps, so every colour has its own value', run: () => recipe({ rule: 'value-plan' }, 'Tried: value plan') }
    if (r.rule !== 'accent' && r.n > 3) t.distinct = { label: `${r.n - 1} colours`, tip: 'Fewer colours sit further apart', run: () => recipe({ n: r.n - 1 }, `Tried: ${r.n - 1} colours`) }
    t['red-green'] = r.rule === 'value-plan'
      ? { label: 'widen the values', tip: 'Value differences survive colour blindness; hue differences may not', run: () => recipe({ light: 96, dark: 16 }, 'Tried: wider values for colour-blind viewers') }
      : r.rule === 'data'
        ? r.n > 3 ? { label: `${r.n - 1} colours`, tip: 'Fewer colours sit further apart, for every viewer', run: () => recipe({ n: r.n - 1 }, `Tried: ${r.n - 1} colours`) } : undefined
        : { label: 'separate by value', tip: 'Switch to the value plan: value differences survive colour blindness', run: () => recipe({ rule: 'value-plan' }, 'Tried: value plan for colour-blind viewers') }
    if (!t['red-green']) delete t['red-green']
    if (lightDark) t.contrast = { label: 'darker darks', tip: 'Darkest 15, lightest 96', run: () => recipe({ dark: 15, light: 96 }, 'Tried: darker darks') }
    t['hue-families'] = r.rule === 'value-plan'
      ? { label: '3 hue families', tip: 'On Adobe Kuler, themes with 2 or 3 hues were rated best', run: () => recipe({ families: 3 }, 'Tried: 3 hue families') }
      : r.rule === 'harmony'
        ? { label: 'analogous', tip: 'Neighbouring hues with a clear light–dark step: the best-supported harmony', run: () => recipe({ scheme: 'analogous' }, 'Tried: analogous') }
        : { label: 'value plan, 3 families', tip: 'Even values with two or three hues', run: () => recipe({ rule: 'value-plan', families: 3 }, 'Tried: value plan with 3 hue families') }
    // Strong far-apart hues pull predicted harmony down; less chroma makes their CIELAB hue difference smaller.
    const strength = r.strength ?? defaultStrength(r)
    if (strength > 0.35) t.harmony = { label: 'calmer colours', tip: 'Strong, far-apart hues pull the score down. Less chroma makes their hue difference smaller.', run: () => recipe({ strength: Math.max(0.3, Math.round((strength - 0.25) * 100) / 100) }, 'Tried: calmer colours for harmony') }
    return t
  }, [r, recipe, diverging])

  // The challenge: six colours a deuteranope can tell apart.
  const rg = reasons.find((x) => x.id === 'red-green')
  const dist = reasons.find((x) => x.id === 'distinct')
  const challengeDone = colors.length >= 6 && (rg?.value ?? 0) >= 0.08 && (dist?.value ?? 0) >= 0.08
  const wasDone = useRef(challengeDone)
  useEffect(() => {
    if (challengeDone && !wasDone.current && !quiet) setWhisper({ text: 'Challenge met: six colours that stay 0.08 apart for normal, deuteranope and protanope viewers.', at: now() })
    wasDone.current = challengeDone
  }, [challengeDone, quiet])

  // Layout: the free area between the floating panels, where the stage draws.
  const topRef = useRef<HTMLDivElement>(null)
  const [area, setArea] = useState<Area>({ x: 12, y: 80, w: 600, h: 400 })
  useLayoutEffect(() => {
    const measure = () => {
      const W = window.innerWidth, H = window.innerHeight, g = 12
      const top = topRef.current?.querySelector('.topbar')?.getBoundingClientRect()
      const ins = topRef.current?.querySelector('.inspector')?.getBoundingClientRect()
      const dock = topRef.current?.querySelector('.dock')?.getBoundingClientRect()
      const y = (top?.bottom ?? 60) + g
      let right = W - g, bottom = (dock?.top ?? H) - g
      if (ins) { if (ins.top < H / 2) right = ins.left - g; else bottom = Math.min(bottom, ins.top - g) }
      // A small stage stays small: growing it past the panels would draw it under them.
      const next = { x: g, y, w: Math.max(40, right - g), h: Math.max(40, bottom - y) }
      setArea((a) => (Math.abs(a.x - next.x) + Math.abs(a.y - next.y) + Math.abs(a.w - next.w) + Math.abs(a.h - next.h) > 1 ? next : a))
    }
    measure()
    const ro = new ResizeObserver(measure)
    topRef.current?.querySelectorAll('.topbar, .inspector, .dock').forEach((el) => ro.observe(el))
    window.addEventListener('resize', measure)
    return () => { ro.disconnect(); window.removeEventListener('resize', measure) }
  }, [mode, view, sheet])

  // Dragging: whispers explain the wall, once per drag.
  const whispered = useRef(false)
  const onBegin = useCallback(() => { whispered.current = false; dispatch({ type: 'begin' }) }, [])
  const onMove = useCallback((i: number, lch: Oklch, atWall: boolean) => {
    dispatch({ type: 'move', index: i, lch })
    if (atWall && !whispered.current && !quiet) {
      whispered.current = true
      const name = colors[i]?.name ?? 'This colour'
      const v = Math.round(valueOf(lch))
      const screen = gamut === 'p3' ? 'Display P3' : 'sRGB'
      const pressStops = printModelNow !== null && printModelNow.cMax(lch.l, lch.h) <= cMax(lch.l, lch.h, gamut)
      const more = pressStops ? `${profile.short} cannot print` : `${printModelNow ? screen : wall.label} cannot show`
      const hint = !printModelNow && gamut === 'srgb' && p3Screen ? ' Switch to P3 to go further.' : ''
      setWhisper({ text: `${name} is at the wall. ${more} more chroma at value ${v} and this hue, so it stops here.${hint}`, at: now() })
    }
  }, [colors, quiet, printModelNow, profile.short, wall.label, gamut, p3Screen])
  const latestColors = useRef(colors)
  useEffect(() => { latestColors.current = colors })
  const onEnd = useCallback((i: number) => { const sw = latestColors.current[i]; dispatch({ type: 'end', at: now(), text: sw ? describeColor(sw) : 'Moved a colour' }) }, [])
  const onSelect = useCallback((i: number) => dispatch({ type: 'select', index: i }), [])
  const onCancel = useCallback(() => dispatch({ type: 'cancel' }), [])

  useEffect(() => { if (!whisper) return; const t = setTimeout(() => setWhisper(null), 7000); return () => clearTimeout(t) }, [whisper])
  // Share links: boot has already opened one; take it off the address bar so a reload opens the saved work. A link pasted
  // into the address bar of an open tab only changes the hash, so listen for that too (it is one Undo away).
  useEffect(() => {
    const open = (first: boolean) => {
      const shared = parseShare(location.hash)
      if (!location.hash) return
      history.replaceState(null, '', location.pathname + location.search)
      if (!shared || first) return
      dispatch({ type: 'load', palette: paletteFromDoc(shared), gamut: shared.gamut, at: Date.now(), text: `Opened a shared palette: ${titleOf(shared.name)}` })
    }
    open(true)
    const onHash = () => open(false)
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(null), 3500); return () => clearTimeout(t) }, [toast])
  const status = useCallback((text: string) => setToast({ text, at: now() }), [])

  // Files: open, paste, drop, save, share.
  const fileInput = useRef<HTMLInputElement>(null)
  const loadText = useCallback((text: string, from: string) => {
    const p = parsePalette(text)
    if (!p.ok) { status(p.error); return }
    const n = p.doc.colors.length
    dispatch({ type: 'load', palette: paletteFromDoc(p.doc), gamut: p.doc.gamut, at: now(), text: `Opened ${from}: ${n} colour${n === 1 ? '' : 's'}` })
    if (p.note) status(p.note)
  }, [status])
  const openFile = useCallback((f: File) => {
    if (f.size > 2_000_000) { status('That file is too large for a palette (over 2 MB).'); return }
    if (f.type.startsWith('image/')) { status('This is an image. Color Studio opens palette files, CSS, GIMP palettes and text with hex codes.'); return }
    f.text().then((t) => loadText(t, f.name)).catch(() => status('The file could not be read.'))
  }, [loadText, status])
  const saveFile = useCallback(() => {
    const doc = toDoc(colors, { name: titleOf(palette.name), gamut, recipe: palette.recipe, locked: palette.locked })
    const name = `${fileStem(palette.name)}.json`
    download(new Blob([`${JSON.stringify(doc, null, 2)}\n`], { type: 'application/json' }), name)
    status(`Saved ${name}`)
  }, [colors, palette, gamut, status])
  const share = useCallback(() => {
    const doc = toDoc(colors, { name: titleOf(palette.name), gamut, recipe: palette.recipe, locked: palette.locked })
    const url = `${location.origin}${location.pathname}#${shareHash(doc)}`
    navigator.clipboard.writeText(url).then(() => status('Link copied: it opens this palette with its recipe.'), () => status('The browser did not allow copying the link.'))
  }, [colors, palette, gamut, status])

  useEffect(() => {
    const paste = (e: ClipboardEvent) => {
      const t = e.target as HTMLElement | null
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

  // Autosave, so a reload keeps the palette.
  useEffect(() => {
    const t = setTimeout(() => {
      try { localStorage.setItem(SAVE_KEY, JSON.stringify({ doc: toDoc(colors, { name: titleOf(palette.name), gamut, recipe: palette.recipe, locked: palette.locked }), view, mode, gradient: grad, harmony })) } catch { /* storage full or blocked */ }
    }, 300)
    return () => clearTimeout(t)
  }, [colors, palette, gamut, view, mode, grad, harmony])

  // Keyboard.
  const nudge = useRef<number | undefined>(undefined)
  const shuffle = useCallback(() => {
    const seed = newSeed()
    // Say why when Shuffle has nothing to change, instead of a silent no-op.
    const next = makePalette({ ...palette.recipe, seed }, gamut, palette, fitPrint)
    if (next.colors.every((c, i) => c.hex === palette.colors[i]?.hex)) {
      const rr = palette.recipe
      setWhisper({ at: now(), text: palette.locked.every(Boolean) ? 'Every colour is locked, so Shuffle keeps them all.'
        : rr.rule === 'value-series' ? 'A value series is one hue in set value steps, so with Base hue set there is nothing to shuffle. Let the seed pick the hue to shuffle it.'
          : rr.rule === 'accent' ? 'The accent set is built from its base hue, or a locked main or accent colour, so there is nothing left to shuffle. Let the seed pick, or unlock, to shuffle it.'
            : 'Nothing left to shuffle with these settings.' })
      return
    }
    guard(() => dispatch({ type: 'shuffle', seed, at: now(), ...(fitPrint ? { fit: fitPrint } : {}) }))
  }, [fitPrint, palette, gamut, guard])
  // Was the last focus change made with the pointer? Then Space on a focused button shuffles instead of pressing it again.
  const pointerFocus = useRef(false)
  useEffect(() => {
    const down = () => { pointerFocus.current = true }
    const tab = (e: KeyboardEvent) => { if (e.key === 'Tab') pointerFocus.current = false }
    window.addEventListener('pointerdown', down, true)
    window.addEventListener('keydown', tab, true)
    return () => { window.removeEventListener('pointerdown', down, true); window.removeEventListener('keydown', tab, true) }
  }, [])
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null
      // Only fields that take typing keep the keys: sliders, switches and buttons do not.
      if (help || exporting || quick || confirm || (t && t.closest('input:not([type="range"]):not([type="checkbox"]):not([type="radio"]):not([type="button"]), textarea, select, [contenteditable], .dialog'))) return
      const onSlider = !!t?.closest('input[type="range"]')
      const onButton = !!t?.closest('button, [role="radio"], [role="tab"], input[type="checkbox"], input[type="radio"]')
      if (e.key === ' ' && onButton && !pointerFocus.current) return
      const mod = e.metaKey || e.ctrlKey
      if (mod) {
        const k = e.key.toLowerCase()
        if (k === 'z') { e.preventDefault(); dispatch({ type: e.shiftKey ? 'redo' : 'undo', at: now() }) }
        else if (k === 'y') { e.preventDefault(); dispatch({ type: 'redo', at: now() }) }
        else if (k === 's') { e.preventDefault(); saveFile() }
        else if (k === 'o') { e.preventDefault(); fileInput.current?.click() }
        else if (k === 'e') { e.preventDefault(); setExporting(true) }
        return
      }
      if (e.altKey) return
      const sel = colors[selected]
      const arrow = e.key === 'ArrowUp' || e.key === 'ArrowDown' || e.key === 'ArrowLeft' || e.key === 'ArrowRight'
      if (arrow && sel && !onSlider && !(t && t.closest('[role="radiogroup"], [role="tablist"]'))) {
        e.preventDefault()
        if (nudge.current === undefined) dispatch({ type: 'begin' })
        else clearTimeout(nudge.current)
        const p = sel.lch
        const h = Number.isFinite(p.h) ? p.h : 0
        let next: Oklch = p
        if (e.shiftKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) next = { ...p, h, c: Math.max(0, p.c + (e.key === 'ArrowUp' ? 0.01 : -0.01)) }
        // Two steps of value (L*) up or down, chroma and hue kept; the wall clamps what will not fit.
        else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') next = { ...p, l: Math.min(0.995, Math.max(0.01, lightnessFor(p, valueOf(p) + (e.key === 'ArrowUp' ? 2 : -2)))) }
        else next = { ...p, h: (h + (e.key === 'ArrowRight' ? 5 : -5) + 360) % 360 }
        const w = wall.cMax(next.l, Number.isFinite(next.h) ? next.h : 0)
        dispatch({ type: 'move', index: selected, lch: { ...next, c: Math.min(next.c, w) } })
        const i = selected
        nudge.current = window.setTimeout(() => { nudge.current = undefined; const sw = latestColors.current[i]; dispatch({ type: 'end', at: now(), text: sw ? describeColor(sw) : 'Nudged a colour' }) }, 700)
        return
      }
      switch (e.key) {
        case ' ': e.preventDefault(); shuffle(); break
        case 'l': case 'L': dispatch({ type: 'lock', index: selected, at: now() }); break
        case '[': dispatch({ type: 'select', index: (selected - 1 + colors.length) % colors.length }); break
        case ']': dispatch({ type: 'select', index: (selected + 1) % colors.length }); break
        case '1': dispatch({ type: 'view', view: '3d' }); break
        case '2': dispatch({ type: 'view', view: 'top' }); break
        case '3': dispatch({ type: 'view', view: 'side' }); break
        case '4': dispatch({ type: 'view', view: 'previews' }); break
        case '5': dispatch({ type: 'view', view: 'bench' }); break
        case 'v': case 'V': dispatch({ type: 'squint', on: !s.squint }); break
        case 'b': case 'B': dispatch({ type: 'vision', vision: VISION_CYCLE[(VISION_CYCLE.indexOf(s.vision) + 1) % VISION_CYCLE.length] ?? 'normal' }); break
        case '0': setResetKey((k) => k + 1); break
        case '?': setHelp(true); break
        default: return
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [help, exporting, quick, confirm, colors, selected, s.squint, s.vision, saveFile, shuffle, wall])

  const fitAll = useCallback(() => {
    if (!printModelNow || !print) return
    let moved = 0, kept = 0
    const fitted = colors.map((c, i) => {
      if (print.colors[i]?.fits) return c
      if (palette.locked[i]) { kept++; return c }
      moved++
      return { ...c, lch: printModelNow.fit(c.lch) }
    })
    const p = toDoc(fitted.map((c) => ({ ...c, hex: toHex(fit(c.lch, 'srgb')) })), { name: titleOf(palette.name), gamut, recipe: palette.recipe, locked: palette.locked })
    const pal = paletteFromDoc({ ...p, colors: p.colors.map((c, i) => ({ ...c, oklch: [fitted[i]!.lch.l, fitted[i]!.lch.c, Number.isFinite(fitted[i]!.lch.h) ? fitted[i]!.lch.h : null] as const })) }, !!palette.opened)
    dispatch({ type: 'load', palette: { ...pal, colors: pal.colors.map((c, i) => ({ ...c, name: colors[i]?.name ?? c.name })) }, at: now(), text: `Fitted ${moved} colour${moved === 1 ? '' : 's'} to ${profile.short}${kept ? `; ${kept} locked left as ${kept === 1 ? 'it is' : 'they are'}` : ''}` })
  }, [printModelNow, print, colors, palette, gamut, profile.short])

  const planeProps = {
    colors, selected, gamut, wall, look, onSelect, onBegin, onMove, onEnd,
    spokes: r.rule === 'sunflower' || r.rule === 'value-plan',
  }
  const sel = colors[selected]

  return (
    <div className={sheet ? 'studio' : 'studio sheet-closed'} ref={topRef}>
      <main className="stage" id="stage" role="tabpanel" aria-label={`Stage: ${view === '3d' ? '3D' : view === 'top' ? 'Top' : view === 'side' ? 'Side' : view === 'previews' ? 'Previews' : 'Bench'} view`}>
        {view === '3d' ? (
          <Suspense fallback={<div className="loading" style={{ left: area.x, top: area.y, width: area.w, height: area.h }}>Loading 3D…</div>}>
            <Space3d colors={colors} selected={selected} gamut={gamut} wall={wall} look={look} area={area} resetKey={resetKey} onSelect={onSelect} onBegin={onBegin} onMove={onMove} onEnd={onEnd} onCancel={onCancel} />
          </Suspense>
        ) : null}
        {view === 'top' || view === 'side' ? (
          <Plane kind={view} {...planeProps} area={area} label={view === 'top' ? `Top view: every colour at value ${sel ? Math.round(valueOf(sel.lch)) : 0}, hue around, chroma out. Drag a bead.` : `Side view: every colour of hue ${sel && Number.isFinite(sel.lch.h) ? Math.round(sel.lch.h) : 0}°, value up, chroma out. Drag a bead.`} />
        ) : null}
        {view === 'previews' ? <div className="overlay-view" style={{ left: area.x, top: area.y, width: area.w, height: area.h }}><Previews colors={colors} look={look} gamut={gamut} print={print} onPick={onSelect} gradient={grade.settings} fixedOrder={grade.fixed} onGradient={setGrad} harmony={harmony} onHarmony={setHarmony} wall={wall} onBegin={onBegin} onMove={onMove} onEnd={onEnd} /></div> : null}
        {view === 'bench' ? <div className="overlay-view" style={{ left: area.x, top: area.y, width: area.w, height: area.h }}><Bench colors={colors} selected={selected} locked={palette.locked} look={look} gamut={gamut} onSelect={onSelect} onSwap={(i, lch, text) => dispatch({ type: 'set-color', index: i, lch: fitPrint ? fitPrint(lch) : lch, at: now(), text })} /></div> : null}
        {view === 'top' || view === 'side' || view === '3d' ? (
          <div className="caption chip" style={{ left: area.x + 8, top: area.y + 4 }}>
            {view === '3d' ? `OKLab · lightness up · ${wall.label} solid` : view === 'top' ? `Top · value ${sel ? Math.round(valueOf(sel.lch)) : 0} (${sel?.name ?? ''}) · ${wall.label}` : `Side · hue ${sel && Number.isFinite(sel.lch.h) ? Math.round(sel.lch.h) : 0}° (${sel?.name ?? ''}) · ${wall.label}`}
          </div>
        ) : null}
      </main>

      <TopBar view={view} onView={(v) => dispatch({ type: 'view', view: v })} look={look} onSquint={(on) => dispatch({ type: 'squint', on })} onVision={(v) => dispatch({ type: 'vision', vision: v })}
        mode={mode} onMode={(m) => dispatch({ type: 'mode', mode: m })} gamut={gamut} onGamut={(g) => dispatch({ type: 'gamut', gamut: g, at: now() })} p3Screen={p3Screen}
        canUndo={s.past.length > 0} canRedo={s.future.length > 0} onUndo={() => dispatch({ type: 'undo', at: now() })} onRedo={() => dispatch({ type: 'redo', at: now() })}
        onOpen={() => fileInput.current?.click()} onShare={share} onExport={() => setExporting(true)} onHelp={() => setHelp(true)} />

      <Inspector recipe={r} onRecipe={recipe} reasons={reasons} ruleNote={note} tries={tries} colors={colors} look={look} gamut={gamut} mode={mode}
        profile={profile} onProfile={setProfile} print={print} printState={printState} printError={printError} onRetryPrint={() => setPrintData({ id: '', model: null, error: '' })} onFitPrint={fitAll}
        log={s.log} quiet={quiet} onQuiet={setQuiet} onPick={onSelect} open={sheet} onToggle={() => setSheet((o) => !o)} />

      <Dock colors={colors} locked={palette.locked} selected={selected} look={look} gamut={gamut} recipe={r} print={print}
        challenge={{ label: 'Six colours a deuteranope can tell apart', done: challengeDone, tip: challengeDone ? 'Done: every pair stays 0.08 apart for normal, deuteranope and protanope viewers.' : 'Make six colours that stay at least 0.08 apart for normal, deuteranope and protanope viewers. Click to set six colours and the deuteranope view, then find a rule that passes.' }}
        onSelect={onSelect} onLock={(i) => dispatch({ type: 'lock', index: i, at: now() })} onShuffle={shuffle}
        onChallenge={() => { if (!challengeDone) { if (r.rule === 'accent') recipe({ rule: 'value-plan', n: 6 }, 'Challenge: six colours'); else if (r.n !== 6) recipe({ n: 6 }, 'Challenge: six colours'); dispatch({ type: 'vision', vision: 'deutan' }) } }} />

      {whisper ? <div className="whisper glass" role="status" style={{ left: area.x + area.w / 2, top: area.y + 44 }}>{whisper.text}</div> : null}
      {toast ? <div className="toast" role="status">{toast.text}</div> : null}
      <input ref={fileInput} type="file" accept=".json,.gpl,.txt,.css,.scss,.hex,text/plain,application/json" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) openFile(f); e.target.value = '' }} />

      {exporting ? <ExportDialog palette={{ name: palette.name, colors, gamut }} gradient={grade.settings} onRename={(name) => dispatch({ type: 'rename', name, at: now() })} recipe={r} locked={palette.locked} {...(cmykOf ? { cmyk: cmykOf } : {})} onClose={() => setExporting(false)} onStatus={status} /> : null}
      {confirm ? (
        <Dialog title="Replace your colours?" onClose={() => setConfirm(null)} actions={<>
          <button type="button" onClick={() => setConfirm(null)}>Keep them</button>
          <button type="button" className="primary" onClick={() => { const run = confirm.run; setConfirm(null); run() }}>Replace</button>
        </>}>
          <p className="note">These colours came from a file or a paste. A rule makes new colours in their place. Lock the ones you want to keep first, or press Undo (⌘Z) afterwards.</p>
        </Dialog>
      ) : null}
      {help ? <HelpDialog version={__APP_VERSION__} onClose={() => setHelp(false)} onQuickStart={() => { setHelp(false); setQuick(true) }} /> : null}
      {quick ? <QuickStart onClose={() => { setQuick(false); try { localStorage.setItem(SEEN_KEY, '1') } catch { /* private mode */ } }} /> : null}
      <TooltipLayer />
    </div>
  )
}
