// The ? dialog: shortcuts, how each source computes its colours (with its simplifications), the words, the grades, and what is honest to claim.

import { Dialog } from './Overlay'
import { PRINT_NOTICE } from '../lib/print-profiles'

const SHORTCUTS: [string, string][] = [
  ['Drag', 'Change the scene: the sun, the season, the heat. The palette follows.'],
  ['Hold', 'Hold still on anything to see why it has that colour'],
  ['Tab to the scene, then ↑ ↓', 'Turn the scene’s knob from the keyboard; Enter or H shows why'],
  ['← →', 'The next or previous source: Sky, Leaf, Glow, Picture (or pick one at the top)'],
  ['Space, or New', 'A new scene (or, on Picture and in Look inside, a new palette from the chosen rule)'],
  ['Tap a check', 'Reads in grey shows everything in grey; Red–green safe shows it as a colour-blind eye may see it'],
  ['/', 'Type a word (dusk, autumn, candle), a rule or a hex code'],
  ['Click a colour', 'Its card: values, hex, copy, lock, look inside'],
  ['L', 'Lock or unlock the open colour'],
  ['Delete', 'Remove the open colour (Undo brings it back)'],
  ['⌘Z, ⇧⌘Z', 'Undo, redo: the whisper says what changed'],
  ['⌘O, ⌘S, ⌘E', 'Open, save the palette file, Make (export)'],
  ['⌘V', 'Paste hex codes, a palette file or a Coolors link'],
  ['Esc', 'Close the card; in Look inside, leave an experiment, then Look inside'],
  ['?', 'This help'],
]

const INSIDE_KEYS: [string, string][] = [
  ['[ and ]', 'Select the previous or next colour'],
  ['↑ ↓', 'Selected colour lighter or darker (value ±2)'],
  ['← →', 'Selected colour’s hue −5° or +5°'],
  ['Shift + ↑ ↓', 'Selected colour more or less chroma'],
  ['1 to 6', 'Solid, Garden, Room, Grow, In use, Values'],
  ['S', 'Grey: every colour as the grey of its value (the same as tapping Reads in grey)'],
  ['V', 'The next colour-vision simulation (red-blind, green-blind, blue-blind, then normal)'],
]

export function HelpDialog(props: { version: string; onClose: () => void; mode?: { label: string; keys: readonly (readonly [string, string])[] } | null }) {
  return (
    <Dialog title="Color Studio" wide onClose={props.onClose}>
      <p className="note" style={{ marginTop: 0 }}>Version {props.version}. Nature makes colour combinations by a few laws; drag one and keep the palette it makes. Every colour in the Sky, Leaf and Glow scenes is computed from light, not picked from a table. Look inside shows where the colours sit among all colours, in OKLab: a colour space built so that equal steps look about equal, with lightness up, hue around and chroma (colourfulness) out.</p>
      <h3 className="sec">Shortcuts</h3>
      <table className="keys"><tbody>{SHORTCUTS.map(([k, d]) => <tr key={k}><td>{d}</td><td>{k}</td></tr>)}</tbody></table>
      <h3 className="sec">In Look inside</h3>
      <table className="keys"><tbody>{INSIDE_KEYS.map(([k, d]) => <tr key={k}><td>{d}</td><td>{k}</td></tr>)}</tbody></table>
      {props.mode && props.mode.keys.length ? <>
        <h3 className="sec">In {props.mode.label}</h3>
        <table className="keys"><tbody>{props.mode.keys.map(([k, d]) => <tr key={k}><td>{d}</td><td>{k}</td></tr>)}</tbody></table>
      </> : null}
      <h3 className="sec">How the colours are computed</h3>
      <table className="defs"><tbody>
        <tr><td>Sky</td><td>Sunlight followed through the air at 16 wavelengths: air scatters short wavelengths most (Rayleigh, about 1/λ⁴), haze scatters all of them, mostly forward (Mie), and ozone absorbs a little orange-red. Simplified: sunlight as a 5,778 K black body, haze that scatters every colour alike, one scattering plus an approximate second bounce, no refraction near the horizon, and no clouds. The sun goes down to 6° below the horizon, where civil twilight ends: darker skies come from light scattered many times over, which this model leaves out. The sun is drawn at its real size (0.53°) with the glare a camera lens or an eye adds around it (the CIE glare spread function). Hills are drawn shapes; their colour is the leaf reflectance lit by this sun and sky, seen through the air. Birds follow three local rules (keep a little space, match the heading of about seven nearest neighbours, stay near them): starlings swirl at dusk and dawn, gulls pass by day. Each simulated starling is drawn with two companions; birds are not part of the palette.</td></tr>
        <tr><td>Leaf</td><td>Three pigments absorb light: chlorophyll, carotenoids (yellow) and anthocyanins (red), with brown tannins at the end. Simplified: each pigment’s absorption is a smooth band placed where it sits in a living leaf (about 15–20 nm longer than in solvent), not a measured spectrum; leaf structure is left out. The result is checked against measured leaves. The margin turns before the middle and the veins keep their green longest; leaf outlines follow each tree’s lobes and teeth.</td></tr>
        <tr><td>Glow</td><td>Planck’s law: a perfect glowing body’s colour depends only on its temperature; soot and tungsten come close. Colours are shown as a daylight-adapted eye sees them, so low temperatures look more orange than they do once your eyes adjust to the flame. What glows changes with the heat, as it does in the world: coals, then a candle, a lamp filament and a star; their shapes are drawn, not simulated. A candle’s blue base is CH and C₂ molecules, drawn as their main bands. Bright light is dimmed without changing its hue, so a hot glow is not washed toward pink or white.</td></tr>
        <tr><td>Picture</td><td>Your palette painted as flow lines, pebbles or veins, each colour covering about its share. Flow lines are brush strokes that land, swell and lift off along a flow field; pebbles are lit stones packed without overlapping; veins branch toward their tips and thin as they divide, like leaf veins.</td></tr>
        <tr><td>Seeing</td><td>Spectra become colours through the CIE 1931 standard observer (Wyman, Sloan and Shirley’s fit: within 1.5 % of the tables, but short in the deep red, so glows below about 1,500 K come out a little less red). Surfaces are lit by daylight, approximated as a 6500 K glow, and seen by an eye adapted to it. Bright light is brought to screen range with the Khronos PBR Neutral tone map.</td></tr>
      </tbody></table>
      <h3 className="sec">The words</h3>
      <table className="defs"><tbody>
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
      <table className="defs"><tbody>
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

