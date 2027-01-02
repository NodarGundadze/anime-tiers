import { titleOf, type Anime, type Collection, type Preferences, type Tier } from '../ranking/model'

const alphabet = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' })
const normalize = (value: string) => value.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase()

function matches(item: Anime, term: string) {
  return [item.title, item.english, item.native].some((t) => t && normalize(t).includes(term))
}

export function rankedMatches(tiers: Tier[], anime: Collection['anime'], search: string) {
  const term = normalize(search.trim())
  const results: { id: number; tier: Tier; position: number }[] = []
  if (!term) return results
  for (const tier of tiers) {
    tier.ids.forEach((id, i) => {
      if (matches(anime[id], term)) results.push({ id, tier, position: i + 1 })
    })
  }
  return results
}

export function order(
  ids: number[],
  anime: Collection['anime'],
  { language, sort, reverse }: Preferences,
  search: string,
  shuffled?: Map<number, number>,
) {
  const term = normalize(search.trim())
  const result = term ? ids.filter((id) => matches(anime[id], term)) : [...ids]
  if (shuffled) return result.sort((a, b) => (shuffled.get(a) ?? Infinity) - (shuffled.get(b) ?? Infinity))
  if (sort === 'original') return reverse ? result.reverse() : result
  const direction = reverse ? -1 : 1
  const byName = (a: number, b: number) =>
    alphabet.compare(titleOf(anime[a], language), titleOf(anime[b], language))
  if (sort === 'title') return result.sort((a, b) => direction * byName(a, b))
  function value(id: number) {
    const item = anime[id]
    if (sort === 'rating')
      return (
        item.rating ||
        parseFloat(item.score) ||
        ['', 'Disliked', 'Neutral', 'Liked'].indexOf(item.score) ||
        -1
      )
    if (sort === 'date') return item.date || (item.year || 0) * 10000
    return item.popularity
  }
  return result.sort((a, b) => {
    const av = value(a),
      bv = value(b)
    if (!av || av < 0) return !bv || bv < 0 ? byName(a, b) : 1
    if (!bv || bv < 0) return -1
    return direction * (bv - av) || byName(a, b)
  })
}

export function shuffle(ids: number[]) {
  const copy = [...ids]
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    const tmp = copy[j]
    copy[j] = copy[i]
    copy[i] = tmp
  }
  return new Map(copy.map((id, index) => [id, index]))
}
