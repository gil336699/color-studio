// The print conditions Color Studio ships: Fogra's reference data, unmodified (Fogra's terms allow it with credit).
// The model is built in the browser from each file the first time it is picked.
import { FOGRA_NOTICE, printModel, type PrintModel } from '../engine'

export interface PrintProfile {
  readonly id: 'fogra51' | 'fogra52' | 'fogra39'
  readonly name: string
  readonly short: string
  readonly file: string
  readonly tac: number
  readonly maxK: number
  readonly note: string
}

export const PROFILES: readonly PrintProfile[] = [
  { id: 'fogra51', name: 'Coated paper (FOGRA51)', short: 'FOGRA51', file: 'FOGRA51.txt', tac: 300, maxK: 96, note: 'Offset on premium coated paper, ISO 12647-2:2013; the data behind PSO Coated v3. Ink limit 300 %.' },
  { id: 'fogra52', name: 'Uncoated paper (FOGRA52)', short: 'FOGRA52', file: 'FOGRA52.txt', tac: 300, maxK: 96, note: 'Offset on wood-free uncoated paper; the data behind PSO Uncoated v3. Duller colours and lighter blacks. Ink limit 300 %.' },
  { id: 'fogra39', name: 'Coated, older standard (FOGRA39)', short: 'FOGRA39', file: 'FOGRA39.txt', tac: 330, maxK: 95, note: 'ISO 12647-2:2004 coated; the data behind ISO Coated v2 and Adobe Coated FOGRA39. Its printed colours are close to Japan Color 2001, common in East Asia, but Japan Color uses other ink numbers. Ink limit 330 % (ISO Coated v2).' },
]

export const PRINT_NOTICE = FOGRA_NOTICE

const cache = new Map<string, Promise<PrintModel>>()

/** Load and build a profile's model once; later calls share it. */
export function loadProfile(p: PrintProfile): Promise<PrintModel> {
  let m = cache.get(p.id)
  if (!m) {
    m = fetch(`./print-data/${p.file}`)
      .then((r) => { if (!r.ok) throw new Error(`Could not load the print data (${r.status}).`); return r.arrayBuffer() })
      .then((b) => printModel(new TextDecoder('latin1').decode(b), { name: p.short, tacPercent: p.tac, maxKPercent: p.maxK }))
    m.catch(() => cache.delete(p.id))
    cache.set(p.id, m)
  }
  return m
}
