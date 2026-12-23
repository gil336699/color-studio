// Plates for the coat, built in a worker and kept while they are useful: the walk's animals for good, and the last few
// invented ones. One build runs at a time and only the newest request waits, so tapping Size forty times builds two or
// three sets of plates, not forty. Without a worker (an old browser) they are built on the page, from code loaded then.
import type { PlateOptions } from './plates'
import type { PlatesReply, PlatesRequest } from '../worker/plates-messages'

export interface Built { readonly w: number; readonly h: number; readonly field: Float32Array; readonly seeds: Float64Array }
/** Something that builds plates and answers through `done` (a worker; a test can pass its own). */
export interface Builder { build(req: PlatesRequest): void; stop(): void }

/** How many invented animals' plates are kept (one is about 4 MB on a laptop window). */
export const KEEP_INVENTED = 3
const isWalk = (id: string) => id.startsWith('walk:')
interface Job { readonly req: PlatesRequest; readonly ready: (b: Built) => void }

export class PlateStore {
  private done = new Map<string, Built>()
  private running: Job | null = null
  private next: Job | null = null
  private builder: Builder | null = null

  constructor(private make: (done: (r: PlatesReply) => void) => Builder = workerBuilder) {}

  /** How many sets of plates are held now. */
  get size() { return this.done.size }

  /** Plates for this key, now if built, else null; `ready` is called once they are (unless a newer request replaced it). */
  get(key: string, w: number, h: number, o: PlateOptions, ready: (b: Built) => void): Built | null {
    const id = `${key}:${w}x${h}`
    const have = this.done.get(id)
    if (have) {
      // Used again: move it to the fresh end, so the oldest invented animal is the one that goes.
      this.done.delete(id); this.done.set(id, have)
      return have
    }
    // The coat asks every frame while it waits: the first caller is told when it is ready.
    if (this.running?.req.id === id || this.next?.req.id === id) return null
    const job: Job = { req: { id, w, h, options: o }, ready }
    if (this.running) this.next = job
    else this.start(job)
    return null
  }
  /** Forget plates made for other coat sizes (after a resize). */
  keepOnly(w: number, h: number) {
    for (const id of [...this.done.keys()]) if (!id.endsWith(`:${w}x${h}`)) this.done.delete(id)
  }
  dispose() { this.builder?.stop(); this.builder = null; this.done.clear(); this.running = this.next = null }

  private start(job: Job) {
    this.running = job
    this.builder ??= this.make((r) => this.finish(r))
    this.builder.build(job.req)
  }
  private finish(r: PlatesReply) {
    const job = this.running
    // An answer nobody waits for (after a dispose) is dropped.
    if (!job || job.req.id !== r.id) return
    this.done.set(r.id, { w: r.w, h: r.h, field: r.field, seeds: r.seeds })
    const invented = [...this.done.keys()].filter((id) => !isWalk(id))
    for (const id of invented.slice(0, Math.max(0, invented.length - KEEP_INVENTED))) this.done.delete(id)
    this.running = null
    const next = this.next
    this.next = null
    if (next) this.start(next)
    job.ready(this.done.get(r.id)!)
  }
}

/** Builds in a worker; if the worker can't load, builds on the page instead (and tells which request was waiting). */
function workerBuilder(done: (r: PlatesReply) => void): Builder {
  let worker: Worker | null = null, stopped = false, last: PlatesRequest | null = null
  const here = (q: PlatesRequest) => {
    void import('./plates').then(({ plates }) => {
      if (stopped) return
      const p = plates(q.w, q.h, q.options)
      done({ id: q.id, w: q.w, h: q.h, field: p.field, seeds: p.seeds })
    })
  }
  try {
    worker = new Worker(new URL('../worker/plates.worker.ts', import.meta.url), { type: 'module' })
    worker.onmessage = (e: MessageEvent<PlatesReply>) => done(e.data)
    worker.onerror = () => { worker?.terminate(); worker = null; if (last) here(last) }
  } catch { worker = null }
  return {
    build(q) { last = q; if (worker) worker.postMessage(q); else here(q) },
    stop() { stopped = true; worker?.terminate(); worker = null },
  }
}
