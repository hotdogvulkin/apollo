export interface Mission {
  id: string
  name: string
  agency: string
  launchDate: string
  status: string
  description: string
  type: 'deep-space' | 'surface-orbit'
  horizonsId?: number           // deep-space: fetch from JPL Horizons
  fallbackPosAU?: [number, number, number]  // [x,y,z] ICRF AU — used when Horizons unavailable
  fallbackParentId?: string     // planet id to position near when Horizons unavailable
  parentPlanetId?: string       // surface-orbit only: follow this planet
  ringRadiusMult?: number       // multiplier of parent planet.radius for torus ring
  isL2?: boolean                // JWST-style: position at parent planet's L2 point
  distanceNote: string          // static fallback display string
}
