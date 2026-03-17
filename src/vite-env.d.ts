/// <reference types="vite/client" />

interface Window {
  electronAPI?: {
    isElectron: true
    fetchHorizons: (url: string) => Promise<string>
  }
}
