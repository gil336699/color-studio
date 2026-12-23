// Where the Sun is for a time and a place, and what that means for the scenes: the Sky's sun and the Leaf's season.
// The Sun's position follows NOAA's solar calculator (after Meeus, "Astronomical Algorithms"), good to about 0.01°
// for dates near our own. The elevation is geometric: the sky model has no refraction, so the real Sun looks about
// 0.5° higher near the horizon than this.

const rad = Math.PI / 180, deg = 180 / Math.PI

export interface SunPlace { readonly el: number; readonly az: number; readonly decl: number; readonly eqTime: number }

/**
 * The Sun's elevation and azimuth (degrees; azimuth from north, clockwise) seen from latitude lat and longitude lon
 * (degrees, east positive) at time t, plus its declination (degrees) and the equation of time (minutes).
 */
export function sunPosition(t: Date, lat: number, lon: number): SunPlace {
  const jd = t.getTime() / 86400000 + 2440587.5
  const T = (jd - 2451545) / 36525
  const L0 = (((280.46646 + T * (36000.76983 + T * 0.0003032)) % 360) + 360) % 360
  const M = 357.52911 + T * (35999.05029 - 0.0001537 * T)
  const e = 0.016708634 - T * (0.000042037 + 0.0000001267 * T)
  const C = Math.sin(M * rad) * (1.914602 - T * (0.004817 + 0.000014 * T)) + Math.sin(2 * M * rad) * (0.019993 - 0.000101 * T) + Math.sin(3 * M * rad) * 0.000289
  const omega = 125.04 - 1934.136 * T
  const lambda = L0 + C - 0.00569 - 0.00478 * Math.sin(omega * rad)
  const eps0 = 23 + (26 + (21.448 - T * (46.815 + T * (0.00059 - T * 0.001813))) / 60) / 60
  const eps = eps0 + 0.00256 * Math.cos(omega * rad)
  const decl = Math.asin(Math.sin(eps * rad) * Math.sin(lambda * rad)) * deg
  const y = Math.tan((eps / 2) * rad) ** 2
  const eqTime = 4 * deg * (y * Math.sin(2 * L0 * rad) - 2 * e * Math.sin(M * rad) + 4 * e * y * Math.sin(M * rad) * Math.cos(2 * L0 * rad)
    - 0.5 * y * y * Math.sin(4 * L0 * rad) - 1.25 * e * e * Math.sin(2 * M * rad))
  const minutes = t.getUTCHours() * 60 + t.getUTCMinutes() + t.getUTCSeconds() / 60 + t.getUTCMilliseconds() / 60000
  const tst = (((minutes + eqTime + 4 * lon) % 1440) + 1440) % 1440
  const ha = tst / 4 - 180
  const cosZ = Math.sin(lat * rad) * Math.sin(decl * rad) + Math.cos(lat * rad) * Math.cos(decl * rad) * Math.cos(ha * rad)
  const zen = Math.acos(Math.max(-1, Math.min(1, cosZ)))
  const az = (Math.atan2(Math.sin(ha * rad), Math.cos(ha * rad) * Math.sin(lat * rad) - Math.tan(decl * rad) * Math.cos(lat * rad)) * deg + 180 + 360) % 360
  return { el: 90 - zen * deg, az, decl, eqTime }
}

const POINTS = ['north', 'north-north-east', 'north-east', 'east-north-east', 'east', 'east-south-east', 'south-east', 'south-south-east',
  'south', 'south-south-west', 'south-west', 'west-south-west', 'west', 'west-north-west', 'north-west', 'north-north-west']
/** A compass bearing in words, to the nearest of 16 points. */
export const bearing = (az: number) => POINTS[Math.round((((az % 360) + 360) % 360) / 22.5) % 16]!

/**
 * The Leaf's season (0 summer green, 0.25 early autumn, 0.55 autumn, 0.9 late autumn, 1 the last leaves; peak colour
 * near 0.7) for a date at
 * latitude lat, for broadleaf trees of the temperate zones. Autumn colour comes when nights lengthen and cool, so it is
 * earlier farther from the equator: about 2 days per degree (phenology networks report 1–3). The south has its seasons
 * half a year later. Near the equator there is no autumn, so the season stays green; `note` says why.
 */
export function leafSeason(t: Date, lat: number): { season: number; note: string } {
  const a = Math.abs(lat)
  if (a < 23.5) return { season: 0, note: 'Near the equator most trees stay green all year, so this is summer green.' }
  const start = Date.UTC(t.getUTCFullYear(), 0, 1)
  let day = (t.getTime() - start) / 86400000
  if (lat < 0) day = (day + 182.6) % 365.25
  // Peak autumn colour is about 20 October at 42° north (New England); higher latitudes turn earlier.
  day += (a - 42) * 2
  // Day of year: 1 Sep 244, 1 Oct 274, 20 Oct 293, 15 Nov 319, 1 Dec 335.
  // The Leaf's own words: below 0.25 summer, below 0.55 early autumn, below 0.9 autumn; peak colour is mid-autumn (0.7).
  const keys: [number, number][] = [[0, 1], [80, 1], [110, 0], [244, 0], [262, 0.3], [293, 0.7], [312, 0.9], [326, 1], [366, 1]]
  let season = 1
  for (let i = 0; i + 1 < keys.length; i++) {
    const [d0, s0] = keys[i]!, [d1, s1] = keys[i + 1]!
    if (day >= d0 && day <= d1) { season = s0 + ((s1 - s0) * (day - d0)) / (d1 - d0); break }
  }
  const winter = day < 95 || day > 326
  return { season, note: winter ? 'In winter these trees are bare, so this is the last leaf of autumn.' : day < 125 ? 'New spring leaves are a lighter green than this.' : '' }
}
