import { useEffect } from 'react'
import type { Mission } from '../types/mission'

interface Props {
  mission: Mission
  distAU?: number
  onClose: () => void
}

export default function MissionInfoCard({ mission, distAU, onClose }: Props) {
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const isCyan = mission.type === 'deep-space'
  const accentColor = isCyan ? '#00e5ff' : '#ff9944'

  const distDisplay = distAU !== undefined
    ? distAU < 0.01
      ? `${(distAU * 1.496e8).toFixed(0).replace(/\B(?=(\d{3})+(?!\d))/g, ',')} km from Earth`
      : `${distAU.toFixed(3)} AU from Earth`
    : mission.distanceNote

  const cardStyle: React.CSSProperties = {
    position: 'absolute',
    top: '24px',
    left: '24px',
    width: '300px',
    background: 'rgba(8, 12, 24, 0.82)',
    backdropFilter: 'blur(14px)',
    WebkitBackdropFilter: 'blur(14px)',
    border: `1px solid ${accentColor}44`,
    borderRadius: '12px',
    padding: '18px 20px',
    color: '#fff',
    zIndex: 100,
    pointerEvents: 'auto',
  }

  const row = (label: string, value: string) => (
    <div key={label} style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '7px', fontSize: '13px' }}>
      <span style={{ color: 'rgba(255,255,255,0.5)' }}>{label}</span>
      <span style={{ textAlign: 'right', maxWidth: '180px' }}>{value}</span>
    </div>
  )

  return (
    <div style={cardStyle}>
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '12px' }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '7px', marginBottom: '3px' }}>
            <div style={{ width: '8px', height: '8px', background: accentColor, borderRadius: mission.type === 'deep-space' ? '1px' : '50%', transform: mission.type === 'deep-space' ? 'rotate(45deg)' : 'none', flexShrink: 0 }} />
            <span style={{ fontSize: '16px', fontWeight: 600, letterSpacing: '0.02em' }}>{mission.name}</span>
          </div>
          <span style={{ fontSize: '11px', color: accentColor, fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase' }}>{mission.agency}</span>
        </div>
        <button
          onClick={onClose}
          style={{ background: 'none', border: 'none', color: 'rgba(255,255,255,0.4)', cursor: 'pointer', fontSize: '18px', lineHeight: 1, padding: '0', marginLeft: '8px' }}
        >×</button>
      </div>

      {/* Description */}
      <p style={{ fontSize: '12px', color: 'rgba(255,255,255,0.65)', lineHeight: 1.5, margin: '0 0 14px' }}>
        {mission.description}
      </p>

      {/* Data rows */}
      <div style={{ borderTop: '1px solid rgba(255,255,255,0.08)', paddingTop: '12px' }}>
        {row('Status', mission.status)}
        {row('Launched', mission.launchDate)}
        {row('Location', distDisplay)}
      </div>
    </div>
  )
}
