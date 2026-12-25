import { mathPairs } from './math-pairs'
import { pairs } from './vocabulary'

export const commonPairs = new Map<string, Set<string>>()
for (const [key, row] of [...pairs, ...mathPairs]) {
  const words = commonPairs.get(key) ?? new Set<string>()
  for (const word of row.split(' ')) if (word) words.add(word)
  commonPairs.set(key, words)
}
