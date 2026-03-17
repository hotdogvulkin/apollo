import { useEffect, useRef, useState } from 'react'

interface Props {
  sceneReady: boolean
  loadStatus: string
  onDone: () => void
}

type Phase = 'anim' | 'waiting' | 'fading'

export default function ApolloIntro({ sceneReady, loadStatus, onDone }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [phase,    setPhase]    = useState<Phase>('anim')
  const [progress, setProgress] = useState(0)
  const onDoneRef = useRef(onDone)
  onDoneRef.current = onDone

  // ── Main timeline (runs once) ─────────────────────────────────────────
  useEffect(() => {
    // At 5s: animation is done, move to 'waiting' so we can gate on sceneReady
    const t = setTimeout(() => setPhase(p => p === 'anim' ? 'waiting' : p), 5000)
    return () => clearTimeout(t)
  }, [])

  // ── Transition: waiting → fading once scene is ready ─────────────────
  useEffect(() => {
    if (sceneReady && phase === 'waiting') setPhase('fading')
  }, [sceneReady, phase])

  // If scene was already ready when we enter 'waiting', catch it immediately
  const sceneReadyRef = useRef(sceneReady)
  sceneReadyRef.current = sceneReady
  useEffect(() => {
    if (phase === 'waiting' && sceneReadyRef.current) setPhase('fading')
  }, [phase])

  // ── Execute onDone after fade completes ───────────────────────────────
  useEffect(() => {
    if (phase !== 'fading') return
    const t = setTimeout(() => onDoneRef.current(), 900)
    return () => clearTimeout(t)
  }, [phase])

  // ── Fake progress: 0 → 88% over 6s, snap to 100 when ready ──────────
  useEffect(() => {
    let id: number
    const start = performance.now()
    const tick = () => {
      const p = Math.min(88, ((performance.now() - start) / 6000) * 88)
      setProgress(p)
      if (p < 88) id = requestAnimationFrame(tick)
    }
    id = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(id)
  }, [])

  useEffect(() => {
    if (sceneReady) setProgress(100)
  }, [sceneReady])

  // ── Starfield canvas ──────────────────────────────────────────────────
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    const w = canvas.width  = window.innerWidth
    const h = canvas.height = window.innerHeight

    const stars = Array.from({ length: 200 }, () => ({
      x: Math.random() * w,
      y: Math.random() * h,
      radius: 0.4 + Math.random() * 1.0,
      baseOpacity: 0.2 + Math.random() * 0.5,
      twinkleSpeed: 0.5 + Math.random() * 2.5,
      phase: Math.random() * Math.PI * 2,
    }))

    let raf: number
    const draw = () => {
      const t = performance.now() / 1000
      ctx.clearRect(0, 0, w, h)
      for (const star of stars) {
        const opacity = star.baseOpacity + 0.2 * Math.sin(t * star.twinkleSpeed + star.phase)
        ctx.beginPath()
        ctx.arc(star.x, star.y, star.radius, 0, Math.PI * 2)
        ctx.fillStyle = `rgba(255,255,255,${opacity})`
        ctx.fill()
      }
      raf = requestAnimationFrame(draw)
    }
    raf = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(raf)
  }, [])

  const fading  = phase === 'fading'
  const waiting = phase === 'waiting' && !sceneReady

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 1000,
        background: '#000',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        opacity: fading ? 0 : 1,
        transition: 'opacity 0.9s ease-out',
        pointerEvents: fading ? 'none' : 'all',
        userSelect: 'none',
        fontFamily: "-apple-system, 'SF Pro Display', 'Inter', system-ui, sans-serif",
      }}
    >
      <canvas
        ref={canvasRef}
        style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none' }}
      />

      <style>{`
        @keyframes apollo-title-in {
          from { opacity: 0; letter-spacing: 0.55em; transform: translateY(10px); }
          to   { opacity: 1; letter-spacing: 0.38em; transform: translateY(0); }
        }
        @keyframes apollo-tagline-in {
          from { opacity: 0; transform: translateY(6px); }
          to   { opacity: 1; transform: translateY(0); }
        }
        @keyframes apollo-bar-appear {
          from { opacity: 0; }
          to   { opacity: 1; }
        }
        @keyframes apollo-wait-pulse {
          0%, 100% { opacity: 0.2; }
          50%       { opacity: 0.5; }
        }
      `}</style>

      {/* Main title */}
      <div
        style={{
          fontSize: 'clamp(52px, 9vw, 96px)',
          fontWeight: 200,
          letterSpacing: '0.38em',
          color: '#fff',
          textTransform: 'uppercase',
          opacity: 0,
          paddingLeft: '0.38em', // compensate for letter-spacing on last char
          animation: 'apollo-title-in 1.3s cubic-bezier(0.16, 1, 0.3, 1) 1s forwards',
        }}
      >
        Apollo
      </div>

      {/* Tagline */}
      <div
        style={{
          fontSize: 'clamp(13px, 1.8vw, 17px)',
          fontWeight: 300,
          letterSpacing: '0.18em',
          color: 'rgba(255,255,255,0.38)',
          marginTop: '20px',
          paddingLeft: '0.18em',
          opacity: 0,
          animation: 'apollo-tagline-in 1.1s cubic-bezier(0.16, 1, 0.3, 1) 2.6s forwards',
        }}
      >
        Our Solar System, Live.
      </div>

      {/* Dynamic status text */}
      <div
        style={{
          position: 'absolute',
          bottom: '22px',
          fontSize: '11px',
          fontWeight: 400,
          letterSpacing: '0.14em',
          textTransform: 'uppercase',
          color: loadStatus === 'Ready' ? 'rgba(100,255,160,0.6)' : 'rgba(255,255,255,0.28)',
          transition: 'color 0.4s ease',
          animation: !sceneReady ? 'apollo-wait-pulse 2s ease-in-out infinite' : 'none',
        }}
      >
        {loadStatus}
      </div>

      {/* Progress bar — appears at 4s regardless of phase */}
      <div
        style={{
          position: 'absolute',
          bottom: 0,
          left: 0,
          right: 0,
          height: '2px',
          background: 'rgba(255,255,255,0.04)',
          opacity: 0,
          animation: 'apollo-bar-appear 0.5s ease-out 4s forwards',
        }}
      >
        <div
          style={{
            height: '100%',
            width: `${progress}%`,
            background: 'rgba(255,255,255,0.45)',
            transition: sceneReady ? 'width 0.25s ease-out' : 'width 0.5s linear',
            boxShadow: '0 0 10px rgba(255,255,255,0.35)',
          }}
        />
      </div>
    </div>
  )
}
