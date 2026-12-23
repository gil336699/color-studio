import type { PlateOptions } from '../nature/plates'

export interface PlatesRequest { readonly id: string; readonly w: number; readonly h: number; readonly options: PlateOptions }
export interface PlatesReply { readonly id: string; readonly w: number; readonly h: number; readonly field: Float32Array; readonly seeds: Float64Array }
