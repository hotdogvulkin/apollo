import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { CSS2DRenderer, CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js'
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js'
import { PLANETS } from '../data/planets'
import { MISSIONS } from '../data/missions'
import { fetchAllPositions, fetchPlanetPositions, fetchMissionPositions } from '../utils/horizons'
import { calcHohmann } from '../utils/hohmann'
import PlanetInfoPanel from './PlanetInfoPanel'
import MissionInfoCard from './MissionInfoCard'
import AsteroidInfoCard from './AsteroidInfoCard'
import JourneyCard from './JourneyCard'
import SpaceEventsPanel from './SpaceEventsPanel'
import { computeAllEvents } from '../utils/spaceEvents'
import type { SpaceEvent } from '../utils/spaceEvents'
import SizeComparisonOverlay, { COMPARE_IDS } from './SizeComparisonOverlay'
import type { CompareLabel } from './SizeComparisonOverlay'
import type { Planet } from '../types/planet'
import type { Mission } from '../types/mission'
import type { HohmannResult } from '../utils/hohmann'
import { fetchNEOs, seededRand } from '../utils/neows'
import type { Asteroid } from '../utils/neows'

interface FocusTarget {
  camPos: THREE.Vector3
  lookAt: THREE.Vector3
}

interface JourneyArc {
  line: THREE.Line
  tube: THREE.Mesh
  particles: THREE.Sprite[]
  arcPoints: THREE.Vector3[]
  originPulse: THREE.Sprite
  destPulse: THREE.Sprite
  destPlanetId: string
}

interface HudItem {
  id: string
  name: string
  /** screen-space X after edge-clamp */
  ex: number
  /** screen-space Y after edge-clamp */
  ey: number
  /** CSS rotation angle for the arrow (degrees) */
  arrowDeg: number
  /** true when actually off-screen */
  offScreen: boolean
  distAU: number
}

const INITIAL_CAM  = new THREE.Vector3(0, 200, 500)
const INITIAL_LOOK = new THREE.Vector3(0, 0, 0)
/** Camera start position for the intro fly-in — high above the ecliptic, inside the star sphere */
const FLY_IN_START = new THREE.Vector3(0, 950, 50)
/** Scene units to cap far-object visual position (inside the 1100-unit milky way sphere) */
const FAR_VIS_CAP  = 950

// Resolve local texture filenames → Vite-processed URLs
const _texGlob = import.meta.glob<string>(
  '../assets/textures/*.{jpg,png}',
  { query: '?url', eager: true, import: 'default' }
)
const TEXTURE_MAP: Record<string, string> = Object.fromEntries(
  Object.entries(_texGlob).map(([path, url]) => [path.split('/').pop()!, url])
)

function makeGlowTexture(): THREE.Texture {
  const size = 256
  const canvas = document.createElement('canvas')
  canvas.width = size; canvas.height = size
  const ctx = canvas.getContext('2d')!
  const grad = ctx.createRadialGradient(size/2, size/2, 0, size/2, size/2, size/2)
  grad.addColorStop(0,    'rgba(255, 240, 180, 1)')
  grad.addColorStop(0.15, 'rgba(255, 200,  80, 0.8)')
  grad.addColorStop(0.4,  'rgba(255, 140,  20, 0.4)')
  grad.addColorStop(1,    'rgba(255,  80,   0, 0)')
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, size, size)
  return new THREE.CanvasTexture(canvas)
}

function makeColorGlow(r: number, g: number, b: number): THREE.Texture {
  const size = 128
  const canvas = document.createElement('canvas')
  canvas.width = size; canvas.height = size
  const ctx = canvas.getContext('2d')!
  const half = size / 2
  const grad = ctx.createRadialGradient(half, half, 0, half, half, half)
  grad.addColorStop(0,   `rgba(${r},${g},${b},1)`)
  grad.addColorStop(0.3, `rgba(${r},${g},${b},0.5)`)
  grad.addColorStop(1,   `rgba(${r},${g},${b},0)`)
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, size, size)
  return new THREE.CanvasTexture(canvas)
}

/** Compute fallback scene position from mission.fallbackPosAU (ICRF → Three.js Y-up) */
function fallbackScenePos(mission: Mission): THREE.Vector3 | null {
  if (!mission.fallbackPosAU) return null
  const [x, y, z] = mission.fallbackPosAU
  return new THREE.Vector3(x * 10, z * 10, -y * 10)
}

/** Clamp a world screen-space point to the viewport edge, returning edge XY + arrow angle */
function clampToEdge(
  sx: number, sy: number,
  w: number, h: number,
  margin = 44
): { ex: number; ey: number; arrowDeg: number } {
  const cx = w / 2, cy = h / 2
  const dx = sx - cx, dy = sy - cy
  if (Math.abs(dx) < 0.01 && Math.abs(dy) < 0.01) return { ex: margin, ey: cy, arrowDeg: 180 }
  const mx = w / 2 - margin, my = h / 2 - margin
  const scale = Math.min(mx / Math.abs(dx), my / Math.abs(dy), 1)
  return {
    ex: cx + dx * scale,
    ey: cy + dy * scale,
    arrowDeg: Math.atan2(dy, dx) * (180 / Math.PI),
  }
}

export default function SolarSystemScene({ onReady, onStatus, flyIn = false }: {
  onReady?: () => void
  onStatus?: (msg: string) => void
  flyIn?: boolean
}) {
  const mountRef = useRef<HTMLDivElement>(null)
  const [selectedPlanet, setSelectedPlanet]   = useState<Planet | null>(null)
  const [missionFocus,   setMissionFocus]     = useState<{ mission: Mission; distAU?: number } | null>(null)
  const [showMissions,   setShowMissions]     = useState(false)
  const [journeyMode,    setJourneyMode]      = useState(false)
  const [journeyDest,    setJourneyDest]      = useState<Planet | null>(null)
  const [journeyResult,  setJourneyResult]    = useState<HohmannResult | null>(null)
  const [hudItems,       setHudItems]         = useState<HudItem[]>([])
  const [paused,         setPaused]           = useState(false)
  /** 0–100 logarithmic slider; 30 → 1×, 55 → 10×, 80 → 100× */
  const [sliderVal,      setSliderVal]        = useState(30)
  const [dateStr,        setDateStr]          = useState(() => new Date().toISOString().slice(0, 10))
  const [dateLoading,    setDateLoading]      = useState(false)
  const [dateError,      setDateError]        = useState<string | null>(null)
  const [horizonsLoaded, setHorizonsLoaded]   = useState(false)
  const [showAsteroids,  setShowAsteroids]    = useState(false)
  const [asteroids,      setAsteroids]        = useState<Asteroid[]>([])
  const [asteroidsLoading, setAsteroidsLoading] = useState(false)
  const [asteroidsError, setAsteroidsError]   = useState(false)
  const [asteroidFocus,  setAsteroidFocus]    = useState<Asteroid | null>(null)
  const [freeLook,       setFreeLook]         = useState(false)
  const [showEventsPanel, setShowEventsPanel] = useState(false)
  const [eventsData,      setEventsData]      = useState<SpaceEvent[]>([])
  const [eventsLoading,   setEventsLoading]   = useState(false)
  const [issStatus,       setIssStatus]       = useState<'idle'|'loading'|'ok'|'denied'|'error'>('idle')
  const [compareMode,     setCompareMode]     = useState(false)
  const [compareLabels,   setCompareLabels]   = useState<CompareLabel[]>([])

  // Refs shared with the animation closure
  const horizonsLoadedRef   = useRef(false)
  const focusTargetRef      = useRef<FocusTarget | null>(null)
  const realPositions       = useRef<Map<string, THREE.Vector3>>(new Map())
  const followRef           = useRef<{ id: string; offset: THREE.Vector3 } | null>(null)
  const showMissionsRef     = useRef(false)
  const missionPositions    = useRef<Map<string, THREE.Vector3>>(new Map())
  const missionObjectsRef   = useRef<THREE.Object3D[]>([])
  const missionLabelsRef    = useRef<CSS2DObject[]>([])
  const journeyModeRef      = useRef(false)
  const journeyArcRef       = useRef<JourneyArc | null>(null)
  const labelDivsRef        = useRef<HTMLElement[]>([])
  const cameraRef           = useRef<THREE.PerspectiveCamera | null>(null)
  /** Actual (uncapped) world position of each deep-space mission for HUD projection */
  const deepSpaceActualPos  = useRef<Map<string, THREE.Vector3>>(new Map())
  /** Simulation time accumulator — scaled by timeScale, paused when paused */
  const simTimeRef          = useRef(0)
  const lastFrameTimeRef    = useRef(performance.now() * 0.001)
  const pausedRef           = useRef(false)
  const timeScaleRef        = useRef(1.0)
  /** Initial orbital angles derived from Horizons real positions */
  const initialAnglesRef    = useRef<Map<string, number>>(new Map())
  /** SVG overlay for mission label connecting lines */
  const svgRef              = useRef<SVGSVGElement>(null)
  /** Frame counter for throttling collision detection */
  const frameCountRef       = useRef(0)
  /** Mission label inner/wrapper divs for collision offset */
  interface MissionLabelMeta { wrapper: HTMLElement; inner: HTMLElement }
  const missionLabelMetaRef = useRef<MissionLabelMeta[]>([])
  /** OrbitControls ref so fly-in can enable/disable it */
  const controlsRef         = useRef<OrbitControls | null>(null)
  /** True while intro fly-in animation is running */
  const flyInActiveRef      = useRef(false)
  /** performance.now() timestamp when fly-in started */
  const flyInStartRef       = useRef(0)
  /** Guard so onReady is only called once */
  const onReadyCalledRef    = useRef(false)
  /** Keep latest onReady ref for the Three.js closure */
  const onReadyRef          = useRef(onReady)
  onReadyRef.current = onReady
  const onStatusRef         = useRef(onStatus)
  onStatusRef.current = onStatus
  // ── Asteroid refs ─────────────────────────────────────────────────────
  const showAsteroidsRef    = useRef(false)
  const asteroidGroupsRef   = useRef<THREE.Group[]>([])
  const asteroidMeshesRef   = useRef<THREE.Mesh[]>([])
  const asteroidMeshMap     = useRef<Map<THREE.Mesh, Asteroid>>(new Map())
  const rebuildAsteroidsRef = useRef<((data: Asteroid[], earthPos: THREE.Vector3) => void) | null>(null)
  const setAsteroidFocusRef = useRef(setAsteroidFocus)
  /** Live reference to Earth's THREE.Group position vector — set once during scene setup */
  const earthPosRef         = useRef<THREE.Vector3 | null>(null)
  const freeLookRef         = useRef(false)
  const compareModeRef      = useRef(false)
  const compareLerpRef      = useRef(0)
  const compareTargetsRef   = useRef<Map<string, { pos: THREE.Vector3; scaleVal: number }> | null>(null)
  const compareCamRef       = useRef<{ camPos: THREE.Vector3; lookAt: THREE.Vector3 } | null>(null)
  const orbitRingsRef       = useRef<THREE.Mesh[]>([])
  const compareLabelDataRef = useRef<CompareLabel[]>([])

  showMissionsRef.current    = showMissions
  journeyModeRef.current     = journeyMode
  pausedRef.current          = paused
  timeScaleRef.current       = paused ? 0 : Math.pow(10, (sliderVal - 30) / 25)
  showAsteroidsRef.current   = showAsteroids
  setAsteroidFocusRef.current = setAsteroidFocus
  freeLookRef.current        = freeLook
  compareModeRef.current     = compareMode

  // ── Fly-in trigger: when App flips flyIn → true ───────────────────────
  useEffect(() => {
    if (!flyIn) return
    flyInActiveRef.current = true
    flyInStartRef.current  = performance.now()
    if (controlsRef.current) controlsRef.current.enabled = false
  }, [flyIn])

  // ── Asteroid fetch: fire once on first toggle ─────────────────────────
  useEffect(() => {
    if (!showAsteroids || asteroids.length > 0 || asteroidsLoading) return
    setAsteroidsLoading(true)
    setAsteroidsError(false)
    fetchNEOs()
      .then(data => setAsteroids(data))
      .catch(() => setAsteroidsError(true))
      .finally(() => setAsteroidsLoading(false))
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showAsteroids])

  // ── Compare labels: sync projected positions → React state ────────────
  useEffect(() => {
    if (!compareMode) { setCompareLabels([]); return }
    const id = setInterval(() => setCompareLabels([...compareLabelDataRef.current]), 50)
    return () => clearInterval(id)
  }, [compareMode])

  // ── Asteroid rebuild: re-render 3D objects when data arrives ──────────
  useEffect(() => {
    if (!rebuildAsteroidsRef.current || asteroids.length === 0) return
    // Earth's live Vector3 reference, set during scene setup
    const earthPos = earthPosRef.current ?? new THREE.Vector3(70, 0, 0)
    rebuildAsteroidsRef.current(asteroids, earthPos)
  }, [asteroids])

  // Expose React setters into refs so Three.js closures can call them
  const setSelectedPlanetRef = useRef(setSelectedPlanet); setSelectedPlanetRef.current = setSelectedPlanet
  const setMissionFocusRef   = useRef(setMissionFocus);   setMissionFocusRef.current   = setMissionFocus
  const setJourneyDestRef    = useRef(setJourneyDest);    setJourneyDestRef.current    = setJourneyDest
  const setJourneyResultRef  = useRef(setJourneyResult);  setJourneyResultRef.current  = setJourneyResult
  const setFreeLookRef       = useRef(setFreeLook);       setFreeLookRef.current       = setFreeLook

  // ── HUD update (runs independently of Three.js loop) ───────────────────
  useEffect(() => {
    const FAR_IDS = ['voyager1', 'voyager2', 'new-horizons']
    const timer = setInterval(() => {
      const cam = cameraRef.current
      const mount = mountRef.current
      if (!cam || !mount) return
      const w = mount.clientWidth, h = mount.clientHeight
      const items: HudItem[] = []
      for (const id of FAR_IDS) {
        const mission = MISSIONS.find(m => m.id === id)
        if (!mission) continue
        const world = deepSpaceActualPos.current.get(id)
        if (!world) continue
        const proj = world.clone().project(cam)
        const behindCam = proj.z > 1
        const sx = (proj.x + 1) / 2 * w
        const sy = (1 - proj.y) / 2 * h
        // Flip direction if behind camera
        const fx = behindCam ? w - sx : sx
        const fy = behindCam ? h - sy : sy
        const offScreen = behindCam || proj.x < -1 || proj.x > 1 || proj.y < -1 || proj.y > 1
        const { ex, ey, arrowDeg } = clampToEdge(fx, fy, w, h)
        const distAU = world.length() / 10
        items.push({ id, name: mission.name, ex, ey, arrowDeg, offScreen, distAU })
      }
      setHudItems(items)
    }, 120)
    return () => clearInterval(timer)
  }, [])

  useEffect(() => {
    onStatusRef.current?.('Initializing scene…')

    const mount = mountRef.current!
    const w = mount.clientWidth
    const h = mount.clientHeight

    // ── Renderer ──────────────────────────────────────────────────────────
    const renderer = new THREE.WebGLRenderer({ antialias: true })
    renderer.setSize(w, h)
    renderer.setPixelRatio(window.devicePixelRatio)
    renderer.toneMapping        = THREE.ACESFilmicToneMapping
    renderer.toneMappingExposure = 1.0
    renderer.outputColorSpace   = THREE.SRGBColorSpace
    mount.appendChild(renderer.domElement)

    // ── Label renderer ────────────────────────────────────────────────────
    const labelRenderer = new CSS2DRenderer()
    labelRenderer.setSize(w, h)
    labelRenderer.domElement.style.position = 'absolute'
    labelRenderer.domElement.style.top = '0'
    labelRenderer.domElement.style.pointerEvents = 'none'
    mount.appendChild(labelRenderer.domElement)

    // ── Scene & Camera ────────────────────────────────────────────────────
    const scene  = new THREE.Scene()
    const camera = new THREE.PerspectiveCamera(60, w / h, 0.1, 5000)
    camera.position.copy(FLY_IN_START)
    camera.lookAt(INITIAL_LOOK)
    cameraRef.current = camera

    // ── Post-processing (bloom) ───────────────────────────────────────────
    const composer = new EffectComposer(renderer)
    composer.addPass(new RenderPass(scene, camera))
    const bloomPass = new UnrealBloomPass(
      new THREE.Vector2(w, h),
      0.45,   // strength — moderate, won't wash out planets
      0.50,   // radius — spread of the glow halo
      0.80,   // threshold — only objects above this luminance bloom
              //   (sun/glows exceed it; dark planets/space do not)
    )
    composer.addPass(bloomPass)
    composer.addPass(new OutputPass())  // applies tone mapping + colour-space conversion

    // ── Controls ──────────────────────────────────────────────────────────
    const controls = new OrbitControls(camera, renderer.domElement)
    controls.enableDamping = true
    controls.dampingFactor = 0.08
    controls.enabled = false   // disabled until fly-in completes
    controlsRef.current = controls

    // ── Lighting ──────────────────────────────────────────────────────────
    scene.add(new THREE.PointLight(0xffffff, 2.5, 0))
    scene.add(new THREE.AmbientLight(0x111122, 0.4))

    // ── Shared texture loader ─────────────────────────────────────────────
    const loader = new THREE.TextureLoader()
    loader.crossOrigin = 'anonymous'

    // ── Milky Way skybox (equirectangular background) ─────────────────────
    // Check multiple possible filenames the user may have saved
    const milkyWayUrl = TEXTURE_MAP['8k_stars_milky_way.jpg'] ?? TEXTURE_MAP['milkyway.jpg'] ?? TEXTURE_MAP['milkyway.png']
    if (milkyWayUrl) {
      loader.load(milkyWayUrl, (tex) => {
        tex.mapping    = THREE.EquirectangularReflectionMapping
        tex.colorSpace = THREE.SRGBColorSpace
        scene.background = tex
      })
    }

    // ── Dense varied starfield ─────────────────────────────────────────────
    // Three size groups so PointsMaterial can vary apparent brightness.
    // All stars sit at r=1060 — just inside the skybox background layer.
    const STAR_R = 1060
    // [r, g, b] palette: blue-white, cool white, warm white, pure white, slight yellow
    const palette: [number, number, number][] = [
      [180, 200, 255],   // blue-white
      [210, 225, 255],   // cool white
      [255, 248, 232],   // warm white
      [255, 255, 255],   // pure white
      [255, 238, 170],   // faint yellow
    ]
    const starGroups = [
      { count: 9500, size: 0.35 },
      { count: 4000, size: 0.68 },
      { count: 1500, size: 1.10 },
    ]
    for (const { count, size } of starGroups) {
      const positions = new Float32Array(count * 3)
      const colors    = new Float32Array(count * 3)
      for (let i = 0; i < count; i++) {
        const theta = Math.random() * Math.PI * 2
        const phi   = Math.acos(2 * Math.random() - 1)
        positions[i*3]   = STAR_R * Math.sin(phi) * Math.cos(theta)
        positions[i*3+1] = STAR_R * Math.sin(phi) * Math.sin(theta)
        positions[i*3+2] = STAR_R * Math.cos(phi)
        const [pr, pg, pb] = palette[Math.floor(Math.random() * palette.length)]
        colors[i*3]   = pr / 255
        colors[i*3+1] = pg / 255
        colors[i*3+2] = pb / 255
      }
      const geo = new THREE.BufferGeometry()
      geo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
      geo.setAttribute('color',    new THREE.BufferAttribute(colors,    3))
      scene.add(new THREE.Points(geo, new THREE.PointsMaterial({
        size, sizeAttenuation: true,
        vertexColors: true,
        transparent: true, opacity: 0.88,
        depthWrite: false,
      })))
    }

    // ── Nebula depth sprites ───────────────────────────────────────────────
    // Three large low-opacity billboard sprites at far distances add depth
    // and break the "empty void" feeling without distracting from planets.
    function makeNebulaTexture(cr: number, cg: number, cb: number): THREE.Texture {
      const size = 512
      const canvas = document.createElement('canvas')
      canvas.width = size; canvas.height = size
      const ctx = canvas.getContext('2d')!
      // Layered overlapping soft blobs
      const blobs: [number, number, number, number][] = [
        [0.45, 0.45, 0.40, 0.14],
        [0.58, 0.50, 0.30, 0.09],
        [0.38, 0.60, 0.25, 0.08],
        [0.62, 0.38, 0.28, 0.07],
        [0.50, 0.55, 0.18, 0.05],
      ]
      for (const [bx, by, br, ba] of blobs) {
        const x = bx * size, y = by * size, rad = br * size
        const grad = ctx.createRadialGradient(x, y, 0, x, y, rad)
        grad.addColorStop(0, `rgba(${cr},${cg},${cb},${ba})`)
        grad.addColorStop(1, 'rgba(0,0,0,0)')
        ctx.fillStyle = grad
        ctx.fillRect(0, 0, size, size)
      }
      return new THREE.CanvasTexture(canvas)
    }
    const nebulaConfig: { pos: THREE.Vector3; cr: number; cg: number; cb: number; scale: number; opacity: number }[] = [
      { pos: new THREE.Vector3( 280,  65, -380), cr:  90, cg: 110, cb: 255, scale: 310, opacity: 0.20 },
      { pos: new THREE.Vector3(-340, -45,  295), cr: 255, cg:  90, cb:  75, scale: 270, opacity: 0.16 },
      { pos: new THREE.Vector3(  95, 185,  430), cr:  55, cg: 210, cb: 220, scale: 360, opacity: 0.13 },
    ]
    for (const { pos, cr, cg, cb, scale, opacity } of nebulaConfig) {
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
        map: makeNebulaTexture(cr, cg, cb),
        blending: THREE.AdditiveBlending,
        transparent: true, opacity,
        depthWrite: false,
      }))
      sprite.scale.set(scale, scale, 1)
      sprite.position.copy(pos)
      scene.add(sprite)
    }

    // ── Build planets ─────────────────────────────────────────────────────
    const planetGroups  = new Map<string, THREE.Group>()
    const planetMeshes: THREE.Mesh[] = []
    const meshToPlanet  = new Map<THREE.Mesh, Planet>()

    for (const planet of PLANETS) {
      const group = new THREE.Group()
      group.rotation.z = THREE.MathUtils.degToRad(planet.axialTilt)

      const geo    = new THREE.SphereGeometry(planet.radius, 48, 48)
      const texUrl = planet.textureUrl ? TEXTURE_MAP[planet.textureUrl] : undefined
      const mat    = new THREE.MeshBasicMaterial({ color: texUrl ? 0xffffff : planet.color })
      if (texUrl) loader.load(texUrl, (tex) => { tex.colorSpace = THREE.SRGBColorSpace; mat.map = tex; mat.needsUpdate = true })
      const mesh = new THREE.Mesh(geo, mat)
      group.add(mesh)

      // Sun glow
      if (planet.id === 'sun') {
        const glowMat = new THREE.SpriteMaterial({
          map: makeGlowTexture(),
          blending: THREE.AdditiveBlending, transparent: true, depthWrite: false,
        })
        const glow = new THREE.Sprite(glowMat)
        glow.scale.set(planet.radius * 8, planet.radius * 8, 1)
        group.add(glow)
      }

      // Planet label — polished pill tag
      const labelDiv = document.createElement('div')
      labelDiv.textContent = planet.name
      labelDiv.style.cssText = [
        'color:rgba(255,255,255,0.92)',
        'font-size:11px',
        "font-family:-apple-system,'SF Pro Text',Inter,system-ui,sans-serif",
        'font-weight:500',
        'letter-spacing:0.05em',
        'white-space:nowrap',
        'pointer-events:none',
        'background:rgba(8,12,28,0.62)',
        'border:1px solid rgba(255,255,255,0.18)',
        'border-radius:20px',
        'padding:2px 9px',
        'transition:opacity 0.25s',
        'backdrop-filter:blur(6px)',
        '-webkit-backdrop-filter:blur(6px)',
      ].join(';')
      labelDivsRef.current.push(labelDiv)
      const label = new CSS2DObject(labelDiv)
      label.position.set(0, planet.radius + 0.8, 0)
      group.add(label)

      // Saturn rings
      if (planet.rings) {
        const { inner, outer } = planet.rings
        const ringGeo = new THREE.RingGeometry(inner * planet.radius, outer * planet.radius, 64)
        const pos = ringGeo.attributes.position
        const uv  = ringGeo.attributes.uv
        const v3  = new THREE.Vector3()
        for (let i = 0; i < pos.count; i++) {
          v3.fromBufferAttribute(pos, i)
          const dist = v3.length()
          uv.setXY(i, (dist - inner * planet.radius) / ((outer - inner) * planet.radius), 1)
        }
        const ringTex = TEXTURE_MAP['8k_saturn_ring_alpha.png']
          ? loader.load(TEXTURE_MAP['8k_saturn_ring_alpha.png'], (tex) => { tex.colorSpace = THREE.SRGBColorSpace }) : null
        const ringMesh = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({
          map: ringTex ?? undefined, side: THREE.DoubleSide, transparent: true, opacity: 0.8,
        }))
        ringMesh.rotation.x = Math.PI / 2
        group.add(ringMesh)
      }

      // Orbit guide ring
      if (planet.orbitRadius > 0) {
        const hw = Math.max(0.3, planet.orbitRadius * 0.004)
        const orbitMesh = new THREE.Mesh(
          new THREE.RingGeometry(planet.orbitRadius - hw, planet.orbitRadius + hw, 128),
          new THREE.MeshBasicMaterial({ color: 0x8899cc, side: THREE.DoubleSide, transparent: true, opacity: 0.35 })
        )
        orbitMesh.rotation.x = Math.PI / 2
        scene.add(orbitMesh)
        orbitRingsRef.current.push(orbitMesh)
      }

      scene.add(group)
      planetGroups.set(planet.id, group)
      if (planet.id !== 'sun') { planetMeshes.push(mesh); meshToPlanet.set(mesh, planet) }
    }

    // ── Compare mode targets (true relative scale, Earth radius = 2.0) ────
    {
      const cmpTargets = new Map<string, { pos: THREE.Vector3; scaleVal: number }>()
      let cursor = -155
      for (const cmpId of COMPARE_IDS) {
        const cmpP = PLANETS.find(p => p.id === cmpId)!
        const r    = (cmpP.diameterKm / 12742) * 2.0            // Earth r=2 → true relative
        const gap  = r < 3 ? 3 : r < 10 ? 5 : r < 30 ? 10 : 18
        cursor += r
        cmpTargets.set(cmpId, { pos: new THREE.Vector3(cursor, 0, 0), scaleVal: r / cmpP.radius })
        cursor += r + gap
      }
      compareTargetsRef.current = cmpTargets

      // Frame camera so 8 planets (mercury→jupiter) fill the view; sun looms right
      const mercR   = cmpTargets.get('mercury')!.scaleVal * PLANETS.find(p => p.id === 'mercury')!.radius
      const jupR    = cmpTargets.get('jupiter')!.scaleVal * PLANETS.find(p => p.id === 'jupiter')!.radius
      const leftX   = cmpTargets.get('mercury')!.pos.x - mercR
      const rightX  = cmpTargets.get('jupiter')!.pos.x + jupR
      const midX    = (leftX + rightX) / 2
      compareCamRef.current = {
        camPos: new THREE.Vector3(midX, 38, 215),
        lookAt: new THREE.Vector3(midX, -6, 0),
      }
    }

    // ── Build mission markers ─────────────────────────────────────────────
    const cyanGlowTex   = makeColorGlow(0, 229, 255)
    const orangeGlowTex = makeColorGlow(255, 153, 68)
    const grayGlowTex   = makeColorGlow(180, 160, 140)
    const redGlowTex    = makeColorGlow(255, 80, 80)
    // Invisible material for click hitboxes — transparent but visible=true so raycaster hits them
    const hitMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, side: THREE.FrontSide })

    // Shared asteroid materials (created once, reused across all rebuild calls)
    const asteroidMatNormal   = new THREE.MeshBasicMaterial({ color: 0x998877 })
    const asteroidMatHazardous = new THREE.MeshBasicMaterial({ color: 0xcc3322 })

    // ── Asteroid rebuild function (called from useEffect when data arrives) ──
    rebuildAsteroidsRef.current = (data: Asteroid[], earthPos: THREE.Vector3) => {
      // Remove old asteroid groups
      for (const g of asteroidGroupsRef.current) scene.remove(g)
      asteroidGroupsRef.current  = []
      asteroidMeshesRef.current  = []
      asteroidMeshMap.current.clear()

      if (!data.length) return

      const maxLunar = Math.max(...data.map(a => a.missDistanceLunar), 1)

      data.forEach((asteroid, i) => {
        // Deterministic spread: stable positions across toggle cycles
        const angle     = seededRand(asteroid.id, 0) * Math.PI * 2
        // Radial offset 5–18 scene units from Earth — proportional to miss distance
        const radOffset = 5 + (Math.min(asteroid.missDistanceLunar, maxLunar) / maxLunar) * 13
        const yOffset   = (seededRand(asteroid.id, 1) - 0.5) * 8

        const asteroidWorldPos = new THREE.Vector3(
          earthPos.x + Math.cos(angle) * radOffset,
          earthPos.y + yOffset,
          earthPos.z + Math.sin(angle) * radOffset,
        )

        const group = new THREE.Group()
        group.position.copy(asteroidWorldPos)
        // Store offset from Earth so the animate loop can keep the asteroid
        // locked to Earth's orbit as it moves around the Sun.
        group.userData.earthOffset = new THREE.Vector3(
          asteroidWorldPos.x - earthPos.x,
          asteroidWorldPos.y - earthPos.y,
          asteroidWorldPos.z - earthPos.z,
        )

        // Visual sphere — log-scaled radius so size differences are readable
        const visR  = Math.max(0.08, Math.min(0.55, 0.15 * Math.pow(asteroid.avgDiameterKm, 0.3)))
        const mesh  = new THREE.Mesh(
          new THREE.SphereGeometry(visR, 5, 3),
          asteroid.isHazardous ? asteroidMatHazardous : asteroidMatNormal,
        )
        group.add(mesh)

        // Glow sprite
        const glowSprite = new THREE.Sprite(new THREE.SpriteMaterial({
          map: asteroid.isHazardous ? redGlowTex : grayGlowTex,
          blending: THREE.AdditiveBlending, transparent: true, depthWrite: false,
        }))
        glowSprite.scale.set(visR * 10, visR * 10, 1)
        group.add(glowSprite)

        // Invisible hitbox — large enough to click easily
        const hitbox = new THREE.Mesh(new THREE.SphereGeometry(1.6, 5, 3), hitMat)
        group.add(hitbox)
        asteroidMeshesRef.current.push(hitbox)
        asteroidMeshMap.current.set(hitbox, asteroid)

        // Faint approach trajectory line (local space, group origin = asteroid world pos)
        const toEarth = earthPos.clone().sub(asteroidWorldPos).normalize()
        const lineGeo = new THREE.BufferGeometry().setFromPoints([
          toEarth.clone().multiplyScalar(-16),  // behind: away from Earth
          toEarth.clone().multiplyScalar(8),     // ahead:  toward Earth
        ])
        const trajLine = new THREE.Line(lineGeo, new THREE.LineDashedMaterial({
          color: asteroid.isHazardous ? 0xff5544 : 0x887766,
          dashSize: 1.5, gapSize: 1.5,
          transparent: true, opacity: 0.25,
        }))
        trajLine.computeLineDistances()
        group.add(trajLine)

        group.visible = showAsteroidsRef.current
        scene.add(group)
        asteroidGroupsRef.current.push(group)
        void i  // suppress unused-variable lint
      })
    }

    // Expose Earth's live position Vector3 to the rebuild useEffect via ref
    earthPosRef.current = planetGroups.get('earth')!.position
    const missionMeshes: THREE.Mesh[] = []
    const meshToMission = new Map<THREE.Mesh, Mission>()
    const deepSpaceGroups = new Map<string, THREE.Group>()
    /** surface-orbit missions that track a parent planet each frame */
    const surfaceFollowers: { mesh: THREE.Mesh; planetId: string; isL2: boolean }[] = []
    /** deep-space missions that need parent-planet fallback positioning */
    const deepSpaceFallbackParent = new Map<string, string>()

    // Count surface-orbit missions per planet for angular label spread
    const planetMissionCount = new Map<string, number>()
    for (const m of MISSIONS) {
      if (m.type === 'surface-orbit') {
        planetMissionCount.set(m.parentPlanetId!, (planetMissionCount.get(m.parentPlanetId!) ?? 0) + 1)
      }
    }
    const planetMissionIdx = new Map<string, number>()

    for (const mission of MISSIONS) {
      if (mission.type === 'deep-space') {
        // ── Deep-space: octahedron diamond ──────────────────────────────
        if (mission.fallbackParentId) deepSpaceFallbackParent.set(mission.id, mission.fallbackParentId)

        const group = new THREE.Group()
        group.visible = false  // hidden until positioned

        const geo  = new THREE.OctahedronGeometry(0.45, 0)
        const mat  = new THREE.MeshBasicMaterial({ color: 0x00e5ff })
        const mesh = new THREE.Mesh(geo, mat)
        group.add(mesh)

        const glowSprite = new THREE.Sprite(new THREE.SpriteMaterial({
          map: cyanGlowTex, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false,
        }))
        glowSprite.scale.set(3, 3, 1)
        group.add(glowSprite)

        const innerDiv = document.createElement('div')
        innerDiv.textContent = mission.name
        innerDiv.style.cssText = 'color:#00e5ff;font-size:11px;font-family:sans-serif;text-shadow:0 0 4px #000,0 0 6px #000;pointer-events:none;white-space:nowrap;display:inline-block;'
        const wrapperDiv = document.createElement('div')
        wrapperDiv.style.position = 'relative'
        wrapperDiv.appendChild(innerDiv)
        const label = new CSS2DObject(wrapperDiv)
        label.position.set(0, 0.9, 0)
        group.add(label)
        missionLabelsRef.current.push(label)
        missionLabelMetaRef.current.push({ wrapper: wrapperDiv, inner: innerDiv })

        // Large invisible hitbox so the deep-space marker is easy to click
        const hitbox = new THREE.Mesh(new THREE.SphereGeometry(2.2, 6, 4), hitMat)
        group.add(hitbox)

        scene.add(group)
        deepSpaceGroups.set(mission.id, group)
        missionMeshes.push(hitbox)
        meshToMission.set(hitbox, mission)
        missionObjectsRef.current.push(group)

      } else {
        // ── Surface / orbit: torus ring or L2 marker ────────────────────
        const planet = PLANETS.find(p => p.id === mission.parentPlanetId)!
        const total  = planetMissionCount.get(planet.id) ?? 1
        const idx    = planetMissionIdx.get(planet.id) ?? 0
        planetMissionIdx.set(planet.id, idx + 1)

        // Angular position on the ring for label (spread evenly per planet)
        const labelAngle = (2 * Math.PI / total) * idx

        if (mission.isL2) {
          // ── JWST at L2: positioned behind Earth in anti-sun direction
          const geo  = new THREE.OctahedronGeometry(0.35, 0)
          const mat  = new THREE.MeshBasicMaterial({ color: 0xff9944 })
          const mesh = new THREE.Mesh(geo, mat)
          scene.add(mesh)

          const glowSprite = new THREE.Sprite(new THREE.SpriteMaterial({
            map: orangeGlowTex, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false,
          }))
          glowSprite.scale.set(2.5, 2.5, 1)
          mesh.add(glowSprite)

          const innerDiv = document.createElement('div')
          innerDiv.textContent = mission.name
          innerDiv.style.cssText = 'color:#ff9944;font-size:11px;font-family:sans-serif;text-shadow:0 0 4px #000,0 0 6px #000;pointer-events:none;white-space:nowrap;display:inline-block;'
          const wrapperDiv = document.createElement('div')
          wrapperDiv.style.position = 'relative'
          wrapperDiv.appendChild(innerDiv)
          const label = new CSS2DObject(wrapperDiv)
          label.position.set(0.6, 0.5, 0)
          mesh.add(label)
          missionLabelsRef.current.push(label)
          missionLabelMetaRef.current.push({ wrapper: wrapperDiv, inner: innerDiv })

          // Invisible hitbox — easier to click the L2 marker
          const hitbox = new THREE.Mesh(new THREE.SphereGeometry(1.8, 6, 4), hitMat)
          mesh.add(hitbox)
          missionMeshes.push(hitbox)
          meshToMission.set(hitbox, mission)
          missionObjectsRef.current.push(mesh)
          surfaceFollowers.push({ mesh, planetId: planet.id, isL2: true })

        } else {
          // ── Standard torus ring ──────────────────────────────────────
          const r     = planet.radius * (mission.ringRadiusMult ?? 1.5)
          const tubeR = Math.max(0.07, r * 0.04)
          const geo   = new THREE.TorusGeometry(r, tubeR, 8, 64)
          const mat   = new THREE.MeshBasicMaterial({ color: 0xff9944 })
          const mesh  = new THREE.Mesh(geo, mat)
          mesh.rotation.x = Math.PI / 2
          scene.add(mesh)

          const glowSprite = new THREE.Sprite(new THREE.SpriteMaterial({
            map: orangeGlowTex, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false,
          }))
          glowSprite.scale.set(1.8, 1.8, 1)
          // Glow dot at labeled position on ring
          glowSprite.position.set((r + 0.2) * Math.cos(labelAngle), (r + 0.2) * Math.sin(labelAngle), 0)
          mesh.add(glowSprite)

          // Label spread at computed angle — local space: after rotation.x=PI/2
          // (lx, ly, 0) local → (lx, 0, ly) world (after rotation.x=PI/2)
          const lx = (r + 0.7) * Math.cos(labelAngle)
          const ly = (r + 0.7) * Math.sin(labelAngle)
          const innerDiv = document.createElement('div')
          innerDiv.textContent = mission.name
          innerDiv.style.cssText = 'color:#ff9944;font-size:11px;font-family:sans-serif;text-shadow:0 0 4px #000,0 0 6px #000;pointer-events:none;white-space:nowrap;display:inline-block;'
          const wrapperDiv = document.createElement('div')
          wrapperDiv.style.position = 'relative'
          wrapperDiv.appendChild(innerDiv)
          const label = new CSS2DObject(wrapperDiv)
          label.position.set(lx, ly, 0)
          mesh.add(label)
          missionLabelsRef.current.push(label)
          missionLabelMetaRef.current.push({ wrapper: wrapperDiv, inner: innerDiv })

          // Hitbox sphere at the glow-dot position on the ring — much easier to click
          // than trying to hit the thin torus tube. Local space: (lx, ly, 0) before mesh rotation.
          const hitbox = new THREE.Mesh(new THREE.SphereGeometry(1.4, 6, 4), hitMat)
          hitbox.position.set((r + 0.2) * Math.cos(labelAngle), (r + 0.2) * Math.sin(labelAngle), 0)
          mesh.add(hitbox)
          missionMeshes.push(hitbox)
          meshToMission.set(hitbox, mission)
          missionObjectsRef.current.push(mesh)
          surfaceFollowers.push({ mesh, planetId: planet.id, isL2: false })
        }
      }
    }

    for (const obj of missionObjectsRef.current) obj.visible = false
    for (const lbl of missionLabelsRef.current)  lbl.visible = false

    // ── Journey arc helpers ───────────────────────────────────────────────
    const cyanGlowForArc = makeColorGlow(0, 229, 255)

    function buildJourneyArc(destPlanet: Planet) {
      clearJourneyArc()
      const earthPos     = planetGroups.get('earth')!.position
      const earthAngle   = Math.atan2(earthPos.z, earthPos.x)
      const earthR_scene = Math.sqrt(earthPos.x ** 2 + earthPos.z ** 2)
      const earthR_AU    = earthR_scene / 10
      const destR_AU     = destPlanet.distanceFromSunAU
      const r1 = earthR_scene, r2 = destR_AU * 10
      const a  = (r1 + r2) / 2
      const c  = (r2 - r1) / 2
      const b  = Math.sqrt(Math.max(0, a ** 2 - c ** 2))

      const N = 200
      const arcPoints: THREE.Vector3[] = []
      for (let i = 0; i <= N; i++) {
        const t  = (i / N) * Math.PI
        const xl = -c + a * Math.cos(t)
        const zl =  b * Math.sin(t)
        arcPoints.push(new THREE.Vector3(
          xl * Math.cos(earthAngle) - zl * Math.sin(earthAngle), 0,
          xl * Math.sin(earthAngle) + zl * Math.cos(earthAngle)
        ))
      }

      const curve   = new THREE.CatmullRomCurve3(arcPoints)
      const tubeGeo = new THREE.TubeGeometry(curve, 150, 0.22, 5, false)
      const tube    = new THREE.Mesh(tubeGeo, new THREE.MeshBasicMaterial({
        color: 0x00e5ff, transparent: true, opacity: 0.22,
        blending: THREE.AdditiveBlending, depthWrite: false,
      }))
      scene.add(tube)

      const lineGeo = new THREE.BufferGeometry().setFromPoints(arcPoints)
      const lineMat = new THREE.LineDashedMaterial({ color: 0x00e5ff, dashSize: 5, gapSize: 3 })
      const line    = new THREE.Line(lineGeo, lineMat)
      line.computeLineDistances()
      scene.add(line)

      const particles: THREE.Sprite[] = []
      for (let i = 0; i < 8; i++) {
        const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
          map: cyanGlowForArc, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false,
        }))
        sprite.scale.set(2.4, 2.4, 1)
        scene.add(sprite)
        particles.push(sprite)
      }

      const originPulse = new THREE.Sprite(new THREE.SpriteMaterial({
        map: makeColorGlow(100, 200, 255), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false,
      }))
      originPulse.scale.set(5, 5, 1)
      scene.add(originPulse)

      const destPulse = new THREE.Sprite(new THREE.SpriteMaterial({
        map: cyanGlowForArc, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false,
      }))
      destPulse.scale.set(5, 5, 1)
      scene.add(destPulse)

      journeyArcRef.current = { line, tube, particles, arcPoints, originPulse, destPulse, destPlanetId: destPlanet.id }

      const destPos   = planetGroups.get(destPlanet.id)!.position
      const destAngle = Math.atan2(destPos.z, destPos.x)
      setJourneyResultRef.current(calcHohmann(earthR_AU, destR_AU, earthAngle, destAngle))
    }

    function clearJourneyArc() {
      if (!journeyArcRef.current) return
      const { line, tube, particles, originPulse, destPulse } = journeyArcRef.current
      scene.remove(line, tube, originPulse, destPulse)
      line.geometry.dispose(); tube.geometry.dispose()
      for (const p of particles) { scene.remove(p); (p.material as THREE.SpriteMaterial).dispose() }
      ;(originPulse.material as THREE.SpriteMaterial).dispose()
      ;(destPulse.material as THREE.SpriteMaterial).dispose()
      journeyArcRef.current = null
    }

    ;(mount as HTMLDivElement & { __buildArc?: (p: Planet) => void }).__buildArc = buildJourneyArc
    ;(mount as HTMLDivElement & { __clearArc?: () => void }).__clearArc = clearJourneyArc

    // ── Raycaster / Click ─────────────────────────────────────────────────
    const raycaster = new THREE.Raycaster()

    function onClick(e: MouseEvent) {
      const rect  = mount.getBoundingClientRect()
      const mouse = new THREE.Vector2(
        ((e.clientX - rect.left) / rect.width)  * 2 - 1,
        -((e.clientY - rect.top)  / rect.height) * 2 + 1
      )
      raycaster.setFromCamera(mouse, camera)

      if (journeyModeRef.current) {
        const hits = raycaster.intersectObjects(planetMeshes)
        if (hits.length > 0) {
          const planet = meshToPlanet.get(hits[0].object as THREE.Mesh)!
          if (planet.id === 'earth') return
          setJourneyDestRef.current(planet)
          buildJourneyArc(planet)
        }
        return
      }

      const planetHits = raycaster.intersectObjects(planetMeshes)
      if (planetHits.length > 0) {
        const planet = meshToPlanet.get(planetHits[0].object as THREE.Mesh)!
        setSelectedPlanetRef.current(planet)
        setMissionFocusRef.current(null)
        setAsteroidFocusRef.current(null)
        if (!compareModeRef.current) {
          // In compare mode keep camera fixed on the lineup
          freeLookRef.current = false; setFreeLookRef.current(false)
          followRef.current = { id: planet.id, offset: new THREE.Vector3(0, planet.radius * 1.5, planet.radius * 4) }
        }
        return
      }

      // Asteroids (checked before missions so they don't fight near Earth)
      if (showAsteroidsRef.current && asteroidMeshesRef.current.length > 0) {
        const asteroidHits = raycaster.intersectObjects(asteroidMeshesRef.current)
        if (asteroidHits.length > 0) {
          const asteroid = asteroidMeshMap.current.get(asteroidHits[0].object as THREE.Mesh)
          if (asteroid) {
            setAsteroidFocusRef.current(asteroid)
            setSelectedPlanetRef.current(null)
            setMissionFocusRef.current(null)
            freeLookRef.current = false; setFreeLookRef.current(false)
            // Keep camera near Earth — asteroids orbit close to it
            followRef.current = { id: 'earth', offset: new THREE.Vector3(0, 5, 14) }
            return
          }
        }
      }

      if (showMissionsRef.current) {
        const missionHits = raycaster.intersectObjects(missionMeshes)
        if (missionHits.length > 0) {
          const mission  = meshToMission.get(missionHits[0].object as THREE.Mesh)!
          const earthPos = realPositions.current.get('earth')
          const mPos     = missionPositions.current.get(mission.id)
          const distAU   = earthPos && mPos ? earthPos.distanceTo(mPos) / 10 : undefined
          setMissionFocusRef.current({ mission, distAU })
          setSelectedPlanetRef.current(null)
          setAsteroidFocusRef.current(null)
          freeLookRef.current = false; setFreeLookRef.current(false)
          // For planet-orbiting missions, follow the parent planet so the camera
          // doesn't get left behind as the planet continues its orbit.
          if (mission.parentPlanetId) {
            const parent = PLANETS.find(p => p.id === mission.parentPlanetId)!
            followRef.current = { id: parent.id, offset: new THREE.Vector3(0, parent.radius * 2, parent.radius * 5) }
          } else {
            followRef.current = null; focusTargetRef.current = null
          }
        }
      }
    }
    renderer.domElement.addEventListener('click', onClick)

    // ── Zoom-to-cursor in free look mode ──────────────────────────────────
    function onWheel(e: WheelEvent) {
      if (!freeLookRef.current) return
      e.preventDefault()
      const rect = renderer.domElement.getBoundingClientRect()
      const ndcX =  ((e.clientX - rect.left)  / rect.width)  * 2 - 1
      const ndcY = -((e.clientY - rect.top)   / rect.height) * 2 + 1
      const dir = new THREE.Vector3(ndcX, ndcY, 0.5).unproject(camera).sub(camera.position).normalize()
      const dist = camera.position.distanceTo(controls.target)
      const step = dist * 0.03 * (e.deltaY > 0 ? 1 : -1)
      camera.position.addScaledVector(dir, step)
      controls.target.addScaledVector(dir, step)
    }
    renderer.domElement.addEventListener('wheel', onWheel, { passive: false })

    // ── Horizons fetch ────────────────────────────────────────────────────
    function signalReady() {
      if (onReadyCalledRef.current) return
      onReadyCalledRef.current = true
      onStatusRef.current?.('Ready')
      onReadyRef.current?.()
    }

    const today = new Date().toISOString().slice(0, 10)
    onStatusRef.current?.('Fetching planet positions…')
    // Fetch planets first (sequential, 200ms apart) so the Live indicator can
    // flip as soon as real positions arrive, without waiting for spacecraft.
    fetchPlanetPositions(today).then(positions => {
      let planetHits = 0
      for (const planet of PLANETS) {
        if (planet.horizonsId === null) continue
        const pos = positions.get(planet.horizonsId)
        if (!pos) continue
        planetHits++
        const scenePos = new THREE.Vector3(pos.x * 10, pos.z * 10, -pos.y * 10)
        realPositions.current.set(planet.id, scenePos)
        // Offset by current simTime so the planet appears at exactly the Horizons
        // position right now, with no discontinuity in the orbital animation.
        // angle(t) = adjustedAngle + t × speed  →  at t=simTime: = horizonsAngle ✓
        const horizonsAngle = Math.atan2(scenePos.z, scenePos.x)
        initialAnglesRef.current.set(planet.id, horizonsAngle - simTimeRef.current * planet.orbitSpeed)
      }
      if (planetHits === 0) {
        console.error('[Horizons] initial fetch returned no planet positions — all requests failed')
      } else {
        console.log(`[Horizons] loaded ${planetHits} planet positions`)
        horizonsLoadedRef.current = true
        setHorizonsLoaded(true)
      }
      signalReady()
      // Fetch spacecraft after planets succeed, with an extra 400ms head-start gap
      return new Promise<void>(res => setTimeout(res, 400))
    }).then(() => fetchMissionPositions(today)).then(positions => {
      for (const mission of MISSIONS) {
        if (!mission.horizonsId) continue
        const pos = positions.get(mission.horizonsId)
        if (!pos) continue
        missionPositions.current.set(mission.id, new THREE.Vector3(pos.x * 10, pos.z * 10, -pos.y * 10))
      }
    }).catch((err) => {
      console.error('[Horizons] initial fetch failed:', err)
      signalReady()
    })

    // Safety timeout — signal ready after 10s regardless
    const readyTimeout = setTimeout(signalReady, 10_000)

    // ── Animation loop ────────────────────────────────────────────────────
    let animId: number

    function animate() {
      animId = requestAnimationFrame(animate)

      // ── Delta time + simulation clock ──────────────────────────────────
      const realNow   = performance.now() * 0.001
      const realDelta = Math.min(realNow - lastFrameTimeRef.current, 0.1) // cap at 100 ms
      lastFrameTimeRef.current = realNow
      if (!pausedRef.current) {
        simTimeRef.current += realDelta * timeScaleRef.current
      }
      const t = simTimeRef.current  // simulation time (affected by speed/pause)

      // ── Compare mode lerp progress ───────────────────────────────────────
      if (compareModeRef.current) {
        compareLerpRef.current = Math.min(1, compareLerpRef.current + realDelta * 0.7)
      } else if (compareLerpRef.current > 0) {
        compareLerpRef.current = Math.max(0, compareLerpRef.current - realDelta * 1.1)
      }
      const compareT    = compareLerpRef.current
      const compareEase = compareT > 0 ? 1 - Math.pow(1 - Math.min(compareT, 1), 3) : 0

      // Hide orbit rings + asteroids while in compare view
      for (const ring of orbitRingsRef.current) ring.visible = compareT < 0.15
      if (compareT > 0.1) for (const g of asteroidGroupsRef.current) g.visible = false

      // Update planet positions — orbit from Horizons-derived initial angle when available
      for (const planet of PLANETS) {
        const group = planetGroups.get(planet.id)!

        // Compute orbital position
        let orbX = 0, orbZ = 0
        if (planet.orbitRadius > 0) {
          if (horizonsLoadedRef.current && initialAnglesRef.current.has(planet.id)) {
            const angle = initialAnglesRef.current.get(planet.id)! + t * planet.orbitSpeed
            orbX = Math.cos(angle) * planet.orbitRadius
            orbZ = Math.sin(angle) * planet.orbitRadius
          } else {
            orbX = Math.cos(t * planet.orbitSpeed) * planet.orbitRadius
            orbZ = Math.sin(t * planet.orbitSpeed) * planet.orbitRadius
          }
        }

        // Apply compare-mode lerp (planets fly to size-lineup positions + rescale)
        if (compareT > 0 && compareTargetsRef.current?.has(planet.id)) {
          const ct = compareTargetsRef.current.get(planet.id)!
          group.position.x = THREE.MathUtils.lerp(orbX, ct.pos.x, compareEase)
          group.position.y = THREE.MathUtils.lerp(0,    ct.pos.y, compareEase)
          group.position.z = THREE.MathUtils.lerp(orbZ, ct.pos.z, compareEase)
          const s = THREE.MathUtils.lerp(1, ct.scaleVal, compareEase)
          group.scale.set(s, s, s)
        } else {
          group.position.x = orbX
          group.position.z = orbZ
          group.scale.set(1, 1, 1)
        }

        // Rotation: scale per-frame value by real delta × timeScale (normalised to 60 fps baseline)
        ;(group.children[0] as THREE.Mesh).rotation.y +=
          planet.rotationSpeed * realDelta * 60 * timeScaleRef.current
      }

      // ── Compare labels: project planet centers to screen space ───────────
      if (compareT > 0.35 && compareTargetsRef.current) {
        const cw = mount.clientWidth, ch = mount.clientHeight
        const newLabels: CompareLabel[] = []
        for (const cmpId of COMPARE_IDS) {
          const cmpPlanet = PLANETS.find(p => p.id === cmpId)!
          const cmpGroup  = planetGroups.get(cmpId)!
          const ct        = compareTargetsRef.current.get(cmpId)!
          const scaleV    = THREE.MathUtils.lerp(1, ct.scaleVal, compareEase)
          const compR     = scaleV * cmpPlanet.radius
          const worldPt   = cmpGroup.position.clone()
          worldPt.y      -= compR + 1.2   // just below the sphere
          const proj      = worldPt.project(camera)
          if (proj.z >= 1) continue        // behind camera — skip
          newLabels.push({
            id: cmpId,
            sx: (proj.x + 1) / 2 * cw,
            sy: (1 - proj.y) / 2 * ch,
          })
        }
        compareLabelDataRef.current = newLabels
      } else {
        compareLabelDataRef.current = []
      }

      // Update mission markers
      const vis = showMissionsRef.current
      for (const obj of missionObjectsRef.current) obj.visible = vis
      for (const lbl of missionLabelsRef.current)  lbl.visible = vis

      if (vis) {
        // ── Deep-space missions ─────────────────────────────────────────
        for (const [id, group] of deepSpaceGroups) {
          const mission = MISSIONS.find(m => m.id === id)!
          const horizPos = missionPositions.current.get(id)
          let actual: THREE.Vector3 | null = null

          if (horizPos) {
            actual = horizPos
          } else if (deepSpaceFallbackParent.has(id)) {
            const parentId  = deepSpaceFallbackParent.get(id)!
            const parentPos = planetGroups.get(parentId)!.position
            // Offset slightly from parent so it's visible (rotate by mission index)
            const angle = (MISSIONS.indexOf(mission) * 1.1)
            actual = parentPos.clone().add(new THREE.Vector3(
              Math.cos(angle) * 3, 0.5, Math.sin(angle) * 3
            ))
          } else {
            const fb = fallbackScenePos(mission)
            if (fb) actual = fb
          }

          if (actual) {
            // Store the real (uncapped) position for HUD computation
            deepSpaceActualPos.current.set(id, actual.clone())
            // Cap visual position inside the milky-way sphere
            const dist = actual.length()
            if (dist > FAR_VIS_CAP) {
              group.position.copy(actual.clone().normalize().multiplyScalar(FAR_VIS_CAP))
            } else {
              group.position.copy(actual)
            }
            group.visible = vis
          } else {
            group.visible = false
          }
          group.rotation.y += 0.015
        }

        // ── Surface / orbit missions ────────────────────────────────────
        const L2_OFFSET = 3.5  // scene units — exaggerated for visibility
        for (const { mesh, planetId, isL2 } of surfaceFollowers) {
          const planet  = PLANETS.find(p => p.id === planetId)!
          const pGroup  = planetGroups.get(planetId)!
          const pPos    = pGroup.position

          if (isL2) {
            // Position JWST at Earth's anti-sun L2 offset
            const antiSun = pPos.clone().normalize()
            mesh.position.copy(pPos).addScaledVector(antiSun, planet.radius + L2_OFFSET)
          } else {
            mesh.position.copy(pPos)
          }
        }
      }

      // Asteroid visibility + Earth-follow
      const asteroidVis  = showAsteroidsRef.current
      const earthPos3    = planetGroups.get('earth')!.position
      for (const g of asteroidGroupsRef.current) {
        g.visible = asteroidVis
        if (asteroidVis && g.userData.earthOffset) {
          g.position.copy(earthPos3).add(g.userData.earthOffset as THREE.Vector3)
        }
      }

      // Journey arc animation
      if (journeyArcRef.current) {
        const { line, particles, arcPoints, originPulse, destPulse, destPlanetId } = journeyArcRef.current
        ;(line.material as any).dashOffset -= 0.10  // eslint-disable-line @typescript-eslint/no-explicit-any
        // Arc animations use wall-clock time so they feel alive even when paused
        for (let i = 0; i < particles.length; i++) {
          const frac = ((realNow * 0.18 + i / particles.length) % 1)
          const idx  = Math.min(Math.floor(frac * arcPoints.length), arcPoints.length - 1)
          particles[i].position.copy(arcPoints[idx])
        }
        const ep = planetGroups.get('earth')!.position
        originPulse.position.set(ep.x, ep.y, ep.z)
        const s1 = 1 + 0.35 * Math.sin(realNow * 2.5)
        originPulse.scale.set(5 * s1, 5 * s1, 1)
        const dp = planetGroups.get(destPlanetId)!.position
        destPulse.position.set(dp.x, dp.y, dp.z)
        const s2 = 1 + 0.35 * Math.sin(realNow * 2.5 + Math.PI)
        destPulse.scale.set(5 * s2, 5 * s2, 1)
      }

      // Label fade: hide pill labels in compare mode; fade near followed planet otherwise
      if (compareT > 0.25) {
        for (const div of labelDivsRef.current) div.style.opacity = '0'
      } else if (followRef.current) {
        const pPos    = planetGroups.get(followRef.current.id)!.position
        const dist    = camera.position.distanceTo(pPos)
        const opacity = Math.min(1, Math.max(0, (dist - 8) / 20)) * (1 - compareT / 0.25)
        for (const div of labelDivsRef.current) div.style.opacity = String(opacity)
      } else {
        const fade = 1 - compareT / 0.25
        for (const div of labelDivsRef.current) div.style.opacity = String(fade)
      }

      // ── Camera follow / focus lerp — skipped in free look ──────────────
      if (!freeLookRef.current) {
        if (followRef.current) {
          const planetPos = planetGroups.get(followRef.current.id)!.position
          focusTargetRef.current = {
            camPos: planetPos.clone().add(followRef.current.offset),
            lookAt: planetPos.clone(),
          }
        }
      }

      if (flyInActiveRef.current) {
        // ── Intro fly-in: ease camera from FLY_IN_START to INITIAL_CAM ──
        const elapsed = (performance.now() - flyInStartRef.current) / 1000
        const p     = Math.min(1, elapsed / 3)
        const ease  = 1 - Math.pow(1 - p, 3)   // ease-out cubic
        camera.position.lerpVectors(FLY_IN_START, INITIAL_CAM, ease)
        camera.lookAt(INITIAL_LOOK)              // always face the Sun
        if (p >= 1) {
          flyInActiveRef.current = false
          camera.position.copy(INITIAL_CAM)
          controls.target.copy(INITIAL_LOOK)
          controls.enabled = true
          controls.update()
        }
      } else {
        if (compareT > 0.01 && compareCamRef.current) {
          // Compare mode: fixed camera framing the size lineup
          camera.position.lerp(compareCamRef.current.camPos, 0.04)
          controls.target.lerp(compareCamRef.current.lookAt, 0.04)
          controls.enablePan  = false
          controls.enableZoom = false
        } else {
          if (!freeLookRef.current && focusTargetRef.current) {
            camera.position.lerp(focusTargetRef.current.camPos, 0.05)
            controls.target.lerp(focusTargetRef.current.lookAt, 0.05)
          }
          controls.enablePan  = freeLookRef.current
          controls.enableZoom = !freeLookRef.current
        }
        controls.update()
      }

      composer.render()                  // bloom + tone-map → screen
      labelRenderer.render(scene, camera) // HTML labels rendered on top

      // ── Mission label collision detection (throttled to every 3 frames) ──
      frameCountRef.current++
      const vis2 = showMissionsRef.current
      if (vis2 && frameCountRef.current % 3 === 0 && missionLabelMetaRef.current.length > 0) {
        const mountRect = mount.getBoundingClientRect()
        const svgEl = svgRef.current
        // Collect planet label screen rects (they take priority)
        const planetRects = labelDivsRef.current.map(div => {
          const r = div.getBoundingClientRect()
          return r.width > 0 ? {
            cx: r.left + r.width  / 2 - mountRect.left,
            cy: r.top  + r.height / 2 - mountRect.top,
            hw: r.width / 2, hh: r.height / 2,
          } : null
        }).filter(Boolean) as { cx: number; cy: number; hw: number; hh: number }[]

        if (svgEl) svgEl.innerHTML = ''

        for (const meta of missionLabelMetaRef.current) {
          const wRect = meta.wrapper.getBoundingClientRect()
          if (wRect.width === 0) { meta.inner.style.transform = ''; continue }
          const anchorX = wRect.left + wRect.width  / 2 - mountRect.left
          const anchorY = wRect.top  + wRect.height / 2 - mountRect.top

          let ox = 0, oy = 0
          for (const pR of planetRects) {
            const dx = anchorX - pR.cx
            const dy = anchorY - pR.cy
            const dist = Math.hypot(dx, dy)
            // Minimum distance: sum of half-widths + padding
            const minDist = pR.hw + wRect.width / 2 + 8
            if (dist < minDist && dist > 0.5) {
              const push = (minDist - dist)
              ox += (dx / dist) * push
              oy += (dy / dist) * push
            }
          }

          if (Math.abs(ox) > 2 || Math.abs(oy) > 2) {
            meta.inner.style.transform = `translate(${ox.toFixed(1)}px, ${oy.toFixed(1)}px)`
            if (svgEl) {
              const line = document.createElementNS('http://www.w3.org/2000/svg', 'line')
              line.setAttribute('x1', anchorX.toFixed(1))
              line.setAttribute('y1', anchorY.toFixed(1))
              line.setAttribute('x2', (anchorX + ox).toFixed(1))
              line.setAttribute('y2', (anchorY + oy).toFixed(1))
              line.setAttribute('stroke', 'rgba(255,153,68,0.5)')
              line.setAttribute('stroke-width', '1')
              svgEl.appendChild(line)
            }
          } else {
            meta.inner.style.transform = ''
          }
        }
      } else if (!vis2) {
        if (svgRef.current) svgRef.current.innerHTML = ''
        for (const meta of missionLabelMetaRef.current) meta.inner.style.transform = ''
      }
    }
    animate()

    // ── Resize ────────────────────────────────────────────────────────────
    function onResize() {
      const nw = mount.clientWidth, nh = mount.clientHeight
      camera.aspect = nw / nh
      camera.updateProjectionMatrix()
      renderer.setSize(nw, nh)
      composer.setSize(nw, nh)
      labelRenderer.setSize(nw, nh)
    }
    window.addEventListener('resize', onResize)

    ;(mount as HTMLDivElement & { __resetCamera?: () => void }).__resetCamera = () => {
      followRef.current = null
      focusTargetRef.current = { camPos: INITIAL_CAM.clone(), lookAt: INITIAL_LOOK.clone() }
      setTimeout(() => { focusTargetRef.current = null; controls.target.copy(INITIAL_LOOK) }, 1500)
    }
    ;(mount as HTMLDivElement & { __flyToEvent?: (e: SpaceEvent) => void }).__flyToEvent = (event: SpaceEvent) => {
      // sim-time units per real day (Earth: 2π per 365.25 days at orbitSpeed 0.029)
      const SIM_PER_DAY = (2 * Math.PI) / (0.029 * 365.25)
      const daysFromNow = Math.max(0, (event.date.getTime() - Date.now()) / 86_400_000)
      const tEvent = simTimeRef.current + daysFromNow * SIM_PER_DAY

      // Compute a planet's XZ position at a given sim time
      const getPos = (id: string): THREE.Vector3 => {
        const p = PLANETS.find(pp => pp.id === id)!
        const angle = (initialAnglesRef.current.get(id) ?? 0) + tEvent * p.orbitSpeed
        return new THREE.Vector3(p.orbitRadius * Math.cos(angle), 0, p.orbitRadius * Math.sin(angle))
      }

      followRef.current = null
      let camPos: THREE.Vector3
      let lookAt: THREE.Vector3

      if (event.type === 'conjunction' && event.planetIds && event.planetIds.length >= 2) {
        const posA = getPos(event.planetIds[0])
        const posB = getPos(event.planetIds[1])
        const mid  = posA.clone().add(posB).multiplyScalar(0.5)
        const sep  = posA.distanceTo(posB)
        const d    = Math.max(sep * 4, 35)
        // Perpendicular to the line joining the planets (in XZ plane)
        const diff = posA.clone().sub(posB).normalize()
        const perp = new THREE.Vector3(-diff.z, 0, diff.x)
        camPos = mid.clone().addScaledVector(perp, d * 0.7).add(new THREE.Vector3(0, d * 0.4, 0))
        lookAt = mid.clone()

      } else if (event.type === 'opposition' && event.planetIds && event.planetIds.length >= 1) {
        const earthPos  = getPos('earth')
        const planetPos = getPos(event.planetIds[0])
        // Camera: above & beside Earth, looking toward the opposition planet
        const toPlanet = planetPos.clone().sub(earthPos).normalize()
        const side     = new THREE.Vector3(-toPlanet.z, 0, toPlanet.x)
        const d        = Math.max(earthPos.length() * 0.3, 30)
        camPos = earthPos.clone().addScaledVector(side, d * 0.5).add(new THREE.Vector3(0, d * 0.7, 0))
        lookAt = planetPos.clone()

      } else if (event.type === 'eclipse') {
        // Frame the Sun–Earth line from the side
        const earthPos = getPos('earth')
        const earthDir = earthPos.clone().normalize()
        const perp     = new THREE.Vector3(-earthDir.z, 0, earthDir.x)
        camPos = earthPos.clone().addScaledVector(perp, 30).add(new THREE.Vector3(0, 20, 0))
        lookAt = earthPos.clone().multiplyScalar(0.4) // midway between Earth and Sun

      } else {
        // meteor-shower, iss-pass: nice outside view of Earth
        const earthPos  = getPos('earth')
        const earthDir  = earthPos.clone().normalize()
        const perp      = new THREE.Vector3(-earthDir.z, 0, earthDir.x)
        camPos = earthPos.clone()
          .addScaledVector(perp, 18)
          .addScaledVector(earthDir.clone().negate(), 8)
          .add(new THREE.Vector3(0, 22, 0))
        lookAt = earthPos.clone()
      }

      focusTargetRef.current = { camPos, lookAt }
      setTimeout(() => { focusTargetRef.current = null }, 2500)
    }

    return () => {
      cancelAnimationFrame(animId)
      clearTimeout(readyTimeout)
      renderer.domElement.removeEventListener('click', onClick)
      renderer.domElement.removeEventListener('wheel', onWheel)
      window.removeEventListener('resize', onResize)
      controls.dispose(); renderer.dispose()
      mount.removeChild(renderer.domElement)
      mount.removeChild(labelRenderer.domElement)
      missionObjectsRef.current = []; missionLabelsRef.current = []
      missionLabelMetaRef.current = []; labelDivsRef.current = []
      orbitRingsRef.current = []
      cameraRef.current = null; controlsRef.current = null
    }
  }, [])

  async function handleDateApply(date: string) {
    if (!date) return
    setDateLoading(true)
    setDateError(null)
    try {
      const positions = await fetchAllPositions(date)
      // Update planet real positions + re-derive initial orbital angles
      let planetHits = 0
      for (const planet of PLANETS) {
        if (planet.horizonsId === null) continue
        const pos = positions.get(planet.horizonsId)
        if (!pos) continue
        planetHits++
        const scenePos = new THREE.Vector3(pos.x * 10, pos.z * 10, -pos.y * 10)
        realPositions.current.set(planet.id, scenePos)
        const horizonsAngle = Math.atan2(scenePos.z, scenePos.x)
        initialAnglesRef.current.set(planet.id, horizonsAngle - simTimeRef.current * planet.orbitSpeed)
      }
      if (planetHits === 0) throw new Error('Horizons returned no planet positions — all requests failed')
      // Update mission positions
      for (const mission of MISSIONS) {
        if (!mission.horizonsId) continue
        const pos = positions.get(mission.horizonsId)
        if (!pos) continue
        missionPositions.current.set(mission.id, new THREE.Vector3(pos.x * 10, pos.z * 10, -pos.y * 10))
      }
      horizonsLoadedRef.current = true
      setHorizonsLoaded(true)
    } catch {
      setDateError('Fetch failed — check connection')
    } finally {
      setDateLoading(false)
    }
  }

  function handlePlanetClose() {
    setSelectedPlanet(null)
    ;(mountRef.current as HTMLDivElement & { __resetCamera?: () => void })?.__resetCamera?.()
  }
  function handleMissionClose() {
    setMissionFocus(null)
    followRef.current = null
    focusTargetRef.current = null
  }

  function handleStartJourney() {
    setJourneyMode(true); setJourneyDest(null); setJourneyResult(null)
    setSelectedPlanet(null)
    followRef.current = null
    focusTargetRef.current = { camPos: INITIAL_CAM.clone(), lookAt: INITIAL_LOOK.clone() }
    setTimeout(() => { focusTargetRef.current = null }, 1500)
  }
  function handleCancelJourney() {
    setJourneyMode(false); setJourneyDest(null); setJourneyResult(null)
    ;(mountRef.current as HTMLDivElement & { __clearArc?: () => void })?.__clearArc?.()
  }

  async function handleOpenEvents() {
    setShowEventsPanel(true)
    setEventsLoading(true)
    const today = new Date()
    try {
      const events = await computeAllEvents(
        PLANETS,
        initialAnglesRef.current,
        simTimeRef.current,
        today,
        undefined,
      )
      setEventsData(events)
    } finally {
      setEventsLoading(false)
    }
  }

  function handleRequestISS() {
    setIssStatus('loading')
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          const today = new Date()
          const issEvents = await computeAllEvents(
            PLANETS,
            initialAnglesRef.current,
            simTimeRef.current,
            today,
            { lat: pos.coords.latitude, lon: pos.coords.longitude },
          )
          setEventsData(issEvents)
          setIssStatus('ok')
        } catch {
          setIssStatus('error')
        }
      },
      () => setIssStatus('denied'),
    )
  }

  function handleFlyTo(event: SpaceEvent) {
    ;(mountRef.current as HTMLDivElement & { __flyToEvent?: (e: SpaceEvent) => void })?.__flyToEvent?.(event)
    setFreeLook(false)
  }

  // ── Styles ────────────────────────────────────────────────────────────
  const btnBase: React.CSSProperties = {
    backdropFilter: 'blur(8px)', WebkitBackdropFilter: 'blur(8px)',
    borderRadius: '8px', cursor: 'pointer', fontSize: '12px',
    fontFamily: "-apple-system,'SF Pro Text',Inter,system-ui,sans-serif",
    fontWeight: 600, letterSpacing: '0.06em', textTransform: 'uppercase',
    display: 'flex', alignItems: 'center', gap: '7px', padding: '8px 14px',
  }
  const toggleBtnStyle: React.CSSProperties = {
    ...btnBase, position: 'absolute', top: '24px', right: '24px',
    background: showMissions ? 'rgba(0,229,255,0.15)' : 'rgba(255,255,255,0.07)',
    border: `1px solid ${showMissions ? 'rgba(0,229,255,0.5)' : 'rgba(255,255,255,0.2)'}`,
    color: showMissions ? '#00e5ff' : 'rgba(255,255,255,0.6)', zIndex: 100,
  }
  const journeyBtnStyle: React.CSSProperties = {
    ...btnBase, position: 'absolute', top: '66px', right: '24px',
    background: journeyMode ? 'rgba(0,229,255,0.18)' : 'rgba(255,255,255,0.07)',
    border: `1px solid ${journeyMode ? 'rgba(0,229,255,0.6)' : 'rgba(255,255,255,0.2)'}`,
    color: journeyMode ? '#00e5ff' : 'rgba(255,255,255,0.6)', zIndex: 100,
  }
  const asteroidsBtnStyle: React.CSSProperties = {
    ...btnBase,
    background: showAsteroids ? 'rgba(255,180,60,0.15)' : 'rgba(255,255,255,0.07)',
    border: `1px solid ${showAsteroids ? 'rgba(255,180,60,0.5)' : 'rgba(255,255,255,0.2)'}`,
    color: showAsteroids ? '#ffb43c' : 'rgba(255,255,255,0.6)', zIndex: 100,
  }
  const freeLookBtnStyle: React.CSSProperties = {
    ...btnBase, position: 'absolute', top: '150px', right: '24px',
    background: freeLook ? 'rgba(255,180,60,0.15)' : 'rgba(255,255,255,0.07)',
    border: `1px solid ${freeLook ? 'rgba(255,180,60,0.5)' : 'rgba(255,255,255,0.2)'}`,
    color: freeLook ? '#ffb43c' : 'rgba(255,255,255,0.6)', zIndex: 100,
  }
  const resetViewBtnStyle: React.CSSProperties = {
    ...btnBase, position: 'absolute', top: '192px', right: '24px',
    background: 'rgba(255,255,255,0.07)',
    border: '1px solid rgba(255,255,255,0.2)',
    color: 'rgba(255,255,255,0.6)', zIndex: 100,
  }
  const compareBtnStyle: React.CSSProperties = {
    ...btnBase, position: 'absolute', top: '276px', right: '24px',
    background: compareMode ? 'rgba(100,200,255,0.15)' : 'rgba(255,255,255,0.07)',
    border: `1px solid ${compareMode ? 'rgba(100,200,255,0.5)' : 'rgba(255,255,255,0.2)'}`,
    color: compareMode ? '#64c8ff' : 'rgba(255,255,255,0.6)', zIndex: 100,
  }
  const calendarBtnStyle: React.CSSProperties = {
    ...btnBase, position: 'absolute', top: '234px', right: '24px',
    background: showEventsPanel ? 'rgba(255,180,60,0.15)' : 'rgba(255,255,255,0.07)',
    border: `1px solid ${showEventsPanel ? 'rgba(255,180,60,0.5)' : 'rgba(255,255,255,0.2)'}`,
    color: showEventsPanel ? '#ffb43c' : 'rgba(255,255,255,0.6)', zIndex: 100,
  }

  const hazardCount = asteroids.filter(a => a.isHazardous).length

  // ── Derived display values ──────────────────────────────────────────────
  const timeScale    = Math.pow(10, (sliderVal - 30) / 25)
  const scaleDisplay = timeScale < 10
    ? timeScale.toFixed(timeScale < 1 ? 2 : 1)
    : timeScale < 100 ? Math.round(timeScale).toString()
    : `${(timeScale / 1000).toFixed(1)}k`

  return (
    <div style={{ position: 'relative', width: '100vw', height: '100vh' }}>
      {/* Slider track + thumb styles — must live in a <style> tag */}
      <style>{`
        .apollo-slider {
          -webkit-appearance: none; appearance: none;
          width: 110px; height: 3px;
          background: rgba(255,255,255,0.18); border-radius: 2px; outline: none; cursor: pointer;
        }
        .apollo-slider::-webkit-slider-thumb {
          -webkit-appearance: none; width: 13px; height: 13px;
          border-radius: 50%; background: #00e5ff; cursor: pointer;
          box-shadow: 0 0 6px rgba(0,229,255,0.7);
        }
        .apollo-slider::-moz-range-thumb {
          width: 13px; height: 13px; border: none;
          border-radius: 50%; background: #00e5ff; cursor: pointer;
        }
        .apollo-date {
          color-scheme: dark;
          background: rgba(255,255,255,0.06);
          border: 1px solid rgba(255,255,255,0.15);
          border-radius: 6px; color: #fff; outline: none; cursor: pointer;
          font-size: 12px; padding: 4px 7px; letter-spacing: 0.02em;
          font-family: -apple-system,'SF Pro Text',Inter,system-ui,sans-serif;
        }
        .apollo-date:focus { border-color: rgba(0,229,255,0.55); }
        .apollo-spin { display: inline-block; animation: apollo-spin 0.9s linear infinite; }
        @keyframes apollo-spin { to { transform: rotate(360deg); } }
      `}</style>

      <div ref={mountRef} style={{ width: '100%', height: '100%' }} />

      {/* SVG overlay for mission label connecting lines */}
      <svg
        ref={svgRef}
        style={{
          position: 'absolute', inset: 0, width: '100%', height: '100%',
          pointerEvents: 'none', zIndex: 15, overflow: 'visible',
        }}
      />

      {/* Cinematic vignette — dark edges, transparent centre */}
      <div style={{
        position: 'absolute', inset: 0,
        background: 'radial-gradient(ellipse at 50% 50%, transparent 52%, rgba(0,0,0,0.58) 100%)',
        pointerEvents: 'none', zIndex: 5,
      }} />

      {/* Journey mode dim overlay */}
      {journeyMode && (
        <div style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,0.35)', pointerEvents: 'none', zIndex: 50 }} />
      )}

      {/* Journey mode destination prompt */}
      {journeyMode && !journeyDest && (
        <div style={{
          position: 'absolute', top: '50%', left: '50%', transform: 'translate(-50%,-50%)',
          background: 'rgba(6,10,22,0.85)', border: '1px solid rgba(0,229,255,0.3)',
          borderRadius: '12px', padding: '18px 28px', color: '#fff', textAlign: 'center',
          pointerEvents: 'none', zIndex: 150,
          fontFamily: "-apple-system,'SF Pro Text',Inter,system-ui,sans-serif",
          backdropFilter: 'blur(14px)', WebkitBackdropFilter: 'blur(14px)',
        }}>
          <div style={{ fontSize: '11px', color: '#00e5ff', fontWeight: 700, letterSpacing: '0.1em', textTransform: 'uppercase', marginBottom: '6px' }}>
            Journey Planning Mode
          </div>
          <div style={{ fontSize: '15px', fontWeight: 500 }}>Click any planet to set your destination</div>
          <div style={{ fontSize: '11px', color: 'rgba(255,255,255,0.4)', marginTop: '6px' }}>Origin: Earth</div>
        </div>
      )}

      {/* Off-screen HUD indicators for far missions */}
      {showMissions && hudItems.map(item => item.offScreen && (
        <div
          key={item.id}
          onClick={() => {
            const mission = MISSIONS.find(m => m.id === item.id)
            if (mission) setMissionFocus({ mission, distAU: item.distAU })
          }}
          style={{
            position: 'absolute',
            left: item.ex,
            top: item.ey,
            transform: 'translate(-50%, -50%)',
            display: 'flex',
            alignItems: 'center',
            gap: '5px',
            background: 'rgba(0,229,255,0.10)',
            border: '1px solid rgba(0,229,255,0.35)',
            borderRadius: '8px',
            padding: '4px 9px',
            color: '#00e5ff',
            fontSize: '11px',
            fontFamily: "-apple-system,'SF Pro Text',Inter,system-ui,sans-serif",
            fontWeight: 600,
            letterSpacing: '0.04em',
            whiteSpace: 'nowrap',
            pointerEvents: 'auto',
            cursor: 'pointer',
            zIndex: 80,
            backdropFilter: 'blur(6px)',
            WebkitBackdropFilter: 'blur(6px)',
          }}
        >
          <span style={{
            display: 'inline-block',
            transform: `rotate(${item.arrowDeg}deg)`,
            fontSize: '10px',
          }}>▶</span>
          {item.name}
          <span style={{ color: 'rgba(0,229,255,0.55)', fontWeight: 400 }}>
            {item.distAU.toFixed(0)} AU
          </span>
        </div>
      ))}

      {/* Missions toggle */}
      <button style={toggleBtnStyle} onClick={() => setShowMissions(v => !v)}>
        <span style={{
          width: '7px', height: '7px',
          background: showMissions ? '#00e5ff' : 'rgba(255,255,255,0.3)',
          display: 'inline-block', transform: 'rotate(45deg)', borderRadius: '1px',
        }} />
        Missions
      </button>

      {/* Asteroids toggle */}
      <button
        style={{ ...asteroidsBtnStyle, position: 'absolute', top: '108px', right: '24px' }}
        onClick={() => {
          if (asteroidsError) {
            // Reset so the fetch useEffect will retry on next toggle-on
            setAsteroidsError(false)
            setAsteroids([])
          }
          setShowAsteroids(v => !v)
        }}
      >
        {/* Asteroid icon: small octahedron-ish dot */}
        <span style={{ fontSize: '13px', lineHeight: 1 }}>◆</span>
        {asteroidsLoading ? 'Loading…' : asteroidsError ? 'Retry' : 'Asteroids'}
        {/* Count badge or error badge */}
        {asteroidsError && (
          <span style={{
            marginLeft: '2px',
            background: 'rgba(255,80,80,0.7)',
            color: '#fff',
            borderRadius: '10px',
            padding: '1px 6px',
            fontSize: '10px',
            fontWeight: 700,
          }}>API err</span>
        )}
        {!asteroidsError && asteroids.length > 0 && (
          <span style={{
            marginLeft: '2px',
            background: hazardCount > 0 ? '#ff4444' : 'rgba(255,180,60,0.6)',
            color: '#fff',
            borderRadius: '10px',
            padding: '1px 6px',
            fontSize: '10px',
            fontWeight: 700,
            letterSpacing: '0.02em',
            lineHeight: 1.4,
          }}>
            {hazardCount > 0 ? `${hazardCount}⚠` : asteroids.length}
          </span>
        )}
      </button>

      {/* Free Look toggle */}
      <button
        style={freeLookBtnStyle}
        onClick={() => {
          if (!freeLook) {
            setFreeLook(true)
            followRef.current = null
            focusTargetRef.current = null
          } else {
            setFreeLook(false)
            ;(mountRef.current as HTMLDivElement & { __resetCamera?: () => void })?.__resetCamera?.()
          }
        }}
      >
        <span style={{ fontSize: '13px', lineHeight: 1 }}>◎</span>
        {freeLook ? 'Free Look' : 'Sun Lock'}
      </button>

      {/* Reset View button */}
      <button
        style={resetViewBtnStyle}
        onClick={() => {
          setFreeLook(false)
          ;(mountRef.current as HTMLDivElement & { __resetCamera?: () => void })?.__resetCamera?.()
        }}
      >
        ↩ Reset View
      </button>

      {/* Space Events Calendar button */}
      <button
        style={calendarBtnStyle}
        onClick={() => {
          if (showEventsPanel) {
            setShowEventsPanel(false)
          } else {
            handleOpenEvents()
          }
        }}
      >
        <span style={{ fontSize: '14px', lineHeight: 1 }}>📅</span>
        Events
      </button>

      {/* Compare Sizes button */}
      <button
        style={compareBtnStyle}
        onClick={() => {
          if (compareMode) {
            setCompareMode(false)
            ;(mountRef.current as HTMLDivElement & { __resetCamera?: () => void })?.__resetCamera?.()
          } else {
            setCompareMode(true)
            setFreeLook(false)
            setJourneyMode(false)
            ;(mountRef.current as HTMLDivElement & { __clearArc?: () => void })?.__clearArc?.()
            followRef.current = null
            focusTargetRef.current = null
          }
        }}
      >
        <span style={{ fontSize: '14px', lineHeight: 1 }}>⊙</span>
        Compare Sizes
      </button>

      {/* Plan a Journey button */}
      <button style={journeyBtnStyle} onClick={journeyMode ? handleCancelJourney : handleStartJourney}>
        <span style={{ fontSize: '14px', lineHeight: 1 }}>⟳</span>
        {journeyMode ? 'Cancel Journey' : 'Plan a Journey'}
      </button>

      {selectedPlanet && !journeyMode && (
        <PlanetInfoPanel planet={selectedPlanet} onClose={handlePlanetClose} />
      )}

      {missionFocus && !journeyMode && (
        <MissionInfoCard
          mission={missionFocus.mission}
          distAU={missionFocus.distAU}
          onClose={handleMissionClose}
        />
      )}

      {journeyDest && journeyResult && (
        <JourneyCard
          dest={journeyDest}
          result={journeyResult}
          onCancel={handleCancelJourney}
        />
      )}

      {asteroidFocus && !journeyMode && (
        <AsteroidInfoCard
          asteroid={asteroidFocus}
          onClose={() => setAsteroidFocus(null)}
        />
      )}

      {showEventsPanel && (
        <SpaceEventsPanel
          events={eventsData}
          loading={eventsLoading}
          issStatus={issStatus}
          onClose={() => setShowEventsPanel(false)}
          onFlyTo={handleFlyTo}
          onRequestISS={handleRequestISS}
        />
      )}

      {/* ── Size comparison overlay ────────────────────────────────────── */}
      {compareMode && (
        <SizeComparisonOverlay
          labels={compareLabels}
          onExit={() => {
            setCompareMode(false)
            ;(mountRef.current as HTMLDivElement & { __resetCamera?: () => void })?.__resetCamera?.()
          }}
        />
      )}

      {/* ── Time controls ──────────────────────────────────────────────── */}
      {!compareMode && <div style={{
        position: 'absolute', bottom: '28px', right: '28px',
        display: 'flex', flexDirection: 'column', gap: '10px',
        background: 'rgba(8,12,28,0.72)',
        border: '1px solid rgba(255,255,255,0.12)',
        borderRadius: '12px', padding: '12px 16px',
        backdropFilter: 'blur(14px)', WebkitBackdropFilter: 'blur(14px)',
        zIndex: 100, userSelect: 'none',
        fontFamily: "-apple-system,'SF Pro Text',Inter,system-ui,sans-serif",
      }}>
        <style>{`
          @keyframes horizons-live-pulse {
            0%, 100% { opacity: 1; }
            50%       { opacity: 0.4; }
          }
        `}</style>

        {/* ── Date picker row ── */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <span style={{ fontSize: '11px', color: 'rgba(255,255,255,0.4)', letterSpacing: '0.06em', textTransform: 'uppercase' }}>Date</span>
          <input
            type="date"
            className="apollo-date"
            value={dateStr}
            min="1962-01-01"
            max="2099-12-31"
            onChange={e => setDateStr(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter') handleDateApply(dateStr) }}
          />
          <button
            onClick={() => handleDateApply(dateStr)}
            disabled={dateLoading}
            title="Fetch positions for this date"
            style={{
              background: dateLoading ? 'rgba(0,229,255,0.08)' : 'rgba(0,229,255,0.14)',
              border: '1px solid rgba(0,229,255,0.35)',
              borderRadius: '6px', color: '#00e5ff',
              cursor: dateLoading ? 'default' : 'pointer',
              fontSize: '13px', padding: '3px 9px', lineHeight: 1,
              opacity: dateLoading ? 0.6 : 1,
            }}
          >
            {dateLoading ? <span className="apollo-spin">⟳</span> : '→'}
          </button>
          {dateError
            ? <span style={{ fontSize: '11px', color: '#ff6b6b' }}>{dateError}</span>
            : <span style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
                <span style={{
                  width: '6px', height: '6px', borderRadius: '50%',
                  background: horizonsLoaded ? '#4eff9e' : 'rgba(255,255,255,0.25)',
                  animation: horizonsLoaded ? 'horizons-live-pulse 2s ease-in-out infinite' : 'none',
                  flexShrink: 0,
                }} />
                <span style={{
                  fontSize: '11px',
                  color: horizonsLoaded ? 'rgba(78,255,158,0.8)' : 'rgba(255,255,255,0.3)',
                  letterSpacing: '0.06em',
                  textTransform: 'uppercase',
                }}>
                  {horizonsLoaded ? 'Live' : 'Estimated'}
                </span>
              </span>
          }
        </div>

        {/* Divider */}
        <div style={{ height: '1px', background: 'rgba(255,255,255,0.08)', margin: '0 -4px' }} />

        {/* ── Play / speed row ── */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <button
            onClick={() => setPaused(v => !v)}
            title={paused ? 'Resume' : 'Pause'}
            style={{
              background: 'none', border: 'none', cursor: 'pointer',
              color: '#fff', fontSize: '16px', lineHeight: 1,
              padding: '2px 4px', opacity: 0.85,
            }}
          >
            {paused ? '▶' : '⏸'}
          </button>
          <input
            type="range" min={0} max={100} step={1}
            value={sliderVal}
            onChange={e => setSliderVal(Number(e.target.value))}
            className="apollo-slider"
          />
          <span style={{
            fontSize: '12px', fontWeight: 600, letterSpacing: '0.04em',
            color: paused ? 'rgba(255,255,255,0.35)' : '#00e5ff',
            minWidth: '42px', textAlign: 'right',
          }}>
            {paused ? 'PAUSED' : `${scaleDisplay}×`}
          </span>
        </div>
      </div>}
    </div>
  )
}
