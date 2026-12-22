import { describe, expect, it } from 'vitest'
import { spectrumSvg } from './chart'
import { LAMBDA } from '../nature/spectral'

// The samples the first path passes through: its start (M), each curve's control point (Q, which is the sample
// itself; the curve runs through the midpoints between samples) and its end (L).
const samples = (svg: string) => {
  const d = /<path d="([^"]+)"/.exec(svg)![1]!
  return [...d.matchAll(/[MQL]([\d.]+),([\d.]+)/g)].map((m) => [Number(m[1]), Number(m[2])] as const)
}
// The x of the curve's highest sample (smallest y).
const peakX = (svg: string) => samples(svg).reduce((b, p) => (p[1] < b[1] ? p : b))[0]
const xOf = (nm: number) => 6 + ((nm - 400) / 300) * 240

describe('spectrumSvg', () => {
  it('places a peak at its true wavelength on the 400-700 nm axis (data sampled 380-780 nm)', () => {
    const s = LAMBDA.map((l) => Math.exp(-0.5 * ((l - 660) / 6) ** 2))
    expect(peakX(spectrumSvg([{ s, label: 'x', colour: 'red' }], LAMBDA))).toBeCloseTo(xOf(660), 1)
  })
  it('leaves off points outside 400-700 nm and scales to what is shown', () => {
    const s = LAMBDA.map((l) => (l === 780 ? 100 : l === 550 ? 1 : 0))
    const svg = spectrumSvg([{ s, label: 'x', colour: 'red' }], LAMBDA)
    expect(peakX(svg)).toBeCloseTo(xOf(550), 1)
    expect(samples(svg)).toHaveLength(LAMBDA.filter((l) => l >= 400 && l <= 700).length)
  })
  it('draws a dashed reference curve only when asked, in a readable label colour', () => {
    const s = LAMBDA.map(() => 1)
    const svg = spectrumSvg([{ s, label: 'ref', colour: 'var(--label-2)', dash: true }, { s, label: 'now', colour: 'currentColor' }], LAMBDA)
    expect(svg.match(/stroke-dasharray/g)).toHaveLength(1)
    // Labels sit below the rainbow bar, not on it.
    const bar = /<rect x="[\d.]+" y="([\d.]+)"/.exec(svg)!
    const nm = [...svg.matchAll(/<text x="[\d.]+" y="([\d.]+)"[^>]*>\d+ nm/g)].map((m) => Number(m[1]))
    expect(nm).toHaveLength(2)
    for (const yy of nm) expect(yy - 9).toBeGreaterThan(Number(bar[1]) + 5)
  })
})
