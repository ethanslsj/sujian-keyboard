// SJD2 stores repeated (reading, character) pairs once. Candidate order is
// explicit, including ties and mixed-spelling overflow. See src/packed.ts.
export function packLexicon({ dictionary, hints, count }) {
  const lengths = Buffer.alloc(count)
  const frequencies = Buffer.alloc(count * 2)
  const pairs = new Map()
  const tokens = []
  const rows = dictionary.split('\n')
  if (rows.length !== count) throw new Error('Unexpected word count')
  for (const [index, row] of rows.entries()) {
    const [code, text, frequency, cuts = ''] = row.split(' ')
    lengths[index] = cuts.length + 1
    frequencies.writeUInt16LE(parseInt(frequency, 36), index * 2)
    let start = 0, syllable = 0
    for (const character of text) {
      const end = syllable < cuts.length ? start + Number(cuts[syllable]) : code.length
      const reading = code.slice(start, end)
      const key = reading + character
      let pair = pairs.get(key)
      if (!pair) {
        pair = { character, reading, uses: 0, id: 0 }
        pairs.set(key, pair)
      }
      pair.uses++
      tokens.push(pair)
      syllable++
      start = end
    }
    if (syllable !== cuts.length + 1 || start !== code.length) throw new Error(`Invalid reading at ${index}`)
  }
  const table = [...pairs.values()].sort((a, b) => b.uses - a.uses)
  table.forEach((pair, id) => { pair.id = id })
  const readings = Buffer.from(table.map(pair => pair.reading).join(' '))
  const characters = Buffer.from(table.map(pair => pair.character).join(''))
  const words = Buffer.allocUnsafe(tokens.length * 2)
  let start = 0, previousLength = 0, written = 0
  for (const [index, length] of lengths.entries()) {
    if (!length || length > 31) throw new Error(`Unsupported word length at ${index}`)
    let shared = 0
    const limit = Math.min(7, length, previousLength)
    while (shared < limit && tokens[start + shared] === tokens[start - previousLength + shared]) shared++
    lengths[index] = (shared << 5) | length
    for (let offset = shared; offset < length; offset++) {
      words.writeUInt16LE(tokens[start + offset].id, written)
      written += 2
    }
    start += length
    previousLength = length
  }

  // Reconstruct each key from its first candidate. The low three bits are
  // 0 for initials, 7 for overflow, or the length of a 1..6 letter prefix.
  const groups = hints.split('\n')
  const sizes = Buffer.alloc(groups.length * 2)
  const deltas = []
  let previous = 0, references = 0
  for (const [index, line] of groups.entries()) {
    const [tag, ...ids] = line.split(' ')
    const kind = tag[0] === 'i' ? 0 : tag[0] === 'm' ? 7 : tag.length - 1
    sizes.writeUInt16LE(ids.length * 8 + kind, index * 2)
    for (const id of ids) {
      const row = parseInt(id, 36)
      const diff = row - previous
      let value = (diff << 1) ^ (diff >> 31)
      while (value >= 128) {
        deltas.push((value & 127) | 128)
        value >>>= 7
      }
      deltas.push(value)
      previous = row
      references++
    }
  }
  const header = Buffer.alloc(28)
  header.write('SJD2')
  const fields = [count, groups.length, references, tokens.length, readings.length, characters.length]
  fields.forEach((value, index) => header.writeUInt32LE(value, 4 + 4 * index))
  return Buffer.concat([header, readings, characters, lengths, frequencies, words.subarray(0, written), sizes, Buffer.from(deltas)])
}
