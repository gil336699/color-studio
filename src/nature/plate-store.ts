// Plates for the coat, built once per animal and coat size in a worker, and kept. Without workers (an old browser,
// or tests) they are built here instead.
import { plates, type PlateOptions } from './plates'
import type { PlatesReply, PlatesRequest } from '../worker/plates-messages'

export interface Built { readonly w: number; readonly h: number; readonly field: Float32Array; readonly seeds: Float64Array }

export class PlateStore {
  private done = new Map<string, Built>()
  private asked = new Map<string, Array<(b: Built) => void>>()
  private worker: Worker | null = null
  private failed = false

  /** Plates for this key, now if built, else null; `ready` is called once they are. */
  get(key: string, w: number, h: number, o: PlateOptions, ready: (b: Built) => void): Built | null {
    const id = `${key}:${w}x${h}`
    const have = this.done.get(id)
    if (have) return have
    const waiting = this.asked.get(id)
    // Asked again while building (the coat's loop asks every frame): the first caller is told when it's ready.
    if (waiting) return null
    this.asked.set(id, [ready])
    const w0 = this.start()
    if (w0) { const req: PlatesRequest = { id, w, h, options: o }; w0.postMessage(req) }
    else this.finish(id, { w, h, ...pick(plates(w, h, o)) })
    return null
  }
  /** Forget plates made for other coat sizes (after a resize). */
  keepOnly(w: number, h: number) {
    for (const id of [...this.done.keys()]) if (!id.endsWith(`:${w}x${h}`)) this.done.delete(id)
  }
  dispose() { this.worker?.terminate(); this.worker = null; this.done.clear(); this.asked.clear() }

  private start(): Worker | null {
    if (this.worker || this.failed) return this.worker
    try {
      this.worker = new Worker(new URL('../worker/plates.worker.ts', import.meta.url), { type: 'module' })
      this.worker.onmessage = (e: MessageEvent<PlatesReply>) => this.finish(e.data.id, e.data)
      this.worker.onerror = () => {
        // A worker that can't load: build the waiting plates here, and every later one too.
        this.worker?.terminate(); this.worker = null; this.failed = true
        for (const id of [...this.asked.keys()]) this.asked.delete(id)
      }
    } catch { this.failed = true; this.worker = null }
    return this.worker
  }
  private finish(id: string, b: Built) {
    this.done.set(id, b)
    const cbs = this.asked.get(id) ?? []
    this.asked.delete(id)
    for (const cb of cbs) cb(b)
  }
}
const pick = (p: { field: Float32Array; seeds: Float64Array }) => ({ field: p.field, seeds: p.seeds })
