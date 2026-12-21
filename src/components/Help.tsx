// The ? dialog (shortcuts, the views, the grades, what is honest to claim) and the three-step quick start.
import { useState } from 'react'
import { Dialog } from './Overlay'
import { PRINT_NOTICE } from '../lib/print-profiles'

const SHORTCUTS: [string, string][] = [
  ['Space', 'Shuffle: a new seed for every unlocked colour'],
  ['L', 'Lock or unlock the selected colour'],
  ['[ and ]', 'Select the previous or next colour'],
  ['↑ ↓', 'Selected colour lighter or darker (value ±2)'],
  ['← →', 'Selected colour’s hue −5° or +5°'],
  ['Shift + ↑ ↓', 'Selected colour more or less chroma'],
  ['1 to 5', '3D, Top, Side, Previews, Bench'],
  ['V', 'Squint: every colour as the grey of its value, as a black-and-white photo shows it'],
  ['B', 'Next colour-vision simulation'],
  ['0', 'Reset the 3D camera'],
  ['⌘Z, ⇧⌘Z', 'Undo, redo'],
  ['⌘O, ⌘S, ⌘E', 'Open, save the palette file, export'],
  ['⌘V', 'Paste hex codes, a palette file or a Coolors link'],
  ['?', 'This help'],
]

export function HelpDialog(props: { version: string; onClose: () => void; onQuickStart: () => void }) {
  return (
    <Dialog title="Color Studio" wide onClose={props.onClose} actions={<><button type="button" onClick={props.onQuickStart} data-tip="The three-step tour from the first visit">Quick start</button><button type="button" className="primary" onClick={props.onClose} data-tip="Close help" data-key="Esc">Close</button></>}>
      <p className="note" style={{ marginTop: 0 }}>Version {props.version}. Make palettes that work and see why. Colours live in OKLab, a colour space built so that equal steps look about equal; lightness is up, hue goes around, chroma (colourfulness) goes out. The wall is the edge of what the chosen gamut, or a press, can show.</p>
      <h3 className="sec">Shortcuts</h3>
      <table><tbody>{SHORTCUTS.map(([k, d]) => <tr key={k}><td>{d}</td><td>{k}</td></tr>)}</tbody></table>
      <h3 className="sec">The words</h3>
      <table><tbody>
        <tr><td>Value</td><td>Lightness on a 0 (black) to 100 (white) scale: CIELAB L*, what a black-and-white photo shows, and about Munsell value × 10 (within about 1). Value carries form; plan it first.</td></tr>
        <tr><td>Looks like</td><td>Vivid colours look lighter than their value beside greys (the Helmholtz–Kohlrausch effect). “Looks like” estimates this (Fairchild &amp; Pirrotta 1991). Pure blue has value 32 but looks about 77. That is a rough estimate, because pure blue is more vivid than any colour tested, so the Bench marks it ≈. On a bright screen the effect can be larger. The Bench shows it when the two differ by 5 or more.</td></tr>
        <tr><td>Chroma</td><td>How colourful a colour is compared with a grey of the same value. Each value and hue can only hold so much: that limit is the wall.</td></tr>
        <tr><td>Hue</td><td>The angle around the lightness axis, in OKLCH degrees: about 30° red, 70° orange, 110° yellow, 150° green, 200° cyan, 265° blue, 330° magenta.</td></tr>
        <tr><td>Cusp</td><td>The value at which a hue can be most colourful. Yellow’s is light, blue’s is dark.</td></tr>
        <tr><td>Golden angle</td><td>137.5°, the turn between sunflower seeds. Spaced this way, hue angles never clump. It spreads them evenly; it does not make them prettier by itself.</td></tr>
        <tr><td>ΔE (OK)</td><td>How far apart two colours look, roughly. CSS Color 4 counts 0.02 as one just-noticeable step. Small marks need bigger steps.</td></tr>
        <tr><td>Contrast</td><td>WCAG 2.2 ratio, 1 to 21. Body text needs 4.5 : 1 (AA), large text and UI parts 3 : 1, AAA 7 : 1.</td></tr>
      </tbody></table>
      <h3 className="sec">How sure each reason is</h3>
      <table><tbody>
        <tr><td>A</td><td>Several studies, or a firm basis in vision science.</td></tr>
        <tr><td>B</td><td>One or two good studies, often with a narrow group of people (named in the tooltip).</td></tr>
        <tr><td>Std</td><td>A standard measure (WCAG, CSS Color 4), not a study.</td></tr>
        <tr><td>Maths</td><td>A property of the method, not a claim about beauty.</td></tr>
        <tr><td>Trad</td><td>Tradition: a rule of thumb with no study behind it.</td></tr>
      </tbody></table>
      <h3 className="sec">Honest limits</h3>
      <ul className="steps">
        <li>Colour-blind views simulate which colours can be confused (Viénot 1999, Brettel 1997). They are not a picture of what a person sees. They show the strongest form; most colour-blind people see a little more difference than this.</li>
        <li>No study can show that a palette is beautiful for everyone. The checks measure what can be measured: value structure, distinctness, colour-blind distinctness and contrast.</li>
        <li>CMYK is approximate: built from reference data for standard presses, not your printer. Ink numbers can differ from Illustrator’s: black can be made in many ways, and Illustrator may use another profile. Colours inside the press range should still print close to the same. Proof with your printer’s profile.</li>
      </ul>
      <p className="note">{PRINT_NOTICE} Colour maths: color-engine (MIT), shared with the other studios.</p>
    </Dialog>
  )
}

const STEPS = [
  { title: 'Shuffle', body: 'Shuffle makes a new palette: the button, or Space once this guide is closed. Lock a colour you like (L, or the circle on its swatch) and Shuffle keeps it.' },
  { title: 'Touch the wall', body: 'Drag a bead in 3D, Top or Side. Pull it outward and it stops at the wall: the most colour the chosen gamut, or a press in CMYK mode, can show at that value and hue.' },
  { title: 'See why', body: 'Why it works lists each check with its evidence. Press V to squint and B to see the palette as a colour-blind viewer might. Then Export.' },
]

export function QuickStart(props: { onClose: () => void }) {
  const [i, setI] = useState(0)
  const s = STEPS[i]!
  return (
    <Dialog title={`${i + 1} of 3 · ${s.title}`} onClose={props.onClose} actions={<>
      <button type="button" onClick={props.onClose} data-tip="Close the tour; it is in Help (?) any time" data-key="Esc">Skip</button>
      {i > 0 ? <button type="button" onClick={() => setI(i - 1)} data-tip="The step before">Back</button> : null}
      <button type="button" className="primary" onClick={() => (i < 2 ? setI(i + 1) : props.onClose())} data-tip={i < 2 ? 'The next step' : 'Close the tour and start'}>{i < 2 ? 'Next' : 'Start'}</button>
    </>}>
      <p>{s.body}</p>
    </Dialog>
  )
}
