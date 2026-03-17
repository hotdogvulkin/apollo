export interface Planet {
  id: string
  name: string
  mass: number             // Earth-masses
  diameterKm: number
  distanceFromSunAU: number
  color: number            // fallback color if texture fails
  radius: number           // scene units (visual, log-compressed)
  orbitRadius: number      // scene units = distanceFromSunAU × 10
  orbitSpeed: number       // radians/s for fallback animation
  rotationSpeed: number    // radians/frame
  horizonsId: number | null // JPL Horizons COMMAND id; null for Sun
  textureUrl: string | null // remote 2k texture URL; null → use color
  axialTilt: number        // degrees
  rings?: { inner: number; outer: number } // Saturn only
  moons?: number
  hasAtmosphere?: boolean
  // Info card data
  description: string
  surfaceTempC: string     // e.g. "-60°C avg"
  dayLength: string        // e.g. "24h"
  yearLength: string       // e.g. "365 days"
}
