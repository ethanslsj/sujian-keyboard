import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { brotliCompressSync, constants, deflateRawSync } from 'node:zlib'

const [source, output] = process.argv.slice(2)
const blockSize = 256 * 1024

// Numeric arrays have much more regular high bytes than low bytes. Try byte
// planes for floats, doubles and graph records, and keep text in its usual order.
function packBlock(block) {
  let best = block
  let stride = 1
  let cost = deflateRawSync(block, { level: 1 }).length
  for (const width of [4, 8, 16, 20]) {
    const shuffled = Buffer.allocUnsafe(block.length)
    let pos = 0
    for (let lane = 0; lane < width; lane++) {
      for (let i = lane; i < block.length; i += width) shuffled[pos++] = block[i]
    }
    const size = deflateRawSync(shuffled, { level: 1 }).length
    if (size < cost) {
      cost = size
      best = shuffled
      stride = width
    }
  }
  return [Buffer.from([stride]), best]
}

// OfflineSpeech reads this stream in order, using only two block buffers.
// Each entry has an ASCII path, byte count, SHA-256 and stride-prefixed blocks.
const chunks = [Buffer.from('SJV1')]
const files = readdirSync(source, { recursive: true, withFileTypes: true })
  .filter(file => file.isFile())
  .map(file => join(file.parentPath, file.name).slice(source.length + 1).replaceAll('\\', '/')).sort()
for (const name of files) {
  if (!/^[\w./-]{1,255}$/.test(name)) throw new Error(`Invalid model path: ${name}`)
  const raw = readFileSync(join(source, name))
  const size = Buffer.alloc(4)
  size.writeUInt32BE(raw.length)
  chunks.push(Buffer.from([name.length]), Buffer.from(name), size, createHash('sha256').update(raw).digest())
  for (let i = 0; i < raw.length; i += blockSize) chunks.push(...packBlock(raw.subarray(i, i + blockSize)))
}
chunks.push(Buffer.from([0]))
const bytes = Buffer.concat(chunks)
const pack = brotliCompressSync(bytes, { params: {
  [constants.BROTLI_PARAM_QUALITY]: 11,
  [constants.BROTLI_PARAM_LGWIN]: 22,
  [constants.BROTLI_PARAM_SIZE_HINT]: bytes.length,
} })
mkdirSync(dirname(output), { recursive: true })
writeFileSync(output, pack)
console.log(`Vosk: ${files.length} files, ${pack.length} bytes`)
