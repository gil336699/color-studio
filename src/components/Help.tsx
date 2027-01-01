// The ? dialog: shortcuts, how each source computes its colours (with its simplifications), the words, the grades, and what is honest to claim.

import { Dialog } from './Overlay'
import { PRINT_NOTICE } from '../lib/print-profiles'
import { Switch } from './controls'
import { PATH } from '../nature/coat-path'

const SHORTCUTS: [string, string][] = [
  ['Drag', 'Change the scene: the sun, the season, the heat. The palette follows.'],
  ['Hold', 'Hold still on anything to see why it has that colour'],
  ['Tab to the scene, then ↑ ↓', 'Turn the scene’s knob from the keyboard; Enter or H shows why'],
  ['← →', 'The next or previous source: Sky, Leaf, Glow, Skin (or pick one at the top)'],
  ['+ − 0', 'On Skin, with the scene selected: shrink the marks, grow them back, full size'],
  ['Space, or New', 'A new scene (or, on Skin and in Look inside, a new palette from the chosen rule)'],
  ['Tap a check', 'Reads in grey shows everything in grey; Red–green safe shows it as a colour-blind eye may see it'],
  ['/', 'Type a word (dusk, candle, now), a job (festival, diagram), a colour idea (triad, hue), “6 colours”, a rule or a hex code'],
  ['F, or the bookmark', 'Keep the palette on your shelf; again takes it off'],
  ['⇧F, or Shelf', 'Your shelf: every kept palette side by side, in the same picture'],
  ['− and + under the palette', 'One colour fewer or one more; the next scenes and rules give as many'],
  ['Click a colour', 'Its card: values, hex, copy, lock, look inside'],
  ['L', 'Lock or unlock the open colour'],
  ['Delete', 'Remove the open colour (Undo brings it back)'],
  ['⌘Z, ⇧⌘Z', 'Undo, redo: the whisper says what changed'],
  ['⌘O, ⌘S, ⌘E', 'Open, save the palette file, Make (export)'],
  ['Your picture', 'A drawing or photo in your colours; press and hold it to see it as it was. Drop or paste one to open it'],
  ['Take it apart', 'In Your picture: its pixels sort, stack and fly to colour space. Space plays, ← → or 1 to 5 go to a stop, Esc closes'],
  ['Hum a palette', 'Here in Help, or type hum. A to K play it by hand, Esc closes'],
  ['What stays', 'Here in Help, or type memory. N puts back a colour, the arrows move it, ⇧ ↑ ↓ makes it more or less vivid, Delete takes it away, Esc closes'],
  ['Step back', 'Here in Help, or type far. Tab goes from patch to patch, Enter picks one, Esc closes'],
  ['Bring a thing', 'Here in Help, or type thing. The arrows move the ring, ⇧ moves it farther, Enter says it is here, Esc closes'],
  ['⌘V', 'Paste hex codes, a palette file, a Coolors link or a picture'],
  ['Esc', 'Close the card; in Look inside, leave an experiment, then Look inside'],
  ['The browser’s Back', 'Close Look inside, Take it apart, Hum a palette, What stays, Step back, Bring a thing, the shelf, Make or this help, one at a time; Forward opens it again'],
  ['?', 'This help'],
]

const INSIDE_KEYS: [string, string][] = [
  ['[ and ]', 'Select the previous or next colour'],
  ['↑ ↓', 'Selected colour lighter or darker (value ±2)'],
  ['← →', 'Selected colour’s hue −5° or +5°'],
  ['Shift + ↑ ↓', 'Selected colour more or less chroma'],
  ['1 to 4', 'The steps: See, Shape, Feel, Use'],
  ['Next, under the palette', 'The next step, and why, read from your own palette'],
  ['S', 'Grey: every colour as the grey of its value (the same as tapping Reads in grey)'],
  ['V', 'The next colour-vision simulation (green-blind, red-blind, blue-blind, then normal)'],
]

export function HelpDialog(props: { version: string; onClose: () => void; mode?: { label: string; keys: readonly (readonly [string, string])[] } | null; onTipsAgain?: () => void; readAloud?: boolean; onReadAloud?: (on: boolean) => void; onHum?: () => void; onRecall?: () => void; onStepBack?: () => void; onThing?: () => void }) {
  // The ways that need no scene and no picker, in one place, the newest first.
  const others = ([
    ['Bring a thing', 'Hold a lemon or a cup in front of the screen, find the colour that hides its edge, and keep it.', props.onThing],
    ['Step back', 'Walk away from the screen, and see which of your colours melt together first.', props.onStepBack],
    ['What stays', 'Your palette is taken away. Put back what you remember, and that is your palette.', props.onRecall],
    ['Hum a palette', 'Make one with your eyes closed: high notes are light, long notes are wide.', props.onHum],
  ] as const).filter((o) => o[2])
  return (
    <Dialog title="Color Studio" wide onClose={props.onClose}>
      <p className="note" style={{ marginTop: 0 }}>Version {props.version}. Nature makes colour combinations by a few laws; drag one and keep the palette it makes. Every colour in the Sky, Leaf and Glow scenes is computed from light, not picked from a table. Look inside shows where the colours sit among all colours, in OKLab: a colour space built so that equal steps look about equal, with lightness up, hue around and chroma (colourfulness) out.</p>
      {props.onReadAloud ? <div className="help-read"><Switch label="Read to me" checked={!!props.readAloud} onChange={props.onReadAloud} tip="The browser's own voice reads the short lines and tips aloud. Nothing leaves this device." /></div> : null}
      {others.length ? <ul className="help-others" aria-label="Other ways to make a palette">{others.map(([name, text, open]) => <li key={name}><p><b>{name}.</b> {text}</p><button type="button" aria-label={name} onClick={open}>Try it</button></li>)}</ul> : null}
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
        <tr><td>Sky</td><td>Sunlight followed through the air at 16 wavelengths: air scatters short wavelengths most (Rayleigh, about 1/λ⁴), haze scatters all of them, mostly forward (Mie), and ozone absorbs a little orange-red. Simplified: sunlight as a 5,778 K black body, haze that scatters every colour alike, one scattering plus an approximate second bounce, refraction only as the flattening of the low sun’s disc, and no clouds. The sun goes down to 6° below the horizon, where civil twilight ends: darker skies come from light scattered many times over, which this model includes only roughly. The haze goes from pristine to about average air; Now with today’s weather can make it murkier. The sun is drawn at its real size (0.53°) with a soft glare around it, shaped like the eye’s glare (the CIE glare spread function) but much weaker, about what a camera lens shows. A low sun keeps its colour, darker and redder toward its edge (a real one is also redder along its lower edge, which this disc does not show); the far hills dip into a valley where it sets. Hills are drawn shapes; their colour is the leaf reflectance lit by this sun and sky, seen through the air. Birds follow three local rules (keep a little space, match the heading of about seven nearest neighbours, stay near them): starlings swirl at dusk and dawn, gulls pass by day. Each simulated starling is drawn with two companions; birds are not part of the palette. <b>Now</b> puts the sun where it is for you: the time comes from your clock and the place from your time zone (its main city), or from your exact place if you allow it, rounded to about 10 km. Today’s weather, if you add it, comes from Open-Meteo and sets the haze and valley fog; clouds are not drawn yet. Nothing about your place is saved.</td></tr>
        <tr><td>Leaf</td><td>Three pigments absorb light: chlorophyll, carotenoids (yellow) and anthocyanins (red), with brown tannins at the end. Simplified: each pigment’s absorption is a smooth band placed near where it sits in a living leaf (most bands a few to 20 nm longer than in solvent), not a measured spectrum; leaf structure is left out. The result is checked against measured leaves. The margin turns before the middle and the veins keep their green longest; leaf outlines follow each tree’s lobes and teeth. <b>Now</b> sets the season from today’s date where you are: about 2 days earlier for each degree farther from the equator, half a year later in the south, and green all year near the equator.</td></tr>
        <tr><td>Glow</td><td>Planck’s law: a perfect glowing body’s colour depends only on its temperature; soot and tungsten come close. Colours are shown as a daylight-adapted eye sees them, so low temperatures look more orange than they do once your eyes adjust to the flame. What glows changes with the heat: coals, a candle, a lamp filament, then a star. Each is drawn over a wider range than it really has (a candle’s soot has the colour of a 1,900 K glow, and tungsten melts at 3,695 K), and their shapes are drawn, not simulated. A candle’s blue base is CH and C₂ molecules, drawn as their main bands. Bright light is brought to screen range keeping its hue. Only the brightest parts (a flame’s core, a filament) run to yellow and white, as they look to the eye; nothing turns pink. A star’s disc darkens and reddens toward its edge.</td></tr>
        <tr><td>Skin</td><td>Your palette grown as an animal’s coat. Two chemicals spread and react (Gray–Scott reaction–diffusion); where the slower one piles up, the coat changes colour. Each animal is a recipe of feed and kill rates, mark size and stretch, and the animals are lined up from most ground to least, so dragging along them changes the pattern and the colour shares together. Each colour covers its share, measured from the coat. A slow pulse keeps it changing. Hold the coat to see the chemistry along a row. Some animals grow on plates: Voronoi cells (seeded with Voronoi Studio’s engine, most of them relaxed so they even out), with a net of ground between them (giraffe, moray, turtle), or stripes that turn to follow each plate’s edge (turtle, beetle, discus). The crab’s, the turtle’s and the giraffe’s colours are measured from photos, which are not colour-calibrated. Eight more animals start from photos and were adjusted by eye. The other nine are chosen by eye. None are computed from pigments. For most of these animals nobody has tested how the pattern forms; reaction–diffusion is how we draw it. The link to real skin is an analogy: zebrafish pigment cells follow the same near-versus-far rule as the two chemicals. <b>⚄ Invent</b> throws a new animal from six genes (pattern, size, plates, colours, colour shift, speckles) and nature’s paint box: dark melanins, carotenoid yellows to reds, blues (mostly structural) and white, combined in four ways we saw in 35 measured animals (a warning colour with near-black, a warm ladder that gets yellower as it gets lighter, a deep blue with a bright warm partner, low-chroma camouflage). Tap a gene to change it and keep the rest where it can (a new pattern brings its own size and shares). <b>Size</b> (scroll or pinch) shrinks the marks: first they mix in your eye, then, as small as the sponge of keratin and air in a feather, they scatter white, then one colour (about 2 × 1.25 × their spacing), then ultraviolet. Feathers build that sponge another way, but the same single spacing picks the colour. In Look inside, Grow paints the palette as flow lines, pebbles (matte stones, none overlapping; below about 35 % ground the ground keeps a little more than its share) or veins (branching and thinning, one colour shading into the next).</td></tr>
        <tr><td>Your picture</td><td>The picture’s main colours are found by grouping its pixels in OKLab, then paired with your palette by value: its darkest colour becomes your darkest. Each spot takes its new hue from the main colours near it, and its value from one rising curve, so whatever was lighter stays lighter. Keep light and dark leaves the curve out: only hue and chroma change. It pairs by value only, so it does not know skin from sky. The picture stays on this device.</td></tr>
        <tr><td>Take it apart</td><td>About 107,000 pixels are picked evenly from your picture (all of them from a small one). Every dot keeps its own colour and stays to the end. The app chose the groups: up to six main colours, plus small vivid ones that averaging would hide. Another number of groups would give other shares. In Relate, light is up, hue goes round and vivid colours stand outside. Sideways is drawn twice as wide as up and down, so quiet pictures are not a thin stick. Pixels of one colour share one place, so they pack into a ball: a bigger ball means more pixels. The ring is OKLCH’s; other wheels put other colours opposite. Each pixel is measured alone, but your eye sees colours beside each other, and a colour can look different there.</td></tr>
        <tr><td>What stays</td><td>An exact colour is hard to keep in mind: when Josef Albers asked his students for the red of Coca-Cola, they chose many different reds. In lab tests, a remembered colour drifts toward the best example of its kind, so a teal may come back bluer or greener (Bae and others, 2015). Here that drift is the point: what you forget is gone, and what comes back is yours. The app pairs your colours with the old ones by distance in OKLab, with hue and vividness counting double, all of them together. One that is far from every old colour counts as new. It shows true colours even when you look in grey or as a colour-blind eye.</td></tr>
        <tr><td>Step back</td><td>The eye sees fine stripes of two hues only up to about 11 or 12 pairs in one degree of view (Mullen, 1985); stripes of light and dark hold when they are much finer. So as you walk away, colours of the same value melt first. How far depends on your screen, your eyes and the light, so the app does not name a distance. Finer stripes near you do the same as wide ones far away. Move them apart changes only the value of the two, to at least 14 apart, and as much of their chroma as the new value has room for.</td></tr>
        <tr><td>Bring a thing</td><td>An eye cannot name a colour exactly, but it is good at seeing whether two colours side by side are the same. In the 1880s the brewer Joseph Lovibond measured beer that way, against pieces of coloured glass. Here the screen is the glass. Your thing reflects the light of the room while the screen makes its own, so the match holds for the light you are in, and it is an estimate. Very vivid things, such as some flowers and neon pens, lie beyond what a screen can show: take the closest. Shiny and very dark things are the hardest. Eyes differ too: a colour-blind eye can accept a match that others see as two colours.</td></tr>
        <tr><td>Seeing</td><td>Spectra become colours through the CIE 1931 standard observer (Wyman, Sloan and Shirley’s fit: within 1.5 % of the tables, but short in the deep red, so glows below about 1,500 K come out a little less red). Surfaces are lit by daylight, approximated as a 6500 K glow, and seen by an eye adapted to it. In the Sky, bright light is brought to screen range with the Khronos PBR Neutral tone map (with less desaturation than its default, 0.05 instead of 0.15, so a bright midday sky stays blue); Glow uses a curve that keeps hue.</td></tr>
      </tbody></table>
      <h3 className="sec">The animals in Skin</h3>
      <p className="note">From most ground to least. The first line is the one a child sees; the second is behind Why?.</p>
      <table className="defs animals"><tbody>
        {PATH.map((a) => <tr key={a.id}><td>{a.name}<br /><i>{a.latin}</i>, {a.pattern}</td><td>{a.kid}<br /><span className="dim">{a.adult}</span></td></tr>)}
      </tbody></table>
      <h3 className="sec">Words you can type</h3>
      <table className="defs"><tbody>
        <tr><td>Scenes</td><td>dusk, sunrise, golden hour, night, mist, summer, autumn, ginkgo, candle, lamp, star, and any animal’s name</td></tr>
        <tr><td>Jobs</td><td>festival, poster, app, brand, diagram, protein, chart, heat map, before and after, colour blind, wedding, children. They open In use, where you see the colours at work.</td></tr>
        <tr><td>Colour ideas</td><td>complementary, split complementary, triad, square, analogous, monochrome, hue, value, chroma, primary, secondary, afterimage</td></tr>
        <tr><td>Changes</td><td>warmer, cooler, calmer, bolder, lighter, deeper, contrast</td></tr>
        <tr><td>Together</td><td>“6 colours”, “7 colours for a diagram”, “blue app”, “autumn palette”</td></tr>
      </tbody></table>
      <h3 className="sec">The words</h3>
      <table className="defs"><tbody>
        <tr><td>Value</td><td>Lightness on a 0 (black) to 100 (white) scale: CIELAB L*, the grey a colour becomes in grayscale (a black-and-white photo shows roughly this), and about Munsell value × 10 (within about 1). Value carries form; plan it first.</td></tr>
        <tr><td>Looks like</td><td>Vivid colours, most of all blues, purples, magentas and reds, look lighter than their value beside greys; yellow hardly changes (the Helmholtz–Kohlrausch effect). “Looks like” estimates this (Fairchild &amp; Pirrotta 1991). Pure blue has value 32 but looks about 77. That is a rough estimate, because pure blue is more vivid than any colour tested, so the Values view (in Look inside) marks it ≈. On a bright screen the effect can be larger. Values shows it when the two differ by 5 or more.</td></tr>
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
      <p className="note">{PRINT_NOTICE} Colour maths: color-engine (MIT), shared with the other studios. Sample picture: Katsushika Hokusai, Under the Wave off Kanagawa (about 1830–32), The Metropolitan Museum of Art, public domain.</p>
      {props.onTipsAgain ? <p><button type="button" onClick={props.onTipsAgain}>Show tips again</button> <span className="note">The small tips beside the controls start over, one at a time.</span></p> : null}
    </Dialog>
  )
}

