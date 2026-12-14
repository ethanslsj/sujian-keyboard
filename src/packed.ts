import { SortedRows } from './lexicon'

// Keep only ASCII search keys as strings and construct them in small batches.
function searchKeys(count: number, key: (index: number) => string) {
  const chunks: string[] = []
  const batch: string[] = []
  for (let i = 0; i < count; i++) {
    batch.push(key(i) + ' ')
    if (batch.length === 4096 || i + 1 === count) {
      chunks.push(batch.join('\n'))
      batch.length = 0
    }
  }
  return new SortedRows(chunks.join('\n'))
}

// SJD1, written by scripts/pack-lexicon.mjs. Only used for the Android pack.
export function readPacked(bytes: ArrayBuffer, expectedCount: number) {
  const view = new DataView(bytes)
  const invalid = () => new Error('内置词库格式不正确')
  if (bytes.byteLength < 28 || view.getUint32(0) !== 0x534a4431 || view.getUint32(4, true) !== expectedCount) throw invalid()
  const groupCount = view.getUint32(8, true)
  const refCount = view.getUint32(12, true)
  const tokenCount = view.getUint32(16, true)
  const readingBytes = view.getUint32(20, true)
  const characterBytes = view.getUint32(24, true)
  const lengths = 28 + readingBytes + characterBytes
  const frequencies = lengths + expectedCount
  const tokens = frequencies + 2 * expectedCount
  const groups = tokens + 2 * tokenCount
  let pos = groups + 2 * groupCount
  if (pos + refCount > bytes.byteLength) throw invalid()

  const decoder = new TextDecoder('utf-8', { fatal: true })
  const readings = decoder.decode(new Uint8Array(bytes, 28, readingBytes)).split(' ')
  const characters = Array.from(decoder.decode(new Uint8Array(bytes, 28 + readingBytes, characterBytes)))
  if (readings.length !== characters.length) throw invalid()
  const token = (index: number) => view.getUint16(tokens + 2 * index, true)
  const offsets = new Uint32Array(expectedCount + 1)
  for (let i = 0; i < expectedCount; i++) offsets[i + 1] = offsets[i] + view.getUint8(lengths + i)
  if (offsets[expectedCount] !== tokenCount) throw invalid()
  const rows = searchKeys(expectedCount, i => {
    let code = ''
    for (let j = offsets[i]; j < offsets[i + 1]; j++) code += readings[token(j)]
    return code
  })

  const references = new Uint32Array(refCount)
  let previous = 0
  for (let i = 0; i < refCount; i++) {
    let value = 0, shift = 0, part
    do {
      if (pos >= bytes.byteLength || shift > 28) throw invalid()
      part = view.getUint8(pos++)
      value |= (part & 127) << shift
      shift += 7
    } while (part & 128)
    previous += (value >>> 1) ^ -(value & 1)
    if (previous < 0 || previous >= expectedCount) throw invalid()
    references[i] = previous
  }
  const starts = new Uint32Array(groupCount + 1)
  const hints = searchKeys(groupCount, i => {
    const info = view.getUint16(groups + i * 2, true)
    const kind = info & 7
    starts[i + 1] = starts[i] + (info >>> 3)
    if (starts[i + 1] <= starts[i] || starts[i + 1] > refCount) throw invalid()
    const first = references[starts[i]]
    if (kind > 0 && kind < 7) return 'p' + rows.row(first).slice(0, kind)
    let key = kind === 0 ? 'i' : 'm'
    for (let j = offsets[first]; j < offsets[first + 1]; j++) key += readings[token(j)][0]
    return key
  })
  if (starts[groupCount] !== refCount || pos !== bytes.byteLength) throw invalid()

  function word(i: number) {
    let text = '', lengths = ''
    for (let j = offsets[i]; j < offsets[i + 1]; j++) {
      const id = token(j)
      text += characters[id]
      if (j + 1 < offsets[i + 1]) lengths += readings[id].length
    }
    const weight = Math.log(view.getUint16(frequencies + 2 * i, true) + 1)
    return { code: rows.row(i).slice(0, -1), text, lengths, weight }
  }
  function ids(group: number) {
    return references.subarray(starts[group], starts[group + 1])
  }
  return { rows, hints, word, ids }
}
