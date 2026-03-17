// Hohmann transfer orbit calculations

const GM_SI = 1.327124e20  // m³/s²
const AU_M  = 1.496e11      // meters per AU

export interface HohmannResult {
  transferDays: number
  deltaVKms: number
  distanceAtArrivalAU: number
  nextLaunchWindowDays: number | null
  funFact: string
}

/**
 * Calculates Hohmann transfer parameters from Earth (r1AU) to any planet (r2AU).
 * earthAngleRad / destAngleRad are heliocentric angles in the orbital plane.
 */
export function calcHohmann(
  r1AU: number,
  r2AU: number,
  earthAngleRad: number,
  destAngleRad: number,
): HohmannResult {
  const r1 = r1AU * AU_M
  const r2 = r2AU * AU_M
  const a  = (r1 + r2) / 2

  // Transfer time = half-period of transfer ellipse
  const transferSec  = Math.PI * Math.sqrt(a ** 3 / GM_SI)
  const transferDays = transferSec / 86400

  // Delta-v (bi-elliptic not needed, true Hohmann)
  const vCirc1  = Math.sqrt(GM_SI / r1)
  const vCirc2  = Math.sqrt(GM_SI / r2)
  const vTrans1 = Math.sqrt(GM_SI * (2 / r1 - 1 / a))   // velocity at departure
  const vTrans2 = Math.sqrt(GM_SI * (2 / r2 - 1 / a))   // velocity at arrival
  const deltaVKms = (Math.abs(vTrans1 - vCirc1) + Math.abs(vCirc2 - vTrans2)) / 1000

  // Angular velocities (rad/s)
  const omega1 = Math.sqrt(GM_SI / r1 ** 3)
  const omega2 = Math.sqrt(GM_SI / r2 ** 3)

  // Phase angle of destination relative to Earth required at launch
  // φ = π − ω₂·T  (works for both inner and outer)
  const phiRequired = Math.PI - omega2 * transferSec
  const phiReqNorm  = ((phiRequired % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)

  // Current phase (dest − earth), normalised to [0, 2π)
  const currentPhase = ((destAngleRad - earthAngleRad) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI)

  // Phase rate of change: dθ/dt = ω₂ − ω₁
  const dPhaseRate = omega2 - omega1   // < 0 for outer, > 0 for inner
  const delta = ((phiReqNorm - currentPhase) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI)

  let nextLaunchWindowDays: number | null = null
  if (Math.abs(dPhaseRate) > 1e-25) {
    let t_sec: number
    if (dPhaseRate > 0) {
      // Inner planet: phase increasing → wait for it to reach phiReqNorm
      t_sec = delta > 0 ? delta / dPhaseRate : (delta + 2 * Math.PI) / dPhaseRate
    } else {
      // Outer planet: phase decreasing → subtract 2π so numerator is ≤ 0
      const delta2 = delta === 0 ? -2 * Math.PI : delta - 2 * Math.PI
      t_sec = delta2 / dPhaseRate   // (−) / (−) = +
    }
    nextLaunchWindowDays = t_sec / 86400
  }

  return {
    transferDays,
    deltaVKms,
    distanceAtArrivalAU: r2AU,
    nextLaunchWindowDays,
    funFact: makeFunFact(transferDays),
  }
}

function makeFunFact(days: number): string {
  if (days < 120)  return `About ${Math.round(days)} days — shorter than a typical summer internship`
  if (days < 200)  return `About ${Math.round(days)} days — similar to a round-trip voyage on a sailing ship`
  if (days < 320)  return `${Math.round(days)} days — roughly the same length as a human pregnancy`
  if (days < 500)  return `${(days / 30).toFixed(1)} months — longer than most presidential campaigns`
  if (days < 1100) return `${(days / 365.25).toFixed(1)} years — enough to complete a university degree`
  if (days < 2200) return `${(days / 365.25).toFixed(1)} years — about the length of a full US presidential term`
  if (days < 7000) return `${(days / 365.25).toFixed(0)} years — long enough for a newborn to start driving`
  return `${(days / 365.25).toFixed(0)} years — long enough to watch a child grow up and have children of their own`
}
