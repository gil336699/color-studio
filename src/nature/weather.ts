// Today's weather for "Now", only when you ask for it: the current conditions from Open-Meteo (free, no key; data
// CC BY 4.0), fetched straight from your browser with your place rounded to 0.1°. Weather changes the air the sky is
// computed through: poor visibility means more haze, fog means valley mist. Clouds are not drawn yet, so a cloudy day
// shows the clear sky above them, and the words say so.

export interface Weather {
  /** Cloud cover, percent. */
  readonly cloud: number
  /** Visibility, km (Open-Meteo caps it near 24 km). */
  readonly visKm: number
  /** Relative humidity at 2 m, percent. */
  readonly rh: number
  /** WMO weather code. */
  readonly code: number
}

/** WMO weather codes as words. */
export function weatherWords(code: number): string {
  if (code === 0) return 'clear'
  if (code <= 2) return 'partly cloudy'
  if (code === 3) return 'overcast'
  if (code === 45 || code === 48) return 'foggy'
  if (code >= 51 && code <= 57) return 'drizzle'
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) return 'rain'
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'snow'
  if (code >= 95) return 'a thunderstorm'
  return 'mixed weather'
}

/**
 * The air for the sky model from the weather. Haze follows visibility: about 20 km is the model's typical haze
 * (0.021 per km), clearer days have less and murky days more, as a power law fitted to the model's own range (an
 * approximation; visibility also depends on how bright the sky is). Fog adds valley mist; damp air a little.
 */
export function weatherAir(w: Weather): { mie: number; mist: number } {
  const v = Math.max(0.2, w.visKm)
  const mie = Math.min(0.09, Math.max(0.004, 0.021 * (20 / v) ** 0.75))
  const fog = w.code === 45 || w.code === 48
  const mist = fog ? 0.6 : w.rh >= 95 ? 0.3 : w.rh >= 85 ? 0.12 : 0.03
  return { mie, mist }
}

/** One sentence about the weather for the whisper. */
export function weatherLine(w: Weather): string {
  const cloudy = w.cloud >= 30 ? ` It is ${Math.round(w.cloud)} % cloudy there; clouds are not drawn yet, so this is the sky above them.` : ''
  return `Weather: ${weatherWords(w.code)}, ${Math.round(w.visKm)} km visibility, ${Math.round(w.rh)} % humidity (Open-Meteo).${cloudy}`
}

/** Current conditions at (lat, lon), rounded to 0.1° before they leave the browser. */
export async function fetchWeather(lat: number, lon: number, signal?: AbortSignal): Promise<Weather> {
  const q = new URLSearchParams({ latitude: (Math.round(lat * 10) / 10).toFixed(1), longitude: (Math.round(lon * 10) / 10).toFixed(1), current: 'cloud_cover,visibility,relative_humidity_2m,weather_code' })
  const res = await fetch(`https://api.open-meteo.com/v1/forecast?${q}`, signal ? { signal } : {})
  if (!res.ok) throw new Error(`The weather service answered ${res.status}.`)
  const j = (await res.json()) as { current?: { cloud_cover?: number; visibility?: number; relative_humidity_2m?: number; weather_code?: number } }
  const c = j.current
  if (!c || typeof c.weather_code !== 'number') throw new Error('The weather service sent no current conditions.')
  return { cloud: c.cloud_cover ?? 0, visKm: (c.visibility ?? 24000) / 1000, rh: c.relative_humidity_2m ?? 60, code: c.weather_code }
}
