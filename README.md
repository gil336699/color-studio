# Color Studio

Color Studio is a browser app for making colour palettes that work, and for learning why they work while you make them. Press Space for a new palette. Every palette comes with its reasons: the value range, the steps between colours, whether colour-blind viewers can tell them apart, text contrast, and how many hue families it uses, each with the strength of the evidence behind it. It also predicts how harmonious each pair looks and how the palette feels (warm or cool, heavy or light, active or passive), from models fitted to people's ratings in published studies. Drag colours around a 3D model of colour space and feel the wall where the screen, or the printing press, runs out of colour. Pick a rule for your job: a painter's value series, a designer's accent set, chart colours, or palettes spread by the golden angle. See the palette in a painting, an interface, a chart, a pattern and a gradient blended four ways, then export it as CSS, Tailwind, design tokens, Adobe swatches, GIMP palettes, gradients or a real-size swatch card.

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

- **Stage.** Colour space fills the window: the 3D solid, a Top view (the hue wheel at one value) or a Side view (one hue, value up and chroma out). Previews and Bench show the palette in use instead.
- **Top bar.** The brand and **?**, the five views, Squint and the colour-vision looks, RGB or CMYK, sRGB or Display P3, Undo and Redo, Open, Share and Export.
- **Inspector, right.** In CMYK mode, the print condition and each colour's inks. Then the rule cards, the rule's settings, **Why it works**, a value strip with a colour-blind strip below it, and **What changed**.
- **Dock, bottom.** The palette itself: each colour with its name, hex and value (or inks in CMYK mode), a lock, the recipe, a small challenge and **Shuffle**.

On a narrow window the inspector moves to a sheet at the bottom; on a phone the top bar wraps and the dock shows names only.

## Help in the app

Every control describes itself on hover or keyboard focus, with its shortcut. Words with a dotted underline explain themselves. A three-step quick start greets first visits, and **?** lists every shortcut, the words the app uses, what its evidence grades mean and its honest limits.

## Workflow

1. **Shuffle.** Press Space. Lock a colour you like (L, or the circle on its swatch) and Shuffle keeps it.
2. **Pick a rule** for your job: Value plan (any), Sunflower (generative), Harmony (tradition), Value series (painters), Accent set (designers) or Chart colours (data). Each rule says what it does and how strong the evidence is.
3. **Read why it works.** A weak check has a **Try** button that fixes it in one click, and the log says what changed.
4. **Move colours by hand.** Drag a bead in 3D, Top or Side; it stops at the wall, and the app says why. Arrow keys nudge the selected colour.
5. **Check it in use.** Previews shows a gradient, a painting, an interface, a chart, a pattern, a contrast grid and print. Bench shows each colour's value series. Squint (V) and the colour-vision looks (B) apply everywhere.
6. **Print.** Switch to CMYK: the wall becomes what an offset press can print, each colour gets its inks, and **Fit all to print** moves the rest inside.
7. **Export or share.** Export (⌘E) writes any of 14 formats. Share copies a link that opens the same palette with its recipe.

## Feature reference

### Rules

| Rule | For | What it does | Evidence |
| --- | --- | --- | --- |
| Value plan | Anyone | Values step evenly from light to dark, planned first; hues turn by the golden angle, optionally in 1 to 3 hue families | A for value range and steps |
| Sunflower | Generative work | Hues spread by the golden angle, 137.5°, as seeds in a sunflower head | Maths: even spread, not a beauty rule |
| Harmony | Tradition | Analogous, complementary, split, triad and square schemes, built in OKLCH with even values | Tradition; analogous has the most support |
| Value series | Painters | One hue in even value steps, warm lights and cool shadows | A for value steps |
| Accent set | Designers | Background, surface, main, accent and text; text passes AAA | Standard (WCAG 2.2) |
| Chart colours | Data | Categorical colours kept apart for colour-blind viewers too; sequential and diverging ramps | A for colour-blind distinctness |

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
| 3D, Top, Side, Previews, Bench | Top bar | The five views |
| Squint | Top bar | Every colour as its grey value |
| Normal, Deutan, Protan, Tritan | Top bar | Colour-vision simulations (Viénot 1999, Brettel 1997) |
| RGB, CMYK | Top bar | Screen colours, or what an offset press prints |
| sRGB, P3 | Top bar | The screen gamut palettes are built in (RGB mode) |
| Rule cards | Inspector | The generator |
| Colours, Hue families, Scheme, Chart, Base hue, Lightest and Darkest value, Calm to vivid | Inspector | The rule's settings |
| Try | Why it works | A one-click fix for a weak check |
| Quiet | What changed | Stops the wall messages |
| Print condition, Fit all to print | Inspector, CMYK mode | The press data, and moving every colour inside its wall |
| Lock | Each swatch | Shuffle keeps this colour |
| Blend rows, Light to dark / Dock order | Gradient tile | The blend and order for gradient exports |

## Keyboard shortcuts

| Key | Does |
| --- | --- |
| Space | Shuffle |
| L | Lock or unlock the selected colour |
| [ and ] | Previous or next colour |
| ↑ ↓ | Selected colour lighter or darker (value ±2) |
| ← → | Hue −5° or +5° |
| Shift + ↑ ↓ | More or less chroma |
| 1 to 5 | 3D, Top, Side, Previews, Bench |
| V | Squint |
| B | Next colour-vision look |
| 0 | Reset the 3D camera |
| ⌘Z, ⇧⌘Z | Undo, redo |
| ⌘O, ⌘S, ⌘E | Open, save the palette file, export |
| ⌘V | Paste hex codes, a palette file or a Coolors link |
| ? | Help |

## How it works

- **Colour space.** Colours live in OKLCH (lightness, chroma, hue), built on OKLab, through XYZ D65 with the CSS Color 4 matrices.
- **Value.** Value, the painter's word, is CIELAB L*: what a black-and-white photo shows, and about Munsell value × 10 (within about 1). The rules solve each colour's lightness so its value lands where it was planned, and Squint draws each colour as the grey of the same luminance. Vivid colours look lighter than their value (the Helmholtz–Kohlrausch effect); the Bench shows this "looks like" number (Fairchild & Pirrotta 1991) when it differs by 5 or more, marked ≈ for colours darker or more vivid than the ones it was tested on (pure blue: value 32, looks ≈ 77).
- **Harmony and feeling.** Predicted from CIELAB with the D65 white, as the Ou models were fitted; the engine's tests match values computed from the papers' formulas and colours (research notes 07 and 08): harmony to 0.0005, feeling to 0.01.
- **The wall.** For each lightness and hue, the most chroma the gamut can hold, found where the colour first leaves the RGB cube. Gamut mapping follows the CSS Color 4 ray trace. In CMYK mode the wall is the smaller of the screen's and the press's.
- **Print.** A forward model interpolates Fogra's 1,617 measured patches (tetrahedral within each black level, linear between them) and reproduces them exactly; held-out patches come back within a mean ΔE2000 of 0.2. Separation uses medium grey-component replacement and searches black levels nearest the rule within the ink limit, as real separators do.
- **Checks.** Differences use ΔEOK; colour-blind checks simulate on linear sRGB; contrast is WCAG 2.2. Every check returns its sentence, source and grade.
- **Honest limits.** No harmony formula is proven to predict what everyone likes; the app shows the evidence for each check instead of one beauty score. CMYK is approximate: it is Fogra's reference data, not your printer's profile, so proof important work with your printer.

## Known limits

| What | Measured |
| --- | --- |
| Building a print model the first time CMYK mode needs it | about 180 ms (Apple silicon), on the main thread |
| Separating one colour into inks | about 1.4 ms |
| App size | 127 kB gzip, plus 136 kB for the 3D view, loaded when first shown |
| Print data | 3 Fogra files, 240 kB together, each loaded the first time it is picked |

- CMYK is not a printer profile. Your own `.icc` profiles, GRACoL and Japan Color are planned.
- APCA contrast is not included yet: its licence needs a decision first. WCAG 2.2 is used.
- Harmony and feeling are predictions of average ratings of flat colours on grey, from lab studies. They are not your taste. Averaging pairs was tested only with the 2006 model, on up to three colours.
- The 3D view turns and zooms but does not pan.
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
  App.tsx              boot, print loading, reasons and fixes, keyboard, files, autosave
  state.ts             the palette, recipe, locks, views and undo history as a pure reducer
  engine.ts            the one door to the shared engine
  components/          top bar, inspector, dock, export dialog, help, tooltips and dialogs
  views/               3D (three.js), Top and Side, Previews, the Gradient tile, Bench, pixel painting
  lib/                 walls, print conditions, gradient settings, downloads
vendor/color-engine/   the shared engine, a git submodule: spaces, gamut, differences, colour blindness,
                       contrast, generators, scores, files, exports, print CMYK, gradients
public/print-data/     Fogra's characterization data, unmodified, with its notice
local/                 QA scripts and notes, not committed
```

The engine is plain TypeScript with no dependencies and its own tests. To update it: `git -C vendor/color-engine pull`, then commit the new pointer.

## Credits

Print data: FOGRA51, FOGRA52 and FOGRA39 characterization data © Fogra Forschungsinstitut für Medientechnologien e.V., used unmodified under Fogra's terms. OKLab by Björn Ottosson. 3D view by [three.js](https://threejs.org) (MIT).

Models from the papers: Ou, L.-C. & Luo, M. R. (2006), *Color Research & Application* 31, 191–204; Ou, L.-C. et al. (2011), *CR&A* 36, 355–372; Ou, L.-C. et al. (2018), *CR&A* 43, 736–748; Fairchild, M. D. & Pirrotta, E. (1991), *CR&A* 16, 385–393; Hung, P.-C. & Berns, R. S. (1995), *CR&A* 20, 285–295.

## License

MIT. See [LICENSE](LICENSE).
