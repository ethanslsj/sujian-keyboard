function rowOffsets(text: string) {
  let count = text.length ? 1 : 0
  for (let index = text.indexOf('\n'); index >= 0; index = text.indexOf('\n', index + 1)) count++
  const offsets = new Uint32Array(count + 1)
  let position = 1
  for (let index = text.indexOf('\n'); index >= 0; index = text.indexOf('\n', index + 1)) offsets[position++] = index + 1
  offsets[count] = text.length + 1
  return offsets
}

export class SortedRows {
  private readonly prefixes: Uint32Array
  readonly length: number

  constructor(private readonly text: string, private readonly offsets = rowOffsets(text)) {
    const count = offsets.length - 1
    this.length = count
    // Index three-letter prefixes to narrow lookups in the large sorted dictionaries.
    this.prefixes = new Uint32Array(count > 1000 ? 26 ** 3 * 2 : 0)
    if (this.prefixes.length) {
      for (let row = 0; row < count; row++) {
        const offset = this.offsets[row]
        const index = this.prefix(text, offset)
        if (index < 0) continue
        if (!this.prefixes[index + 1]) this.prefixes[index] = row
        this.prefixes[index + 1] = row + 1
      }
    }
  }

  private prefix(text: string, offset: number) {
    const a = text.charCodeAt(offset) - 97
    const b = text.charCodeAt(offset + 1) - 97
    const c = text.charCodeAt(offset + 2) - 97
    if (!(a >= 0 && a < 26 && b >= 0 && b < 26 && c >= 0 && c < 26)) return -1
    return ((a * 26 + b) * 26 + c) * 2
  }

  row(index: number) {
    return index >= 0 && index < this.length ? this.text.slice(this.offsets[index], this.offsets[index + 1] - 1) : ''
  }

  starts(index: number, tag: string) {
    return index >= 0 && index < this.length && this.text.startsWith(tag, this.offsets[index])
  }

  find(tag: string) {
    return this.search(tag, false)
  }

  /** First row starting with key + ' ', or -1. Pass the key without the separator. */
  findExact(key: string) {
    return this.search(key, true)
  }

  private search(tag: string, exact: boolean) {
    let left = 0, right = this.length
    let skip = 0
    if (this.prefixes.length && tag.length >= 3) {
      const index = this.prefix(tag, 0)
      if (index >= 0) {
        const end = this.prefixes[index + 1]
        if (end) {
          left = this.prefixes[index]
          right = end
          skip = 3
        } else if (exact) return -1 // A lower bound still needs the insertion point.
      }
    }
    let match = -1
    while (left < right) {
      const middle = (left + right) >>> 1
      const offset = this.offsets[middle]
      let difference = 0
      for (let index = skip; index < tag.length && !difference; index++) {
        difference = this.text.charCodeAt(offset + index) - tag.charCodeAt(index)
      }
      // Compare a virtual space instead of allocating a tagged string for every typo.
      if (exact && difference === 0) {
        difference = this.text.charCodeAt(offset + tag.length) - 32
        if (difference === 0) match = middle
      }
      if (difference < 0) left = middle + 1
      else right = middle
    }
    return exact ? match : left
  }
}
