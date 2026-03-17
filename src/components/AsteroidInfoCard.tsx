import { useEffect } from 'react'
import type { Asteroid } from '../utils/neows'

interface Props {
  asteroid: Asteroid
  onClose: () => void
}

type HazardLevel = 'safe' | 'watch' | 'hazardous'

function hazardLevel(a: Asteroid): HazardLevel {
  if (a.isHazardous)           return 'hazardous'
  if (a.missDistanceLunar < 5) return 'watch'
  return 'safe'
}

const HAZARD_COLOR  = { safe: '#00e5b0', watch: '#ffcc44', hazardous: '#ff4444' } as const
const HAZARD_LABEL  = { safe: 'Safe Passage', watch: 'Close Approach', hazardous: 'Potentially Hazardous' } as const
const HAZARD_BG     = { safe: 'rgba(0,229,176,0.08)', watch: 'rgba(255,204,68,0.08)', hazardous: 'rgba(255,68,68,0.08)' } as const

function fmt(n: number, decimals = 0): string {
  return n.toLocaleString(undefined, { maximumFractionDigits: decimals, minimumFractionDigits: decimals })
}

export default function AsteroidInfoCard({ asteroid, onClose }: Props) {
  useEffect(() => {
    function onKey(e: KeyboardEvent) { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const level  = hazardLevel(asteroid)
  const accent = HAZARD_COLOR[level]

  const row = (label: string, value: string, highlight = false) => (
    <div
      key={label}
      style={{
        display: 'flex', justifyContent: 'space-between', alignItems: 'baseline',
        marginBottom: '7px', fontSize: '13px',
      }}
    >
      <span style={{ color: 'rgba(255,255,255,0.45)', flexShrink: 0, marginRight: '12px' }}>{label}</span>
      <span style={{ color: highlight ? accent : '#fff', fontWeight: highlight ? 600 : 400, textAlign: 'right' }}>
        {value}
      </span>
    </div>
  )

  const diamStr = asteroid.diameterMinKm < 0.1
    ? `${fmt(asteroid.diameterMinKm * 1000)} – ${fmt(asteroid.diameterMaxKm * 1000)} m`
    : `${asteroid.diameterMinKm.toFixed(3)} – ${asteroid.diameterMaxKm.toFixed(3)} km`

  const approachDate = new Date(asteroid.closestApproachDate + 'T00:00:00Z')
    .toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' })

  const missKm = asteroid.missDistanceKm >= 1_000_000
    ? `${fmt(asteroid.missDistanceKm / 1_000_000, 2)} M km`
    : `${fmt(asteroid.missDistanceKm)} km`

  return (
    <div
      style={{
        position: 'absolute',
        top: '24px',
        left: '24px',
        width: '320px',
        background: 'rgba(8, 12, 24, 0.88)',
        backdropFilter: 'blur(16px)',
        WebkitBackdropFilter: 'blur(16px)',
        border: `1px solid ${accent}44`,
        borderRadius: '14px',
        padding: '18px 20px',
        color: '#fff',
        zIndex: 100,
        pointerEvents: 'auto',
        fontFamily: "-apple-system, 'SF Pro Text', Inter, system-ui, sans-serif",
      }}
    >
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '10px' }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{
            fontSize: '10px', fontWeight: 700, letterSpacing: '0.12em', textTransform: 'uppercase',
            color: accent, marginBottom: '4px',
          }}>
            Near-Earth Object
          </div>
          <div style={{ fontSize: '16px', fontWeight: 600, letterSpacing: '0.01em', wordBreak: 'break-word' }}>
            {asteroid.name}
          </div>
          {asteroid.name !== asteroid.fullName && (
            <div style={{ fontSize: '11px', color: 'rgba(255,255,255,0.35)', marginTop: '2px' }}>
              {asteroid.fullName}
            </div>
          )}
        </div>
        <button
          onClick={onClose}
          style={{ background: 'none', border: 'none', color: 'rgba(255,255,255,0.35)', cursor: 'pointer', fontSize: '20px', lineHeight: 1, padding: '0 0 0 10px', flexShrink: 0 }}
        >×</button>
      </div>

      {/* Hazard badge */}
      <div style={{
        display: 'inline-flex', alignItems: 'center', gap: '6px',
        background: HAZARD_BG[level],
        border: `1px solid ${accent}55`,
        borderRadius: '20px', padding: '4px 10px',
        marginBottom: '14px',
      }}>
        <span style={{
          width: '7px', height: '7px', borderRadius: '50%',
          background: accent,
          boxShadow: level === 'hazardous' ? `0 0 6px ${accent}` : 'none',
          flexShrink: 0,
        }} />
        <span style={{ fontSize: '11px', fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', color: accent }}>
          {HAZARD_LABEL[level]}
        </span>
      </div>

      {/* Data rows */}
      <div style={{ borderTop: '1px solid rgba(255,255,255,0.07)', paddingTop: '12px' }}>
        {row('Closest approach', approachDate)}
        {row('Miss distance',    `${asteroid.missDistanceLunar.toFixed(2)} LD  (${missKm})`, true)}
        {row('Velocity',         `${asteroid.velocityKmS.toFixed(2)} km/s`)}
        {row('Diameter',         diamStr)}
      </div>

      {/* Size comparison */}
      <div style={{
        marginTop: '12px',
        padding: '9px 12px',
        background: 'rgba(255,255,255,0.04)',
        border: '1px solid rgba(255,255,255,0.08)',
        borderRadius: '8px',
        fontSize: '12px',
        color: 'rgba(255,255,255,0.55)',
        lineHeight: 1.5,
      }}>
        ✦ {asteroid.sizeComparison}
      </div>
    </div>
  )
}
