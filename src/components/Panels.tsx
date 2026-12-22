// The floating glass panels: the top bar (brand, views, looks, mode), the inspector (rule, settings, reasons, strips,
// print, log) and the dock (the palette itself, Shuffle and the challenge). Swatches always sit on opaque fills.
import { useEffect, useState, type ReactNode } from 'react'
import { CHORDS, DEFAULT_PATH, RATIO_PRESETS, RULE_NAMES, type ChordType, type Gamut, type RatioId, type Reason, type Recipe, type Rule, type Swatch, type Vision } from '../engine'
import { SwatchBar, type Achieved } from './Swatches'
import type { PrintCheck } from '../lib/print'
import { PROFILES, type PrintProfile } from '../lib/print-profiles'
import type { LogEntry, Mode, View } from '../state'
import { cssOf, type Look } from '../views/raster'
import { HexField, Menu, Seg, Slider, Switch } from './controls'
import { MoodPad } from './MoodPad'
import { arrowTo } from '../lib/keys'
import { defaultDark, defaultLight, defaultStrength, usesHue, usesLightDark } from '../lib/recipe-defaults'

const VIEWS: { value: View; label: string; key: string; tip: string }[] = [
  { value: 'explore', label: 'Explore', key: '1', tip: 'Step inside colour: the solid of every colour in seven models. Cut it, scan it, hover to read any colour, click to keep it.' },
  { value: 'garden', label: 'Garden', key: '2', tip: 'Grow palettes: tap the child you like, or split one colour into two, four, eight.' },
  { value: 'room', label: 'Room', key: '3', tip: 'The screen becomes one colour. Drag to change it, and try experiments your own eyes run.' },
  { value: 'grow', label: 'Grow', key: '4', tip: 'Your palette, living: growth patterns paint with it at its shares.' },
  { value: 'previews', label: 'Previews', key: '5', tip: 'The palette in use: a painting, an interface, a chart, a pattern, a contrast grid and print.' },
  { value: 'bench', label: 'Bench', key: '6', tip: 'Each colour with its own value series, light to dark. Click a step to swap it in.' },
]

const VISIONS: { value: Vision; label: string; tip: string }[] = [
  { value: 'normal', label: 'Normal', tip: 'Normal colour vision.' },
  { value: 'deutan', label: 'Deutan', tip: 'Deuteranopia (no working green cones). Deutan types, most of them milder, are the most common colour-vision deficiency. A simulation of which colours can be confused, not a picture of what a person sees.' },
  { value: 'protan', label: 'Protan', tip: 'Protanopia (no red cones): reds also look darker.' },
  { value: 'tritan', label: 'Tritan', tip: 'Tritanopia (no blue cones), rare: blues and greens merge, and so do yellows and violet-pinks.' },
]

/** What the screen shows: true colour, values only (squint) or one colour-vision simulation. One menu for all of them. */
type See = 'colour' | 'values' | Exclude<Vision, 'normal'>
const SEE: { value: See; label: string; tip: string }[] = [
  { value: 'colour', label: 'Colour', tip: 'True colour.' },
  { value: 'values', label: 'Values', tip: 'Squint: every colour as the grey of its value, and the picture softened, the way painters squint to judge values. Colours that merge here make shapes with weak edges.' },
  ...VISIONS.filter((v) => v.value !== 'normal').map((v) => ({ value: v.value as See, label: v.label, tip: v.tip })),
]
/** Who the colours are for: a normal screen, a wide-gamut screen or a printing press. Sets the wall in every view. */
type For = 'srgb' | 'p3' | 'cmyk'

/** A menu that looks like a pill: a native select (keyboard, screen readers and phones all know it) with its label. */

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
  sheet: boolean
  onSheet: () => void
}) {
  const see: See = props.look.squint ? 'values' : props.look.vision === 'normal' ? 'colour' : props.look.vision
  const forValue: For = props.mode === 'cmyk' ? 'cmyk' : props.gamut
  const seeTip = SEE.find((o) => o.value === see)?.tip ?? ''
  const forTip = forValue === 'cmyk'
    ? 'For print: the wall is what a standard offset press can print, from Fogra’s reference data. Each colour gets its inks.'
    : forValue === 'p3'
      ? `For wide screens (Display P3): about a third more colour, mostly vivid greens and cyans.${props.p3Screen ? '' : ' Your screen shows only sRGB, so P3 colours look clipped here.'} Hex formats get the nearest sRGB colour.`
      : 'For screens (sRGB): what almost every screen shows.'
  return (
    <header className="topbar">
      <div className="glass pill brand">
        <h1>Color Studio</h1>
        <button type="button" className="icon" onClick={props.onHelp} data-tip="Shortcuts, the words, and how sure each reason is" data-key="?" aria-label="Help">?</button>
      </div>
      <div className="glass pill stagebar views">
        <div className="seg" role="tablist" aria-label="View" onKeyDown={(e) => arrowTo(e, (i) => { const v = VIEWS[i]; if (v) props.onView(v.value) })}>
          {VIEWS.map((v) => (
            <button key={v.value} type="button" role="tab" aria-selected={props.view === v.value} aria-controls="stage" tabIndex={props.view === v.value ? 0 : -1} aria-keyshortcuts={v.key} data-tip={v.tip} data-key={v.key} onClick={() => props.onView(v.value)}>
              {v.label}
            </button>
          ))}
        </div>
      </div>
      <div className="glass pill stagebar looks">
        <Menu<See> label="See as" prefix="See" icon="◐" value={see} options={SEE} tip={`See as. ${seeTip}`} shortcut="S, V"
          onChange={(v) => { if (v === 'values') { props.onVision('normal'); props.onSquint(true) } else { props.onSquint(false); props.onVision(v === 'colour' ? 'normal' : v) } }} />
        <Menu<For> label="Made for" prefix="For" value={forValue} tip={forTip}
          options={[{ value: 'srgb', label: 'Screen' }, { value: 'p3', label: 'Wide screen' }, { value: 'cmyk', label: 'Print' }]}
          onChange={(v) => { if (v === 'cmyk') props.onMode('cmyk'); else { if (props.mode !== 'rgb') props.onMode('rgb'); if (props.gamut !== v) props.onGamut(v) } }} />
      </div>
      <div className="glass pill stagebar end">
        {props.canUndo || props.canRedo ? <>
          <button type="button" className="icon" disabled={!props.canUndo} onClick={props.onUndo} data-tip={props.canUndo ? 'Undo' : 'Nothing to undo'} data-key="⌘Z" aria-label="Undo">↶</button>
          <button type="button" className="icon" disabled={!props.canRedo} onClick={props.onRedo} data-tip={props.canRedo ? 'Redo' : 'Nothing to redo'} data-key="⇧⌘Z" aria-label="Redo">↷</button>
        </> : null}
        <button type="button" className="quiet" onClick={props.onOpen} data-tip="Open a palette file, GIMP palette or text with hex codes. You can also paste or drop one anywhere." data-key="⌘O">Open</button>
        <button type="button" className="quiet" onClick={props.onShare} data-tip="Copy a link that opens this palette, with its recipe">Share</button>
        <button type="button" className="primary" onClick={props.onExport} data-tip="CSS, Tailwind, design tokens, Adobe swatches, GIMP, SVG and PNG cards" data-key="⌘E">Export</button>
        <button type="button" className={props.sheet ? 'icon sheet-btn on' : 'icon sheet-btn'} aria-pressed={props.sheet} onClick={props.onSheet} aria-label="Recipe and checks" data-tip={props.sheet ? 'Close the recipe and checks' : 'The recipe, why it works, the checks and the log'}>☰</button>
      </div>
    </header>
  )
}

const RULES: { value: Rule; label: string; who: string; tip: string }[] = [
  { value: 'value-plan', label: 'Value plan', who: 'Any', tip: 'Value carries shape and depth, so values are planned first and step evenly from light to dark. Hues turn by the golden angle, or stay in the hue families you set.' },
  { value: 'sunflower', label: 'Sunflower', who: 'Generative', tip: 'Hues spread like seeds in a sunflower head: each turned 137.5° from the last, with no clumps.' },
  { value: 'harmony', label: 'Harmony', who: 'Tradition', tip: 'Colour-wheel schemes, built in OKLCH with even values. Similar hues with a clear light–dark step have the most evidence behind them.' },
  { value: 'value-series', label: 'Value series', who: 'Painters', tip: 'One hue in even value steps, light to dark, with warm lights and cool shadows.' },
  { value: 'accent', label: 'Accent set', who: 'Designers', tip: 'Quiet tinted neutrals, a main colour and one loud accent opposite in hue. Text passes AAA.' },
  { value: 'data', label: 'Chart colours', who: 'Data', tip: 'Categorical colours picked to stay apart for red–green colour-blind viewers too, or ordered ramps.' },
  { value: 'mood', label: 'Mood flow', who: 'Feeling', tip: 'Draw a path through how colours read: cool to warm, light to heavy, passive to active (the three scales of Ou et al. 2018). The colours follow it in order, like a film’s colour script.' },
  { value: 'chord', label: 'Chord', who: 'Music', tip: 'A chord as colours: the bass note is the darkest, each note up is lighter (people match higher pitch to lighter colours). Hue as the note name is an analogy.' },
]
/** Switching rule: a value series wants at least 5 steps, and a chord starts with as many colours as it has notes. */
const ruleStart = (rule: Rule, r: Recipe): Partial<Recipe> => ({
  rule,
  ...(rule === 'value-series' && r.n < 5 ? { n: 7 } : {}),
  ...(rule === 'chord' && r.rule !== 'chord' ? { n: CHORDS[r.chord ?? 'major'].steps.length } : {}),
  ...(rule === 'mood' && r.rule !== 'mood' ? { n: Math.max(5, r.n) } : {}),
})

const GRADE_TIP: Record<Reason['grade'], string> = {
  A: 'Grade A: several studies or a firm basis in vision science agree.',
  B: 'Grade B: one or two good studies, often with a narrow group of people.',
  C: 'Grade C: practice and theory, little direct testing.',
  standard: 'A standard measure (WCAG, CSS Color 4), not a study.',
  maths: 'Maths: a property of the method, not a claim about beauty.',
  tradition: 'Tradition: a rule of thumb that no study supports.',
}
const GRADE_LABEL: Record<Reason['grade'], string> = { A: 'A', B: 'B', C: 'C', standard: 'Standard', maths: 'Maths', tradition: 'Tradition' }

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
        <div className="rules" role="radiogroup" aria-label="Rule" onKeyDown={(e) => arrowTo(e, (i) => { const x = RULES[i]; if (x) props.onRecipe(ruleStart(x.value, r), `Rule: ${x.label}`) })}>
          {RULES.map((x) => (
            <button key={x.value} type="button" role="radio" aria-checked={r.rule === x.value} tabIndex={r.rule === x.value ? 0 : -1} className="rule" data-tip={x.tip} onClick={() => props.onRecipe(ruleStart(x.value, r), `Rule: ${x.label}`)}>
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
              { value: 'complementary', label: 'Opposite', tip: 'Opposite hues in OKLCH (red’s opposite is teal). Good for emphasis. Strong opposites were rated less harmonious. Muted opposites lose less. One large Budapest study rated near-opposite pairs well.' },
              { value: 'split', label: 'Split', tip: 'One hue and the two beside its opposite. Tradition; not tested as a set.' },
              { value: 'triad', label: 'Triad', tip: 'Three hues 120° apart. Tradition. In two screen studies, triads were rated lower than neighbouring hues (Szabó 2010; Ou 2011).' },
              { value: 'square', label: 'Square', tip: 'Four hues 90° apart. Tradition; not tested as a set.' },
            ]} />
          </div>
        ) : null}
        {r.rule === 'mood' ? (
          <MoodPad path={r.path ?? DEFAULT_PATH} colors={props.colors} gamut={props.gamut} onPath={(path, text) => props.onRecipe({ path }, text)} />
        ) : null}
        {r.rule === 'chord' ? (
          <>
            <div className="field"><span className="flabel dotted" data-tip="Which notes sound together. The colours follow: one colour per note, the bass darkest.">Chord</span>
              <select aria-label="Chord" value={r.chord ?? 'major'} onChange={(e) => { const chord = e.target.value as ChordType; props.onRecipe({ chord, n: CHORDS[chord].steps.length, inversion: 0 }, `Chord: ${CHORDS[chord].name}`); e.currentTarget.blur() }}>
                {(Object.keys(CHORDS) as ChordType[]).map((k) => <option key={k} value={k}>{CHORDS[k].name}</option>)}
              </select>
            </div>
            <div className="field"><span className="flabel dotted" data-tip="How the 12 notes go round the hue wheel, 30° each. An analogy, not a finding.">Notes round the wheel</span>
              <Seg label="Notes round the wheel" full value={r.circle ?? 'fifths'} onChange={(circle) => props.onRecipe({ circle }, circle === 'fifths' ? 'Notes: circle of fifths' : 'Notes: one semitone per 30°')} options={[
                { value: 'fifths', label: 'Circle of fifths', tip: 'Scriabin’s order: notes a fifth apart are neighbouring hues, so related notes look related.' },
                { value: 'chromatic', label: 'Semitones', tip: 'One semitone per 30°, in pitch order. Simple, but every chord becomes a wide wheel scheme.' },
              ]} />
            </div>
            <div className="field"><span className="flabel dotted" data-tip="Which note is the bass, so the darkest colour. Inverting a chord moves its lowest note up an octave.">Inversion</span>
              <Seg label="Inversion" full value={Math.min(r.inversion ?? 0, CHORDS[r.chord ?? 'major'].steps.length - 1)} onChange={(inversion) => props.onRecipe({ inversion }, inversion ? `Inversion ${inversion}` : 'Root position')}
                options={CHORDS[r.chord ?? 'major'].steps.map((_, k) => ({ value: k, label: k === 0 ? 'Root' : k === 1 ? '1st' : k === 2 ? '2nd' : '3rd', tip: k === 0 ? 'The root is the bass, the darkest colour.' : `Another note is the bass, so another hue is the darkest.` }))} />
            </div>
          </>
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
        {r.rule === 'mood' ? null : <Slider label="Muted to vivid" value={Math.round((r.strength ?? defaultStrength(r)) * 100)} min={10} max={100} step={1} onChange={(v) => props.onRecipe({ strength: v / 100 }, `Strength: ${v} % of the wall`)} format={(v) => `${v} %`} tip="How much of the most chroma each colour may use. At 100 % colours reach the wall, except very light and very dark ones, which stay more muted." />}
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
  shares: readonly number[]
  ratio: RatioId | null
  achieved: Achieved | null
  onShares: (shares: readonly number[], ratio: RatioId | null, text: string, group?: string) => void
  onSelect: (i: number) => void
  onLock: (i: number) => void
  onRemove: (i: number) => void
  onHex: (hex: string) => boolean
  onShuffle: () => void
  onChallenge: () => void
  onRecipe: () => void
  /** Hand changes since the recipe last made these colours. */
  changes: number
}) {
  // Shares nobody set are equal: the menu says Equal, and Custom appears only for shares you dragged.
  const even = props.shares.every((x) => Math.abs(x - 1 / props.shares.length) < 0.005)
  const ratioValue: RatioId | 'custom' = props.ratio ?? (even ? 'equal' : 'custom')
  const presets: { value: RatioId | 'custom'; label: string }[] = [
    ...RATIO_PRESETS.map((p) => ({ value: p.id, label: p.label })),
    ...(ratioValue === 'custom' ? [{ value: 'custom' as const, label: 'Custom' }] : []),
  ]
  const preset = RATIO_PRESETS.find((p) => p.id === ratioValue)
  return (
    <section className="glass dock" aria-label="Palette">
      <SwatchBar colors={props.colors} locked={props.locked} selected={props.selected} shares={props.shares} look={props.look} gamut={props.gamut}
        print={props.print} achieved={props.achieved} onShares={props.onShares} onSelect={props.onSelect} onLock={props.onLock} onRemove={props.onRemove} />
      <div className="dock-side">
        <div className="dock-row">
          <HexField value={props.colors[props.selected]?.hex ?? '#000000'} label={`Hex code of ${props.colors[props.selected]?.name ?? 'the selected colour'}`} onSet={props.onHex} />
          {/* Phones: the selected swatch is too narrow for a × beside its lock, so Remove sits here. */}
          <button type="button" className="icon dock-remove" disabled={props.colors.length <= 2} onClick={() => props.onRemove(props.selected)}
            aria-label={`Remove ${props.colors[props.selected]?.name ?? 'the selected colour'}`} data-tip={props.colors.length <= 2 ? 'A palette needs at least two colours' : 'Remove the selected colour. Undo brings it back.'}>×</button>
          <Menu<RatioId | 'custom'> label="Shares" value={ratioValue} options={presets}
            tip={preset ? `Shares: ${preset.note}${preset.grade === 'tradition' ? ' (Tradition, not a lab finding.)' : ''}` : 'Shares you set by dragging the seams. Pick a preset to set them all at once.'}
            onChange={(v) => { if (v === 'custom') return; const p = RATIO_PRESETS.find((r) => r.id === v); if (p) props.onShares(p.make(props.colors.map((c) => c.lch)), p.id, `Shares: ${p.label}`) }} />
          <button type="button" className="chip recipe-chip" onClick={props.onRecipe} data-tip={props.changes
            ? `The rule made these colours, then you changed them ${props.changes === 1 ? 'once' : `${props.changes} times`} (drags, picks, kept colours). Locked colours stay; Shuffle remakes the rest from the rule. Click to open the recipe.`
            : 'The recipe: rule, seed and settings. The same recipe always gives the same palette, in every app that uses the engine. Click to open it.'}>{RULE_NAMES[props.recipe.rule]} · {props.recipe.seed}{props.changes ? ` · ${props.changes} change${props.changes === 1 ? '' : 's'}` : ''}</button>
        </div>
        <button type="button" className={props.challenge.done ? 'chip challenge done' : 'chip challenge'} onClick={props.onChallenge} data-tip={props.challenge.tip}>{props.challenge.done ? '✓ ' : '◎ '}{props.challenge.label}</button>
        <button type="button" className="primary shuffle" onClick={props.onShuffle} data-tip="A new seed for every unlocked colour" data-key="Space" aria-keyshortcuts="Space">Shuffle</button>
      </div>
    </section>
  )
}
