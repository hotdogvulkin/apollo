import { useEffect } from 'react'
import type { Planet } from '../types/planet'
import type { HohmannResult } from '../utils/hohmann'

interface Props {
  dest: Planet
  result: HohmannResult
  onCancel: () => void
}

function formatDays(days: number): string {
  if (days < 60)   return `${Math.round(days)} days`
  if (days < 730)  return `${(days / 30.44).toFixed(1)} months`
  return `${(days / 365.25).toFixed(2)} years`
}

function formatWindow(days: number | null): string {
  if (days === null) return 'Calculating…'
  if (days < 1)     return 'Launch window open now!'
  if (days < 60)    return `${Math.round(days)} days`
  if (days < 730)   return `${(days / 30.44).toFixed(1)} months`
  return `${(days / 365.25).toFixed(1)} years`
}

export default function JourneyCard({ dest, result, onCancel }: Props) {
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onCancel()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onCancel])

  const accent = '#00e5ff'

  const cardStyle: React.CSSProperties = {
    position: 'absolute',
    bottom: '32px',
    left: '50%',
    transform: 'translateX(-50%)',
    width: '560px',
    maxWidth: '94vw',
    background: 'rgba(6, 10, 22, 0.88)',
    backdropFilter: 'blur(18px)',
    WebkitBackdropFilter: 'blur(18px)',
    border: '1px solid rgba(0, 229, 255, 0.25)',
    borderRadius: '16px',
    padding: '22px 24px',
    color: '#fff',
    zIndex: 200,
    pointerEvents: 'auto',
    fontFamily: "-apple-system, 'SF Pro Text', Inter, system-ui, sans-serif",
  }

  const row = (label: string, value: string, highlight = false) => (
    <div key={label} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: '8px', fontSize: '13px' }}>
      <span style={{ color: 'rgba(255,255,255,0.45)', fontWeight: 400 }}>{label}</span>
      <span style={{ color: highlight ? accent : '#fff', fontWeight: highlight ? 600 : 400, textAlign: 'right' }}>{value}</span>
    </div>
  )

  const distKm = (result.distanceAtArrivalAU * 1.496e8).toLocaleString(undefined, { maximumFractionDigits: 0 })

  return (
    <div style={cardStyle}>
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
        <div>
          <div style={{ fontSize: '11px', color: accent, fontWeight: 700, letterSpacing: '0.1em', textTransform: 'uppercase', marginBottom: '4px' }}>
            Hohmann Transfer
          </div>
          <div style={{ fontSize: '20px', fontWeight: 700, letterSpacing: '0.01em' }}>
            Earth → {dest.name}
          </div>
        </div>
        <button
          onClick={onCancel}
          style={{
            background: 'rgba(0, 229, 255, 0.12)',
            border: '1px solid rgba(0, 229, 255, 0.35)',
            borderRadius: '8px',
            color: accent,
            cursor: 'pointer',
            fontSize: '12px',
            fontWeight: 600,
            letterSpacing: '0.06em',
            padding: '7px 14px',
            textTransform: 'uppercase',
          }}
        >
          Cancel Journey
        </button>
      </div>

      {/* Data rows */}
      <div style={{ borderTop: '1px solid rgba(255,255,255,0.08)', paddingTop: '14px' }}>
        {row('Transfer time', formatDays(result.transferDays), true)}
        {row('Next launch window', formatWindow(result.nextLaunchWindowDays))}
        {row('Distance at arrival', `${result.distanceAtArrivalAU.toFixed(3)} AU  (${distKm} km)`)}
        {row('Total Δv required', `${result.deltaVKms.toFixed(2)} km/s`)}
      </div>

      {/* Fun fact */}
      <div style={{
        marginTop: '12px',
        padding: '10px 14px',
        background: 'rgba(0, 229, 255, 0.06)',
        border: '1px solid rgba(0, 229, 255, 0.15)',
        borderRadius: '8px',
        fontSize: '12px',
        color: 'rgba(255,255,255,0.6)',
        lineHeight: 1.5,
      }}>
        ✦ {result.funFact}
      </div>
    </div>
  )
}
