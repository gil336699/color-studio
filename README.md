# Color Studio

Color Studio is a browser app for making colour palettes and gradients, and for learning how colour works while you make them. It opens on a sky computed from the physics of sunlight in air. Drag the sun and the palette follows: midday blues, a sunset's oranges, the blue hour. Switch to a leaf and drag it through the seasons as its pigments change, or heat a glowing coal from dull red to blue-white. Hold still on anything to see why it has that colour. Each scene gives you a palette, each colour as wide as its share of the picture; six named variations (Warmer, Calmer, More contrast, One accent…) each change one idea, and their names teach it. Three checks say whether it reads in grey, whether people with red–green colour blindness can tell the colours apart, and whether text on it is readable. Tap one to see the whole screen in grey or as a colour-blind eye may see it; a weak one has a one-click fix. Picture paints your palette as flow lines, pebbles or veins, and Space grows new palettes from a rule: a painter's value plan, a designer's accent set, chart colours, the golden angle, a chord, or a mood flow. Look inside opens the deeper views: walk inside a 3D colour solid, grow palettes like plants, stand inside one colour. Make exports CSS, Tailwind, design tokens, Adobe and Procreate swatches, gradients, print colours (CMYK) and a picture.

**Use it online:** https://gil336699.github.io/color-studio/

Everything runs in your browser. Your palettes stay on your computer.

The colour maths lives in its own repository, [color-engine](https://github.com/gil336699/color-engine), so Voronoi Studio, Line Growth and the other studios can share it.

## Run

Needs Node 22 or newer.

```bash
git clone --recurse-submodules https://github.com/gil336699/color-studio.git
cd color-studio
npm install
npm run dev
```

Then open the address Vite prints. If you cloned without `--recurse-submodules`, run `git submodule update --init` first.

## Publish

Every push to `main` is built and published to GitHub Pages by `.github/workflows/pages.yml`. To host it anywhere else, run `npm run build` and serve the `dist` folder; asset paths are relative, so any folder or domain works.

## Layout

- **The scene fills the window.** Four sources, one law of nature each, picked by name at the top, with ← → or a two-finger swipe on a trackpad:
  - **Sky** (home): drag the sun. Sunlight is followed through the air at 16 wavelengths. Starlings swirl at dusk, gulls pass by day: move the pointer near them and they flee, hold on them to see why.
  - **Leaf**: drag across the branch to turn the season. Three pigments make the colours.
  - **Glow**: drag up to heat it, from coals to a candle, a lamp filament and a star. Planck's law, and a candle's blue base.
  - **Picture**: your palette as a painting (flow lines, pebbles or veins), each colour at its share. Here Space grows a palette from the rule you pick.
- **Top left:** the four sources by name, **New** (another scene of the same kind), a field for words (dusk, autumn, warm, candle), rule names or a hex code, and Undo when there is history.
- **Top right:** **Look inside**, **?** for help and **Make** for export, the only tinted button.
- **Bottom:** one glass panel: six variations, the palette strip (each colour as wide as its share; drag the seams; click a colour for its card), the gradient (click it to export) and three checks you can tap. The whisper above it says what just happened, and why.
- **A colour's card:** its value, chroma and hue, its share, its contrast as text on white and on black, nine steps of the same colour from light to dark, its hex, Copy, Lock, Look inside and Remove.
- **Look inside:** the deeper views, with Done to come back: **Solid** (the colour solid as Voronoi cells, in seven models, with knives that move through it), **Garden** (palettes that grow, mutate and split), **Room** (one colour all around you), **Grow** (living patterns), **In use** (gradient, painting, interface, chart, contrast grid, print) and **Values** (each colour's value series).

On a phone the sources and Look inside's views become menus, the word field, Look inside and Help move into ⋯, the variations scroll sideways, and every control is at least 44 points.

## Help in the app

The first visit shows three steps: drag, hold, pick another light. Hold still on anything for a bubble that explains it, with a small chart of the light behind it. Every control describes itself on hover or keyboard focus, with its shortcut (press and hold on touch). The whisper above the variations says what each change did, and Undo names what it undid. **?** lists every shortcut, how each source computes its colours and what it simplifies, the words the app uses, what its evidence grades mean and its honest limits.

## Workflow

1. **Find a scene.** Drag the sun, the season or the heat until the palette feels right, or type a word: dusk, autumn, candle.
2. **Hold to learn.** Hold still on the sky, a leaf or the flame to see why it has that colour.
3. **Vary it.** Hover a variation to preview it; click to keep it. Lock a colour you love in its card and new scenes keep it.
4. **Set the shares.** Drag the seams between colours in the strip.
5. **Check it.** Tap Reads in grey or Red–green safe to see the whole screen that way; a weak check has a fix you can preview.
6. **Use your own colour.** Type a hex code and Picture builds palettes around it.
7. **Look inside** for the colour solid, Garden, Room, Grow, the palette in use and each colour's values.
8. **Make.** Pick screen or print, then export, copy a link or save the picture.

## Feature reference

### Rules (Picture, Space)

| Rule | For | What it does | Evidence |
| --- | --- | --- | --- |
| Natural | Anyone | Light first (a wide value range in clear steps), then hues in natural order (yellows light, blues dark); the most vivid colour gets the smallest area | Value and natural order: museum paintings and Wada's combinations (research note 19); vivid-is-small holds only weakly, in paintings |
| Value plan | Anyone | Values step evenly from light to dark, planned first; hues turn by the golden angle, optionally in 1 to 3 hue families | A for value range and steps |
| Sunflower | Generative work | Hues spread by the golden angle, 137.5°, as seeds in a sunflower head | Maths: even spread, not a beauty rule |
| Harmony | Tradition | Analogous, complementary, split, triad and square schemes, built in OKLCH with even values | Tradition; analogous has the most support |
| Value series | Painters | One hue in even value steps, warm lights and cool shadows | A for value steps |
| Accent set | Designers | Background, surface, main, accent and text; text passes AAA | Standard (WCAG 2.2) |
| Mood flow | Feeling | A path you draw across cool–warm and light–heavy, with calm–active per station; colours follow it in order | B: Ou et al. (2018) scales, tested in 10 groups from 9 countries |
| Chord | Music | A chord as colours: lightness as pitch, chroma as loudness, hue as the note name | Analogy; lightness as pitch has the strongest support |
| Chart colours | Data | Categorical colours kept apart for colour-blind viewers too; sequential and diverging ramps | A for colour-blind distinctness |

### Sources

| Source | Drag | What makes the colours |
| --- | --- | --- |
| Sky | The sun, anywhere in the sky | Rayleigh scattering by air (about 1/λ⁴), Mie scattering by haze, ozone absorption, through 16 wavelengths and the CIE 1931 observer |
| Leaf | Across the branch: the season | Chlorophyll, carotenoids and anthocyanins absorbing daylight, by season and species |
| Glow | Up and down: the temperature, 1,000 to 12,000 K | Planck's law; coals, a candle, a filament and a star; a candle's blue base from CH and C₂ molecules |
| Picture | Tap to add a swirl | Your palette painted as flow lines, pebbles or veins at its shares |

### Variations

Warmer and Cooler turn hues and keep every value; Calmer and Bolder change chroma; Lighter and Deeper move every value; More contrast spreads values apart; Fewer colours merges the closest pair; One tint leans every colour toward the biggest; One accent quiets all but the smallest. Six are offered at a time, chosen to make a visible change to the palette you have.

### Views

| View | What you do there |
| --- | --- |
| Solid | Turn the colour solid in seven models. Knives: Whole, Level, Page, Lens. Look: Cells, Smooth or Blocks, with value lines. Maps: three wheels, Level (one click to the same value, or even steps), the distance web, a hue slice, CIE xy |
| Garden | Mutate grows children from a parent palette; Split halves one colour into 2, 4, 8 and up to 64 by value, warmth and chroma, as the I Ching's lines do |
| Room | The afterimage, one chip in two rooms, Which is lighter? (Esc leaves each), Keep a copy |
| Grow | Reaction–diffusion, line growth, slime mould, flow lines, veins and pebbles, each painting with your palette at its shares |
| In use | Gradient (four blends), harmony and feeling tiles, painting, interface, chart, pattern, contrast grid, print |
| Values | Each colour's value series; click a step to swap it in |

### Composition

Each swatch is as wide as its share. Drag a seam, use the arrow keys on it, or pick a preset: **Equal** (maths), **60 · 30 · 10**, **Golden split** and **Balanced by lightness** (traditions, not lab findings); no share drops below 2 %. Explore and Grow use the shares: cells and patterns take room in proportion, and the strip under the palette shows what was really drawn.

### Checks in Why it works

| Check | Good | Grade |
| --- | --- | --- |
| Value range (lightest to darkest) | 50 or more | A |
| Value steps (closest two values) | 8 or more | A |
| Closest pair (ΔEOK) | 0.08 or more | Standard |
| Red–green colour blind (closest pair as a protanope or deuteranope may see it) | 0.08 or more | A |
| Blue–yellow colour blind | 0.08 or more | A |
| Text contrast (darkest on lightest) | 7 : 1 or more | Standard |
| Hue families | 2 or 3 | B |
| Predicted harmony (mean of every pair, with the weakest pair named) | above +0.15 | B |
| Feels (warm–cool, heavy–light, active–passive) | shown, not graded | B (heavy–light A) |

### Harmony and feeling

Two Previews tiles turn published models into things to touch.

- **Harmony.** Every pair of colours is a bubble, as Ou and Luo drew their own results: filled is harmonious, hollow is not. Point at a pair to see which part of the model helps or hurts it. The default is the universal model of Ou et al. (2018), fitted to 166 people in 7 groups (Chinese, Taiwanese, Thai, Spanish, Argentinian, Iranian, Hungarian). "Universal" is the paper's name; its authors found harmony less shared between people than colour feelings. The second view is Ou & Luo (2006), which also scores each colour's own hue: for its observers, pairs with blue or light yellow were more harmonious. A palette scores the mean of its pairs (Ou et al. 2011). That averaging was tested only with the 2006 model, on sets of up to three colours; the 2018 model was fitted on pairs only. Differences under 0.25 are within the 2006 model's error; none is published for the 2018 model.
- **Feeling.** Each colour sits on the active–passive and heavy–light scales of Ou et al. (2018), with a warm–cool strip below; the ring is the palette, the mean of its colours. Drag a dot up or down to change its lightness, because lightness alone sets heavy–light; at the wall its chroma is cut too. Fitted to British, Chinese and Japanese observers, and tested on colour pairs with 10 groups of people from 9 countries, Taiwan included.
- **Left out on purpose.** Szabó et al. (2010): the printed formulas cannot be read reliably. The non-adjacent rule of Ou et al. (2011): it is patented (US 8,427,498).

### Gradients

The Gradient tile blends the palette four ways and measures each: **sRGB** (what most apps and SVG do), **Linear light**, **OKLab** and **OKLCH**. For each it shows how much darker or lighter the middle comes out, how far the chroma dips toward grey, and how uneven the steps are, measured in CIEDE2000 so no blend space grades itself. Two small plots show the paths from above and the value along the way. The row you pick is the one the gradient exports use. A gradient that takes a vivid blue toward white or grey gets a warning: blue can look purple there even at the same hue angle. From Hung & Berns' 1995 data the shift is about 10–30° in OKLab toward white, and up to about 13° toward grey.

### Print (CMYK mode)

| Print condition | Paper | Ink limit | Data |
| --- | --- | --- | --- |
| FOGRA51 | Premium coated (PSO Coated v3) | 300 % | Fogra, unmodified |
| FOGRA52 | Uncoated (PSO Uncoated v3) | 300 % | Fogra, unmodified |
| FOGRA39 | Coated, older standard (ISO Coated v2) | 330 % | Fogra, unmodified |

### Exports

| Format | File | For |
| --- | --- | --- |
| CSS variables | .css | Hex for every browser, OKLCH where supported |
| Tailwind 4 / Tailwind 3 | .css / .js | An `@theme` block / a config snippet |
| SCSS | .scss | Variables and a `$palette` map |
| Design tokens (Figma) | .tokens.json | W3C DTCG: Figma through the Tokens Studio plugin, Style Dictionary |
| Adobe swatches | .ase | Illustrator, Photoshop, InDesign, Affinity; CMYK in CMYK mode |
| Photoshop | .aco | Photoshop swatches with names |
| Procreate | .swatches | A Procreate palette on iPad: up to 30 colours, sRGB (Procreate keeps colours, not names) |
| GIMP / Krita | .gpl | GIMP, Inkscape, Krita, Blender |
| CSS gradient | .gradient.css | The chosen blend, with an sRGB copy for older browsers |
| Gradient picture | .gradient.png | The gradient as a 300 dpi picture, for any app |
| SVG gradient | .gradient.svg | A real-size bar; extra stops hold the blend in apps that only blend sRGB |
| SVG card / PNG card | .svg / .png | A real-size swatch card with hex, OKLCH, Lab and inks; PNG at 300 dpi |
| Palette file | .json | Opens again with its recipe and locks |
| Text | .txt | Hex codes and names |

## Controls

| Control | Where | What it does |
| --- | --- | --- |
| The scene | Full window | Drag to change it: the sun, the season, the heat; on Picture, tap to add a swirl |
| Sky, Leaf, Glow, Picture | Top left (a menu on phones) | The four sources |
| New | Top left | Another scene of the same kind: another sky, tree or light; on Picture, a new palette from the rule |
| Word field | Top left (in ⋯ on phones) | Words (dusk, autumn, warm, pastel, candle), rule names, variation names or a hex code |
| Undo | Top left | Appears when there is history; the whisper names what it undid |
| Look inside, ? and Make | Top right (Look inside and ? in ⋯ on phones) | The deeper views; Help; export, links, Save picture and Open |
| Rule | Picture, top | The rule Space and New use |
| Flow lines, Pebbles, Veins | Picture, top | The painting |
| Variations | Above the strip | Hover (press and hold on touch) to preview, click to keep |
| Palette strip | Bottom | Each colour as wide as its share; drag seams; click a colour for its card |
| Checks and fixes | Below the strip | Tap Reads in grey or Red–green safe to see the screen that way; Text contrast says what to change; hover a fix to preview it |
| Card | Above the dock | Value steps, hex, contrast as text on white and black, Copy, Lock, Look inside, Remove |
| Solid, Garden, Room, Grow, In use, Values, Done | Look inside | The deeper views, and the way back |

## Keyboard shortcuts

| Key | Does |
| --- | --- |
| ← → | Previous or next source |
| Tab to the scene, then ↑ ↓ | Turn the sun, the season or the temperature (Shift or Page Up/Down for big steps); Enter shows why |
| Space | A new scene; on Picture and in Look inside, a new palette from the rule |
| / | Type a word, a rule or a hex code |
| L | Lock or unlock the open colour |
| Delete | Remove the open colour |
| ⌘Z, ⇧⌘Z | Undo, redo |
| ⌘O, ⌘S, ⌘E | Open, save the palette file, Make |
| ⌘V | Paste hex codes, a palette file or a Coolors link |
| Esc | Close the bubble, then the card, then Look inside |
| ? | Help |

In Look inside: [ and ] select a colour, ↑ ↓ change its value by 2, ← → its hue by 5°, Shift + ↑ ↓ its chroma; 1 to 6 pick a view; S squints; V the next colour-vision look. Solid: M next model, K next knife, C cells or smooth, I value lines, G maps, `,` and `.` move the knife, N scan. Garden: M mutate or split, U use the leaves. Room: A afterimage, C two rooms, W which is lighter, K keep.

## How it works

- **Spectral colour.** Every natural scene is computed as light at each wavelength, then seen through the CIE 1931 standard observer (Wyman, Sloan and Shirley's 2013 multi-lobe fit). Surfaces are lit by daylight, approximated as a 6500 K glow and adapted to D65, so white stays white. Bright light is brought into screen range with the Khronos PBR Neutral tone map, which keeps colours close to their hue.
- **Sky.** Single scattering after Nishita et al. (1993) and Bruneton (2017): air molecules scatter about 1/λ⁴ (Rayleigh), haze scatters all wavelengths, mostly forward (Mie), and ozone absorbs a little orange-red (the Chappuis band, which keeps twilight blue). Light is followed at 16 wavelengths, with an approximate second bounce. The GPU shader and the CPU code that makes the palette are twins, so the strip shows the sky you see. The sun is drawn at its real size (0.53°) with limb darkening, and the glare around it follows the CIE glare spread function. Valley mist is a thin layer of droplets near the ground. The sun goes down to 6° below the horizon, where civil twilight ends; past that a real sky is lit by light scattered many times, which single scattering cannot give. Near the horizon the eye adapts less to the dim sky, and the palette weighs vivid colours more, so a sunset's few orange pixels are not lost in the blue. Tree crowns along the near ridges keep a real width (about 9 m), so they shrink with distance, and slopes facing the sun are lighter.
- **Birds.** A flock from three local rules (Reynolds' boids): keep a little space, match your neighbours' heading, stay near them. Each bird follows its seven nearest neighbours however far apart they are, as starlings do (Ballerini et al. 2008). Starlings swirl near a roost at dusk and dawn, gulls cross by day, and the pointer is a hawk they flee. Each bird's colour is its feathers lit by the same sun and sky, then the air in between, so far birds look paler. Banked wings face you and look darker, which makes the dark waves of a murmuration.
- **Leaf.** Daylight reflected by a leaf whose chlorophyll, carotenoids and anthocyanins change with the season; each pigment's absorption is a smooth band placed where it sits in a living leaf (about 15–20 nm longer than in solvent), not a measured spectrum, checked against measured leaves (USGS splib07: summer green near C* 22, ginkgo gold near C* 62). Leaves are drawn as vector shapes: each tree's lobes, teeth and veins, a margin that turns first and veins that stay green longest, a soft fold and shadows on the paper.
- **Glow.** Planck's law for a body at 1,000 to 12,000 K. What glows changes with the heat: a bed of coals, a candle (its yellow is glowing soot near 1,900 K, its blue base CH and C₂ emission bands), a tungsten filament, then a star. Bright light is compressed in brightness only, so each colour keeps its hue.
- **Picture.** Flow lines are brush ribbons along a flow field: each lands at half width, swells, then lifts off to a point, with a light and a dark streak like a loaded brush. Pebbles are lit stones (an oval with small bulges, a soft highlight and a contact shadow), packed so none overlap. Veins grow toward scattered points (space colonisation) and are drawn as smooth tapered ribbons that thin where they divide. Each pattern solves its width or size so every colour covers its share; the cover it reached is measured from the drawing.
- **Palettes from scenes.** The picture is sampled and grouped by area-weighted k-means in OKLab; colours closer than about 0.035 merge, and each colour's share is the area it covers.
- **Variations** keep the idea they don't change: Warmer, Cooler, Calmer, Bolder, One tint and One accent solve each colour's lightness so its value stays within 0.05.
- **Colour space.** Colours live in OKLCH (lightness, chroma, hue), built on OKLab, through XYZ D65 with the CSS Color 4 matrices.
- **Value.** Value, the painter's word, is CIELAB L*: what a black-and-white photo shows, and about Munsell value × 10 (within about 1). The rules solve each colour's lightness so its value lands where it was planned, and Squint draws each colour as the grey of the same luminance. Vivid colours look lighter than their value (the Helmholtz–Kohlrausch effect); the Bench shows this "looks like" number (Fairchild & Pirrotta 1991) when it differs by 5 or more, marked "about" for colours darker or more vivid than the ones it was tested on (pure blue: value 32, looks about 77).
- **Harmony and feeling.** Predicted from CIELAB with the D65 white, as the Ou models were fitted; the engine's tests match values computed from the papers' formulas and colours (research notes 07 and 08): harmony to 0.0005, feeling to 0.01.
- **Explore's solid.** The surface is the model's own formula, sampled finely by hue so round models stay whole. A shader finds, for every pixel, the nearest seed under the chosen measure (weights and lightness stretch included) and paints that seed's exact colour, with gaps measured in screen pixels. There is no lighting, so a colour never changes with the angle. Maps are SVG.
- **Mood flow.** Ou et al.'s heaviness depends on L* alone, so value comes straight from it. Activity fixes an ellipse in the a*b* plane at that L*; warmth then picks a point on it, found by sampling and bisection. Each feeling gives up to two colours; the whole path is chosen at once (the Viterbi method), preferring colours the screen can show, then short steps between neighbours, then the base hue. Colours past the screen's wall are pulled in at the same hue and lightness and marked "(closest reachable)".
- **The wall.** For each lightness and hue, the most chroma the gamut can hold, found where the colour first leaves the RGB cube. Gamut mapping follows the CSS Color 4 ray trace. In CMYK mode the wall is the smaller of the screen's and the press's.
- **Print.** A forward model interpolates Fogra's 1,617 measured patches (tetrahedral within each black level, linear between them) and reproduces them exactly; held-out patches come back within a mean ΔE2000 of 0.2. Separation uses medium grey-component replacement and searches black levels nearest the rule within the ink limit, as real separators do.
- **Checks.** Differences use ΔEOK; colour-blind checks simulate on linear sRGB; contrast is WCAG 2.2. Every check returns its sentence, source and grade.
- **Honest limits.** No harmony formula is proven to predict what everyone likes; the app shows the evidence for each check instead of one beauty score. CMYK is approximate: it is Fogra's reference data, not your printer's profile, so proof important work with your printer.

## Known limits

| What | Measured |
| --- | --- |
| Building a print model the first time CMYK mode needs it | about 180 ms (Apple silicon), on the main thread |
| Separating one colour into inks | about 2–5 ms (two starts per black level, so dark colours get black ink) |
| App size | 171 kB gzip, plus 134 kB for three.js and 8–30 kB for each view, loaded when first shown |
| Print data | 3 Fogra files, 240 kB together, each loaded the first time it is picked |

- CMYK is not a printer profile. Your own `.icc` profiles, GRACoL and Japan Color are planned.
- APCA contrast is not included yet: its licence needs a decision first. WCAG 2.2 is used.
- Harmony and feeling are predictions of average ratings of flat colours on grey, from lab studies. They are not your taste. Averaging pairs was tested only with the 2006 model, on up to three colours.
- The 3D view turns and zooms but does not pan.
- Mood flow's feelings are predictions for flat colours on grey. Very warm and very passive together cannot be reached: warmth needs chroma, and chroma reads as active. The three scales leave almost no free choice of hue, so Shuffle barely changes a Mood palette.
- Garden's Split can make up to 64 colours; a palette holds up to 12, so "Use 12 of these" keeps 12 spread evenly round the circle.
- The flock simulates 600 starlings and draws each with two companions; real murmurations can hold tens of thousands. Birds are left out of the palette, and they hide when the system asks for less motion.
- The sun stops at 6° below the horizon (the end of civil twilight). The sky has no clouds and no refraction near the horizon; leaves use simple pigment bands placed at their living-leaf positions, not measured spectra; daylight is a 6500 K blackbody, not the CIE D65 table.
- Procreate swatches are written to the format other tools use; they have not been tried on a real iPad yet.
- On a wide-gamut (Display P3) screen the sky and the glow are drawn in P3, but their palettes are taken in sRGB, so the most saturated sunset and flame colours in the strip can be a little duller than on screen.
- The accent set does not yet keep a typed brand colour as its main colour; it is kept, locked, among the others.
- The card's value steps (92 to 12) and the Values view's series (95 down) are two ladders that do not line up yet.
- Tested in Chrome on macOS, with phone and tablet sizes emulated. Safari, Firefox, real touch devices and VoiceOver are not yet checked.

## Development

```bash
npm run dev         # development server
npm run lint        # ESLint, zero warnings expected
npm test            # Vitest
npm run build       # typecheck and production build
npm run preview     # serve the production build
```

```
src/
  App.tsx              the frame: sources, palette, variations, checks, card, Look inside, keyboard, files, autosave
  state.ts             the palette, recipe, shares, locks, scene and undo history as a pure reducer
  engine.ts            the one door to the shared engine
  frame/               source stage (hold, swipe), main colours of a scene, variations, rules, the Natural generator
  sources/             Sky (WebGL), Leaf, Glow (WebGL), Picture, and the small spectrum charts in hold bubbles
  nature/              spectral colour (CIE observer, Planck, daylight, tone map), the sky model and the flock
  components/          dock (whisper, variations, strip, checks), colour card, Look inside bar, Mood pad, Make, help
  modes/               Explore (three.js solid, Voronoi cells, maps), Garden, Room, Grow, each plain TypeScript
  views/               Previews, the Gradient tile, Bench, pixel painting
  lib/                 walls, print conditions, gradient settings, value text, Voronoi, downloads
vendor/color-engine/   the shared engine, a git submodule: spaces, gamut, differences, colour blindness,
                       contrast, generators (mood flow, chord), composition, scores, files, exports, print
vendor/voronoi-studio/ Voronoi Studio's engine, a git submodule (MIT)
public/print-data/     Fogra's characterization data, unmodified, with its notice
local/                 QA scripts and notes, not committed
```

The engine is plain TypeScript with no dependencies and its own tests. To update it: `git -C vendor/color-engine pull`, then commit the new pointer.

## Credits

Print data: FOGRA51, FOGRA52 and FOGRA39 characterization data © Fogra Forschungsinstitut für Medientechnologien e.V., used unmodified under Fogra's terms. OKLab by Björn Ottosson. 3D view by [three.js](https://threejs.org) (MIT). Voronoi cells by [Voronoi Studio](https://github.com/gil336699/voronoi-studio) (MIT).

Models from the papers: Ou, L.-C. & Luo, M. R. (2006), *Color Research & Application* 31, 191–204; Ou, L.-C. et al. (2011), *CR&A* 36, 355–372; Ou, L.-C. et al. (2018), *CR&A* 43, 736–748; Fairchild, M. D. & Pirrotta, E. (1991), *CR&A* 16, 385–393; Hung, P.-C. & Berns, R. S. (1995), *CR&A* 20, 285–295.

Physics: Wyman, C., Sloan, P.-P. & Shirley, P. (2013), Simple analytic approximations to the CIE XYZ color matching functions, *Journal of Computer Graphics Techniques* 2(2); Nishita, T. et al. (1993), Display of the Earth taking into account atmospheric scattering, *SIGGRAPH '93*; Bruneton, E. (2017), A qualitative and quantitative evaluation of 8 clear sky models, *IEEE TVCG* 23(12); Khronos PBR Neutral tone mapper (Khronos Group, Apache 2.0).

## License

MIT. See [LICENSE](LICENSE).
