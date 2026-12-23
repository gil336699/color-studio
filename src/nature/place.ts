// Your place, for "Now": first a guess from your clock's time zone (no permission needed, city level), and on request
// your exact place from the browser, rounded to 0.1° (about 11 km) so it is never more precise than the sky needs.
// Nothing is saved: the place lives only as long as the page.

export interface Place {
  readonly lat: number
  readonly lon: number
  /** "near Taipei", "at your place", or how it was guessed. */
  readonly label: string
  readonly from: 'zone' | 'offset' | 'exact'
}

const r1 = (v: number) => Math.round(v * 10) / 10

/** The place of a time zone's main city, or, for a zone not in the table, a longitude from the clock's offset alone. */
export function placeFromZone(tz: string, offsetMin: number, zones: Readonly<Record<string, readonly [number, number]>>, aliases: Readonly<Record<string, string>> = {}): Place {
  const name = zones[tz] ? tz : aliases[tz] && zones[aliases[tz]!] ? aliases[tz]! : ''
  const at = name ? zones[name] : undefined
  if (at) return { lat: at[0], lon: at[1], label: `near ${name.split('/').pop()!.replace(/_/g, ' ')}`, from: 'zone' }
  // getTimezoneOffset is minutes behind UTC, so UTC−5 is +300: 15° of longitude per hour, west negative.
  return { lat: 40, lon: r1(Math.max(-180, Math.min(180, -offsetMin / 4))), label: 'at your time zone’s longitude (latitude guessed as 40°)', from: 'offset' }
}

/** The guess from this browser's time zone. The table loads only when it is first needed. */
export async function guessPlace(): Promise<Place> {
  const { ZONES, ZONE_ALIASES } = await import('./zones')
  let tz = ''
  try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone ?? '' } catch { /* an old browser: use the offset */ }
  return placeFromZone(tz, new Date().getTimezoneOffset(), ZONES, ZONE_ALIASES)
}

/** Your place from the browser (it asks you first), rounded to 0.1°. Rejects with words to show if it cannot. */
export function exactPlace(): Promise<Place> {
  return new Promise((ok, bad) => {
    if (!('geolocation' in navigator)) { bad(new Error('This browser cannot share its place.')); return }
    navigator.geolocation.getCurrentPosition(
      (p) => ok({ lat: r1(p.coords.latitude), lon: r1(p.coords.longitude), label: 'at your place', from: 'exact' }),
      (e) => bad(new Error(e.code === e.PERMISSION_DENIED ? 'The browser was not allowed to share your place. The guess from your time zone is kept.' : 'Your place could not be found. The guess from your time zone is kept.')),
      { enableHighAccuracy: false, maximumAge: 30 * 60000, timeout: 12000 },
    )
  })
}

/** The local time at a place, as "3:42 pm", from the browser's own clock and time zone. */
export const clockText = (t: Date) => t.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
