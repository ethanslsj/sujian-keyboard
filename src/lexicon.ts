export class SortedRows {
  private readonly offsets: Uint32Array
  readonly length: number

  constructor(private readonly text: string) {
    let count = text.length ? 1 : 0
    for (let index = text.indexOf('\n'); index >= 0; index = text.indexOf('\n', index + 1)) count++
    this.length = count
    this.offsets = new Uint32Array(count + 1)
    let position = 1
    for (let index = text.indexOf('\n'); index >= 0; index = text.indexOf('\n', index + 1)) this.offsets[position++] = index + 1
    this.offsets[count] = text.length + 1
  }

  row(index: number) {
    return index < this.length ? this.text.slice(this.offsets[index], this.offsets[index + 1] - 1) : ''
  }

  starts(index: number, tag: string) {
    return index < this.length && this.text.startsWith(tag, this.offsets[index])
  }

  find(tag: string) {
    let left = 0, right = this.length
    while (left < right) {
      const middle = (left + right) >>> 1
      const offset = this.offsets[middle]
      let difference = 0
      for (let index = 0; index < tag.length && !difference; index++) {
        difference = this.text.charCodeAt(offset + index) - tag.charCodeAt(index)
      }
      if (difference < 0) left = middle + 1
      else right = middle
    }
    return left
  }
}
