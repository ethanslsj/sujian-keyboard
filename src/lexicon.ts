export class SortedRows {
  private readonly offsets: Uint32Array
  private readonly prefixes: Uint32Array
  readonly length: number

  constructor(private readonly text: string) {
    let count = text.length ? 1 : 0
    for (let index = text.indexOf('\n'); index >= 0; index = text.indexOf('\n', index + 1)) count++
    this.length = count
    this.offsets = new Uint32Array(count + 1)
    let position = 1
    for (let index = text.indexOf('\n'); index >= 0; index = text.indexOf('\n', index + 1)) this.offsets[position++] = index + 1
    this.offsets[count] = text.length + 1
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
    return index < this.length ? this.text.slice(this.offsets[index], this.offsets[index + 1] - 1) : ''
  }

  starts(index: number, tag: string) {
    return index < this.length && this.text.startsWith(tag, this.offsets[index])
  }

  find(tag: string) {
    let left = 0, right = this.length
    let skip = 0
    if (this.prefixes.length && tag.length >= 3) {
      const index = this.prefix(tag, 0)
      if (index >= 0 && this.prefixes[index + 1]) {
        left = this.prefixes[index]
        right = this.prefixes[index + 1]
        skip = 3
      }
    }
    while (left < right) {
      const middle = (left + right) >>> 1
      const offset = this.offsets[middle]
      let difference = 0
      for (let index = skip; index < tag.length && !difference; index++) {
        difference = this.text.charCodeAt(offset + index) - tag.charCodeAt(index)
      }
      if (difference < 0) left = middle + 1
      else right = middle
    }
    return left
  }
}
