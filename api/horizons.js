export default async function handler(req, res) {
  const { url } = req.query
  if (!url) {
    res.status(400).json({ error: 'url param required' })
    return
  }
  try {
    const response = await fetch(decodeURIComponent(url))
    const text = await response.text()
    res.setHeader('Content-Type', 'application/json')
    res.send(text)
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) })
  }
}
