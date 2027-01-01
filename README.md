# Color Studio

Color Studio is a browser app for making colour palettes and gradients, and for learning how colour works while you make them. It opens on a sky computed from the physics of sunlight in air. Drag the sun and the palette follows: midday blues, a sunset's oranges, the blue hour. Switch to a leaf and drag it through the seasons as its pigments change, or heat a glow from a dull red coal to a blue-white star. Hold still on anything to see why it has that colour. Each scene gives you a palette, each colour as wide as its share of the picture; six named variations (Warmer, Calmer, More contrast, One accent…) each change one idea, and their names teach it. Three checks say whether it reads in grey, whether people with red–green colour blindness can tell the colours apart, and whether text on it is readable. Tap one to see the whole screen in grey or as a colour-blind eye may see it; a weak one has a one-click fix. Skin grows your palette as a living animal pattern by reaction–diffusion: walk past twenty animals from a sea bunny to a giraffe, throw the dice to invent a new one, or tap one of its genes to change just that. Space grows new palettes from a rule: a painter's value plan, a designer's accent set, chart colours, the golden angle, a chord, or a mood flow. Look inside opens the deeper views: walk inside a 3D colour solid, grow palettes like plants, stand inside one colour. Make exports CSS, Tailwind, design tokens, Adobe and Procreate swatches, gradients, print colours (CMYK) and a picture.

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

Every push to `main` is checked (lint and tests), built and published to GitHub Pages by `.github/workflows/pages.yml`. If a check fails, the live site stays as it was. To host it anywhere else, run `npm run build` and serve the `dist` folder; asset paths are relative, so any folder or domain works.

## Layout

- **The scene fills the window.** Four sources, one law of nature each, picked by name at the top, with ← → or a two-finger swipe on a trackpad:
  - **Sky** (home): drag the sun. Sunlight is followed through the air at 16 wavelengths. Starlings swirl at dusk, gulls pass by day: move the pointer near them, or drag a finger through them, and they flee; hold on them to see why.
  - **Leaf**: drag across the branch to turn the season. Three pigments make the colours.
  - **Glow**: drag up to heat it, from coals to a candle, a lamp filament and a star. Planck's law, and a candle's blue base.
  - **Skin**: your palette grown as a living animal pattern, each colour at its share. Twenty animals, from the sea bunny's tiny dots through a jewel bug, a clown crab, the zebra, a mandarinfish, a turtle's shell, a leaf beetle, a mackerel and a honeycomb moray to the giraffe's patches. Drag along the animals to change the pattern and its shares together. **⚄ Invent** throws a new animal; its genes (pattern, size, plates, colours, shift, speckles) sit under its name, and tapping one changes it and keeps the rest where it can; scroll or pinch to shrink the marks until they mix in your eye, turn white, then turn one colour, as in a feather. Here Space grows a palette from the rule you pick.
- **Top left:** the four sources by name, **New** (another scene of the same kind), a field for words (dusk, candle, warm), jobs (festival, diagram), colour ideas (triad, hue), “6 colours” or a hex code, and Undo when there is history.
- **Top right:** **Look inside**, **Your picture**, **?** for help and **Make** for export, the only tinted button.
- **Your picture:** a card over the scene that shows a drawing or photo in the palette's colours, live: drag the sun and the picture changes with it. It starts on Hokusai's Great Wave, so there is something to play with first. Open, drop or paste a file of your own; it stays on your device. **Take it apart** opens the picture as dots, each one a real pixel of it. They sort themselves, stack into a chart of how much of each colour there is, and fly to their places in colour space. Drag the line back and they return.
- **Bottom:** one glass panel: six variations, the palette strip (each colour as wide as its share; drag the seams; click a colour for its card), the gradient (click it to export), a bookmark that keeps the palette on your **shelf**, **− 6 colours +** and three checks you can tap. The whisper above it says what just happened, and why.
- **A colour's card:** its value, chroma and hue, its share, its contrast as text on white and on black, nine steps of the same colour from light to dark, its hex, Copy, Lock, Look inside and Remove.
- **Look inside:** four steps on the same palette, with Done to come back. **See** (your colours as a path through the space of all colours: a cloud, cells, a smooth solid or an unrolled map, in seven models), **Shape** (Curves: how value, hue, chroma and share step; Garden: palettes that grow, mutate and split; Values: each colour's ladder), **Feel** (Room: one colour all around you) and **Use** (In use: gradient, painting, interface, chart, contrast grid, print; Grow: living patterns). The line under the palette names the next step and why, and the last step leads to Make.

On a phone the sources and Look inside's views become menus, the word field becomes a search button (and is in ⋯), Look inside, Your picture and Help move into ⋯, the variations scroll sideways, and every control is at least 44 points. Between a phone and a full window the top bar gives up room in steps: at 820 points and under (an upright iPad) the word field becomes a search button, at 760 the sources become a menu, and at 640 Look inside, Your picture and Help move into ⋯. On a phone held sideways, the dock sits on the right and See's knives at the bottom left, with the colour space beside them. Garden's flowers stand in two rows beside the dock, each with its name, and Room's doors and its three experiments keep clear of it.

## Help in the app

The first visit starts without reading: a ghost fingertip shows the first drag, and the words follow a few seconds later. After that it teaches one thing at a time: a small tip sits beside the thing it names (drag the sun, hold the glow, the variations, the grey check, Leaf and Glow, the card, the shares, Skin, Your picture, Make) and goes when you do it. Each shows once; a returning visit gets at most one new tip a day, and Help can start them over. Hold still on anything for a bubble that explains it, with a small chart of the light behind it. Every control describes itself on hover or keyboard focus, with its shortcut (press and hold on touch). The whisper above the variations says what each change did, and Undo names what it undid. **Read to me** (a switch in **?**, and in ⋯ on phones) has the browser's own voice read the short lines and tips aloud, with units said in words; nothing leaves the device. **?** lists every shortcut, how each source computes its colours and what it simplifies, the words the app uses, what its evidence grades mean and its honest limits.

## Workflow

1. **Find a scene.** Drag the sun, the season or the heat until the palette feels right, or type a word: dusk, autumn, candle. Plain colour words work too (pink, ocean, rainbow), and picture buttons under the field (Sunset, Blue sky, Night, Autumn leaf, Candle, Star) need no typing at all.
2. **Hold to learn.** Hold still on the sky, a leaf or the flame to see why it has that colour.
3. **Choose how many.** Press + or − under the strip. On a scene, the colours are read again from the same sky or leaf; anywhere else the others stay as they are and one is added or taken. A new colour is a step between two of yours, or, for charts and diagrams, one far from all of them. The number stays on for the next scenes and rules (its chip above the strip turns that off), and locked colours are never the ones that go.
4. **Vary it.** Hover a variation to preview it; click to keep it. On a scene, a kept variation stays on as a chip, up to three of them, so the next drag keeps it too; Undo or × takes it off. Lock a colour you love in its card, and new scenes, variations and Garden's flowers keep it.
5. **Set the shares.** Drag the seams between colours in the strip.
6. **Keep it and compare.** Press the bookmark (or F), change the palette, and keep another. The shelf (⇧F) shows them all side by side in the same picture, in colour, in grey or as a colour-blind eye may see them. Use brings one back.
7. **Check it.** Tap Reads in grey or Red–green safe to see the whole screen that way; a weak check has a fix you can preview.
6. **Use your own colour.** Type a hex code and Skin builds palettes around it.
7. **Look inside** for the colour solid, Garden, Room, Grow, the palette in use and each colour's values.
8. **Try it on a drawing.** Your picture shows your own art in the palette's colours; press and hold to see it as it was. **Take its colours** goes the other way: a palette from the picture, each colour at the room it takes. **Take it apart** shows where those colours come from.
9. **Make.** Say what it's for (paint and print, design apps, code), pick screen or print, then export, copy a link or save the picture.

## Feature reference

### Rules (Skin, Space)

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
| Skin | Drag along the animals; tap a gene or ⚄ Invent; draw on the coat; scroll or pinch (or + − 0) for Size | Your palette grown as an animal’s coat, at its shares, slowly changing |

### Variations

Warmer and Cooler turn hues and keep every value; Calmer and Bolder change chroma; Lighter and Deeper move every value; More contrast spreads values apart; Fewer colours merges the closest pair; One tint leans every colour toward the biggest; One accent quiets all but the smallest. Six are offered at a time, chosen to make a visible change to the palette you have. Kept on a scene, a variation becomes a chip above the strip and is applied to every new scene palette until you turn it off (up to three at once).

### Views

| View | What you do there |
| --- | --- |
| See | Turn the space of colours in seven models. Whole, Level, Page, Lens, or Map (unrolled like a globe). Look: Cloud (200 to 12,000 dots), Cells (6 to 32,000), Smooth or Blocks, with value lines. Charts: distances between your colours, CIE xy | Your palette joined from light to dark; drag a colour to move it |
| Curves | Pick value, hue, chroma or share, then how its steps grow: same, even, water depth, growth, exponential (with Fibonacci and golden marks), wave, golden angle or a wheel scheme | The palette on its curve, the start as a dashed line, and the palette in use |
| Garden | Mutate grows children from a parent palette; Split halves one colour into 2, 4, 8 and up to 64 by value, warmth and chroma, as the I Ching's lines do. Locked colours stay in every flower |
| Room | The afterimage, one chip in two rooms, Which is lighter? (Esc leaves each), Keep a copy |
| Grow | Reaction–diffusion, line growth, slime mould, flow lines, veins and pebbles, each painting with your palette at its shares |
| In use | Gradient (four blends), harmony and feeling tiles, painting, interface, chart, pattern, contrast grid, print |
| Values | Each colour's value series; click a step to swap it in |

### Composition

Each swatch is as wide as its share. Drag a seam, or use the arrow keys on it; no share drops below 1 % by dragging. Look inside → Shape → Share gives the whole palette its room at once: the same for all, even steps, exponential or Fibonacci. Skin and Grow use the shares: a pattern gives each colour about the room it has in the strip.

### Checks (engine)

| Check | Good | Grade |
| --- | --- | --- |
| Value range (lightest to darkest) | 50 or more | A |
| Value steps (closest two values) | 8 or more | A |
| Closest pair (ΔEOK) | 0.08 or more | Standard |
| Red–green colour blind (closest pair as a protanope or deuteranope may see it) | 0.08 or more | A |
| Blue–yellow colour blind | shown, not graded (0.04 or more is fine) | A |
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

Make first asks what the palette is for. Paint and print lists the PNG and SVG cards, Adobe and Procreate swatches, the gradient picture and text; Design apps lists tokens and swatch files; Code lists CSS, Tailwind, SCSS, the CSS gradient, tokens and the palette file. All lists every format. Make remembers the last format you used.

| Format | File | For |
| --- | --- | --- |
| Postcard | .postcard.png | The picture you made with your colours underneath, 1600 px wide; Make opens on it the first time |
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
| Shelf file | .json | Every kept palette with its name, recipe, locks and scene; saved and opened in the shelf |
| Palette file | .json | Opens again with its recipe, locks and the animal you made |
| Text | .txt | Hex codes and names |

## Controls

| Control | Where | What it does |
| --- | --- | --- |
| The scene | Full window | Drag to change it: the sun, the season, the heat; on Skin, draw a line that the coat heals back into its pattern, and scroll or pinch to change Size |
| Sky, Leaf, Glow, Skin | Top left (a menu on phones) | The four sources |
| New | Top left | Another scene of the same kind: another sky, tree or light; on Skin, a new palette from the rule |
| Word field | Top left (a search button on tablets and phones, and in ⋯ on phones) | Words (dusk, autumn, warm, pastel, candle), plain colour and nature words (pink, ocean, rainbow, fire), jobs, colour ideas, a number of colours, rule names, variation names or a hex code; while it has focus, six picture buttons and six words sit under it. See the next table |
| Bookmark | Under the strip, right | Keeps the palette on the shelf; filled when it is there, and pressing again takes it off |
| Shelf | Beside the bookmark, once something is kept | Every kept palette as a card. Colours, Painting, Interface, Chart or Pattern changes the picture on all of them at once; In grey and Red–green change how all are seen. Use brings a palette back with its room, locks and scene (one Undo returns); the name can be typed over and exports use it; × takes it off, with Undo |
| Save the shelf, Open… | In the shelf | One file with every palette. Opening it adds what is missing and replaces nothing |
| − 6 colours + | Under the strip, right | One colour fewer or one more, from 2 to 12. At an end the button says why |
| Undo | Top left | Appears when there is history; the whisper names what it undid |
| Look inside, ? and Make | Top right (Look inside and ? in ⋯ on phones) | The deeper views; Help; export, links, Save picture and Open |
| Your picture | Top right (in ⋯ on phones) | A drawing or photo in the palette's colours. Use mine opens a file (or drop or paste one; Escape closes the card), Keep light and dark changes only hue and vividness, Take its colours makes a palette from it, the arrow saves a PNG, press and hold shows it as it was |
| Take it apart | In Your picture | Five stops on one line: Picture, Sort (each column light to dark), Tidy (bands as wide as each colour's share), Measure (columns as tall as the share), Relate (every pixel near its own colour in OKLab). It plays once by itself; drag the line, press Play or pick a stop. Tap a colour, in the strip or on the pixels, to light its pixels in the picture. Take these colours makes them your palette, one Undo returns |
| Hum a palette | **?** (Help), or type *hum* | Close your eyes and hum a tune: each note is a colour. High is light, long takes more room, loud is more colourful, and the hues are the ones you had. When you stop, it hums the palette back. Hear it plays the palette on screen. Without a microphone, tap or slide on the picture or play the keys A to K. The sound stays on the device and is not kept |
| What stays | **?** (Help), or type *memory* | Your palette shows for five seconds and is taken away. Press the empty picture and slide to put back the colours you remember: up is light, left and right change the hue, and a slider makes it grey or vivid. It shows true colours, also when you look in grey. Then the old palette stands beside yours. Take makes what stayed your palette, each colour with the room it had; locked colours stay as they are |
| Step back | **?** (Help), or type *far* | Pairs of your colours stand on the screen as fine stripes. Walk away and look back: one by one the stripes melt into plain colours. Come back and touch the pair that melted first. The app shows its two values and their greys, and Move them apart changes their values while their hues stay. It tells you first if that would weaken a check. Take these colours makes it your palette; one Undo returns. No room to walk? Make the stripes finer with the slider. Nothing measures you, and no camera is used |
| Bring a thing | **?** (Help), or type *thing* | A real thing is the pointer. Make the screen as bright as white paper, hold a lemon or a cup just in front of it, and slide it over the colours. Put the ring on the colour that hides its edge best, and press It is here. Three maps, each a smaller cut round the last answer (hue and value, then vividness, then value again), and the picture turns plain in its colour. Closer still goes on, Another thing adds the next one. Build a palette around it locks the colour and grows the rest (locked colours stay); Take these colours makes several things your palette. No camera is used: your eye makes the match, in the light you are in |
| Rule | Skin, top | The rule Space and New use: nine rules, seven jobs and nine colour ideas |
| Animals | Skin, top | Twenty animal coats from most ground to least; drag or tap (arrow keys step). On a phone, swipe the row |
| Genes and ⚄ Invent | Skin, under the animals | The animal's six genes; tap one to change it, and Undo takes back one gene at a time. ⚄ Invent throws a new animal |
| Variations | Above the strip | Hover (press and hold on touch) to preview, click to keep; on a scene a kept one stays on as a chip (× turns it off) |
| Palette strip | Bottom | Each colour as wide as its share; drag seams; click a colour for its card |
| Checks and fixes | Below the strip | Tap Reads in grey or Red–green safe to see the screen that way; Text contrast says what to change; hover a fix to preview it |
| Card | Above the dock | Value steps, hex, contrast as text on white and black, Copy, Lock, Look inside, Remove |
| See, Shape, Feel, Use, Done; Curves, Garden, Values; In use, Grow; Next | Look inside | The four steps, the views inside a step, the next step, and the way back |

### Words you can type

| Kind | Words | What happens |
| --- | --- | --- |
| Jobs | festival, party; poster, flyer; app, website, brand, logo; diagram, protein, cell, medical; chart, graph; heat map; before and after; colour blind; wedding; children | A palette for that job, shown in In use. Space makes another |
| Colour ideas | complementary, split complementary, triad, square, analogous, monochrome; hue, value, chroma; primary, secondary | A palette that shows the idea, on Skin, starting from the hue on screen. Hue and Chroma change only that one thing, so both turn into a single grey. Primary goes through the sets of paint, light and ink |
| Eyes | afterimage, illusion | The experiments in Room |
| Without looking | hum, sing, whistle | Hum a palette |
| From memory | memory, remember, recall, forget | What stays |
| From far away | far, step back, from afar, distance | Step back |
| With a real thing | thing, bring a thing, object, match | Bring a thing |
| Together | 6 colours; 7 colours for a protein diagram; blue app; sunset in 5 colours; autumn palette | The number, the hue and the word, in one line |

A locked colour leads: the wheel ideas and Harmony are built on its hue, and it becomes the main colour of an app or brand set. In a chart or a diagram it comes first, and the others are picked far from it, for red–green colour-blind eyes too (with For print on, among the colours the press can print); if two locked colours look alike to those eyes, the app names them. Words match as whole words, so "campus" is not a camp fire.

## Keyboard shortcuts

| Key | Does |
| --- | --- |
| ← → | Previous or next source (also while the scene has focus) |
| Tab to the scene, then ↑ ↓ | Turn the sun, the season or the temperature (Shift or Page Up/Down for big steps); Enter shows why |
| + − 0 (Skin, scene selected) | Shrink the marks, grow them back, full size |
| Space | A new scene; on Skin and in Look inside, a new palette from the rule |
| / | Type a word, a job, a colour idea, “6 colours”, a rule or a hex code; in Look inside it goes back to the scene first |
| F, ⇧F | Keep the palette on the shelf (again takes it off); open the shelf |
| L | Lock or unlock the open colour |
| A to K (Hum a palette) | The notes of a scale; a longer press is a wider colour |
| N, arrows, ⇧ ↑ ↓, Delete (What stays) | A new colour; move it (lighter, darker, along the hues); more or less vivid; take it away |
| Delete | Remove the open colour |
| ⌘Z, ⇧⌘Z | Undo, redo |
| ⌘O, ⌘S, ⌘E | Open, save the palette file, Make |
| ⌘V | Paste hex codes, a palette file, a Coolors link or a picture |
| In Take it apart: Space, ← →, 1 to 5, Esc | Play or pause, one stop back or on, a stop, let go of the picked colour and then close |
| Esc | Close Make or Help; otherwise the bubble, then the card, then Look inside |
| The browser's Back | Closes Look inside, Take it apart, Hum a palette, What stays, Step back, Bring a thing, the shelf, Make or Help, one at a time, and leaves the app only from the scene. Forward opens it again |
| ? | Help |

In Look inside: [ and ] select a colour, ↑ ↓ change its value by 2, ← → its hue by 5°, Shift + ↑ ↓ its chroma; 1 to 4 pick a step; S squints; V the next colour-vision look. See: M next model, K next cut, then the map, C cloud, cells, smooth or blocks, I value lines, G maps, `,` and `.` move the knife, N scan. Garden: M mutate or split, U use the leaves. Room: A afterimage, C two rooms, W which is lighter, K keep.

## How it works

- **Spectral colour.** Every natural scene is computed as light at each wavelength, then seen through the CIE 1931 standard observer (Wyman, Sloan and Shirley's 2013 multi-lobe fit). Surfaces are lit by daylight, approximated as a 6500 K glow and adapted to D65, so white stays white. Bright light is brought into screen range with the Khronos PBR Neutral tone map, which keeps colours in range true and turns only the brightest highlights toward white.
- **Sky.** Single scattering after Nishita et al. (1993) and Bruneton (2017): air molecules scatter about 1/λ⁴ (Rayleigh), haze scatters all wavelengths, mostly forward (Mie), and ozone absorbs a little orange-red (the Chappuis band, which keeps twilight blue). Light is followed at 16 wavelengths, with an approximate second bounce. The GPU shader and the CPU code that makes the palette are twins, so the strip shows the sky you see. The sun is drawn at its real size (0.53°), with a soft glare around it, shaped like the eye's glare (the CIE glare spread function) but much weaker, about what a camera lens shows. The sun's own light is tone-mapped apart from the sky and keeps its hue, so a low sun shows as an orange disc, darker and redder toward its edge (limb darkening); a high sun is still white. Near the horizon refraction flattens the disc (Bennett 1982), to about 0.84 as tall as it is wide when it touches the horizon. The far ridges dip into a valley where the sun sets in the opening scene, so you see it set; the hills are drawn shapes. The sky uses the PBR Neutral tone map with less desaturation than Khronos' default (0.05 instead of 0.15), so a bright midday sky stays blue, and colours the screen cannot show lose chroma in OKLab at the same hue and lightness instead of being clipped. Valley mist is a thin layer of droplets near the ground. The sun goes down to 6° below the horizon, where civil twilight ends; past that a real sky is lit by light scattered many times, which single scattering cannot give. As the sky dims, the picture brightens less than the light falls, as an eye adapts only partly; after sunset it is exposed so the glow over the hills stays readable, as a photographer would. The palette weighs vivid colours more when it picks its colours (most visible at sunset), so a few orange pixels near the horizon are not lost; each colour's share is still its area. Tree crowns along the near ridges are round and keep a real width (about 9 m), so they shrink with distance. Each is lit as a dome by the sun and the sky, with a little light bounced into the gaps; this shading is scaled so its average is the slope colour the palette uses (front-lit crowns can look about 2 % lighter on screen than the strip, because the tone map is not linear). Slopes facing the sun are lighter.
- **Birds.** A flock from three local rules (Reynolds' boids): keep a little space, match your neighbours' heading, stay near them. Each bird follows its seven nearest neighbours however far apart they are, as starlings do (Ballerini et al. 2008). Starlings swirl near a roost at dusk and dawn, gulls cross by day, and the pointer is a hawk they flee. Each bird's colour is its feathers lit by the same sun and sky, then the air in between, so far birds look paler. Banked wings face you and look darker, which makes the dark waves of a murmuration. Far birds are soft specks, wider than tall (wings seen nearly edge-on); near gulls are filled silhouettes built in each bird's own frame and seen through the camera, so wings pointing at you look shorter.
- **Leaf.** Daylight reflected by a leaf whose chlorophyll, carotenoids and anthocyanins change with the season; each pigment's absorption is a smooth band placed near where it sits in a living leaf (most bands a few to 20 nm longer than in solvent), not a measured spectrum, checked against measured leaves (USGS splib07: summer green near C* 22, ginkgo gold near C* 62). Leaves are drawn as vector shapes: each tree's lobes, teeth and veins, a margin that turns first and veins that stay green longest, a soft fold along the midrib (a ginkgo fan has no midrib, so it is gently cupped instead), soft shadows on the paper, and closer, sharper shadows where a leaf lies over another leaf or the branch. The bark's fissures and lenticels are drawn.
- **Glow.** Planck's law for a body at 1,000 to 12,000 K. What glows changes with the heat: coals, a candle, a lamp filament, then a star. Each is drawn over a wider range than it really has: a candle's yellow is glowing soot with the colour of a 1,900 K glow (its blue base is CH and C₂ emission bands), and tungsten melts at 3,695 K. Bright light is brought to screen range keeping its hue; only the brightest parts (a flame's core, a filament) run to yellow and white, as they look to the eye. Nothing turns pink. A star's disc is darker and redder toward its edge (limb darkening, drawn with the usual linear law) and has a faint halo in its own colour.
- **Skin: living coats.** Gray–Scott reaction–diffusion (Pearson 1993) runs on the GPU: two chemicals spread, one twice as fast as the other, and react; where the slow one piles up, the coat changes colour. Each of twenty animals is a recipe (feed and kill rates, mark size, stretch, and genes) picked from Pearson's map and checked to grow its pattern from a scatter of seeds. Nine come from research note 27: tiny dots (sea bunny), spots (blue poison frog), rosettes (leopard), dots (yellow boxfish), stripes (zebra, stretched along a slowly curving direction), a maze (map pufferfish), bands (bumblebee poison frog), and pale dots (guineafowl). The giraffe's plates and colours and eleven more animals come from note 28 (a pattern genome fitted to a set of reference pictures): a jewel bug, the gaudy clown crab, the mandarinfish, a red-eared slider, a chromodorid sea slug, a leaf beetle, the red-banded leafhopper, the Atlantic mackerel, the discus, the clown triggerfish and the honeycomb moray. **Plates** are periodic Voronoi cells (weighted ones for the giraffe and the moray), seeded with Voronoi Studio's Poisson-disc sampler and most of them relaxed by Lloyd's method; the chemistry reads each cell's distance to the nearest plate edge and the edge's direction, so it can leave a net of ground between plates (giraffe, moray, turtle) or turn its stripes to run along each plate's edge (turtle, beetle, discus). Plates are built in a Web Worker and kept per animal and grid size. For most of these animals nobody has tested how the pattern forms; reaction–diffusion is how the app draws it, and the animal's own line says what is known: the leafhopper's stripes look fixed in place, the jewel bug's shine is thin layers, the triggerfish's two zones need something along the body to change the recipe, the mackerel's dark back is countershading, and turtle scutes fit a reaction–diffusion model and meet like a Voronoi diagram. **⚄ Invent** throws an animal from six genes (pattern family, size, plates, colours, colour shift, speckles); its colours come from a paint box of animal pigments (eumelanin, pheomelanin, carotenoid yellows to reds, structural blue, crustacyanin blue-violet, blue-under-yellow green, white) combined in four ways seen in the 35 measured animals of note 28, and redrawn until the step from light to dark reads. Tapping a gene changes it and keeps the rest where it can (a new pattern brings its own size and shares), and each change is one undo step. With these diffusion rates almost every pattern needs a seed to start, so they are reaction–diffusion patterns, not Turing patterns in the strict sense (Pearson's own caveat). The animals are ordered by how much of the coat stays ground, from 78 % to 20 %, so one slider sets the animal, the chemistry and the colour recipe at once; your own palette finds the place on that path whose ground matches its biggest colour. The coat is cut into colour bands along the second chemical at quantiles of a sample of every third cell, so each colour covers its share (measured in the app 18 s after arriving: nineteen of the twenty animals within 1 point, the guineafowl within 2 while its coat was still filling in). A slow pulse moves the feed rate by ±0.0004 and the kill rate by ±0.0003, so the coat keeps changing slowly; with Reduce motion on it settles and stops. The crab's, the turtle's and the giraffe's colours are measured from reference photos; eight more start from photos and were adjusted by eye; the other nine are chosen by eye. The photos are not colour-calibrated, and none of the colours are computed from pigments. The link to real skin is an analogy: in zebrafish, black and yellow pigment cells drive each other off up close, while yellow cells farther away keep the black ones alive, the same near-versus-far rule as these two chemicals (Nakamasu et al. 2009; a third cell type takes part too). **Size** runs from the marks as grown (about 4 mm apart) to 120 nm. From about 0.4 mm they start to blur from arm's length (a normal eye resolves about 0.35 mm there, 0.15 mm at reading distance), and below about 0.1 mm the colours mix in the eye. Near 1 µm a sponge of keratin and air scatters every colour, so it looks white. From about 300 down to 150 nm it reflects one band, peaking near 2 × 1.25 × the spacing (single scattering, with the mean index of about 60 % air and 40 % keratin that Dufresne et al. 2009 fitted to blue-feather sponges); real feather sponges come from phase separation, not reaction–diffusion, but share the one strong spacing that picks the colour.
- **Grow patterns** (Look inside → Grow). Flow lines are brush ribbons along a flow field: each lands at half width, swells, then lifts off to a point, with a light and a dark streak like a loaded brush. Pebbles are matte stones (an oval with small bulges, lit as a low dome with a darker rim, and a contact shadow), packed tightly, as in a mosaic; each stays inside its own packing circle, so none overlap. When the stones jam before the ground is down to its share, the joints narrow and smaller stones fill the gaps. Below a ground share of about 35 % they cannot close the gaps, and the ground keeps a little more than its share. Veins grow toward scattered points (space colonisation) and are drawn as smooth tapered ribbons that thin where they divide; where a vein changes colour, one colour shades into the next over about 20 px. Each pattern solves its width or size so every colour covers its share; the cover it reached is measured from the drawing. Without WebGL 2, Skin paints flow lines instead of a coat.
- **Palettes from scenes.** The picture is sampled and grouped by area-weighted k-means in OKLab; colours closer than about 0.035 merge, and each colour's share is the area it covers.
- **Your picture.** The picture's main colours are found by k-means in OKLab, as many as the palette has, and paired with the palette's by value: its darkest colour becomes your darkest. Each pixel's hue and chroma then move by a mix of the changes near it (from a second, finer set of 12 main colours, so a palette of blues never gives a purple pot). Its value follows one rising curve through the pairs, so whatever was lighter stays lighter. Keep light and dark leaves the curve out: every pixel keeps its luminance, fading toward grey where the screen cannot show that chroma. It runs on the GPU and matches the tested TypeScript to rounding; given its own colours back, a picture returns unchanged (within 1 of 255).
- **Take it apart.** About 107,000 pixels are picked evenly (nearest, never blended), and all of a smaller picture. The main colours are Your picture's, up to six; then the pixels far from all of them are looked at again (0.035 or more in OKLab's a and b, and chroma 0.06 or more), and where at least 0.3 % of the picture gathers in one hue, that is a colour of its own, down to 0.05 % when it is six times as far off. So the orange boats under Hokusai's wave (1.1 %) get their column. Each stop is a list of places on the graphics card and the shader blends two lists, so nothing is worked out again on the way back. In Relate, OKLab's a and b are drawn twice as large as L, close to the ratio that fits colour-difference data best (Ottosson, quoted in Color.js), and pixels that share a colour pack into a ball round it, so a dot stands near its colour, not always exactly on it. Hues are compared only for colours of chroma 0.035 or more and value 20 or more.
- **Variations** keep the idea they don't change: Warmer, Cooler, Calmer, Bolder, One tint and One accent solve each colour's lightness so its value stays within 0.05.
- **Colour space.** Colours live in OKLCH (lightness, chroma, hue), built on OKLab, through XYZ D65 with the CSS Color 4 matrices.
- **Value.** Value, the painter's word, is CIELAB L*: what a black-and-white photo shows, and about Munsell value × 10 (within about 1). The rules solve each colour's lightness so its value lands where it was planned, and Squint draws each colour as the grey of the same luminance. Vivid colours look lighter than their value (the Helmholtz–Kohlrausch effect); the Values view (in Look inside) shows this "looks like" number (Fairchild & Pirrotta 1991) when it differs by 5 or more, marked "about" for colours darker or more vivid than the ones it was tested on (pure blue: value 32, looks about 77).
- **Curves.** A palette is read as four curves, from its lightest colour to its darkest. The starting colours are stored and the result is worked out from them each time (`curves.ts` in the engine), so a curve taken off gives them back exactly. Value steps are solved for CIELAB L*, within half a step. Water depth keeps the same fraction of the light at each step (the Beer–Lambert law, exact for one wavelength, an approximation for white light). Exponential steps multiply by a fixed number; Fibonacci steps settle at 1.618. None of these is claimed to look better: no study in our notes supports that. Locked colours do not move. Links, files and the shelf carry the curves, and drop them if the colours were edited since.
- **Cloud, fine cells and map.** The cloud is a face-centred lattice in OKLab: every dot has its neighbours at one distance. Above 64 cells the shader keeps one jittered seed in each box of a grid, so a pixel asks only 27 boxes whatever the count. The map bends the solid flat about its grey pole: hue across, height as before.
- **Harmony and feeling.** Predicted from CIELAB with the D65 white, as the Ou models were fitted; the engine's tests match values computed from the papers' formulas and colours (research notes 07 and 08): harmony to 0.0005, feeling to 0.01.
- **Explore's solid.** The surface is the model's own formula, sampled finely by hue so round models stay whole. A shader finds, for every pixel, the nearest seed under the chosen measure (weights and lightness stretch included) and paints that seed's exact colour, with gaps measured in screen pixels. There is no lighting, so a colour never changes with the angle. Maps are SVG.
- **Mood flow.** Ou et al.'s heaviness depends on L* alone, so value comes straight from it. Activity fixes an ellipse in the a*b* plane at that L*; warmth then picks a point on it, found by sampling and bisection. Each feeling gives up to two colours; the whole path is chosen at once (the Viterbi method), preferring colours the screen can show, then short steps between neighbours, then the base hue. Colours past the screen's wall are pulled in at the same hue and lightness and marked "(closest reachable)".
- **The wall.** For each lightness and hue, the most chroma the gamut can hold, found where the colour first leaves the RGB cube. Gamut mapping follows the CSS Color 4 ray trace. In CMYK mode the wall is the smaller of the screen's and the press's.
- **Print.** A forward model interpolates Fogra's 1,617 measured patches (tetrahedral within each black level, linear between them) and reproduces them exactly; held-out patches come back within a mean ΔE2000 of 0.2. Separation uses medium grey-component replacement and searches black levels nearest the rule within the ink limit, as real separators do.
- **Colour names.** 165 plain names, painters' and designers' words, each tied to one colour. A colour takes the nearest one, with hue and vividness counted double (ΔEOK2), and a name of another hue only when nothing of its own hue is near. In a palette each name is used once: the next colour takes its second-best name of the same hue, or the first with a number ("Cobalt 2"). Checked on 447 colours from 66 paintings that were not used to make the list: names of another hue went from 26 to 0, and names from another colour family than people give in the xkcd colour survey from 44 to 19 (mostly dark olives, which people call brown or grey).
- **Checks.** Differences use ΔEOK; colour-blind checks simulate on linear sRGB; contrast is WCAG 2.2. Every check returns its sentence, source and grade.
- **Honest limits.** No harmony formula is proven to predict what everyone likes; the app shows the evidence for each check instead of one beauty score. CMYK is approximate: it is Fogra's reference data, not your printer's profile, so proof important work with your printer.

## Known limits

| What | Measured |
| --- | --- |
| Building a print model the first time CMYK mode needs it | about 180 ms (Apple silicon), on the main thread |
| Separating one colour into inks | about 2–5 ms (two starts per black level, so dark colours get black ink) |
| App size | 267 kB gzip for the first screen, plus 24 kB for Skin's plates, 134 kB for three.js and 8–30 kB for each view, loaded when first shown |
| Print data | 3 Fogra files, 240 kB together, each loaded the first time it is picked |

- CMYK is not a printer profile. Your own `.icc` profiles, GRACoL and Japan Color are planned.
- APCA contrast is not included yet: its licence needs a decision first. WCAG 2.2 is used.
- Harmony and feeling are predictions of average ratings of flat colours on grey, from lab studies. They are not your taste. Averaging pairs was tested only with the 2006 model, on up to three colours.
- Your picture works at up to 4,096 px on the long side, and that is the size it saves (SVG drawings: 2,000 px). It pairs colours by value only, so it does not know what is skin and what is sky. A palette with little contrast gives a picture with little contrast. HEIC and TIFF files open only where the browser can draw them.
- Take it apart shows a sample of a large picture, so a detail smaller than one dot may be missing. Its groups are a choice: with four main colours instead of six, the shares change.
- The 3D view turns and zooms but does not pan.
- Hum a palette: that higher notes go with lighter colours is well supported (Marks 1974; Hubbard 1996; Ward, Huckstep and Tsakanikos 2006). Length as room and loudness as chroma are this app's choice, and no hue belongs to a note, so the hues come from your palette. The note is found with the McLeod pitch method (2005) between 65 and 2,600 Hz, so a whistle works too. A noisy room, or speech, gives stray notes.
- What stays: colours in memory drift toward the best example of their kind (Bae, Olkkonen, Allred and Flombaum 2015), and Josef Albers opened *Interaction of Color* with how badly we remember one red. The app pairs what you put back with the old colours so that all the distances together are smallest (ΔE OK2). A colour farther than 0.17 from every free old one counts as new; that limit is this app's choice. It is not a memory test: screens differ, and five seconds is a choice too.
- Step back: the eye resolves fine stripes that differ only in hue up to about 11 or 12 cycles per degree (Mullen 1985), and stripes of light and dark well beyond that, so pairs close in value melt first. The distance depends on the screen, the eyes and the light, so the app names none. Finer stripes near you make the same angle in the eye as wide ones far away, which is what the slider does. Moving two colours at least 14 apart in value, and showing six pairs at most, are this app's choices.
- Bring a thing: matching a sample by eye against a known colour beside it is how Lovibond's tintometer measured beer in the 1880s (Whipple Library, Cambridge). A screen gives light and a thing reflects it, so a match made here holds for the light in the room and for that screen, and very vivid things can lie outside what the screen shows. In a simulation with ten everyday colours and an unsteady eye, three maps ended within 0.03 (ΔE OK) of the thing; a real eye has not been measured.
- Mood flow's feelings are predictions for flat colours on grey. Very warm and very passive together cannot be reached: warmth needs chroma, and chroma reads as active. The three scales leave almost no free choice of hue, so Shuffle barely changes a Mood palette.
- Garden's Split can make up to 64 colours; a palette holds up to 12, so "Use 12 of these" keeps 12 spread evenly round the circle.
- The flock simulates 600 starlings and draws each with two companions; real murmurations can hold tens of thousands. Birds are left out of the palette, and they hide when the system asks for less motion.
- The sun stops at 6° below the horizon (the end of civil twilight). The sky has no clouds, and refraction only flattens the low sun's disc (the sky itself is not bent); a real low sun is also redder along its lower edge, whose light crosses more air, but the drawn disc keeps one colour from top to bottom; leaves use simple pigment bands placed at their living-leaf positions, not measured spectra; daylight is a 6500 K blackbody, not the CIE D65 table.
- Procreate swatches are written to the format other tools use; they have not been tried on a real iPad yet.
- On a wide-gamut (Display P3) screen the sky and the glow are drawn in P3, but their palettes are taken in sRGB, so the most saturated sunset and flame colours in the strip can be a little duller than on screen.
- The shelf holds 60 palettes and lives in this browser only: clearing the browser's data clears it. Save it as a file to keep it safe or to take it to another device.
- A reload keeps your palette and its number of colours, each tab its own, but it turns off the kept-variation chips and Reads in grey.
- The word field matches words, it does not understand sentences: a line with two jobs in it uses the first in its list (an event, then a chart or a diagram, then a poster, then an app). Jobs are starting points made from colour rules, not from studies of festivals or weddings.
- With many colours, a scene runs out of its own: the rest are steps between them, so the number is always the one you asked for.
- The card's value steps (92 to 12) and the Values view's series (95 down) are two ladders that do not line up yet.
- Tested in Chrome on macOS, with phone and tablet sizes emulated, and the main paths in Safari's engine (WebKit, headless). Safari itself, Firefox, real touch devices and VoiceOver are not yet checked.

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
  frame/               source stage (hold, swipe), main colours of a scene, variations, one colour more or fewer, rules (with jobs and colour ideas), the Natural generator
  sources/             Sky (WebGL), Leaf, Glow (WebGL), Skin, and the small spectrum charts in hold bubbles
  nature/              spectral colour (CIE observer, Planck, daylight, tone map), the sky model and the flock
  components/          dock (whisper, variations, strip, checks), colour card, Look inside bar, Mood pad, Make, help
  modes/               Explore (three.js solid, Voronoi cells, maps), Garden, Room, Grow, each plain TypeScript
  views/               Previews, the four pictures that wear a palette, the Gradient tile, Bench, pixel painting
  apart/               Take it apart: the pixels and their groups, the five stops, the camera, the lines, the WebGL stage
  recall/              What stays: a place as a colour, and pairing what came back with what was there
  far/                 Step back: which pairs to show, what to say about one, and how to part it
  thing/               Bring a thing: the three cuts through the colours, and where the ring is on each
  hum/                 Hum a palette: hearing a note, taking notes, a tune as colours, the microphone and the tone
  lib/                 the shelf, typed words, the Back button's steps, walls, print conditions, gradient settings, value text, Voronoi, downloads
vendor/color-engine/   the shared engine, a git submodule: spaces, gamut, differences, colour blindness,
                       contrast, generators (mood flow, chord), composition, scores, files, exports, print
vendor/voronoi-studio/ Voronoi Studio's engine, a git submodule (MIT)
public/print-data/     Fogra's characterization data, unmodified, with its notice
local/                 QA scripts and notes, not committed
```

The engine is plain TypeScript with no dependencies and its own tests. To update it: `git -C vendor/color-engine pull`, then commit the new pointer.

## Credits

Print data: FOGRA51, FOGRA52 and FOGRA39 characterization data © Fogra Forschungsinstitut für Medientechnologien e.V., used unmodified under Fogra's terms. OKLab by Björn Ottosson. 3D view by [three.js](https://threejs.org) (MIT). Voronoi cells by [Voronoi Studio](https://github.com/gil336699/voronoi-studio) (MIT). Sample picture: Katsushika Hokusai, *Under the Wave off Kanagawa* (about 1830–32), The Metropolitan Museum of Art, Open Access, public domain.

Models from the papers: Ou, L.-C. & Luo, M. R. (2006), *Color Research & Application* 31, 191–204; Ou, L.-C. et al. (2011), *CR&A* 36, 355–372; Ou, L.-C. et al. (2018), *CR&A* 43, 736–748; Fairchild, M. D. & Pirrotta, E. (1991), *CR&A* 16, 385–393; Hung, P.-C. & Berns, R. S. (1995), *CR&A* 20, 285–295.

Physics: Wyman, C., Sloan, P.-P. & Shirley, P. (2013), Simple analytic approximations to the CIE XYZ color matching functions, *Journal of Computer Graphics Techniques* 2(2); Nishita, T. et al. (1993), Display of the Earth taking into account atmospheric scattering, *SIGGRAPH '93*; Bruneton, E. (2017), A qualitative and quantitative evaluation of 8 clear sky models, *IEEE TVCG* 23(12); Khronos PBR Neutral tone mapper (Khronos Group, Apache 2.0).

## License

MIT. See [LICENSE](LICENSE).
