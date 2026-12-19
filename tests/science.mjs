import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { createServer } from 'vite'

// Check full input consumption as well as rank. A match for only the first
// few letters would leave part of the spelling behind after selection.
const vite = await createServer({
  configFile: false, logLevel: 'silent', appType: 'custom',
  server: { middlewareMode: true, hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true },
})
try {
  const { candidates, installExtension, scienceTerms, getCoreWordCount } = await vite.ssrLoadModule('/src/ime.ts')
  const pack = JSON.parse(gunzipSync(readFileSync(new URL('../public/dictionaries/extended.json.gz', import.meta.url))))
  console.log({ coreWordCount: getCoreWordCount(), extended: pack.count, terms: scienceTerms.length })
  const reports = []
  for (const mode of ['core', 'extended']) {
    if (mode === 'extended') installExtension(pack.dictionary, pack.hints)
    for (const style of ['full', 'mixed', 'initials']) {
      const report = { mode, style, total: 0, first: 0, top5: 0, top10: 0 }
      for (const { subject, spelling, text } of scienceTerms) {
        const parts = spelling.split("'")
        if (style !== 'full' && parts.length < 3) continue
        const code = parts.map((part, i) => {
          if (style === 'full' || (style === 'mixed' && i === parts.length - 1)) return part
          return part[0]
        }).join('')
        const options = candidates(code, '', [], true)
        const index = options.findIndex(item => item.text === text && item.used === code.length)
        report.total++
        if (index === 0) report.first++
        if (index >= 0 && index < 5) report.top5++
        else console.log(mode, style, subject, code, text, index < 0 ? 'missing' : `#${index + 1}`)
        if (index >= 0 && index < 10) report.top10++
      }
      reports.push(report)
      // Pure initials collide with short English words and many common phrases.
      const found = style === 'initials' ? report.top10 : report.top5
      if (!report.total || found !== report.total) process.exitCode = 1
    }
  }
  console.table(reports)
} finally {
  await vite.close()
}
