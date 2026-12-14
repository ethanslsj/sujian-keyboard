import { useSyncExternalStore } from 'react'
import { installExtension } from './ime'
import { readPacked } from './packed'
import meta from './data/extended-meta.json'
import { android } from './android'
import { readLocal, writeLocal } from './preferences'

export { meta as extensionMeta }
type Status = { phase: 'idle' | 'loading' | 'ready' | 'error'; message: string; cached: boolean; revision: number }
let status: Status = { phase: 'idle', message: '', cached: false, revision: 0 }
const listeners = new Set<() => void>()
const store = 'sujian-dictionary-v1'
const path = new URL(android ? './dictionaries/extended.pack' : './dictionaries/extended.json.gz', document.baseURI).href
let pending: Promise<void> | null = null
const update = (patch: Partial<Status>) => { status = { ...status, ...patch }; listeners.forEach(fn => fn()) }
export const useExtension = () => useSyncExternalStore(fn => { listeners.add(fn); return () => { listeners.delete(fn) } }, () => status)

async function unpack(response: Response) {
  const bytes = await response.arrayBuffer()
  const expectedBytes = android ? meta.packedBytes : meta.bytes
  const expectedHash = android ? meta.packedSha256 : meta.sha256
  if (bytes.byteLength !== expectedBytes) throw new Error(android ? '内置词库文件不完整' : '词库文件不完整，请重新下载')
  if (globalThis.crypto?.subtle) {
    const hash = await crypto.subtle.digest('SHA-256', bytes)
    if ([...new Uint8Array(hash)].map(b => b.toString(16).padStart(2, '0')).join('') !== expectedHash) throw new Error(android ? '内置词库校验失败' : '词库校验失败，请重新下载')
  }
  if (android) {
    installExtension(readPacked(bytes, meta.count))
    return
  }
  const text = await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).text()
  const data = JSON.parse(text)
  if (data.version !== 1 || data.count !== meta.count || typeof data.dictionary !== 'string' || typeof data.hints !== 'string') throw new Error('词库格式不正确')
  installExtension(data.dictionary, data.hints)
}

export function loadExtension(onlyCache = false) {
  if (status.phase === 'ready') return Promise.resolve()
  if (pending) return pending
  if (android && onlyCache && !readLocal('extended', true)) return Promise.resolve()
  pending = Promise.resolve().then(async () => {
    update({ phase: 'loading', message: android ? '正在加载内置扩展词库…' : onlyCache ? '正在恢复扩展词库…' : '正在下载扩展词库…' })
    try {
      if (!android && !('DecompressionStream' in globalThis)) throw new Error('当前浏览器不支持压缩词库，请使用新版 Chrome、Edge 或 Safari')
      if (android) {
        const bundled = await fetch(path)
        if (!bundled.ok) throw new Error('内置扩展词库无法读取')
        await unpack(bundled)
        if (!onlyCache) writeLocal('extended', true)
        update({ phase: 'ready', cached: true, revision: status.revision + 1, message: '已启用内置扩展词库，完全离线使用' })
        return
      }
      let cache: Cache | null = null
      try { cache = await caches.open(store) } catch { /* Insecure LAN origins can still use the pack for this session. */ }
      let saved: Response | undefined
      try { saved = await cache?.match(path) } catch { cache = null }
      if (saved) {
        try {
          await unpack(saved)
          update({ phase: 'ready', cached: true, revision: status.revision + 1, message: '扩展词库已启用，可离线使用' })
          return
        } catch {
          // Remove invalid content before exposing retry; never repeatedly reuse it.
          try { await cache?.delete(path) } catch { /* Retry will bypass the cached response. */ }
          if (onlyCache) throw new Error('本地扩展词库已损坏，已停用。请重新下载，基础输入不受影响')
        }
      }
      if (onlyCache) { update({ phase: 'idle', message: '' }); return }
      const response = await fetch(path, { signal: AbortSignal.timeout(45000), cache: 'no-cache' })
      if (!response.ok) throw new Error('无法下载词库，请检查连接后重试')
      const copy = response.clone()
      await unpack(response)
      let cached = false
      if (cache) { try { await cache.put(path, copy); cached = true } catch { /* Quota failure does not disable typing. */ } }
      update({ phase: 'ready', cached, revision: status.revision + 1, message: cached ? '扩展词库已启用，可离线使用' : '扩展词库已启用；此环境仅在本次打开期间保留' })
    } catch (error) {
      update({ phase: 'error', message: error instanceof Error ? error.message : '下载失败，请重试' })
    } finally { pending = null }
  })
  return pending
}

export async function removeExtension() {
  if (status.phase === 'loading') return
  if (android) writeLocal('extended', false)
  else try { await caches.delete(store) } catch { /* Optional browser storage. */ }
  installExtension('', '')
  update({ phase: 'idle', cached: false, revision: status.revision + 1, message: android ? '已切换到基础词库' : '已移除扩展包，基础词库仍可使用' })
}

if (android) window.addEventListener('storage', event => {
  if (event.key !== 'sujian:extended') return
  if (event.newValue === 'false') void removeExtension()
  else void loadExtension(true)
})
