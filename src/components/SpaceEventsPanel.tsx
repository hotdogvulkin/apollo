import type { SpaceEvent } from '../utils/spaceEvents'

interface Props {
  events: SpaceEvent[]
  loading: boolean
  issStatus: 'idle' | 'loading' | 'ok' | 'denied' | 'error'
  onClose: () => void
  onFlyTo: (event: SpaceEvent) => void
  onRequestISS: () => void
}

const TYPE_COLORS: Record<string, string> = {
  'conjunction':   '#00e5ff',
  'eclipse':       '#ff8c42',
  'meteor-shower': '#b06cff',
  'opposition':    'rgba(255,255,255,0.9)',
  'iss-pass':      '#4cff91',
}

const TYPE_LABELS: Record<string, string> = {
  'conjunction':   'Conjunction',
  'eclipse':       'Eclipse',
  'meteor-shower': 'Meteor Shower',
  'opposition':    'Opposition',
  'iss-pass':      'ISS Pass',
}

const VISIBILITY_LABELS: Record<string, string> = {
  'naked-eye':   '👁 Naked Eye',
  'binoculars':  '🔭 Binoculars',
  'telescope':   '🔬 Telescope',
  'not-visible': '— Not Visible',
}

function formatEventDate(date: Date): string {
  return date.toLocaleDateString('en-US', { weekday: 'short', day: 'numeric', month: 'short' }).toUpperCase()
}

function isSameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  )
}

export default function SpaceEventsPanel({ events, loading, issStatus, onClose, onFlyTo, onRequestISS }: Props) {
  const font = "-apple-system,'SF Pro Text',Inter,system-ui,sans-serif"

  const panelStyle: React.CSSProperties = {
    position: 'fixed',
    top: 0,
    right: 0,
    width: '380px',
    height: '100vh',
    zIndex: 200,
    display: 'flex',
    flexDirection: 'column',
    overflow: 'hidden',
    background: 'rgba(6,10,22,0.88)',
    backdropFilter: 'blur(20px)',
    WebkitBackdropFilter: 'blur(20px)',
    borderLeft: '1px solid rgba(255,255,255,0.1)',
    fontFamily: font,
    pointerEvents: 'auto',
  }

  const headerStyle: React.CSSProperties = {
    flexShrink: 0,
    display: 'flex',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    padding: '20px 20px 16px',
    borderBottom: '1px solid rgba(255,255,255,0.08)',
  }

  const closeBtnStyle: React.CSSProperties = {
    background: 'none',
    border: 'none',
    color: 'rgba(255,255,255,0.4)',
    fontSize: '20px',
    cursor: 'pointer',
    lineHeight: 1,
    padding: '0 4px',
    fontFamily: font,
  }

  const bodyStyle: React.CSSProperties = {
    flex: 1,
    overflowY: 'scroll',
    padding: '16px',
  }

  const footerStyle: React.CSSProperties = {
    flexShrink: 0,
    borderTop: '1px solid rgba(255,255,255,0.08)',
    padding: '14px 20px',
  }

  // Filter out events that ended before today (compare day boundaries, not exact time)
  const startOfToday = new Date()
  startOfToday.setHours(0, 0, 0, 0)
  const upcomingEvents = events.filter(e => (e.endDate ?? e.date) >= startOfToday)

  // Group events by day
  const grouped: { dateLabel: string; date: Date; items: SpaceEvent[] }[] = []
  for (const event of upcomingEvents) {
    const last = grouped[grouped.length - 1]
    if (last && isSameDay(last.date, event.date)) {
      last.items.push(event)
    } else {
      grouped.push({ dateLabel: formatEventDate(event.date), date: event.date, items: [event] })
    }
  }

  return (
    <div style={panelStyle}>
      <style>{`
        .space-events-body::-webkit-scrollbar { width: 4px; }
        .space-events-body::-webkit-scrollbar-track { background: transparent; }
        .space-events-body::-webkit-scrollbar-thumb { background: rgba(255,255,255,0.15); border-radius: 2px; }
        .space-events-body { scrollbar-width: thin; scrollbar-color: rgba(255,255,255,0.15) transparent; }
        .space-event-view-btn:hover { background: rgba(255,255,255,0.14) !important; }
      `}</style>

      {/* Header */}
      <div style={headerStyle}>
        <div>
          <div style={{ fontSize: '16px', fontWeight: 600, color: '#fff', letterSpacing: '0.02em' }}>
            Space Events
          </div>
          <div style={{ fontSize: '12px', color: 'rgba(255,255,255,0.4)', marginTop: '3px' }}>
            Upcoming
          </div>
        </div>
        <button style={closeBtnStyle} onClick={onClose} aria-label="Close">
          ×
        </button>
      </div>

      {/* Body */}
      <div style={bodyStyle} className="space-events-body">
        {loading ? (
          <div style={{
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            height: '120px', color: 'rgba(255,255,255,0.4)', fontSize: '13px',
            letterSpacing: '0.06em', textTransform: 'uppercase',
          }}>
            Calculating…
          </div>
        ) : upcomingEvents.length === 0 ? (
          <div style={{
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            height: '120px', color: 'rgba(255,255,255,0.3)', fontSize: '13px',
            textAlign: 'center', padding: '0 24px',
          }}>
            No major events in the next 30 days.
          </div>
        ) : (
          grouped.map(group => (
            <div key={group.dateLabel}>
              {/* Date header */}
              <div style={{
                fontSize: '10px',
                fontWeight: 700,
                letterSpacing: '0.1em',
                color: 'rgba(255,255,255,0.35)',
                textTransform: 'uppercase',
                marginBottom: '8px',
                marginTop: grouped.indexOf(group) === 0 ? '0' : '16px',
              }}>
                {group.dateLabel}
              </div>

              {/* Event cards */}
              {group.items.map(event => {
                const color = TYPE_COLORS[event.type] ?? '#fff'
                const typeLabel = TYPE_LABELS[event.type] ?? event.type

                return (
                  <div
                    key={event.id}
                    style={{
                      background: 'rgba(255,255,255,0.04)',
                      borderRadius: '10px',
                      borderLeft: `4px solid ${color}`,
                      padding: '12px 14px',
                      marginBottom: '8px',
                    }}
                  >
                    {/* Top row: type badge + date */}
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                      <span style={{
                        fontSize: '10px',
                        fontWeight: 700,
                        letterSpacing: '0.08em',
                        textTransform: 'uppercase',
                        padding: '2px 7px',
                        borderRadius: '20px',
                        background: `${color}20`,
                        color,
                      }}>
                        {typeLabel}
                      </span>
                      <span style={{ color: 'rgba(255,255,255,0.55)', fontSize: '11px' }}>
                        {event.date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
                      </span>
                    </div>

                    {/* Title */}
                    <div style={{
                      fontSize: '14px',
                      fontWeight: 600,
                      color: '#fff',
                      margin: '5px 0 3px',
                    }}>
                      {event.title}
                    </div>

                    {/* Description */}
                    <div style={{
                      fontSize: '12px',
                      color: 'rgba(255,255,255,0.55)',
                      lineHeight: 1.5,
                    }}>
                      {event.description}
                    </div>

                    {/* Bottom row: visibility + view button */}
                    <div style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      marginTop: '8px',
                    }}>
                      <span style={{
                        fontSize: '11px',
                        color: 'rgba(255,255,255,0.35)',
                      }}>
                        {VISIBILITY_LABELS[event.visibility] ?? event.visibility}
                      </span>

                      {event.planetIds && event.planetIds.length > 0 && (
                        <button
                          className="space-event-view-btn"
                          onClick={() => onFlyTo(event)}
                          style={{
                            fontSize: '11px',
                            padding: '4px 10px',
                            background: 'rgba(255,255,255,0.08)',
                            border: '1px solid rgba(255,255,255,0.2)',
                            borderRadius: '6px',
                            color: 'rgba(255,255,255,0.8)',
                            cursor: 'pointer',
                            fontFamily: font,
                            transition: 'background 0.15s',
                          }}
                        >
                          View in Apollo
                        </button>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          ))
        )}
      </div>

      {/* Footer: ISS section */}
      <div style={footerStyle}>
        <div style={{
          fontSize: '11px',
          fontWeight: 700,
          letterSpacing: '0.1em',
          textTransform: 'uppercase',
          color: 'rgba(255,255,255,0.4)',
          marginBottom: '8px',
        }}>
          ISS Passes
        </div>

        {issStatus === 'idle' && (
          <div>
            <div style={{ fontSize: '11px', color: 'rgba(255,255,255,0.3)', marginBottom: '8px' }}>
              Enable location access to see ISS passes over your area.
            </div>
            <button
              onClick={onRequestISS}
              style={{
                width: '100%',
                padding: '8px 12px',
                background: 'rgba(76,255,145,0.10)',
                border: '1px solid rgba(76,255,145,0.3)',
                borderRadius: '8px',
                color: '#4cff91',
                fontSize: '12px',
                fontWeight: 600,
                letterSpacing: '0.04em',
                cursor: 'pointer',
                fontFamily: font,
                textAlign: 'center',
              }}
            >
              Enable Location for ISS Passes
            </button>
          </div>
        )}

        {issStatus === 'loading' && (
          <div style={{ fontSize: '12px', color: 'rgba(255,255,255,0.4)' }}>
            Requesting location…
          </div>
        )}

        {issStatus === 'denied' && (
          <div style={{ fontSize: '12px', color: 'rgba(255,100,80,0.8)' }}>
            Location access denied.
          </div>
        )}

        {issStatus === 'error' && (
          <div style={{ fontSize: '12px', color: 'rgba(255,180,60,0.8)' }}>
            ISS data unavailable.
          </div>
        )}

        {issStatus === 'ok' && (
          <div style={{ fontSize: '12px', color: 'rgba(76,255,145,0.7)' }}>
            ISS passes shown above.
          </div>
        )}
      </div>
    </div>
  )
}
