import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { brotliCompressSync, constants, gunzipSync } from 'node:zlib'
import { packLexicon } from './pack-lexicon.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
const sourcePath = resolve(root, 'public/dictionaries/extended.json.gz')
const metadataPath = resolve(root, 'src/data/extended-meta.json')
const outputPath = process.argv[2]
if (!outputPath) throw new Error('Usage: node scripts/compress-android-dictionary.mjs <output.pack>')

const metadata = JSON.parse(readFileSync(metadataPath, 'utf8'))
const gzip = readFileSync(sourcePath)
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex')
if (gzip.length !== metadata.bytes || digest(gzip) !== metadata.sha256) throw new Error('Extended dictionary gzip checksum mismatch')

const data = JSON.parse(gunzipSync(gzip))
if (data.version !== 1 || data.count !== metadata.count || typeof data.dictionary !== 'string' || typeof data.hints !== 'string') throw new Error('Extended dictionary format mismatch')
const binary = packLexicon(data)
if (binary.length !== metadata.packedBytes || digest(binary) !== metadata.packedSha256) throw new Error('Android dictionary checksum mismatch')
const pack = brotliCompressSync(binary, {
  params: {
    [constants.BROTLI_PARAM_QUALITY]: 11,
    [constants.BROTLI_PARAM_LGWIN]: 22,
    [constants.BROTLI_PARAM_SIZE_HINT]: binary.length,
  },
})
mkdirSync(dirname(outputPath), { recursive: true })
writeFileSync(outputPath, pack)
console.log(JSON.stringify({ sourceBytes: gzip.length, packedBytes: binary.length, brotliBytes: pack.length, sha256: digest(pack) }))
