// The wall the views draw and the beads stop at. In RGB mode it is the screen gamut (sRGB or Display P3). In CMYK mode
// it is what the press can print and the screen can show, both at once.
import { cMax, gamutMesh, oklabToLinear, type Gamut, type Oklab, type PrintModel } from '../engine'

export interface Wall {
  readonly id: string
  /** Most chroma at OKLab lightness l and hue h. */
  cMax(l: number, h: number): number
  inside(lab: Oklab): boolean
  /** The solid, positions (a, L, b). */
  mesh(): { positions: Float32Array; indices: Uint32Array }
  /** Plain name for captions: "sRGB", "Display P3", "Coated paper (FOGRA51)". */
  readonly label: string
}

const inRgb = (lab: Oklab, g: Gamut) => {
  const l = oklabToLinear(lab, g)
  return l[0] >= -1e-6 && l[0] <= 1 + 1e-6 && l[1] >= -1e-6 && l[1] <= 1 + 1e-6 && l[2] >= -1e-6 && l[2] <= 1 + 1e-6
}

export function rgbWall(g: Gamut): Wall {
  return {
    id: g,
    label: g === 'p3' ? 'Display P3' : 'sRGB',
    cMax: (l, h) => cMax(l, h, g),
    inside: (lab) => inRgb(lab, g),
    mesh: () => { const m = gamutMesh(g, 26); return { positions: m.positions, indices: m.indices } },
  }
}

export function printWall(model: PrintModel, g: Gamut, label: string): Wall {
  return {
    id: `print:${model.name}:${g}`,
    label,
    cMax: (l, h) => Math.min(cMax(l, h, g), model.cMax(l, h)),
    inside: (lab) => {
      if (!inRgb(lab, g)) return false
      const c = Math.hypot(lab[1], lab[2]), h = ((Math.atan2(lab[2], lab[1]) * 180) / Math.PI + 360) % 360
      return c <= model.cMax(lab[0], h)
    },
    mesh: () => model.mesh(),
  }
}
