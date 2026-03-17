import { useState, useEffect } from 'react'
import { PLANETS } from '../data/planets'

// Left-to-right order: smallest → largest diameter
export const COMPARE_IDS = [
  'mercury', 'mars', 'venus', 'earth',
  'neptune', 'uranus', 'saturn', 'jupiter', 'sun',
] as const

const FUN_FACTS = [
  '1,321 Earths could fit inside Jupiter',
  'The Sun contains 99.8% of all mass in the Solar System',
  'If Earth were a marble, Jupiter would be the size of a basketball',
  'The Sun is so large, over 1 million Earths could fit inside it',
  "Saturn's density is so low it would float on water",
  "Jupiter's Great Red Spot storm is wider than planet Earth",
  "The Sun's diameter is 109 times wider than Earth's",
  'All 8 planets could fit in the space between Earth and the Moon',
]

export interface CompareLabel {
  id: string
  sx: number
  sy: number
}

interface Props {
  labels: CompareLabel[]
  onExit: () => void
}

export default function SizeComparisonOverlay({ labels, onExit }: Props) {
  const font = "-apple-system,'SF Pro Text',Inter,system-ui,sans-serif"

  const [factIdx, setFactIdx]       = useState(0)
  const [factVisible, setFactVisible] = useState(true)
  const [hoveredId, setHoveredId]   = useState<string | null>(null)

  // Rotate fun facts every 5 seconds with a cross-fade
  useEffect(() => {
    const interval = setInterval(() => {
      setFactVisible(false)
      setTimeout(() => {
        setFactIdx(i => (i + 1) % FUN_FACTS.length)
        setFactVisible(true)
      }, 450)
    }, 5000)
    return () => clearInterval(interval)
  }, [])

  // Escape key exits compare mode
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onExit()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onExit])

  const labelMap = new Map(labels.map(l => [l.id, l]))

  return (
    <>
      {/* ── Per-planet labels ─────────────────────────────────────────── */}
      {COMPARE_IDS.map(id => {
        const planet = PLANETS.find(p => p.id === id)
        if (!planet) return null
        const label = labelMap.get(id)
        if (!label || label.sx <= 0) return null

        const timesEarth   = planet.diameterKm / 12742
        const isHovered    = hoveredId === id
        const isEarth      = id === 'earth'
        const isSun        = id === 'sun'
        const nameColor    = isSun ? '#ffdd44' : isEarth ? '#64c8ff' : 'rgba(255,255,255,0.88)'

        return (
          <div
            key={id}
            onMouseEnter={() => setHoveredId(id)}
            onMouseLeave={() => setHoveredId(null)}
            style={{
              position: 'absolute',
              left: label.sx,
              top: label.sy,
              transform: 'translateX(-50%)',
              textAlign: 'center',
              pointerEvents: 'auto',
              zIndex: 110,
              fontFamily: font,
              transition: 'left 0.08s linear, top 0.08s linear',
            }}
          >
            {/* Hover tooltip */}
            {isHovered && (
              <div style={{
                position: 'absolute',
                bottom: '100%',
                left: '50%',
                transform: 'translateX(-50%)',
                marginBottom: '8px',
                background: 'rgba(6,10,22,0.92)',
                border: '1px solid rgba(255,255,255,0.18)',
                borderRadius: '8px',
                padding: '6px 12px',
                fontSize: '12px',
                color: '#fff',
                whiteSpace: 'nowrap',
                backdropFilter: 'blur(12px)',
                WebkitBackdropFilter: 'blur(12px)',
                pointerEvents: 'none',
              }}>
                {isEarth
                  ? 'Our reference — 1×'
                  : timesEarth >= 1
                    ? `${timesEarth.toFixed(timesEarth >= 10 ? 0 : 1)}× larger than Earth`
                    : `${(1 / timesEarth).toFixed(1)}× smaller than Earth`
                }
              </div>
            )}

            {/* Name */}
            <div style={{
              fontSize: isSun ? '13px' : '11px',
              fontWeight: 600,
              color: nameColor,
              letterSpacing: '0.05em',
              textShadow: '0 1px 6px rgba(0,0,0,0.9)',
              whiteSpace: 'nowrap',
            }}>
              {planet.name}
            </div>

            {/* Diameter */}
            <div style={{
              fontSize: '10px',
              color: 'rgba(255,255,255,0.38)',
              marginTop: '2px',
              textShadow: '0 1px 4px rgba(0,0,0,0.9)',
              whiteSpace: 'nowrap',
            }}>
              {planet.diameterKm.toLocaleString()} km
            </div>
          </div>
        )
      })}

      {/* ── Bottom bar — fun facts + scale note + exit button ─────────── */}
      <div style={{
        position: 'fixed',
        bottom: 0,
        left: 0,
        right: 0,
        height: '58px',
        background: 'rgba(5,8,20,0.88)',
        backdropFilter: 'blur(18px)',
        WebkitBackdropFilter: 'blur(18px)',
        borderTop: '1px solid rgba(255,255,255,0.08)',
        display: 'flex',
        alignItems: 'center',
        gap: '16px',
        padding: '0 24px',
        zIndex: 120,
        fontFamily: font,
      }}>
        {/* Label */}
        <span style={{
          fontSize: '9px',
          fontWeight: 700,
          letterSpacing: '0.12em',
          textTransform: 'uppercase',
          color: 'rgba(255,255,255,0.3)',
          flexShrink: 0,
        }}>
          DID YOU KNOW
        </span>

        {/* Rotating fact */}
        <span style={{
          fontSize: '13px',
          color: 'rgba(255,255,255,0.75)',
          flex: 1,
          opacity: factVisible ? 1 : 0,
          transition: 'opacity 0.4s',
          overflow: 'hidden',
          whiteSpace: 'nowrap',
          textOverflow: 'ellipsis',
        }}>
          {FUN_FACTS[factIdx]}
        </span>

        {/* Scale indicator */}
        <span style={{
          fontSize: '9px',
          fontWeight: 700,
          letterSpacing: '0.1em',
          textTransform: 'uppercase',
          color: 'rgba(255,255,255,0.25)',
          flexShrink: 0,
        }}>
          TRUE RELATIVE SCALE
        </span>

        <div style={{ width: '1px', height: '20px', background: 'rgba(255,255,255,0.1)', flexShrink: 0 }} />

        {/* Exit button */}
        <button
          onClick={onExit}
          style={{
            flexShrink: 0,
            background: 'rgba(255,255,255,0.07)',
            border: '1px solid rgba(255,255,255,0.2)',
            borderRadius: '8px',
            color: 'rgba(255,255,255,0.65)',
            fontSize: '11px',
            fontWeight: 600,
            letterSpacing: '0.07em',
            textTransform: 'uppercase',
            padding: '7px 14px',
            cursor: 'pointer',
            fontFamily: font,
          }}
        >
          ← Solar System
        </button>
      </div>
    </>
  )
}
