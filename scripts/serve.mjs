import { createServer } from 'node:http'
import { createReadStream, existsSync, statSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { resolve, sep, extname } from 'node:path'
import { networkInterfaces } from 'node:os'
import { spawn } from 'node:child_process'
const root = fileURLToPath(new URL('../dist/', import.meta.url))
const rootDir = root.replace(/[\\/]$/, '')
const port = Number(process.env.SUJIAN_PORT || 4173)
const mime = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
  '.webmanifest': 'application/manifest+json',
  '.gz': 'application/gzip',
  '.txt': 'text/plain; charset=utf-8',
}
if (!existsSync(resolve(rootDir, 'index.html'))) throw new Error('Please run npm install and npm run build first.')

function safeStat(filePath) {
  try { return statSync(filePath) } catch { return null }
}

const server = createServer((req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405).end(); return }
  let filePath
  try { filePath = resolve(rootDir, '.' + decodeURIComponent(new URL(req.url || '/', 'http://localhost').pathname)) } catch { res.writeHead(400).end(); return }
  if (filePath !== rootDir && !filePath.startsWith(rootDir + sep)) { res.writeHead(403).end(); return }
  let stat = safeStat(filePath)
  if (stat?.isDirectory()) {
    filePath = resolve(filePath, 'index.html')
    stat = safeStat(filePath)
  }
  if (!stat?.isFile()) { res.writeHead(404).end('Not found'); return }
  res.writeHead(200, {
    'Content-Type': mime[extname(filePath)] || 'application/octet-stream',
    'Content-Length': stat.size,
    'Cache-Control': 'no-cache',
    'X-Content-Type-Options': 'nosniff',
  })
  if (req.method === 'HEAD') res.end()
  else createReadStream(filePath).on('error', () => res.destroy()).pipe(res)
})
server.listen(port, '0.0.0.0', () => {
  console.log(`Sujian: http://localhost:${port}`)
  if (process.platform === 'win32' && process.argv.includes('--open')) {
    spawn('explorer.exe', [`http://localhost:${port}`], {windowsHide:true,stdio:'ignore'}).unref()
  }
  for (const interfaces of Object.values(networkInterfaces())) for (const item of interfaces || []) if (item.family === 'IPv4' && !item.internal) console.log(`LAN: http://${item.address}:${port}`)
})
server.on('error', error => { console.error(error.message); process.exitCode = 1 })
