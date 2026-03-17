import type { Planet } from '../types/planet'

export type EventType = 'conjunction' | 'eclipse' | 'meteor-shower' | 'opposition' | 'iss-pass'
export type Visibility = 'naked-eye' | 'binoculars' | 'telescope' | 'not-visible'

export interface SpaceEvent {
  id: string
  type: EventType
  title: string
  date: Date
  endDate?: Date
  peakDate?: Date
  description: string
  visibility: Visibility
  planetIds?: string[]
  intensity?: number    // ZHR for meteor showers
}

// Earth orbitSpeed = 0.029 rad/sim-unit (from planets.ts)
// Earth orbital period = 2π / 0.029 = ~216.6 sim-units = 365.25 real days
const SIM_UNITS_PER_DAY = (2 * Math.PI) / (0.029 * 365.25)

function wrapAngle(a: number): number {
  let r = a % (2 * Math.PI)
  if (r > Math.PI) r -= 2 * Math.PI
  if (r < -Math.PI) r += 2 * Math.PI
  return r
}

export function calculateConjunctions(
  planets: Planet[],
  initialAngles: Map<string, number>,
  currentSimTime: number,
  today: Date,
  scanDays = 30,
): SpaceEvent[] {
  const events: SpaceEvent[] = []
  const orbitingPlanets = planets.filter(p => p.orbitRadius > 0)
  const earth = planets.find(p => p.id === 'earth')
  if (!earth) return events

  const earthInitAngle = initialAngles.get('earth') ?? 0
  const scanEnd = currentSimTime + scanDays * SIM_UNITS_PER_DAY
  const stepSize = 0.25 * SIM_UNITS_PER_DAY
  const THRESHOLD = 0.05236 // 3 degrees in radians

  for (let i = 0; i < orbitingPlanets.length; i++) {
    for (let j = i + 1; j < orbitingPlanets.length; j++) {
      const pA = orbitingPlanets[i]
      const pB = orbitingPlanets[j]
      if (pA.id === 'earth' || pB.id === 'earth') continue

      const initA = initialAngles.get(pA.id) ?? 0
      const initB = initialAngles.get(pB.id) ?? 0

      let inConjunction = false
      let minSep = Infinity
      let minSepTime = currentSimTime

      for (let t = currentSimTime; t <= scanEnd; t += stepSize) {
        const earthAngle = earthInitAngle + t * earth.orbitSpeed
        const earthPos = [
          earth.orbitRadius * Math.cos(earthAngle),
          earth.orbitRadius * Math.sin(earthAngle),
        ]

        const angleA = initA + t * pA.orbitSpeed
        const posA = [pA.orbitRadius * Math.cos(angleA), pA.orbitRadius * Math.sin(angleA)]

        const angleB = initB + t * pB.orbitSpeed
        const posB = [pB.orbitRadius * Math.cos(angleB), pB.orbitRadius * Math.sin(angleB)]

        const dxA = posA[0] - earthPos[0], dyA = posA[1] - earthPos[1]
        const dxB = posB[0] - earthPos[0], dyB = posB[1] - earthPos[1]

        const dot = dxA * dxB + dyA * dyB
        const magA = Math.sqrt(dxA * dxA + dyA * dyA)
        const magB = Math.sqrt(dxB * dxB + dyB * dyB)
        const cosVal = magA > 0 && magB > 0 ? dot / (magA * magB) : 1
        const sep = Math.acos(Math.max(-1, Math.min(1, cosVal)))

        if (sep < THRESHOLD) {
          if (!inConjunction) inConjunction = true
          if (sep < minSep) {
            minSep = sep
            minSepTime = t
          }
        } else if (inConjunction) {
          // Emit event at minimum separation
          inConjunction = false
          const daysFromNow = (minSepTime - currentSimTime) / SIM_UNITS_PER_DAY
          const eventDate = new Date(today.getTime() + daysFromNow * 86400000)
          const sepDeg = (minSep * 180 / Math.PI).toFixed(1)
          const vis: Visibility = minSep < 0.01745 ? 'naked-eye' : minSep < THRESHOLD ? 'binoculars' : 'telescope'

          events.push({
            id: `conjunction-${pA.id}-${pB.id}-${Math.round(minSepTime)}`,
            type: 'conjunction',
            title: `${pA.name} & ${pB.name} Conjunction`,
            date: eventDate,
            description: `${pA.name} and ${pB.name} pass within ${sepDeg}° of each other as seen from Earth.`,
            visibility: vis,
            planetIds: [pA.id, pB.id],
          })
          minSep = Infinity
        }
      }

      // Check if we ended mid-conjunction
      if (inConjunction) {
        const daysFromNow = (minSepTime - currentSimTime) / SIM_UNITS_PER_DAY
        const eventDate = new Date(today.getTime() + daysFromNow * 86400000)
        const sepDeg = (minSep * 180 / Math.PI).toFixed(1)
        const vis: Visibility = minSep < 0.01745 ? 'naked-eye' : minSep < THRESHOLD ? 'binoculars' : 'telescope'

        events.push({
          id: `conjunction-${pA.id}-${pB.id}-${Math.round(minSepTime)}`,
          type: 'conjunction',
          title: `${pA.name} & ${pB.name} Conjunction`,
          date: eventDate,
          description: `${pA.name} and ${pB.name} pass within ${sepDeg}° of each other as seen from Earth.`,
          visibility: vis,
          planetIds: [pA.id, pB.id],
        })
      }
    }
  }

  return events
}

const OUTER_PLANET_IDS = ['mars', 'jupiter', 'saturn', 'uranus', 'neptune']

export function calculateOppositions(
  planets: Planet[],
  initialAngles: Map<string, number>,
  currentSimTime: number,
  today: Date,
  scanDays = 90,
): SpaceEvent[] {
  const events: SpaceEvent[] = []
  const earth = planets.find(p => p.id === 'earth')
  if (!earth) return events

  const earthInitAngle = initialAngles.get('earth') ?? 0
  const scanEnd = currentSimTime + scanDays * SIM_UNITS_PER_DAY
  const stepSize = 0.5 * SIM_UNITS_PER_DAY

  for (const planet of planets) {
    if (!OUTER_PLANET_IDS.includes(planet.id)) continue

    const planetInitAngle = initialAngles.get(planet.id) ?? 0
    let prevDiff: number | null = null

    for (let t = currentSimTime; t <= scanEnd; t += stepSize) {
      const earthAngle = earthInitAngle + t * earth.orbitSpeed
      const planetAngle = planetInitAngle + t * planet.orbitSpeed
      const diff = wrapAngle(planetAngle - earthAngle - Math.PI)

      if (prevDiff !== null && prevDiff * diff < 0) {
        // Zero-crossing detected — interpolate
        const frac = Math.abs(prevDiff) / (Math.abs(prevDiff) + Math.abs(diff))
        const crossTime = (t - stepSize) + frac * stepSize
        const daysFromNow = (crossTime - currentSimTime) / SIM_UNITS_PER_DAY
        const eventDate = new Date(today.getTime() + daysFromNow * 86400000)
        const vis: Visibility = ['mars', 'jupiter', 'saturn'].includes(planet.id) ? 'naked-eye' : 'binoculars'

        events.push({
          id: `opposition-${planet.id}-${Math.round(crossTime)}`,
          type: 'opposition',
          title: `${planet.name} at Opposition`,
          date: eventDate,
          description: `${planet.name} rises at sunset and is visible all night — closest approach to Earth this year.`,
          visibility: vis,
          planetIds: [planet.id],
        })
      }

      prevDiff = diff
    }
  }

  return events
}

interface ShowerDef {
  name: string
  peakMonth: number
  peakDay: number
  activeStart: [number, number]
  activeEnd: [number, number]
  zhr: number
  vis: Visibility
}

const SHOWERS: ShowerDef[] = [
  { name: 'Quadrantids',     peakMonth: 0,  peakDay: 3,  activeStart: [0, 1],   activeEnd: [0, 5],   zhr: 120, vis: 'naked-eye' },
  { name: 'Lyrids',          peakMonth: 3,  peakDay: 22, activeStart: [3, 16],  activeEnd: [3, 25],  zhr: 18,  vis: 'naked-eye' },
  { name: 'Eta Aquariids',   peakMonth: 4,  peakDay: 6,  activeStart: [3, 19],  activeEnd: [4, 28],  zhr: 50,  vis: 'naked-eye' },
  { name: 'Delta Aquariids', peakMonth: 6,  peakDay: 30, activeStart: [6, 12],  activeEnd: [7, 23],  zhr: 20,  vis: 'naked-eye' },
  { name: 'Perseids',        peakMonth: 7,  peakDay: 12, activeStart: [6, 17],  activeEnd: [7, 24],  zhr: 100, vis: 'naked-eye' },
  { name: 'Orionids',        peakMonth: 9,  peakDay: 21, activeStart: [9, 2],   activeEnd: [10, 7],  zhr: 20,  vis: 'naked-eye' },
  { name: 'Leonids',         peakMonth: 10, peakDay: 17, activeStart: [10, 6],  activeEnd: [10, 30], zhr: 15,  vis: 'naked-eye' },
  { name: 'Geminids',        peakMonth: 11, peakDay: 13, activeStart: [11, 4],  activeEnd: [11, 17], zhr: 150, vis: 'naked-eye' },
  { name: 'Ursids',          peakMonth: 11, peakDay: 22, activeStart: [11, 17], activeEnd: [11, 26], zhr: 10,  vis: 'naked-eye' },
]

// Returns the next `count` upcoming meteor showers from today (no hard day limit)
export function getMeteorShowers(today: Date, count = 4): SpaceEvent[] {
  const events: SpaceEvent[] = []

  for (const shower of SHOWERS) {
    for (const yearOffset of [0, 1]) {
      const year = today.getFullYear() + yearOffset

      const activeStart = new Date(year, shower.activeStart[0], shower.activeStart[1])
      const activeEnd   = new Date(year, shower.activeEnd[0],   shower.activeEnd[1])
      const peakDate    = new Date(year, shower.peakMonth,       shower.peakDay)

      // Skip if the shower has already ended
      if (activeEnd < today) continue

      events.push({
        id: `meteor-shower-${shower.name.toLowerCase().replace(/\s+/g, '-')}-${year}`,
        type: 'meteor-shower',
        title: `${shower.name} Meteor Shower`,
        date: activeStart,
        endDate: activeEnd,
        peakDate,
        description: `${shower.name} meteor shower peaks with up to ${shower.zhr} meteors/hour. Best viewed after midnight away from city lights.`,
        visibility: shower.vis,
        planetIds: [],
        intensity: shower.zhr,
      })
      break // Only one year's instance per shower
    }
    if (events.length >= count) break
  }

  return events
}

interface EclipseDef {
  date: string
  type: string
  title: string
  vis: Visibility
  description: string
}

const ECLIPSES: EclipseDef[] = [
  { date: '2025-03-14', type: 'eclipse', title: 'Total Lunar Eclipse', vis: 'naked-eye',
    description: 'The Moon passes through Earth\'s shadow. Visible from Americas, Pacific, and parts of Europe.' },
  { date: '2025-03-29', type: 'eclipse', title: 'Partial Solar Eclipse', vis: 'naked-eye',
    description: 'Partial solar eclipse visible from northern Europe, northwestern Russia, and northwestern Africa.' },
  { date: '2025-09-07', type: 'eclipse', title: 'Total Lunar Eclipse', vis: 'naked-eye',
    description: 'Total lunar eclipse visible from Europe, Africa, Asia, and Australia.' },
  { date: '2025-09-21', type: 'eclipse', title: 'Annular Solar Eclipse', vis: 'naked-eye',
    description: 'Ring of fire solar eclipse visible from Antarctica and the southern Pacific Ocean.' },
  { date: '2026-02-17', type: 'eclipse', title: 'Annular Solar Eclipse', vis: 'naked-eye',
    description: 'Annular eclipse visible from Antarctica and parts of southern South America.' },
  { date: '2026-03-03', type: 'eclipse', title: 'Total Lunar Eclipse', vis: 'naked-eye',
    description: 'Total lunar eclipse visible from Asia, Australia, and western Americas.' },
  { date: '2026-08-12', type: 'eclipse', title: 'Total Solar Eclipse', vis: 'naked-eye',
    description: 'Total solar eclipse crosses Greenland, Iceland, Spain, and northern Africa. Path of totality is breathtaking.' },
  { date: '2026-08-28', type: 'eclipse', title: 'Partial Lunar Eclipse', vis: 'naked-eye',
    description: 'Partial lunar eclipse visible from the Americas, Europe, and Africa.' },
  { date: '2027-02-06', type: 'eclipse', title: 'Annular Solar Eclipse', vis: 'naked-eye',
    description: 'Annular solar eclipse visible from South America and Antarctica.' },
  { date: '2027-08-02', type: 'eclipse', title: 'Total Solar Eclipse', vis: 'naked-eye',
    description: 'Total solar eclipse crosses Egypt, Saudi Arabia, Yemen, and India. Maximum totality over 6 minutes.' },
]

// Returns all upcoming eclipses from today onward (no day-limit window)
export function getEclipses(today: Date): SpaceEvent[] {
  const startOfToday = new Date(today)
  startOfToday.setHours(0, 0, 0, 0)
  const events: SpaceEvent[] = []

  for (const eclipse of ECLIPSES) {
    const date = new Date(eclipse.date + 'T12:00:00Z')
    if (date < startOfToday) continue

    events.push({
      id: `eclipse-${eclipse.date}`,
      type: 'eclipse',
      title: eclipse.title,
      date,
      description: eclipse.description,
      visibility: eclipse.vis,
      planetIds: [],
    })
  }

  return events
}

export async function fetchISSPasses(lat: number, lon: number): Promise<SpaceEvent[]> {
  try {
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), 8000)
    const res = await fetch(
      `https://api.open-notify.org/iss-pass.json?lat=${lat}&lon=${lon}&n=5`,
      { signal: controller.signal },
    )
    clearTimeout(timeout)

    if (!res.ok) return []
    const data = await res.json() as { response: { risetime: number; duration: number }[] }

    return data.response.map((pass, i) => {
      const date = new Date(pass.risetime * 1000)
      return {
        id: `iss-pass-${pass.risetime}`,
        type: 'iss-pass' as EventType,
        title: 'ISS Visible Pass',
        date,
        description: `International Space Station visible for ${Math.round(pass.duration / 60)} min. Look for a bright moving star.`,
        visibility: 'naked-eye' as Visibility,
        planetIds: [],
        intensity: i,
      }
    })
  } catch {
    return []
  }
}

export async function computeAllEvents(
  planets: Planet[],
  initialAngles: Map<string, number>,
  currentSimTime: number,
  today: Date,
  issCoords?: { lat: number; lon: number },
): Promise<SpaceEvent[]> {
  const conjunctions = calculateConjunctions(planets, initialAngles, currentSimTime, today)
  const oppositions  = calculateOppositions(planets, initialAngles, currentSimTime, today, 365)
  const meteorShowers = getMeteorShowers(today)
  const eclipses = getEclipses(today)

  const allEvents = [...conjunctions, ...oppositions, ...meteorShowers, ...eclipses]

  if (issCoords) {
    const issPasses = await fetchISSPasses(issCoords.lat, issCoords.lon)
    allEvents.push(...issPasses)
  }

  allEvents.sort((a, b) => a.date.getTime() - b.date.getTime())
  return allEvents
}
