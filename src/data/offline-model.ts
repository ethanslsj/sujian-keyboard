import { mathPairs } from './math-pairs'
import { pairs } from './vocabulary'

type ModelRow = readonly [string, string]

// A tiny, deterministic language model distilled from the curated continuation rows.
// It is deliberately sparse: no network, no runtime training, and only a few maps in memory.
const rows: ModelRow[] = [...pairs, ...mathPairs]
const transitions = new Map<string, Map<string, number>>()
for (const [context, words] of rows) {
  const bucket = transitions.get(context) ?? new Map<string, number>()
  const values = words.split(' ').filter(Boolean)
  for (let i = 0; i < values.length; i++) {
    // Earlier items are the stronger observations, but the tail remains useful as backoff.
    const weight = Math.max(0.12, 1.08 - i * 0.095)
    bucket.set(values[i], Math.max(bucket.get(values[i]) ?? 0, weight))
  }
  transitions.set(context, bucket)
}

export function offlineModelNext(before: string, limit = 6) {
  if (!before) return []
  const merged = new Map<string, number>()
  for (let length = Math.min(8, before.length); length >= 1; length--) {
    const bucket = transitions.get(before.slice(-length))
    if (!bucket) continue
    for (const [text, score] of bucket) {
      const adjusted = score + Math.min(0.36, (length - 1) * 0.09)
      if (adjusted > (merged.get(text) ?? -Infinity)) merged.set(text, adjusted)
    }
  }
  return [...merged].sort((a, b) => b[1] - a[1]).slice(0, limit).map(([text]) => text)
}
