import { describe, expect, it } from 'vitest'
import { KEEP_INVENTED, PlateStore } from './plate-store'
import type { PlatesReply, PlatesRequest } from '../worker/plates-messages'

const O = { count: 4, relax: 0, spread: 0, seed: 1 }
/** A store whose builds finish when the test says so. */
function lab() {
  const built: PlatesRequest[] = []
  let done!: (r: PlatesReply) => void, stops = 0
  const store = new PlateStore((d) => { done = d; return { build: (q) => { built.push(q) }, stop: () => { stops++ } } })
  const finish = () => { const q = built[built.length - 1]!; done({ id: q.id, w: q.w, h: q.h, field: new Float32Array(4), seeds: new Float64Array(2) }) }
  return { store, built, finish, stops: () => stops, reply: (id: string) => done({ id, w: 9, h: 9, field: new Float32Array(4), seeds: new Float64Array(2) }) }
}
const ids = (qs: readonly PlatesRequest[]) => qs.map((q) => q.id.split(':').slice(0, 2).join(':'))

describe('the plates kept for the coat', () => {
  it('builds once, tells the first caller, then answers at once', () => {
    const { store, built, finish } = lab()
    let told = 0
    expect(store.get('walk:giraffe', 9, 9, O, () => told++)).toBeNull()
    expect(store.get('walk:giraffe', 9, 9, O, () => told++)).toBeNull()
    expect(built).toHaveLength(1)
    finish()
    expect(told).toBe(1)
    expect(store.get('walk:giraffe', 9, 9, O, () => told++)).not.toBeNull()
    expect(built).toHaveLength(1)
  })
  it('runs one build at a time and keeps only the newest request waiting', () => {
    const { store, built, finish } = lab()
    for (let i = 0; i < 40; i++) store.get(`inv:${i}`, 9, 9, O, () => {})
    expect(ids(built)).toEqual(['inv:0'])
    finish()
    expect(ids(built)).toEqual(['inv:0', 'inv:39'])
    finish()
    expect(built).toHaveLength(2)
  })
  it('keeps the walk’s animals for good, and only the last few invented ones', () => {
    const { store, finish } = lab()
    const build = (key: string) => { store.get(key, 9, 9, O, () => {}); finish() }
    build('walk:giraffe'); build('walk:turtle')
    for (let i = 0; i < 12; i++) build(`inv:${i}`)
    expect(store.size).toBe(2 + KEEP_INVENTED)
    // Each set is about 4 MB on a laptop window, more on a big screen: three is enough to step back through.
    expect(KEEP_INVENTED).toBe(3)
    expect(store.get('walk:giraffe', 9, 9, O, () => {})).not.toBeNull()
    expect(store.get('inv:11', 9, 9, O, () => {})).not.toBeNull()
  })
  it('keeps an invented animal you came back to rather than an older one', () => {
    const { store, finish, built } = lab()
    const build = (key: string) => { store.get(key, 9, 9, O, () => {}); finish() }
    build('inv:a'); build('inv:b'); build('inv:c')
    store.get('inv:a', 9, 9, O, () => {})
    build('inv:d')
    const n = built.length
    expect(store.get('inv:a', 9, 9, O, () => {})).not.toBeNull()
    expect(built).toHaveLength(n)
  })
  it('forgets other coat sizes, and drops an answer that comes after it was put away', () => {
    const { store, finish, reply, stops } = lab()
    store.get('walk:giraffe', 9, 9, O, () => {}); finish()
    store.keepOnly(10, 10)
    expect(store.size).toBe(0)
    let told = 0
    store.get('walk:turtle', 9, 9, O, () => told++)
    store.dispose()
    reply('walk:turtle:9x9')
    expect([told, store.size, stops()]).toEqual([0, 0, 1])
  })
})
