import { app, BrowserWindow, ipcMain } from 'electron'
import path from 'path'
import https from 'https'

const PRELOAD = path.join(__dirname, 'preload.js')

let win: BrowserWindow | null = null

function createWindow() {
  win = new BrowserWindow({
    width: 1280,
    height: 800,
    title: 'Solar System',
    backgroundColor: '#000000',
    webPreferences: {
      preload: PRELOAD,
      contextIsolation: true,
      nodeIntegration: false,
    },
  })

  if (process.env.NODE_ENV === 'production') {
    win.loadFile(path.join(__dirname, '../dist/index.html'))
  } else {
    win.loadURL('http://localhost:5173')
  }
}

ipcMain.handle('fetch-horizons', (_event, url: string) => {
  console.log('[main] fetch-horizons called:', url.slice(0, 80) + '…')
  return new Promise<string>((resolve, reject) => {
    https.get(url, (res) => {
      console.log('[main] fetch-horizons status:', res.statusCode)
      let data = ''
      res.on('data', (chunk: string) => data += chunk)
      res.on('end', () => {
        console.log('[main] fetch-horizons response length:', data.length)
        resolve(data)
      })
    }).on('error', (err) => {
      console.error('[main] fetch-horizons error:', err.message)
      reject(err)
    })
  })
})

app.whenReady().then(() => {
  createWindow()
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow()
})
