import { SortedRows } from './lexicon'

// Keep only ASCII search keys as strings and construct them in small batches.
function searchKeys(count: number, key: (index: number) => string) {
  const chunks: string[] = []
  const batch: string[] = []
  const offsets = new Uint32Array(count + 1)
  for (let i = 0; i < count; i++) {
    const value = key(i)
    offsets[i + 1] = offsets[i] + value.length + 2
    batch.push(value)
    if (batch.length === 4096 || i + 1 === count) {
      chunks.push(batch.join(' \n'))
      batch.length = 0
    }
  }
  return new SortedRows(chunks.join(' \n') + ' ', offsets)
}

// SJD2, written by scripts/pack-lexicon.mjs. Only used for the Android pack.
export function readPacked(bytes: ArrayBuffer, expectedCount: number) {
  const view = new DataView(bytes)
  const invalid = () => new Error('内置词库格式不正确')
  if (bytes.byteLength < 28 || view.getUint32(0) !== 0x534a4432 || view.getUint32(4, true) !== expectedCount) throw invalid()
  const groupCount = view.getUint32(8, true)
  const refCount = view.getUint32(12, true)
  const tokenCount = view.getUint32(16, true)
  const readingBytes = view.getUint32(20, true)
  const characterBytes = view.getUint32(24, true)
  const lengths = 28 + readingBytes + characterBytes
  const frequencies = lengths + expectedCount
  let pos = frequencies + 2 * expectedCount
  if (pos + 2 * groupCount + refCount > bytes.byteLength || tokenCount > 31 * expectedCount) throw invalid()

  const decoder = new TextDecoder('utf-8', { fatal: true })
  const readings = decoder.decode(new Uint8Array(bytes, 28, readingBytes)).split(' ')
  const characters = Array.from(decoder.decode(new Uint8Array(bytes, 28 + readingBytes, characterBytes)))
  if (readings.length !== characters.length) throw invalid()
  const counts = new Uint16Array(expectedCount)
  const tokens = new Uint16Array(tokenCount)
  const offsets = new Uint32Array(expectedCount + 1)
  for (let i = 0; i < expectedCount; i++) {
    const info = view.getUint8(lengths + i)
    const length = info & 31, shared = info >>> 5
    const start = offsets[i], previous = i ? offsets[i - 1] : 0
    if (!length || shared > length || shared > start - previous || start + length > tokenCount) throw invalid()
    counts[i] = view.getUint16(frequencies + 2 * i, true)
    for (let j = 0; j < shared; j++) tokens[start + j] = tokens[previous + j]
    for (let j = shared; j < length; j++) {
      const id = view.getUint16(pos, true)
      if (id >= readings.length) throw invalid()
      tokens[start + j] = id
      pos += 2
    }
    offsets[i + 1] = start + length
  }
  if (offsets[expectedCount] !== tokenCount) throw invalid()
  const groups = pos
  pos += 2 * groupCount
  if (pos + refCount > bytes.byteLength) throw invalid()
  const rows = searchKeys(expectedCount, i => {
    let code = ''
    for (let j = offsets[i]; j < offsets[i + 1]; j++) code += readings[tokens[j]]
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
    for (let j = offsets[first]; j < offsets[first + 1]; j++) key += readings[tokens[j]][0]
    return key
  })
  if (starts[groupCount] !== refCount || pos !== bytes.byteLength) throw invalid()

  function word(i: number) {
    let text = '', lengths = ''
    for (let j = offsets[i]; j < offsets[i + 1]; j++) {
      const id = tokens[j]
      text += characters[id]
      if (j + 1 < offsets[i + 1]) lengths += readings[id].length
    }
    const weight = Math.log(counts[i] + 1)
    return { code: rows.row(i).slice(0, -1), text, lengths, weight }
  }
  function ids(group: number) {
    return references.subarray(starts[group], starts[group + 1])
  }
  return { rows, hints, word, ids }
}
