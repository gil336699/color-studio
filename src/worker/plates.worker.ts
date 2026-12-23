// Builds a coat's plates (nature/plates) off the main thread: a giraffe's thousand patches take about 200 ms, which
// would stall the living coat for a dozen frames.
import { plates, type PlateOptions } from '../nature/plates'
import type { PlatesReply, PlatesRequest } from './plates-messages'

self.onmessage = (e: MessageEvent<PlatesRequest>) => {
  const { id, w, h, options } = e.data
  const p = plates(w, h, options as PlateOptions)
  const reply: PlatesReply = { id, w, h, field: p.field, seeds: p.seeds }
  ;(self as unknown as Worker).postMessage(reply, [p.field.buffer, p.seeds.buffer])
}
