// Text normalization and retrieval operate on the active workspace only.
export function normalize(input: string) {
  return input.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim()
}

const stop = new Set(("a all am an and any are as at be been by can could did do does for from get had have " +
  "how i in is it last me month much my of on or over please show that the this to was were what when where which with would you").split(" "))

const concepts = [
  ["transport", "transportation", "commute", "commuting", "taxi", "cab", "ride", "rides", "uber", "ola", "metro", "rail", "bus"],
  ["cafe", "coffee", "caffeine", "latte", "espresso", "chai", "tea", "tokai", "starbucks"],
  ["delivery", "takeout", "takeaway", "ordering", "zomato", "swiggy"],
  ["food", "meal", "meals", "restaurant", "dining", "lunch", "dinner", "breakfast", "drinks"],
  ["groceries", "grocery", "supermarket", "bigbasket", "produce"],
  ["savings", "goal", "goals", "target", "save", "saved", "fund", "progress"],
  ["recurring", "subscription", "subscriptions", "renewals"],
  ["budget", "allowance", "limit", "remaining", "left"],
  ["unexpected", "impulse", "unplanned"],
  ["change", "compare", "difference", "changed", "more", "less", "increase", "decrease"],
]

export function tokens(text: string, expand = false) {
  const words = normalize(text).split(" ").filter(t => t && !stop.has(t))
  if (!expand) return words
  const terms = new Set(words)
  for (const set of concepts) if (set.some(t => terms.has(t))) set.forEach(t => terms.add(t))
  return [...terms]
}

export type Passage = { id: string; text: string; kind: string }

export function bm25(query: string, docs: Passage[]) {
  const terms = new Set(tokens(query))
  const expanded = tokens(query, true)
  const docsTerms = docs.map(doc => tokens(doc.text))
  const mean = docsTerms.reduce((count, list) => count + list.length, 0) / docs.length || 1
  const weights = expanded.map(term => {
    const found = docsTerms.filter(list => list.includes(term)).length
    const inverse = Math.log(1 + (docs.length - found + .5) / (found + .5))
    return { term, weight: inverse * (terms.has(term) ? 1 : .35) }
  })
  return docs.map((doc, index) => {
    const list = docsTerms[index]
    const k = 1.2 * (.25 + .75 * list.length / mean)
    const score = weights.reduce((total, { term, weight }) => {
      const frequency = list.filter(token => token === term).length
      return total + weight * frequency * 2.2 / (frequency + k)
    }, 0)
    return { id: doc.id, score }
  }).sort((a, b) => b.score - a.score)
}

export function cosine(a: number[], b: number[]) {
  if (!a.length || a.length !== b.length) throw new Error("Mismatched embeddings")
  if (a.some(v => !Number.isFinite(v)) || b.some(v => !Number.isFinite(v))) throw new Error("Invalid embedding")
  // Normalize before the dot product. Untrusted vector magnitudes must not
  // overflow or turn a valid finite similarity into NaN/Infinity.
  const scaleA = Math.max(...a.map(Math.abs)), scaleB = Math.max(...b.map(Math.abs))
  if (!scaleA || !scaleB) throw new Error("Invalid embedding")
  let dot = 0, x = 0, y = 0
  for (let i = 0; i < a.length; i++) {
    const u = a[i] / scaleA, v = b[i] / scaleB
    dot += u * v
    x += u ** 2
    y += v ** 2
  }
  return Math.max(-1, Math.min(1, dot / Math.sqrt(x * y)))
}

function overlap(a: string[], b: string[]) {
  const union = new Set([...a, ...b])
  return union.size ? (a.length + b.length - union.size) / union.size : 0
}

// Fuse lexical and semantic ranks without comparing their incompatible score scales.
// Reserve the first source for the exact calculation, then diversify by content.
export function rerank<T extends Passage>(query: string, docs: T[], vectors?: number[][], limit = 6) {
  if (!docs.length || limit < 1) return []
  if (vectors && vectors.length !== docs.length + 1) throw new Error("Incomplete embeddings")
  const lexical = bm25(query, docs)
  const semantic = vectors && docs.map((doc, i) => ({
    id: doc.id, score: cosine(vectors[0], vectors[i + 1]),
  })).sort((a, b) => b.score - a.score)
  const fused = new Map<string, number>()
  for (const list of [lexical, semantic]) {
    list?.forEach((item, index) => {
      if (item.score > 0) fused.set(item.id, (fused.get(item.id) || 0) + 1 / (12 + index))
    })
  }
  const words = new Map(docs.map(doc => [doc.id, [...new Set(tokens(doc.text))]]))
  const remaining = docs.slice(1)
  const selected = [docs[0]]
  while (remaining.length && selected.length < limit) {
    let best = -Infinity, winner = 0
    remaining.forEach((doc, i) => {
      const similar = Math.max(...selected.map(s => overlap(words.get(s.id)!, words.get(doc.id)!)))
      const repetition = selected.some(s => s.kind === doc.kind) ? .012 : 0
      const score = (fused.get(doc.id) ?? 0) + .02 / (docs.indexOf(doc) + 1) - .04 * similar - repetition
      if (score > best) { best = score; winner = i }
    })
    selected.push(...remaining.splice(winner, 1))
  }
  return selected
}
