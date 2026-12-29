// The path through Look inside: four questions in order. Follow Next and you leave with a palette that works; stray, and
// every view still shows the same palette. The line under the strip is read from the palette itself, so it is never a
// fixed script.
export type InsideId = 'explore' | 'curves' | 'garden' | 'bench' | 'room' | 'grow' | 'previews'
export type StepId = 'see' | 'shape' | 'feel' | 'use'
export interface PathStep { readonly id: StepId; readonly label: string; readonly tip: string; readonly views: readonly { readonly id: InsideId; readonly label: string; readonly tip: string }[] }

export const PATH_STEPS: readonly PathStep[] = [
  { id: 'see', label: 'See', tip: 'Where do my colours live? Your palette as a path through the space of all colours.', views: [
    { id: 'explore', label: 'Space', tip: 'Every colour a screen can show, as a cloud, cells or a smooth solid, in seven colour models. Cut it, unroll it into a map, drag your colours.' }] },
  { id: 'shape', label: 'Shape', tip: 'What order are they in? One curve each for value, hue, chroma and share.', views: [
    { id: 'curves', label: 'Curves', tip: 'Even steps, water depth, exponential, Fibonacci: pick how the steps grow. Your starting colours are always kept.' },
    { id: 'garden', label: 'Garden', tip: 'Grow palettes: tap the child you like, or split one colour into two, four, eight (the I Ching split).' },
    { id: 'bench', label: 'Values', tip: 'Each colour as a value series from light to dark, the way a painter mixes it.' }] },
  { id: 'feel', label: 'Feel', tip: 'What do they do to my eyes? The screen becomes one colour.', views: [
    { id: 'room', label: 'Room', tip: 'The screen becomes one colour. Try the experiments your own eyes run: afterimages, simultaneous contrast.' }] },
  { id: 'use', label: 'Use', tip: 'Do they work together? Living patterns, a painting, an interface, a chart, print.', views: [
    { id: 'previews', label: 'In use', tip: 'Your palette on a gradient, a painting, an interface, a chart and print, with what each check measures.' },
    { id: 'grow', label: 'Grow', tip: 'Six growth patterns paint with your palette at its shares: reaction–diffusion, line growth, slime mould and more.' }] },
]
export const stepOf = (v: InsideId): PathStep => PATH_STEPS.find((s) => s.views.some((x) => x.id === v)) ?? PATH_STEPS[0]!

export interface NextStep { readonly line: string; readonly label: string; readonly to: InsideId | 'make' }
/** What to do next from this view, and why, from the palette's own checks. */
export function nextStep(view: InsideId, o: { grey: boolean; redGreen: boolean; count: number; /** Value already steps evenly. */ even?: boolean }): NextStep {
  switch (stepOf(view).id) {
    case 'see': return !o.grey ? { line: 'Two of your colours are close in value: in grey they melt together.', label: 'Shape them', to: 'curves' }
      : !o.redGreen ? { line: 'Two of your colours look alike to red–green colour-blind eyes.', label: 'Shape them', to: 'curves' }
        : { line: `Your ${o.count} colours stand clear of each other. What order are they in?`, label: 'Shape them', to: 'curves' }
    case 'shape': return o.grey ? { line: 'Every value step reads. What does each colour do to your eyes?', label: 'Feel them', to: 'room' }
      : { line: o.even ? 'Two values are close, even with even steps. Fewer colours would part them.' : 'Two values are close. Even steps would part them.', label: 'Feel them', to: 'room' }
    case 'feel': return { line: 'One colour alone is not a palette. See them together.', label: 'Use them', to: 'previews' }
    case 'use': return o.grey && o.redGreen ? { line: 'It reads in grey and for red–green colour-blind eyes. Take it out.', label: 'Make', to: 'make' }
      : { line: `Good to know: it is weak ${!o.grey && !o.redGreen ? 'in grey and for red–green colour-blind eyes' : !o.grey ? 'in grey' : 'for red–green colour-blind eyes'}.`, label: 'Make', to: 'make' }
  }
}
