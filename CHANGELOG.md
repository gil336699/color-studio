# Changelog

## 0.4.0 2026-12-22

The scenes look much closer to the real thing, a flock flies in the sky, and the findings of four QA reviews are fixed.

- **A flock in the sky.** Starlings swirl near their roost at dusk and dawn, and gulls cross by day. They follow three local rules (keep a little space, match your neighbours, stay near them), and each bird is lit by the same sun and sky as the hills. The pointer is a hawk they flee. Tapping a bird scares it instead of moving the sun. Birds stay out of the palette and hide when your system asks for less motion.
- **A more real sky.** The sun is drawn at its true size, with a darker rim and the glare an eye or lens adds. Ridges have soft edges, mist lies in the valleys, near ridges carry tree crowns, and slopes facing the sun are lighter.
- **Twilight that stays blue.** The sun now stops at 6° below the horizon, where civil twilight ends, so the blue hour reads blue. Before, it went to 10° below and the sky turned olive, then black.
- **Sunsets keep their oranges.** A low sun's palette weighs vivid colours more, so a few orange pixels near the horizon are not lost among the blues and greys.
- **Leaves shaped like their trees:** red maple, sugar maple, sweetgum, ginkgo and birch, each with its own lobes, teeth, veins and stalk. The margin turns first and the veins stay green longest. Leaves have a soft fold and cast shadows on the paper, and a leaf's veins no longer show through the leaf in front.
- **Glow changes what glows:** a bed of coals, then a candle, a lamp filament and a star as you heat it. Bright light keeps its hue instead of washing toward pink or white.
- **Picture paints better.** Flow lines are brush strokes that land, swell and lift off. Pebbles are lit, rounded stones, packed so each colour still covers about its share. Veins are smooth branches that thin where they divide.
- **Clearer charts in the hold bubbles:** smooth curves, the 400 and 700 nm labels below the rainbow bar instead of on it, and reference curves dashed in a readable grey.
- **Your edited palette stays when you switch scene.** Before, swiping to Leaf replaced a palette you had changed. Now the line says how to take the scene's colours: drag or tap it.
- **Small things:**
  - The strip follows a sun drag while you drag, not only when you let go.
  - Clicking the scene while a colour card is open only closes the card.
  - Keys 1 to 6 also switch Look inside views from its bar.
  - Copy in the card says "Copied ✓".
  - The source names and the dock are easier to read over bright scenes.
- **Fixes:**
  - A shared link with one colour, or more than 12, now gets the same check as a file: one colour is refused, and a longer palette keeps its first 12 and says so. Before, it opened as it was.
  - Coolors links keep codes made only of letters, such as `ffffff`, and pasted text reads `#fff` and `#rrggbbaa`.
  - A scene that was hidden while the window changed size, or while a phone turned, comes back sharp. Before, it was stretched or blurred until the next resize.
  - A touch that the system cancels (a palm, a scroll, an alert) no longer leaves a drag stuck to the pointer.
  - Arrow keys followed quickly by a drag are two undo steps, not one.
  - Gradient exports no longer print each hex twice.
  - Wording checked by a colour scientist: colour-blind types are named by what they miss, and Help says what each scene leaves out.
- The shared colour engine's tests now run in this app's CI too.

## 0.3.0 2026-12-22

A rebuild around one idea: nature makes colour combinations by a few laws. Drag one, and keep the palette it makes.

- **It opens on a sky.** The sky is computed from the physics of sunlight in air: drag the sun and the palette follows, from midday blues to a sunset's oranges and the blue hour. Light is followed at 16 wavelengths through air (Rayleigh), haze (Mie) and ozone, and seen through the CIE 1931 observer.
- **Three more sources**, named at the top (a menu on phones) or one ← → away: **Leaf** (drag through the seasons: as chlorophyll fades, carotenoids show and some trees make red anthocyanins), **Glow** (heat it from dull red to blue-white, Planck's law; a candle's blue base is molecules, not heat) and **Picture** (your palette painted as flow lines, pebbles or veins, each colour at its share, up to 12 colours).
- **New** (or Space) makes another scene of the same kind: another sky, another tree, another light.
- **Hold to learn.** Hold still on anything for a bubble that says why it has that colour, with a small chart of the light behind it. On a keyboard, Tab to the scene, turn it with the arrow keys and press Enter for the same bubble.
- **Six variations** sit above the palette: Warmer, Cooler, Calmer, Bolder, Lighter, Deeper, More contrast, Fewer colours, One tint, One accent. Hover (or press and hold on a touch screen) to preview, click to keep; each changes one idea and its name is the lesson (Warmer keeps every value, so the picture still reads the same in grey). Locked colours stay put in previews too.
- **The palette strip** shows each colour as wide as its share of the picture; drag a seam to change the shares. Click a colour for its card: nine steps of it from light to dark, its hex, its contrast as text on white and on black, Copy, Lock, Look inside and Remove. Locked colours stay through new scenes.
- **Three checks you can tap** under the strip. Reads in grey shows the whole screen in grey; Red–green safe shows it as a red–green colour-blind eye may see it (tap again to go back); Text contrast says what to change. A weak check has a Fix you can preview before you keep it.
- **Words work.** Type dusk, autumn, candle, warm, pastel, moody, a rule name or a hex code. A hex code becomes your colour, locked, and Picture builds palettes around it.
- **Look inside** (top right, or ⋯ on phones) keeps everything from 0.2: the Solid, Garden, Room, Grow, In use (the previews) and Values (the old Bench).
- **Make** is one sheet for everything that leaves the app: For screen or For print, every export, a link, Save picture and Open. New: **Procreate swatches** and a **gradient picture** (PNG); gradients can come from the scene or from your palette. Design tokens are labelled for Figma.
- **Undo says what it undid** ("Undid: Sun 9° up"), a whole drag of the sun is one step however long you pause, and Undo puts the scene back where it was, even across a switch of source.
- **Made for hands and keyboards:** every control is at least 44 points on a touch screen, a still tap on a seam opens the colour under it, Esc closes things in order, the arrow keys move through every row of buttons, focus rings show on any colour, and dialogs have a Done button at the top.
- **Light scenes stay readable in dark mode:** the glass over Leaf's paper and a light Picture turns dense.
- Fewer things on screen: one tinted button (Make), no top bar, no recipe sheet. 0.2's palettes, files and links still open, and a pasted file with more than 12 colours keeps the first 12 and says so.

## 0.2.0 2026-12-21

A rebuild around exploring: you learn colour by moving through it.

- **Explore is the new home.** The colour solid fills the window, drawn as Voronoi cells with gaps between them and an exact colour in every pixel (no shading). Pick a model from the menu: the RGB and CMY cubes, the HSV cylinder and cone, the HSL double cone, CIELAB and OKLab.
- **Move through the inside, not only cut it open.** Four knives: Whole, Level (one value), Page (one hue and its opposite) and Lens (a cut that faces you and moves in and out of the solid, stopping at its edges). The slice card shows the cut flat as Cells or Classic, with value lines every 10.
- **Maps**, in vector so they stay sharp at any zoom: three colour wheels (painter’s, screen, OKLCH), Level (one click makes your colours the same value, or even steps), a distance web, a hue slice, and the CIE xy horseshoe with colour-blind confusion lines.
- **Garden:** palettes grow, mutate and split. Split follows the I Ching’s halving, 1 to 2 to 4 to 8: each split by value, then warmth, then chroma, and each leaf faces its opposite across the circle.
- **Room:** step inside one colour. The afterimage, one chip in two rooms, and "Which is lighter?" let you feel simultaneous contrast and the Helmholtz–Kohlrausch effect.
- **Grow:** your palette paints living patterns (reaction–diffusion, line growth, slime mould, flow lines, veins and pebbles), each at the shares you set, with what it really covered shown underneath.
- **Mood flow**, a new rule: draw a path across a map of feeling (cool to warm, light to heavy, passive to active) and the colours follow it in order, like a film’s colour script. Heaviness sets value exactly; warmth and activity choose hue and chroma, from Ou et al. (2018). Feelings no screen can show are greyed out, and a colour that can only come near is marked "(closest reachable)".
- **Chord**, a new rule: a chord as colours, with lightness as pitch and chroma as loudness. Move a colour and its note name follows.
- **Composition ratio.** Each swatch is as wide as its share of the picture. Drag the seams between swatches, or pick Equal, 60 · 30 · 10, Golden split or Balanced by lightness (the last three are labelled as traditions). No share drops below 2 %, so every colour stays visible.
- **A calmer frame.** On a desktop the top bar is one row; on tablets and phones the six views get a row of their own. It holds the views, a "See as" menu (colour, values, three colour-vision looks) and a "Made for" menu (screen, wide screen, print). The recipe and checks fold away under ☰. Fewer controls on screen: 44 in Explore, down from 79.
- **Flow.** Views settle in when you switch to them, and a shuffle flows the old colours into the new ones. Both turn off when your system asks for less motion.
- **Science fixes from a colour scientist’s review:** value is described as what a camera or black-and-white photo measures, with "looks about" beside it for vivid colours; the afterimage colour now comes from a cone-fatigue model (von Kries) instead of a 180° turn; xy is called chromaticity; dark greens keep their hue in their names.
- **Edit colours directly.** Type a hex code for the selected colour in the dock. Remove a colour with its × or the Delete key (Undo brings it back). In Explore, click any point of the solid to pin its colour, then Keep adds it to the palette.
- **Room:** walking changes the colour you stand in, as dragging does elsewhere; Keep a copy leaves that colour in the palette and walks on with a copy. Esc leaves an experiment.
- **Print fixes:** dark colours now get black ink instead of being flagged, and a colour moved by Fit all to print always prints. When only locked colours are out of range, Fit says so.
- **Screens of every size:** phones and tablets show all six views; Explore's dock and Grow's patterns wrap instead of hiding off the edge; on a short stage the extra panels step aside. In dark mode, Room and Grow use denser glass so text stays readable over a light colour. Tooltips that would run off the window flip to the other side.
- Help lists the keys for the view you are in. The 0.1 3D, Top and Side views are replaced by Explore.

## 0.1.0 2026-12-21

The first release.

- Press Space for a palette that comes with its reasons: value range, value steps, closest pair, red–green and blue–yellow colour blindness, text contrast and hue families, each with its evidence grade and a one-click **Try** fix when it is weak.
- Six rules for six jobs: Value plan, Sunflower (golden angle), Harmony, Value series for painters, Accent set for designers, and Chart colours for data.
- Colour space you can hold: a 3D solid, a Top view and a Side view. Drag a colour and it stops at the wall, with a short note on why.
- RGB and CMYK modes. CMYK uses Fogra's measured press data (FOGRA51, FOGRA52, FOGRA39) to show each colour's inks, flag what will not print, and fit the palette to the press.
- sRGB and Display P3, Squint, and deuteranope, protanope and tritanope looks across every view.
- Previews: a gradient blended four ways with what each blend does in numbers, a painting, an interface, a chart, a golden-angle pattern, a contrast grid and print.
- Bench: every colour's value series, light to dark; click a step to swap it in.
- 14 exports: CSS, Tailwind 4 and 3, SCSS, design tokens, Adobe ASE (CMYK in CMYK mode), Photoshop ACO, GIMP, CSS and SVG gradients, real-size SVG and PNG swatch cards, the palette file and text.
- Predicted harmony and feeling from the papers: every pair as a bubble (Ou et al. 2018, or Ou & Luo 2006), and each colour on the warm–cool, heavy–light and active–passive scales. Drag a colour up or down in the Feeling tile to feel what lightness does.
- Value is CIELAB L*, what a black-and-white photo shows. Squint draws the grey of each colour's true luminance, and the Bench shows how light a vivid colour looks beside greys (marked ≈ when it is only a rough estimate).
- A warning when a gradient takes a vivid blue toward white or grey, where blue can look purple even at the same hue angle.
- Open, paste or drop palettes (our file, GIMP palettes, JSON or any text with hex codes); share links that keep names, roles and locks; undo and redo; autosave. A shared link never replaces your saved palette: Undo brings it back.
- Works on phones and tablets: a one-row top bar, a recipe sheet that folds down, and a pinch that zooms the 3D view even when it starts on a colour.
- Keyboard and screen readers: arrow keys move through tabs and choices, every control has a tip (press and hold on touch), focus rings show on every control, and text meets 4.5 : 1 contrast.
