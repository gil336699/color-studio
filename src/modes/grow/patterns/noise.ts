// Seeded 2D gradient noise (Perlin's improved noise, 2002), for flow fields.
import { mulberry32 } from '../../../engine'

export function noise2(seed: number): (x: number, y: number) => number {
  const r = mulberry32(seed)
  const p = new Uint8Array(512)
  const base = Array.from({ length: 256 }, (_, i) => i)
  for (let i = 255; i > 0; i--) { const j = Math.floor(r() * (i + 1)); const t = base[i] as number; base[i] = base[j] as number; base[j] = t }
  for (let i = 0; i < 512; i++) p[i] = base[i & 255] as number
  const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10)
  const grad = (h: number, x: number, y: number) => {
    switch (h & 7) {
      case 0: return x + y
      case 1: return -x + y
      case 2: return x - y
      case 3: return -x - y
      case 4: return x
      case 5: return -x
      case 6: return y
      default: return -y
    }
  }
  return (x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y)
    const xf = x - xi, yf = y - yi
    const X = xi & 255, Y = yi & 255
    const u = fade(xf), v = fade(yf)
    const aa = p[(p[X] as number) + Y] as number, ab = p[(p[X] as number) + Y + 1] as number
    const ba = p[(p[X + 1] as number) + Y] as number, bb = p[(p[X + 1] as number) + Y + 1] as number
    const x1 = grad(aa, xf, yf) + u * (grad(ba, xf - 1, yf) - grad(aa, xf, yf))
    const x2 = grad(ab, xf, yf - 1) + u * (grad(bb, xf - 1, yf - 1) - grad(ab, xf, yf - 1))
    return x1 + v * (x2 - x1)
  }
}
