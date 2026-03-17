// NASA Near Earth Object Web Service (NeoWs) — no auth required with DEMO_KEY

export interface Asteroid {
  id: string
  name: string          // cleaned: parentheses removed
  fullName: string      // original designation e.g. "(2024 AB1)"
  diameterMinKm: number
  diameterMaxKm: number
  avgDiameterKm: number
  velocityKmS: number
  closestApproachDate: string
  missDistanceKm: number
  missDistanceLunar: number
  isHazardous: boolean
  sizeComparison: string
}

function makeSizeComparison(avgKm: number): string {
  const m = avgKm * 1000
  if (m < 15)    return 'about the size of a school bus'
  if (m < 45)    return 'roughly the wingspan of a 747'
  if (m < 90)    return 'about as long as a city block'
  if (m < 220)   return 'taller than the Empire State Building'
  if (m < 450)   return 'about as wide as Central Park'
  if (m < 900)   return 'taller than the Burj Khalifa'
  const km = avgKm
  if (km < 2.5)  return 'the width of a small town'
  if (km < 6)    return 'wider than Manhattan Island'
  if (km < 15)   return 'the size of a major city'
  return 'city-killer scale — comparable to the K-Pg impactor'
}

// Deterministic 0-1 value from an asteroid id + index, so positions don't
// shuffle when the user toggles the panel on and off.
export function seededRand(id: string, index: number): number {
  let h = (index + 1) * 0x9e3779b9
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i)
    h  = Math.imul(h, 0x9e3779b9)
    h ^= h >>> 16
  }
  return (h >>> 0) / 0xffffffff
}

export async function fetchNEOs(): Promise<Asteroid[]> {
  const now   = new Date()
  const start = now.toISOString().slice(0, 10)
  const end   = new Date(now.getTime() + 7 * 86_400_000).toISOString().slice(0, 10)
  const url   = `https://api.nasa.gov/neo/rest/v1/feed?start_date=${start}&end_date=${end}&api_key=DEMO_KEY`

  const res = await fetch(url)
  if (!res.ok) throw new Error(`NeoWs HTTP ${res.status}`)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const json = await res.json() as { near_earth_objects: Record<string, any[]> }

  const results: Asteroid[] = []

  for (const dateKey of Object.keys(json.near_earth_objects)) {
    for (const neo of json.near_earth_objects[dateKey]) {
      const diam = neo.estimated_diameter?.kilometers
      if (!diam) continue

      // Prefer the closest-approach entry that's to Earth
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const approaches: any[] = neo.close_approach_data ?? []
      const approach = approaches.find((a: { orbiting_body: string }) => a.orbiting_body === 'Earth') ?? approaches[0]
      if (!approach) continue

      const minKm = Number(diam.estimated_diameter_min)
      const maxKm = Number(diam.estimated_diameter_max)
      const avgKm = (minKm + maxKm) / 2

      results.push({
        id:                  String(neo.id),
        name:                String(neo.name).replace(/[()]/g, '').trim(),
        fullName:            String(neo.name),
        diameterMinKm:       minKm,
        diameterMaxKm:       maxKm,
        avgDiameterKm:       avgKm,
        velocityKmS:         Number(approach.relative_velocity.kilometers_per_second),
        closestApproachDate: String(approach.close_approach_date),
        missDistanceKm:      Number(approach.miss_distance.kilometers),
        missDistanceLunar:   Number(approach.miss_distance.lunar),
        isHazardous:         Boolean(neo.is_potentially_hazardous_asteroid),
        sizeComparison:      makeSizeComparison(avgKm),
      })
    }
  }

  // Sort by closest miss distance first
  return results.sort((a, b) => a.missDistanceLunar - b.missDistanceLunar)
}
