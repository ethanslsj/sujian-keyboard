import { createServer } from 'node:http'
import { createReadStream, existsSync, statSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { resolve, sep, extname } from 'node:path'
import { networkInterfaces } from 'node:os'
import { spawn } from 'node:child_process'
const root = fileURLToPath(new URL('../dist/', import.meta.url))
const port = Number(process.env.SUJIAN_PORT || 4173)
const mime = { '.html': 'text/html; charset=utf-8', '.svg':'image/svg+xml', '.png':'image/png', '.js':'text/javascript; charset=utf-8', '.webmanifest':'application/manifest+json', '.gz':'application/gzip', '.txt':'text/plain; charset=utf-8' }
if (!existsSync(resolve(root, 'index.html'))) throw new Error('Please run npm install and npm run build first.')
const server = createServer((req,res) => {
  let path
  try { path = resolve(root, '.' + decodeURIComponent(new URL(req.url, 'http://localhost').pathname)) } catch { res.writeHead(400).end(); return }
  if (path !== root.replace(/[\\/]$/, '') && !path.startsWith(root.replace(/[\\/]$/, '') + sep)) { res.writeHead(403).end(); return }
  if (existsSync(path) && statSync(path).isDirectory()) path = resolve(path, 'index.html')
  if (!existsSync(path) || !statSync(path).isFile()) { res.writeHead(404).end('Not found'); return }
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405).end(); return }
  res.writeHead(200, { 'Content-Type': mime[extname(path)] || 'application/octet-stream', 'Content-Length': statSync(path).size, 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff' })
  if (req.method === 'HEAD') res.end()
  else createReadStream(path).pipe(res)
})
server.listen(port, '0.0.0.0', () => {
  console.log(`Sujian: http://localhost:${port}`)
  if (process.platform === 'win32' && process.argv.includes('--open')) {
    spawn('explorer.exe', [`http://localhost:${port}`], {windowsHide:true,stdio:'ignore'}).unref()
  }
  for (const interfaces of Object.values(networkInterfaces())) for (const item of interfaces || []) if (item.family === 'IPv4' && !item.internal) console.log(`LAN: http://${item.address}:${port}`)
})
server.on('error', error => { console.error(error.message); process.exitCode = 1 })
