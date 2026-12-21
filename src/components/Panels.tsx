// The floating glass panels: the top bar (brand, views, looks, mode), the inspector (rule, settings, reasons, strips,
// print, log) and the dock (the palette itself, Shuffle and the challenge). Swatches always sit on opaque fills.
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { contrastRatio, parseHex, RULE_NAMES, textOn, valueOf, type Gamut, type Reason, type Recipe, type Rule, type Swatch, type Vision } from '../engine'
import type { PrintCheck } from '../lib/print'
import { PROFILES, type PrintProfile } from '../lib/print-profiles'
import type { LogEntry, Mode, View } from '../state'
import { cssOf, type Look } from '../views/raster'
import { Seg, Slider, Switch } from './controls'
import { arrowTo } from '../lib/keys'
import { swatchRows } from '../lib/layout'
import { defaultDark, defaultLight, defaultStrength, usesHue, usesLightDark } from '../lib/recipe-defaults'

const VIEWS: { value: View; label: string; key: string; tip: string }[] = [
  { value: '3d', label: '3D', key: '1', tip: 'The solid of every colour the gamut can show, lightness up. Drag a bead to move a colour; drag elsewhere to turn.' },
  { value: 'top', label: 'Top', key: '2', tip: 'Looking down the lightness axis: the hue wheel at the selected colour’s value. Drag a bead to change hue and chroma.' },
  { value: 'side', label: 'Side', key: '3', tip: 'A slice through one hue: value up, chroma out. Drag a bead to change value and chroma; the wall is the most this hue can show.' },
  { value: 'previews', label: 'Previews', key: '4', tip: 'The palette in use: a painting, an interface, a chart, a pattern, a contrast grid and print.' },
  { value: 'bench', label: 'Bench', key: '5', tip: 'Each colour with its own value series, light to dark. Click a step to swap it in.' },
]

const VISIONS: { value: Vision; label: string; tip: string }[] = [
  { value: 'normal', label: 'Normal', tip: 'Normal colour vision.' },
  { value: 'deutan', label: 'Deutan', tip: 'Deuteranopia (no working green cones). Deutan types, most of them milder, are the most common colour-vision deficiency. A simulation of which colours can be confused, not a picture of what a person sees.' },
  { value: 'protan', label: 'Protan', tip: 'Protanopia (no red cones): reds also look darker.' },
  { value: 'tritan', label: 'Tritan', tip: 'Tritanopia (no blue cones), rare: blues and greens, yellows and pinks merge.' },
]

export function TopBar(props: {
  view: View
  onView: (v: View) => void
  look: Look
  onSquint: (on: boolean) => void
  onVision: (v: Vision) => void
  mode: Mode
  onMode: (m: Mode) => void
  gamut: Gamut
  onGamut: (g: Gamut) => void
  p3Screen: boolean
  canUndo: boolean
  canRedo: boolean
  onUndo: () => void
  onRedo: () => void
  onOpen: () => void
  onShare: () => void
  onExport: () => void
  onHelp: () => void
}) {
  return (
    <header className="topbar">
      <div className="glass pill brand">
        <div>
          <div className="kicker">Palettes with reasons</div>
          <h1>Color Studio</h1>
        </div>
        <button type="button" className="icon" onClick={props.onHelp} data-tip="Shortcuts, what the views show and what the grades mean" data-key="?" aria-label="Help">?</button>
      </div>
      <div className="glass pill stagebar">
        <div className="seg" role="tablist" aria-label="View" onKeyDown={(e) => arrowTo(e, (i) => { const v = VIEWS[i]; if (v) props.onView(v.value) })}>
          {VIEWS.map((v) => (
            <button key={v.value} type="button" role="tab" aria-selected={props.view === v.value} aria-controls="stage" tabIndex={props.view === v.value ? 0 : -1} aria-keyshortcuts={v.key} data-tip={v.tip} data-key={v.key} onClick={() => props.onView(v.value)}>
              {v.label}<span className="key" aria-hidden="true">{v.key}</span>
            </button>
          ))}
        </div>
      </div>
      <div className="glass pill stagebar">
        <button type="button" aria-pressed={props.look.squint} className={props.look.squint ? 'toggle on' : 'toggle'} onClick={() => props.onSquint(!props.look.squint)} data-tip="Squint: every colour as the grey of the same value. If two colours merge here, a shape made of them will have a weak edge." data-key="V">
          Squint<span className="key" aria-hidden="true">V</span>
        </button>
        <Seg label="Colour vision" value={props.look.vision} options={VISIONS} onChange={props.onVision} />
      </div>
      <div className="glass pill stagebar">
        <Seg label="Colour model" value={props.mode} onChange={props.onMode} options={[
          { value: 'rgb', label: 'RGB', tip: 'Colours for screens: the wall is what a screen can show.' },
          { value: 'cmyk', label: 'CMYK', tip: 'Colours for print: the wall is what a standard offset press can print (and your screen can show), from Fogra’s reference data. Each colour gets its inks.' },
        ]} />
        {props.mode === 'rgb' ? (
          <Seg label="Gamut" value={props.gamut} onChange={props.onGamut} options={[
            { value: 'srgb', label: 'sRGB', tip: 'The standard web gamut: almost every screen shows it.' },
            { value: 'p3', label: 'P3', tip: props.p3Screen ? 'Display P3: about a third more colour, most of it in vivid greens and cyans. Your screen shows it. CSS, Tailwind 4, design tokens and the palette file keep P3 colours; hex formats get the nearest sRGB colour.' : 'Display P3: about a third more colour, most of it in vivid greens and cyans. Your screen shows only sRGB, so P3 colours look clipped here. CSS, Tailwind 4, design tokens and the palette file keep them; hex formats get the nearest sRGB colour.' },
          ]} />
        ) : null}
      </div>
      <div className="glass pill stagebar end">
        <button type="button" className="icon" disabled={!props.canUndo} onClick={props.onUndo} data-tip={props.canUndo ? 'Undo' : 'Nothing to undo'} data-key="⌘Z" aria-label="Undo">↶</button>
        <button type="button" className="icon" disabled={!props.canRedo} onClick={props.onRedo} data-tip={props.canRedo ? 'Redo' : 'Nothing to redo'} data-key="⇧⌘Z" aria-label="Redo">↷</button>
        <button type="button" onClick={props.onOpen} data-tip="Open a palette file, GIMP palette or text with hex codes. You can also paste or drop one anywhere." data-key="⌘O">Open</button>
        <button type="button" onClick={props.onShare} data-tip="Copy a link that opens this palette, with its recipe">Share</button>
        <button type="button" className="primary" onClick={props.onExport} data-tip="CSS, Tailwind, design tokens, Adobe swatches, GIMP, SVG and PNG cards" data-key="⌘E">Export</button>
      </div>
    </header>
  )
}

const RULES: { value: Rule; label: string; who: string; tip: string }[] = [
  { value: 'value-plan', label: 'Value plan', who: 'Any', tip: 'Value carries shape and depth, so values are planned first and step evenly from light to dark. Hues turn by the golden angle, or stay in the hue families you set.' },
  { value: 'sunflower', label: 'Sunflower', who: 'Generative', tip: 'Hues spread like seeds in a sunflower head: each turned 137.5° from the last, with no clumps.' },
  { value: 'harmony', label: 'Harmony', who: 'Tradition', tip: 'Colour-wheel schemes, built in OKLCH with even values. Similar hues with a clear light–dark step have the most evidence behind them.' },
  { value: 'value-series', label: 'Value series', who: 'Painters', tip: 'One hue in even value steps, light to dark, with warm lights and cool shadows.' },
  { value: 'accent', label: 'Accent set', who: 'Designers', tip: 'Calm tinted neutrals, a main colour and one loud accent opposite in hue. Text passes AAA.' },
  { value: 'data', label: 'Chart colours', who: 'Data', tip: 'Categorical colours picked to stay apart for red–green colour-blind viewers too, or ordered ramps.' },
]

const GRADE_TIP: Record<Reason['grade'], string> = {
  A: 'Grade A: several studies or a firm basis in vision science agree.',
  B: 'Grade B: one or two good studies, often with a narrow group of people.',
  C: 'Grade C: practice and theory, little direct testing.',
  standard: 'A standard measure (WCAG, CSS Color 4), not a study.',
  maths: 'Maths: a property of the method, not a claim about beauty.',
  tradition: 'Tradition: a rule of thumb with no study behind it.',
}
const GRADE_LABEL: Record<Reason['grade'], string> = { A: 'A', B: 'B', C: 'C', standard: 'Std', maths: 'Maths', tradition: 'Trad' }

export interface TryThis { label: string; tip: string; run: () => void }

function Section(props: { title: string; tip?: string; right?: ReactNode; children: ReactNode }) {
  return (
    <section className="isec">
      <h2 className="sec"><span className={props.tip ? 'dotted' : undefined} data-tip={props.tip}>{props.title}</span>{props.right}</h2>
      {props.children}
    </section>
  )
}

export function Inspector(props: {
  recipe: Recipe
  onRecipe: (patch: Partial<Recipe>, text?: string) => void
  reasons: readonly Reason[]
  ruleNote: { sentence: string; grade: Reason['grade'] }
  tries: Partial<Record<Reason['id'], TryThis>>
  colors: readonly Swatch[]
  look: Look
  gamut: Gamut
  mode: Mode
  profile: PrintProfile
  onProfile: (p: PrintProfile) => void
  print: PrintCheck | null
  printState: 'idle' | 'loading' | 'ready' | 'error'
  printError: string
  onRetryPrint: () => void
  onFitPrint: () => void
  log: readonly LogEntry[]
  quiet: boolean
  onQuiet: (q: boolean) => void
  onPick: (i: number) => void
  /** Narrow windows: the inspector is a sheet that folds down to its title so the stage gets the room. */
  open: boolean
  onToggle: () => void
}) {
  const r = props.recipe
  // The log's ages tick from a clock kept in state, so rendering stays pure.
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), 10_000); return () => clearInterval(id) }, [])
  const ago = (t: number) => { const s = Math.max(0, Math.round((now - t) / 1000)); return s < 10 ? 'now' : s < 60 ? `${s} s` : `${Math.round(s / 60)} min` }
  const lightDark = usesLightDark(r)
  const deutan: Look = { vision: props.look.vision === 'normal' ? 'deutan' : props.look.vision, squint: false }
  return (
    <aside className={props.open ? 'glass inspector' : 'glass inspector closed'} aria-label="Inspector">
      <button type="button" className="sheet-toggle" aria-expanded={props.open} onClick={props.onToggle} data-tip={props.open ? 'Fold the sheet down to see more of the stage' : 'Open the rule, the checks and the log'}>
        <span className="grabber" aria-hidden="true" />{props.open ? 'Recipe and checks' : `Recipe and checks · ${RULE_NAMES[r.rule]}`}
      </button>
      <div className="sheet-body">
      {props.mode === 'cmyk' ? (
        <Section title="Print" tip="CMYK from Fogra’s measured reference data for offset presses. The wall in every view is now what the press can print.">
          <select aria-label="Print condition" value={props.profile.id} onChange={(e) => { props.onProfile(PROFILES.find((p) => p.id === e.target.value) ?? PROFILES[0]!); e.currentTarget.blur() }} data-tip={props.profile.note}>
            {PROFILES.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
          <p className="badge-note">Approximate. Based on {props.profile.short} reference data. Proof with your printer’s profile.</p>
          {props.printState === 'loading' ? <p className="note">Building the print model from {props.profile.file}…</p> : null}
          {props.printState === 'error' ? <p className="note warn">{props.printError} <button type="button" className="linkish" onClick={props.onRetryPrint}>Try again</button></p> : null}
          {props.print ? (
            <>
              <div className="grp print-grp">
                {props.colors.map((s, i) => {
                  const p = props.print?.colors[i]
                  if (!p) return null
                  return (
                    <button key={i} type="button" className="print-line" onClick={() => props.onPick(i)} data-tip={p.fits ? `${s.name} prints as shown (ΔE2000 ${p.shift.toFixed(1)}). Total ink ${Math.round(p.cmyk.reduce((a, b) => a + b, 0) * 100)} %.` : `${s.name} is outside what the press can print; it would print as the right-hand chip (ΔE2000 ${p.shift.toFixed(1)}). Fit to print moves it inside: same hue, less chroma.`}>
                      <span className="sw2" style={{ background: cssOf(s, props.look, props.gamut) }} />
                      <span className="sw2" style={{ background: p.printedHex }} />
                      <span className="pl-name">{s.name}</span>
                      <span className="num pl-ink">C {Math.round(p.cmyk[0] * 100)} M {Math.round(p.cmyk[1] * 100)} Y {Math.round(p.cmyk[2] * 100)} K {Math.round(p.cmyk[3] * 100)}</span>
                      {p.fits ? null : <span className="flag">⚠︎</span>}
                    </button>
                  )
                })}
              </div>
              <div className="actions-row">
                <button type="button" disabled={props.print.colors.every((c) => c.fits)} onClick={props.onFitPrint} data-tip={props.print.colors.every((c) => c.fits) ? 'Every colour already prints.' : 'Move each colour the press cannot print inside its range: same hue, less chroma. Colours darker than the press black get a little lighter.'}>Fit all to print</button>
              </div>
            </>
          ) : null}
        </Section>
      ) : null}

      <Section title="Rule" tip="How the palette is made. Most rules plan value first, then hue, then chroma as a share of what the wall allows.">
        <div className="rules" role="radiogroup" aria-label="Rule" onKeyDown={(e) => arrowTo(e, (i) => { const x = RULES[i]; if (x) props.onRecipe({ rule: x.value, ...(x.value === 'value-series' && r.n < 5 ? { n: 7 } : {}) }, `Rule: ${x.label}`) })}>
          {RULES.map((x) => (
            <button key={x.value} type="button" role="radio" aria-checked={r.rule === x.value} tabIndex={r.rule === x.value ? 0 : -1} className="rule" data-tip={x.tip} onClick={() => props.onRecipe({ rule: x.value, ...(x.value === 'value-series' && r.n < 5 ? { n: 7 } : {}) }, `Rule: ${x.label}`)}>
              <b>{x.label}</b><span>{x.who}</span>
            </button>
          ))}
        </div>
        <p className="note rule-note"><GradeChip grade={props.ruleNote.grade} /> {props.ruleNote.sentence}</p>
      </Section>

      <Section title="Settings">
        {r.rule !== 'accent' ? <Slider label="Colours" value={r.n} min={2} max={r.rule === 'value-series' ? 15 : 12} step={1} onChange={(n) => props.onRecipe({ n }, `Colours: ${n}`)} tip="How many colours. Fewer colours are easier to tell apart." /> : null}
        {r.rule === 'value-plan' ? (
          <div className="field"><span className="flabel dotted" data-tip="How many hue families. On Adobe Kuler, themes with 2 or 3 hues were rated best (O'Donovan et al. 2011).">Hue families</span>
            <Seg label="Hue families" value={r.families ?? 0} onChange={(f) => props.onRecipe(f ? { families: f } : { families: undefined }, f ? `Hue families: ${f}` : 'Hue families: one per colour')} options={[
              { value: 0, label: 'Each', tip: 'Every colour gets its own hue, a golden angle from the last' },
              { value: 1, label: '1', tip: 'One hue family: every colour shares a hue and differs in value and chroma' },
              { value: 2, label: '2', tip: 'Two hue families, shared out across the values' },
              { value: 3, label: '3', tip: 'Three hue families, shared out across the values' },
            ]} />
          </div>
        ) : null}
        {r.rule === 'harmony' ? (
          <div className="field"><span className="flabel">Scheme</span>
            <Seg label="Scheme" full value={r.scheme ?? 'analogous'} onChange={(scheme) => props.onRecipe({ scheme }, `Scheme: ${scheme}`)} options={[
              { value: 'analogous', label: 'Analogous', tip: 'Neighbouring hues (±30°, ±60°). Similar hues, with a clear light–dark step, are the best-supported harmony finding.' },
              { value: 'complementary', label: 'Compl.', tip: 'Opposite hues in OKLCH (red’s opposite is teal). Good for emphasis. Strong opposites were rated less harmonious. Muted opposites lose less. One large Budapest study rated near-opposite pairs well.' },
              { value: 'split', label: 'Split', tip: 'One hue and the two beside its opposite. Tradition; not tested as a set.' },
              { value: 'triad', label: 'Triad', tip: 'Three hues 120° apart. Tradition. In two screen studies, triads were rated lower than neighbouring hues (Szabó 2010; Ou 2011).' },
              { value: 'square', label: 'Square', tip: 'Four hues 90° apart. Tradition; not tested as a set.' },
            ]} />
          </div>
        ) : null}
        {r.rule === 'data' ? (
          <div className="field"><span className="flabel">Chart</span>
            <Seg label="Chart" full value={r.data ?? 'categorical'} onChange={(data) => props.onRecipe({ data }, `Chart: ${data}`)} options={[
              { value: 'categorical', label: 'Categories', tip: 'Different things: colours far apart, for red–green colour-blind viewers too.' },
              { value: 'sequential', label: 'Ordered', tip: 'Low to high: lightness steps one way, so order reads in grayscale.' },
              { value: 'diverging', label: 'Diverging', tip: 'Below and above a middle: two hues, light in the middle.' },
            ]} />
          </div>
        ) : null}
        {usesHue(r) ? (
          <div className="field">
            <Slider label="Base hue" value={Math.round(r.hue ?? -1) < 0 ? 0 : Math.round(r.hue ?? 0)} min={0} max={359} step={1} onChange={(hue) => props.onRecipe({ hue }, `Base hue: ${hue}°`)} format={(v) => (r.hue === undefined ? 'from seed' : `${v}°`)} tip="The hue everything is built from, in OKLCH degrees. Turn it and watch every colour turn with it." />
            {r.hue !== undefined ? <button type="button" className="linkish" onClick={() => props.onRecipe({ hue: undefined }, 'Base hue: from the seed')}>Let the seed pick</button> : null}
          </div>
        ) : null}
        {lightDark ? (
          <>
            <Slider label="Lightest value" value={Math.round(r.light ?? defaultLight(r))} min={50} max={99} step={1} onChange={(light) => props.onRecipe({ light }, `Lightest value: ${light}`)} tip="Value (CIELAB L*: 0 black, 100 white) of the lightest colour." />
            <Slider label="Darkest value" value={Math.round(r.dark ?? defaultDark(r))} min={5} max={60} step={1} onChange={(dark) => props.onRecipe({ dark }, `Darkest value: ${dark}`)} tip="Value of the darkest colour. A wide range from light to dark makes shapes read." />
          </>
        ) : null}
        <Slider label="Calm to vivid" value={Math.round((r.strength ?? defaultStrength(r)) * 100)} min={10} max={100} step={1} onChange={(v) => props.onRecipe({ strength: v / 100 }, `Strength: ${v} % of the wall`)} format={(v) => `${v} %`} tip="How much of the most chroma each colour may use. At 100 % colours reach the wall, except very light and very dark ones, which stay calmer." />
      </Section>

      <Section title="Why it works" tip="Each check with its source and how strong the evidence is. Hover a line for the source.">
        <ul className="reasons">
          {props.reasons.map((x) => {
            const t = props.tries[x.id]
            return (
              <li key={x.id} className={`reason ${x.verdict}`}>
                <span className="mark" aria-label={x.verdict}>{x.verdict === 'good' ? '✓' : x.verdict === 'fair' ? '~' : x.verdict === 'weak' ? '!' : 'i'}</span>
                <div>
                  <div className="rhead"><b>{x.label}</b> <span className="num">{x.text}</span> <GradeChip grade={x.grade} /></div>
                  <p data-tip={`${x.source}${x.population ? `. ${x.population}.` : ''}`}>{x.sentence}</p>
                  {t && (x.verdict === 'weak' || x.verdict === 'fair') ? <button type="button" className="try" onClick={t.run} data-tip={t.tip}>Try: {t.label}</button> : null}
                </div>
              </li>
            )
          })}
        </ul>
      </Section>

      <Section title={`Value, then as a ${deutan.vision === 'deutan' ? 'deuteranope' : deutan.vision === 'protan' ? 'protanope' : 'tritanope'} may see it`} tip="Top: each colour as its grey (the squint test). Colours that match there have the same value. Bottom: a colour-vision simulation. Colours that match there may be confused by those viewers.">
        <Strip colors={props.colors} look={{ vision: 'normal', squint: true }} gamut={props.gamut} />
        <Strip colors={props.colors} look={deutan} gamut={props.gamut} />
      </Section>

      <Section title="What changed" right={<Switch label="Quiet" checked={props.quiet} onChange={props.onQuiet} tip="Quiet: no messages over the stage; this log still records every change." />}>
        <div className="grp log">
          {props.log.length === 0 ? <div className="row"><span className="sub">Changes show up here.</span></div> : null}
          {props.log.slice(0, 8).map((e, i) => <div className="row" key={`${e.at}-${i}`}><span>{e.text}</span><span className="sub">{ago(e.at)}</span></div>)}
        </div>
      </Section>
      </div>
    </aside>
  )
}

function GradeChip({ grade }: { grade: Reason['grade'] }) {
  return <span className={`grade g-${grade}`} data-tip={GRADE_TIP[grade]}>{GRADE_LABEL[grade]}</span>
}

function Strip(props: { colors: readonly Swatch[]; look: Look; gamut: Gamut }) {
  return (
    <div className="strip" aria-hidden="true">
      {props.colors.map((s, i) => <span key={i} style={{ background: cssOf(s, props.look, props.gamut) }} />)}
    </div>
  )
}

export function Dock(props: {
  colors: readonly Swatch[]
  locked: readonly boolean[]
  selected: number
  look: Look
  gamut: Gamut
  recipe: Recipe
  print: PrintCheck | null
  challenge: { label: string; done: boolean; tip: string }
  onSelect: (i: number) => void
  onLock: (i: number) => void
  onShuffle: () => void
  onChallenge: () => void
}) {
  const n = props.colors.length
  // Rows from the room there is: a swatch needs about 88 px for a name such as "Terracotta", so a narrow dock or a
  // long palette goes onto two or three even rows instead of cutting names.
  const grid = useRef<HTMLDivElement>(null)
  const [room, setRoom] = useState(0)
  useEffect(() => {
    const el = grid.current
    if (!el) return
    const ro = new ResizeObserver(() => setRoom(el.clientWidth))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const rows = swatchRows(n, room)
  const cols = Math.ceil(n / rows)
  return (
    <section className="glass dock" aria-label="Palette">
      <div ref={grid} className={rows > 1 ? 'swatches rows' : 'swatches'} style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
        {props.colors.map((s, i) => {
          const rgb = parseHex(s.hex) ?? [0, 0, 0]
          const ink = textOn(rgb).rgb[0] > 0.5 ? '#fff' : '#000'
          const p = props.print?.colors[i]
          return (
            <div key={i} className={i === props.selected ? 'swatch on' : 'swatch'} style={{ background: cssOf(s, props.look, props.gamut), color: ink }}>
              <button type="button" className="pick" aria-pressed={i === props.selected} onClick={() => props.onSelect(i)} data-tip={`${s.name}${s.role ? `, ${s.role}` : ''}. Value ${Math.round(valueOf(s.lch))}, chroma ${s.lch.c.toFixed(2)}${Number.isFinite(s.lch.h) ? `, hue ${Math.round(s.lch.h)}°` : ''}. Contrast on white ${contrastRatio(rgb, [1, 1, 1]).toFixed(1)} : 1.`}>
                <span className="sname">{s.name}</span>
                <span className="shex num">{s.hex.toUpperCase()}</span>
                {p ? <span className="sink num">{p.cmyk.map((v) => Math.round(v * 100)).join(' ')}{p.fits ? '' : ' ⚠︎'}</span> : <span className="sink num">{s.role ?? `value ${Math.round(valueOf(s.lch))}`}</span>}
              </button>
              <button type="button" className={props.locked[i] ? 'lock on' : 'lock'} aria-pressed={!!props.locked[i]} aria-label={`${props.locked[i] ? 'Unlock' : 'Lock'} ${s.name}`} onClick={() => props.onLock(i)} data-tip={props.locked[i] ? 'Locked: Shuffle keeps this colour. Click to unlock.' : 'Lock this colour so Shuffle keeps it.'} data-key="L">
                {props.locked[i] ? '●' : '○'}
              </button>
            </div>
          )
        })}
      </div>
      <div className="dock-side">
        <div className="chips">
          <span className="chip" data-tip="The recipe: rule, seed and settings. The same recipe always gives the same palette, in every app that uses the engine.">{RULE_NAMES[props.recipe.rule]} · seed {props.recipe.seed}</span>
          <button type="button" className={props.challenge.done ? 'chip challenge done' : 'chip challenge'} onClick={props.onChallenge} data-tip={props.challenge.tip}>{props.challenge.done ? '✓ ' : '◎ '}{props.challenge.label}</button>
        </div>
        <button type="button" className="primary shuffle" onClick={props.onShuffle} data-tip="A new seed for every unlocked colour" data-key="Space" aria-keyshortcuts="Space">Shuffle <span className="kbd" aria-hidden="true">Space</span></button>
      </div>
    </section>
  )
}
