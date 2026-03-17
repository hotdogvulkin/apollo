// Fetches heliocentric XYZ positions for all 8 planets from JPL Horizons
// for a given date. Returns positions in AU.

const HORIZONS_BASE = 'https://ssd.jpl.nasa.gov/api/horizons.api'

export interface Vec3AU { x: number; y: number; z: number }

const delay = (ms: number) => new Promise(r => setTimeout(r, ms))

/** Returns the date string for the day after `date` (YYYY-MM-DD). */
function nextDay(date: string): string {
  const d = new Date(date + 'T12:00:00Z')
  d.setUTCDate(d.getUTCDate() + 1)
  return d.toISOString().slice(0, 10)
}

async function fetchText(url: string): Promise<string> {
  // In Electron, route through main process to avoid CORS restrictions
  if (typeof window !== 'undefined' && window.electronAPI?.fetchHorizons) {
    const text = await window.electronAPI.fetchHorizons(url)
    return text
  }
  // Web/Vercel build: proxy through our own serverless function to avoid CORS
  const proxied = `/api/horizons?url=${encodeURIComponent(url)}`
  const res = await fetch(proxied)
  return res.text()
}

async function fetchPlanetPosition(horizonsId: number, date: string): Promise<Vec3AU> {
  const params = new URLSearchParams({
    format: 'json',
    COMMAND: String(horizonsId),
    EPHEM_TYPE: 'VECTORS',
    VEC_TABLE: '1',
    CENTER: '500@10',
    START_TIME: date,
    STOP_TIME: nextDay(date),   // must be strictly after START_TIME
    STEP_SIZE: '1d',
    OUT_UNITS: 'AU-D',
  })
  const text = await fetchText(`${HORIZONS_BASE}?${params.toString()}`)

  // 503 / rate-limit returns an HTML page — bail out cleanly
  if (text.trimStart().startsWith('<')) {
    throw new Error(`Non-JSON response for id=${horizonsId} (HTML, likely 503)`)
  }

  const json = JSON.parse(text)
  const result: string = json.result ?? ''
  const soeIdx = result.indexOf('$$SOE')
  const eoeIdx = result.indexOf('$$EOE')
  if (soeIdx === -1 || eoeIdx === -1) throw new Error(`No SOE/EOE for id=${horizonsId}: ${result.slice(0, 120)}`)
  const slice = result.slice(soeIdx, eoeIdx)
  const match = slice.match(/X =\s*([-\d.E+]+)\s*Y =\s*([-\d.E+]+)\s*Z =\s*([-\d.E+]+)/)
  if (!match) throw new Error(`Could not parse XYZ for id=${horizonsId}`)
  return {
    x: parseFloat(match[1]),
    y: parseFloat(match[2]),
    z: parseFloat(match[3]),
  }
}

// Horizons IDs for the 8 planets
// 199=Mercury, 299=Venus, 399=Earth, 499=Mars,
// 599=Jupiter, 699=Saturn, 799=Uranus, 899=Neptune
export const PLANET_IDS = [199, 299, 399, 499, 599, 699, 799, 899]

// Horizons IDs for tracked spacecraft
// -31=Voyager 1, -32=Voyager 2, -98=New Horizons,
// -96=Parker Solar Probe, -61=Juno, -74=MRO
export const MISSION_IDS = [-31, -32, -98, -96, -61, -74]

/** Fetch a list of Horizons IDs sequentially with a delay between each. */
async function fetchSequential(ids: number[], date: string, delayMs: number): Promise<Map<number, Vec3AU>> {
  const map = new Map<number, Vec3AU>()
  for (const id of ids) {
    try {
      const pos = await fetchPlanetPosition(id, date)
      map.set(id, pos)
    } catch (err) {
      console.warn(`[horizons] skipping id=${id}:`, err instanceof Error ? err.message : err)
    }
    await delay(delayMs)
  }
  return map
}

/**
 * Fetches planet positions first, then spacecraft — sequentially with 200ms
 * gaps to avoid NASA rate limiting (14 simultaneous requests triggered 503s).
 */
export async function fetchAllPositions(date: string): Promise<Map<number, Vec3AU>> {
  const planets = await fetchSequential(PLANET_IDS, date, 200)
  const missions = await fetchSequential(MISSION_IDS, date, 200)
  return new Map([...planets, ...missions])
}

/**
 * Fetch only planet positions (no spacecraft). Use on startup so the
 * Live indicator can flip as soon as planets are ready.
 */
export async function fetchPlanetPositions(date: string): Promise<Map<number, Vec3AU>> {
  return fetchSequential(PLANET_IDS, date, 200)
}

/**
 * Fetch only spacecraft positions. Call after planets succeed.
 */
export async function fetchMissionPositions(date: string): Promise<Map<number, Vec3AU>> {
  return fetchSequential(MISSION_IDS, date, 200)
}
