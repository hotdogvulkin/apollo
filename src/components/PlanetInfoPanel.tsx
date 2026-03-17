import { useEffect, useState } from 'react'
import type { Planet } from '../types/planet'

interface Props {
  planet: Planet
  onClose: () => void
}

interface CardData {
  title: string
  rows: { label: string; value: string }[]
  extra: { label: string; value: string }[]
}

export default function PlanetInfoPanel({ planet, onClose }: Props) {
  const [expandedCard, setExpandedCard] = useState<number | null>(null)

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const cards: CardData[] = [
    {
      title: 'Orbital Data',
      rows: [
        { label: 'Distance from Sun', value: `${planet.distanceFromSunAU} AU` },
        { label: 'Year Length', value: planet.yearLength },
      ],
      extra: [
        { label: 'Orbit Speed', value: `${(planet.orbitSpeed * 1000).toFixed(1)} mrad/s` },
        { label: 'Axial Tilt', value: `${planet.axialTilt}°` },
      ],
    },
    {
      title: 'Physical Data',
      rows: [
        { label: 'Diameter', value: `${planet.diameterKm.toLocaleString()} km` },
        { label: 'Mass', value: `${planet.mass} Earth masses` },
      ],
      extra: [
        { label: 'Surface Temp', value: planet.surfaceTempC },
        { label: 'Day Length', value: planet.dayLength },
      ],
    },
    {
      title: 'Fun Facts',
      rows: [
        { label: 'Moons', value: planet.moons !== undefined ? String(planet.moons) : 'Unknown' },
        { label: 'Atmosphere', value: planet.hasAtmosphere ? 'Yes' : 'None / Thin' },
      ],
      extra: [
        { label: 'Rings', value: planet.rings ? `Inner ${planet.rings.inner}× / Outer ${planet.rings.outer}×` : 'None' },
      ],
    },
  ]

  const panelStyle: React.CSSProperties = {
    position: 'absolute',
    bottom: '32px',
    left: '50%',
    transform: 'translateX(-50%)',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: '16px',
    zIndex: 100,
    pointerEvents: 'auto',
    maxWidth: '900px',
    width: '90vw',
  }

  const headerStyle: React.CSSProperties = {
    color: '#fff',
    textAlign: 'center',
  }

  const cardsRowStyle: React.CSSProperties = {
    display: 'flex',
    gap: '12px',
    width: '100%',
  }

  const cardStyle = (isExpanded: boolean): React.CSSProperties => ({
    flex: 1,
    background: 'rgba(10, 15, 30, 0.75)',
    backdropFilter: 'blur(12px)',
    WebkitBackdropFilter: 'blur(12px)',
    border: '1px solid rgba(255,255,255,0.15)',
    borderRadius: '12px',
    padding: '16px',
    color: '#fff',
    cursor: 'pointer',
    transition: 'border-color 0.2s',
    borderColor: isExpanded ? 'rgba(100,180,255,0.5)' : 'rgba(255,255,255,0.15)',
  })

  const cardTitleStyle: React.CSSProperties = {
    fontSize: '11px',
    fontWeight: 700,
    letterSpacing: '0.1em',
    textTransform: 'uppercase',
    color: 'rgba(150, 200, 255, 0.9)',
    marginBottom: '10px',
  }

  const rowStyle: React.CSSProperties = {
    display: 'flex',
    justifyContent: 'space-between',
    fontSize: '13px',
    marginBottom: '6px',
  }

  const labelStyle: React.CSSProperties = {
    color: 'rgba(255,255,255,0.55)',
  }

  const backBtnStyle: React.CSSProperties = {
    background: 'rgba(255,255,255,0.1)',
    border: '1px solid rgba(255,255,255,0.2)',
    borderRadius: '8px',
    color: '#fff',
    padding: '8px 20px',
    cursor: 'pointer',
    fontSize: '13px',
    backdropFilter: 'blur(8px)',
  }

  return (
    <div style={panelStyle}>
      <div style={headerStyle}>
        <h2 style={{ margin: 0, fontSize: '28px', fontWeight: 300, letterSpacing: '0.05em' }}>
          {planet.name}
        </h2>
        <p style={{ margin: '4px 0 0', fontSize: '13px', color: 'rgba(255,255,255,0.6)', maxWidth: '500px' }}>
          {planet.description}
        </p>
      </div>

      <div style={cardsRowStyle}>
        {cards.map((card, i) => (
          <div
            key={card.title}
            style={cardStyle(expandedCard === i)}
            onClick={() => setExpandedCard(expandedCard === i ? null : i)}
          >
            <div style={cardTitleStyle}>{card.title}</div>
            {card.rows.map(r => (
              <div key={r.label} style={rowStyle}>
                <span style={labelStyle}>{r.label}</span>
                <span>{r.value}</span>
              </div>
            ))}
            {expandedCard === i && card.extra.map(r => (
              <div key={r.label} style={{ ...rowStyle, borderTop: '1px solid rgba(255,255,255,0.08)', paddingTop: '6px', marginTop: '4px' }}>
                <span style={labelStyle}>{r.label}</span>
                <span>{r.value}</span>
              </div>
            ))}
            <div style={{ fontSize: '10px', color: 'rgba(255,255,255,0.3)', marginTop: '8px', textAlign: 'center' }}>
              {expandedCard === i ? 'click to collapse' : 'click to expand'}
            </div>
          </div>
        ))}
      </div>

      <button style={backBtnStyle} onClick={onClose}>
        ← Back
      </button>
    </div>
  )
}
