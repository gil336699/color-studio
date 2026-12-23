import { describe, expect, it } from 'vitest'
import { makeSwatch, parsePalette, parseShare, shareHash, toDoc } from '../engine'
import { docWithScene, linkHash, sceneFromHash, sceneFromText, withScene } from './scene-link'

const doc = toDoc([makeSwatch({ l: 0.8, c: 0.1, h: 90 }), makeSwatch({ l: 0.3, c: 0.05, h: 30 })], { name: 'Bee & frog', shares: [0.7, 0.3] })
const animal = { source: 'picture', knobs: { animal: 4, inv: 1, base: -1, dice: 1834, gp: 77, gh: -1204 } }

describe('an animal in a link and a file', () => {
  it('goes out and comes back whole, and the palette still reads', () => {
    const h = withScene(shareHash(doc), animal)
    expect(sceneFromHash(`#${h}`)).toEqual(animal)
    expect(parseShare(`#${h}`)).toEqual(parseShare(shareHash(doc)))
    const file = JSON.stringify(docWithScene(doc, animal))
    expect(sceneFromText(file)).toEqual(animal)
    const p = parsePalette(file)
    expect(p.ok && p.doc.colors.length).toBe(2)
  })
  it('leaves other scenes out, so a link looks as it did before', () => {
    const sky = { source: 'sky', knobs: { el: 7 } }
    expect(withScene(shareHash(doc), sky)).toBe(shareHash(doc))
    expect(withScene(shareHash(doc), null)).toBe(shareHash(doc))
    expect(docWithScene(doc, sky)).toEqual(doc)
  })
  it('drops anything that is not a few whole numbers', () => {
    for (const s of ['animal', 'animal.', '.4', 'animal.x', 'animal.1.5', 'animal.1e999', '__proto__.4', 'animal.4~~', Array.from({ length: 20 }, (_, i) => `${'abcdefghijklmnopqrst'[i]}.1`).join('~')]) expect(sceneFromHash(`#p=aabbcc-112233&s=${s}`), s).toBeNull()
    expect(sceneFromHash('#p=aabbcc-112233')).toBeNull()
    expect(sceneFromText('{"scene":{"source":"picture","knobs":{"animal":"4"}}}')).toBeNull()
    expect(sceneFromText('{"scene":{"source":"glow","knobs":{"t":4}}}')).toBeNull()
    expect(sceneFromText('#aabbcc #112233')).toBeNull()
    expect(sceneFromText('{broken')).toBeNull()
  })
  it('finds the palette part of a pasted link, and nothing in other text', () => {
    const h = withScene(shareHash(doc), animal)
    expect(linkHash(`  https://gil336699.github.io/color-studio/#${h}\n`)).toBe(`#${h}`)
    expect(sceneFromHash(linkHash(`http://127.0.0.1:5240/#${h}`)!)).toEqual(animal)
    for (const t of ['#f1cc9b', 'https://example.com/', 'https://example.com/#about', `see https://a.b/#${h} and more`, `#${h}`]) expect(linkHash(t)).toBeNull()
  })
})
