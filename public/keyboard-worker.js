const storageName = 'sujian-static-v1'
const app = new URL('./', self.location.href).href
const assets = ['mark.svg', 'sujian.webmanifest', 'sujian-192.png', 'sujian-512.png'].map(file => app + file)
self.addEventListener('install', event => { event.waitUntil(caches.open(storageName).then(cache => cache.addAll([app, ...assets]))) })
self.addEventListener('activate', event => { event.waitUntil(self.clients.claim()) })
self.addEventListener('fetch', event => {
  const { request } = event
  if (request.method !== 'GET') return
  if (request.mode === 'navigate' && (request.url === app || request.url === app + 'index.html')) {
    event.respondWith((async () => {
      const cache = await caches.open(storageName)
      try {
        const response = await fetch(app, { signal: AbortSignal.timeout(5000) })
        if (!response.ok) throw new Error('unavailable')
        if (!response.redirected && response.headers.get('content-type')?.includes('text/html')) await cache.put(app, response.clone())
        return response
      } catch { return await cache.match(app) || Response.error() }
    })())
  } else if (assets.includes(request.url)) event.respondWith(caches.match(request, { cacheName: storageName }).then(stored => stored || fetch(request)))
})
