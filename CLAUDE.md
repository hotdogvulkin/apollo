# Solar System — CLAUDE.md

## Architecture

Electron + React + Three.js solar system visualiser.

- `electron/main.ts` — Electron main process
- `electron/preload.ts` — context bridge; exposes `window.electronAPI`
- `src/` — Vite + React renderer
- `src/components/SolarSystemScene.tsx` — main scene (Three.js, all planet/orbit logic)
- `src/utils/horizons.ts` — JPL Horizons API client

## Horizons API / CORS

All Horizons requests (`ssd.jpl.nasa.gov`) must go through the Electron main process to avoid CORS errors in the renderer.

- **Electron**: `window.electronAPI.fetchHorizons(url)` → IPC `fetch-horizons` → `ipcMain.handle` in `main.ts` uses Node `fetch` (no CORS)
- **Web/Vercel**: proxied through `/api/horizons?url=…` (Vercel serverless function in `api/horizons.js`)

The `Window.electronAPI` type is declared in `src/vite-env.d.ts`.

## Live/Estimated indicator

`SolarSystemScene.tsx` has a `horizonsLoaded` React state that drives a green pulsing "Live" / grey "Estimated" dot in the date control panel. It is only set `true` when the Horizons response actually contains planet positions (guarded by `planetHits > 0`). If the Horizons fetch silently returns an empty map, the indicator correctly stays "Estimated" and a console error is logged.
