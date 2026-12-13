import { readFileSync, writeFileSync } from 'node:fs'

const root = new URL('../', import.meta.url)
const packages = { react:'LICENSE', 'react-dom':'LICENSE', scheduler:'LICENSE', 'lucide-react':'LICENSE', clsx:'license', 'tailwind-merge':'LICENSE.md', tailwindcss:'LICENSE' }
const notices = Object.entries(packages).map(([name, file]) => {
  const dir = new URL(`node_modules/${name}/`, root)
  const { version } = JSON.parse(readFileSync(new URL('package.json', dir), 'utf8'))
  return `${name} ${version}\n${readFileSync(new URL(file, dir), 'utf8').trim().replace(/\r\n/g, '\n')}\n`
})
notices.push(readFileSync(new URL('public/licenses/android-speech.txt', root), 'utf8').trim() + '\n')
writeFileSync(new URL('public/licenses/components.txt', root), notices.join('\n---\n\n'))
