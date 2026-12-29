// Words a child types first ("pink", "rainbow", "ocean") turned into the nearest real thing a scene can show, with one
// short line in plain words. Nothing here answers "not yet": every word lands somewhere real. The `to` word is one the
// scenes already understand (their own tune lists), so this is only a translation in front of them.

export interface ChildWord {
  /** A word one of the scenes understands. */
  readonly to: string
  /** A colour no scene shows (none of them is pink): the Picture grows a palette around it instead, so the word is honoured. */
  readonly colour?: string
  /** A palette rule the Picture should use instead of a scene (a rainbow is every hue). */
  readonly rule?: 'sunflower'
  /** One short line, true, in words a seven-year-old can follow. */
  readonly line: string
}

const WORDS: readonly (readonly [RegExp, ChildWord])[] = [
  [/^(red|crimson|scarlet)$/, { to: 'sunset', line: 'Red and orange: the setting sun’s light crosses so much air that mostly red and orange get through.' }],
  // This view faces the sun, and its sky never turns pink (measured from 3° up to 6° below): pink skies glow on the other side.
  [/^(pink|rose|rosy)$/, { to: 'sunset', colour: '#F2A2BF', line: 'Pink! It stays in new palettes until you unlock it. Pink skies glow behind you, after sunset.' }],
  [/^(orange|peach|apricot)$/, { to: 'golden hour', line: 'Orange: the low sun’s light has lost most of its blue on the way.' }],
  [/^(yellow|lemon)$/, { to: 'ginkgo autumn', line: 'Yellow was in the leaf all summer, hiding under the green.' }],
  [/^(gold)$/, { to: 'golden hour', line: 'Gold: the sun low in the sky, an hour before sunset.' }],
  [/^(green|lime|grass|plant|plants|tree|trees)$/, { to: 'summer', line: 'Leaves look green because they use the red and blue light and send green back.' }],
  [/^(blue|sky|sky blue|sunny|sun)$/, { to: 'midday', line: 'The sky is blue because air bounces blue light all around.' }],
  [/^(why|how come)\b.*\bsky\b.*\bblue$/, { to: 'midday', line: 'The sky is blue because air bounces blue light all around.' }],
  [/^(sea|ocean|beach|seaside|water|lake|river)$/, { to: 'midday', line: 'The sea mirrors a blue sky like this one, and water soaks up red light.' }],
  [/^(purple|violet|lilac|indigo)$/, { to: 'dusk', colour: '#8A5CC4', line: 'Purple! It stays in new palettes until you unlock it. A faint purple can glow after sunset.' }],
  [/^(brown|tan|beige|chocolate)$/, { to: 'late autumn', line: 'Old leaves turn brown when their colours break down.' }],
  [/^(black|dark|moon|bedtime|sleep)$/, { to: 'night', line: 'Night: the sun has gone far below the hills.' }],
  [/^(white|silver)$/, { to: 'daylight', line: 'Very hot things glow white, like the Sun.' }],
  [/^(grey|gray|cloud|cloudy|rain|rainy)$/, { to: 'hazy', line: 'Tiny drops in the air scatter every colour, so the sky goes pale and grey.' }],
  [/^(rainbow|rainbows)$/, { to: 'golden hour', rule: 'sunflower', line: 'A rainbow is sunlight split into all its colours. Here are colours from all round the wheel.' }],
  [/^(animals?|patterns?|skin|fur|zoo|pets?)$/, { to: 'leopard', line: 'Animal patterns! Drag along the animals at the top to change the pattern.' }],
  [/^(camouflage|camo|hide|hiding)$/, { to: 'leopard', line: 'Spots help a leopard hide in the speckled shade under trees.' }],
  [/^(fire|flame|hot)$/, { to: 'fire', line: 'Hot things glow: red first, then orange, yellow and white as they heat up.' }],
  [/^(cold|ice|icy|snow|winter sky)$/, { to: 'clear', line: 'Cold, clean air holds less haze, so the sky looks a deeper blue.' }],
]

/** The nearest real thing for a word a child might type, or null if it isn't one of them. */
export function childWord(raw: string): ChildWord | null {
  const w = raw.trim().toLowerCase().replace(/[!?.]+$/, '')
  for (const [re, cw] of WORDS) if (re.test(w)) return cw
  return null
}

/** Picture buttons under the search box, for children who can't spell yet: each lands on a scene, with its own plain line. */
export const PICTURE_WORDS: readonly { readonly label: string; readonly icon: string; readonly word: ChildWord }[] = [
  { label: 'Sunset', icon: 'sunset', word: { to: 'sunset', line: 'Sunset: the sun’s light crosses the most air, so it turns red.' } },
  { label: 'Blue sky', icon: 'sun', word: { to: 'midday', line: 'Midday: the sun is high, and air bounces blue light all around.' } },
  { label: 'Night', icon: 'moon', word: { to: 'night', line: 'Night: the sun has gone far below the hills.' } },
  { label: 'Autumn', icon: 'leaf', word: { to: 'autumn', line: 'Autumn: the green goes, and the yellow underneath shows.' } },
  { label: 'Candle', icon: 'flame', word: { to: 'candle', line: 'A candle flame glows orange, like anything hot.' } },
  { label: 'Star', icon: 'star', word: { to: 'star', line: 'The hottest stars glow blue-white.' } },
]
