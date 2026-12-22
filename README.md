# Color Studio

Color Studio is a browser app for making colour palettes that work, and for learning why they work while you make them. You learn by moving through colour: walk inside a colour solid, grow palettes like plants, stand inside one colour, and watch your palette paint living patterns. Press Space for a new palette. Every palette comes with its reasons: the value range, the steps between colours, whether colour-blind viewers can tell them apart, text contrast, and how many hue families it uses, each with the strength of the evidence behind it. It also predicts how harmonious each pair looks and how the palette feels (warm or cool, heavy or light, active or passive), from models fitted to people's ratings in published studies. Drag colours around a 3D model of colour space and feel the wall where the screen, or the printing press, runs out of colour. Pick a rule for your job: a painter's value series, a designer's accent set, chart colours, palettes spread by the golden angle, a chord, or a mood flow you draw across a map of feeling. Set each colour's share of the picture, from equal to 60 · 30 · 10. See the palette in a painting, an interface, a chart, a pattern and a gradient blended four ways, then export it as CSS, Tailwind, design tokens, Adobe swatches, GIMP palettes, gradients or a real-size swatch card.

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

- **Stage.** The view you pick fills the window:
  - **Explore** (home): the colour solid as Voronoi cells, in seven models, with knives that move through it and Maps beside it.
  - **Garden**: palettes that grow, mutate and split.
  - **Room**: one colour all around you, with small experiments.
  - **Grow**: your palette painting living patterns.
  - **Previews**: the palette in a gradient, a painting, an interface, a chart, a pattern, a contrast grid and print.
  - **Bench**: each colour's value series, light to dark.
- **Top bar, one row.** The brand and **?**, the six views, **See as** (colour, values, three colour-vision looks), **Made for** (screen, wide screen, print), Undo and Redo when there is history, Open, Share, Export, and ☰ for the recipe and checks.
- **Recipe sheet, right (☰).** In print, the print condition and each colour's inks. Then the rule cards, the rule's settings (the Mood flow pad, for example), **Why it works**, the value and colour-blind strips, and **What changed**. It starts folded away.
- **Dock, bottom.** The palette: each colour as wide as its share, with its name, hex and value (or inks in print), a lock, and seams you drag to change shares. Beside it the Shares menu, the recipe chip, a small challenge and **Shuffle**.

On a tablet the top bar takes two rows; on a phone the recipe sheet rises from the bottom and the dock row scrolls sideways.

## Help in the app

Every control describes itself on hover or keyboard focus, with its shortcut (press and hold on touch). Words with a dotted underline explain themselves. Each view teaches by doing: its note says what you are looking at, then quiets after a few seconds. **?** lists every shortcut, the keys of the view you are in, the words the app uses, what its evidence grades mean and its honest limits.

## Workflow

1. **Explore.** Turn the solid, switch models, and pick a knife: Level shows one value, Page one hue and its opposite, Lens a cut that faces you and moves through the inside. Open Maps for wheels, Level, the distance web, a slice and CIE xy.
2. **Shuffle.** Press Space. Lock a colour you like (L, or the circle on its swatch) and Shuffle keeps it.
3. **Pick a rule** in the recipe sheet (☰): Value plan, Sunflower, Harmony, Value series, Accent set, Chart colours, Mood flow or Chord. Each says what it does and how strong the evidence is.
4. **Set the shares.** Drag the seams between swatches, or pick a preset in Shares.
5. **Play.** Grow a palette in Garden, feel a colour in Room, watch it paint in Grow. Keep what you like.
6. **Read why it works.** A weak check has a **Try** button that fixes it in one click, and the log says what changed.
7. **Check it in use.** Previews and Bench, with See as (S for values, V for colour-vision looks) everywhere.
8. **Print.** Made for → Print: the wall becomes what an offset press can print, each colour gets its inks, and **Fit all to print** moves the rest inside.
9. **Export or share.** Export (⌘E) writes any of 14 formats. Share copies a link that opens the same palette with its recipe and shares.

## Feature reference

### Rules

| Rule | For | What it does | Evidence |
| --- | --- | --- | --- |
| Value plan | Anyone | Values step evenly from light to dark, planned first; hues turn by the golden angle, optionally in 1 to 3 hue families | A for value range and steps |
| Sunflower | Generative work | Hues spread by the golden angle, 137.5°, as seeds in a sunflower head | Maths: even spread, not a beauty rule |
| Harmony | Tradition | Analogous, complementary, split, triad and square schemes, built in OKLCH with even values | Tradition; analogous has the most support |
| Value series | Painters | One hue in even value steps, warm lights and cool shadows | A for value steps |
| Accent set | Designers | Background, surface, main, accent and text; text passes AAA | Standard (WCAG 2.2) |
| Mood flow | Feeling | A path you draw across cool–warm and light–heavy, with calm–active per station; colours follow it in order | B: Ou et al. (2018) scales, tested in 10 groups from 9 countries |
| Chord | Music | A chord as colours: lightness as pitch, chroma as loudness, hue as the note name | Analogy; lightness as pitch has the strongest support |
| Chart colours | Data | Categorical colours kept apart for colour-blind viewers too; sequential and diverging ramps | A for colour-blind distinctness |

### Views

| View | What you do there |
| --- | --- |
| Explore | Turn the colour solid in seven models. Knives: Whole, Level, Page, Lens. Look: Cells, Smooth or Blocks, with value lines. Maps: three wheels, Level (one click to the same value, or even steps), the distance web, a hue slice, CIE xy. Seeds can be weighted by your shares and stretched along lightness |
| Garden | Mutate grows children from a parent palette; Split halves one colour into 2, 4, 8 and up to 64 by value, warmth and chroma, as the I Ching's lines do |
| Room | The afterimage, one chip in two rooms, Which is lighter? (Esc leaves each), Keep a copy |
| Grow | Reaction–diffusion, line growth, slime mould, flow lines, veins and pebbles, each painting with your palette at its shares |
| Previews | Gradient (four blends), harmony and feeling tiles, painting, interface, chart, pattern, contrast grid, print |
| Bench | Each colour's value series; click a step to swap it in |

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
| Design tokens | .tokens.json | W3C DTCG: Tokens Studio, Style Dictionary |
| Adobe swatches | .ase | Illustrator, Photoshop, InDesign, Affinity; CMYK in CMYK mode |
| Photoshop | .aco | Photoshop swatches with names |
| GIMP / Krita | .gpl | GIMP, Inkscape, Krita, Blender |
| CSS gradient | .gradient.css | The chosen blend, with an sRGB copy for older browsers |
| SVG gradient | .gradient.svg | A real-size bar; extra stops hold the blend in apps that only blend sRGB |
| SVG card / PNG card | .svg / .png | A real-size swatch card with hex, OKLCH, Lab and inks; PNG at 300 dpi |
| Palette file | .json | Opens again with its recipe and locks |
| Text | .txt | Hex codes and names |

## Controls

| Control | Where | What it does |
| --- | --- | --- |
| Explore, Garden, Room, Grow, Previews, Bench | Top bar | The six views |
| See as | Top bar | Colour, values (each colour as its grey), deutan, protan, tritan (Viénot 1999, Brettel 1997) |
| Made for | Top bar | Screen (sRGB), wide screen (Display P3) or print (CMYK) |
| ☰ | Top bar | The recipe and checks |
| Model, knife, Look, Maps | Explore dock | The model drawn, the cut, cells or smooth, the 2D maps |
| Rule cards | Recipe sheet | The generator |
| Mood pad | Recipe sheet, Mood flow | Drag stations; calm–active sliders; presets; add or remove a station |
| Try | Why it works | A one-click fix for a weak check |
| Print condition, Fit all to print | Recipe sheet, print | The press data, and moving every colour inside its wall |
| Seams, Shares | Dock | Each colour's share of the picture |
| Lock | Each swatch | Shuffle keeps this colour |

## Keyboard shortcuts

| Key | Does |
| --- | --- |
| Space | Shuffle |
| L | Lock or unlock the selected colour |
| [ and ] | Previous or next colour |
| ↑ ↓ | Selected colour lighter or darker (value ±2) |
| ← → | Hue −5° or +5° |
| Shift + ↑ ↓ | More or less chroma |
| 1 to 6 | Explore, Garden, Room, Grow, Previews, Bench |
| S | See the values (squint) |
| V | Next colour-vision look |
| ⌘Z, ⇧⌘Z | Undo, redo |
| ⌘O, ⌘S, ⌘E | Open, save the palette file, export |
| ⌘V | Paste hex codes, a palette file or a Coolors link |
| ? | Help, with the keys of the view you are in |

Explore: M next model, K next knife, C cells or smooth, I value lines, G maps, `,` and `.` move the knife, N scan. Garden: M mutate or split, U use the leaves. Room: A afterimage, C two rooms, W which is lighter, K keep. Grow: N next pattern, P pause, A add a seed, G ground.

## How it works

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
| App size | 145 kB gzip, plus 134 kB for three.js and 8–30 kB for each view, loaded when first shown |
| Print data | 3 Fogra files, 240 kB together, each loaded the first time it is picked |

- CMYK is not a printer profile. Your own `.icc` profiles, GRACoL and Japan Color are planned.
- APCA contrast is not included yet: its licence needs a decision first. WCAG 2.2 is used.
- Harmony and feeling are predictions of average ratings of flat colours on grey, from lab studies. They are not your taste. Averaging pairs was tested only with the 2006 model, on up to three colours.
- The 3D view turns and zooms but does not pan.
- Mood flow's feelings are predictions for flat colours on grey. Very warm and very passive together cannot be reached: warmth needs chroma, and chroma reads as active. The three scales leave almost no free choice of hue, so Shuffle barely changes a Mood palette.
- Garden's Split can make up to 64 colours; a palette holds up to 12, so "Use 12 of these" keeps 12 spread evenly round the circle.
- Tested in Chrome on macOS. Safari, Firefox and real touch devices are not yet checked.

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
  App.tsx              boot, print loading, reasons and fixes, keyboard, files, autosave, flow
  state.ts             the palette, recipe, shares, locks, views and undo history as a pure reducer
  engine.ts            the one door to the shared engine
  components/          top bar, recipe sheet, dock and swatches, Mood pad, export dialog, help, tooltips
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

## License

MIT. See [LICENSE](LICENSE).
