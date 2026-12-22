// The ? dialog (shortcuts, the views, the grades, what is honest to claim) and the three-step quick start.

import { Dialog } from './Overlay'
import { PRINT_NOTICE } from '../lib/print-profiles'

const SHORTCUTS: [string, string][] = [
  ['Space', 'Shuffle: a new seed for every unlocked colour'],
  ['L', 'Lock or unlock the selected colour'],
  ['Delete', 'Remove the selected colour (Undo brings it back)'],
  ['[ and ]', 'Select the previous or next colour'],
  ['↑ ↓', 'Selected colour lighter or darker (value ±2)'],
  ['← →', 'Selected colour’s hue −5° or +5°'],
  ['Shift + ↑ ↓', 'Selected colour more or less chroma'],
  ['1 to 6', 'Explore, Garden, Room, Grow, Previews, Bench'],
  ['S', 'Squint: every colour as the grey of its value, as it turns in grayscale'],
  ['V', 'See as: the next colour-vision simulation'],
  ['⌘Z, ⇧⌘Z', 'Undo, redo'],
  ['⌘O, ⌘S, ⌘E', 'Open, save the palette file, export'],
  ['⌘V', 'Paste hex codes, a palette file or a Coolors link'],
  ['?', 'This help'],
]

export function HelpDialog(props: { version: string; onClose: () => void; mode?: { label: string; keys: readonly (readonly [string, string])[] } | null }) {
  return (
    <Dialog title="Color Studio" wide onClose={props.onClose} actions={<><button type="button" className="primary" onClick={props.onClose} data-tip="Close help" data-key="Esc">Close</button></>}>
      <p className="note" style={{ marginTop: 0 }}>Version {props.version}. Make palettes that work and see why. Colours live in OKLab, a colour space built so that equal steps look about equal; lightness is up, hue goes around, chroma (colourfulness) goes out. The wall is the edge of what the chosen gamut, or a press, can show.</p>
      <h3 className="sec">Shortcuts</h3>
      <table><tbody>{SHORTCUTS.map(([k, d]) => <tr key={k}><td>{d}</td><td>{k}</td></tr>)}</tbody></table>
      {props.mode && props.mode.keys.length ? <>
        <h3 className="sec">In {props.mode.label}</h3>
        <table><tbody>{props.mode.keys.map(([k, d]) => <tr key={k}><td>{d}</td><td>{k}</td></tr>)}</tbody></table>
      </> : null}
      <h3 className="sec">The words</h3>
      <table><tbody>
        <tr><td>Value</td><td>Lightness on a 0 (black) to 100 (white) scale: CIELAB L*, the grey a colour becomes in grayscale (a black-and-white photo shows roughly this), and about Munsell value × 10 (within about 1). Value carries form; plan it first.</td></tr>
        <tr><td>Looks like</td><td>Vivid colours, most of all blues, purples, magentas and reds, look lighter than their value beside greys; yellow hardly changes (the Helmholtz–Kohlrausch effect). “Looks like” estimates this (Fairchild &amp; Pirrotta 1991). Pure blue has value 32 but looks about 77. That is a rough estimate, because pure blue is more vivid than any colour tested, so the Bench marks it ≈. On a bright screen the effect can be larger. The Bench shows it when the two differ by 5 or more.</td></tr>
        <tr><td>Chroma</td><td>How colourful a colour is compared with a grey of the same value. Each value and hue can only hold so much: that limit is the wall.</td></tr>
        <tr><td>Hue</td><td>The angle around the lightness axis, in OKLCH degrees: about 30° red, 70° orange, 110° yellow, 150° green, 200° cyan, 265° blue, 330° magenta.</td></tr>
        <tr><td>Cusp</td><td>The value at which a hue can be most colourful. Yellow’s is light, blue’s is dark.</td></tr>
        <tr><td>Golden angle</td><td>137.5°, the turn between sunflower seeds. Spaced this way, hue angles never clump. It spreads them nearly evenly; it does not make them prettier by itself.</td></tr>
        <tr><td>ΔE (OK)</td><td>How far apart two colours look, roughly. CSS Color 4 counts 0.02 as one just-noticeable step. Small marks need bigger steps.</td></tr>
        <tr><td>Contrast</td><td>WCAG 2.2 ratio, 1 to 21. Body text needs 4.5 : 1 (AA), large text and UI parts 3 : 1, AAA 7 : 1.</td></tr>
      </tbody></table>
      <h3 className="sec">How sure each reason is</h3>
      <table><tbody>
        <tr><td>A</td><td>Several studies, or a firm basis in vision science.</td></tr>
        <tr><td>B</td><td>One or two good studies, often with a narrow group of people (named in the tooltip).</td></tr>
        <tr><td>Std</td><td>A standard measure (WCAG, CSS Color 4), not a study.</td></tr>
        <tr><td>Maths</td><td>A property of the method, not a claim about beauty.</td></tr>
        <tr><td>C</td><td>Practice and theory, with little direct testing (the Chord rule).</td></tr>
        <tr><td>Trad</td><td>Tradition: a rule of thumb that no study supports.</td></tr>
      </tbody></table>
      <h3 className="sec">Honest limits</h3>
      <ul className="steps">
        <li>Colour-blind views simulate which colours can be confused (Viénot 1999, Brettel 1997). They are not a picture of what a person sees. They show the strongest form; most colour-blind people see a little more difference than this.</li>
        <li>Two lab models (harmony, and how colours read) predict average ratings, not your taste.</li>
        <li>No study can show that a palette is beautiful for everyone. The checks measure what can be measured: value structure, distinctness, colour-blind distinctness and contrast.</li>
        <li>CMYK is approximate: built from reference data for standard presses, not your printer. Ink numbers can differ from Illustrator’s: black can be made in many ways, and Illustrator may use another profile. Colours inside the press range should still print close to the same. Proof with your printer’s profile.</li>
      </ul>
      <p className="note">{PRINT_NOTICE} Colour maths: color-engine (MIT), shared with the other studios.</p>
    </Dialog>
  )
}

