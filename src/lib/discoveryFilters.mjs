const commonSorts = ['relevance', 'recent', 'popular']

export const DISCOVERY_SORTS_BY_TYPE = {
  all: [...commonSorts, 'liked', 'commented', 'viewed', 'rated', 'reviewed', 'distance', 'mutual', 'most_followed', 'active', 'joined'],
  people: [...commonSorts, 'mutual', 'most_followed', 'active', 'joined'],
  spots: [...commonSorts, 'rated', 'reviewed', 'distance'],
  events: commonSorts,
  blogs: [...commonSorts, 'liked', 'commented', 'viewed'],
  threads: commonSorts,
}

const DISCOVERY_FILTERS_BY_TYPE = {
  category: ['all', 'spots', 'events', 'blogs'],
  date: ['all', 'events'],
  free: ['all', 'events'],
  following: ['all', 'people', 'spots', 'events', 'blogs', 'threads'],
  location: ['all', 'people', 'spots', 'events', 'blogs'],
  saved: ['all', 'spots', 'events', 'blogs', 'threads'],
}

export function isDiscoverySortSupported(type, sort) {
  return DISCOVERY_SORTS_BY_TYPE[type]?.includes(sort) || false
}

export function isDiscoveryFilterSupported(type, filter) {
  return DISCOVERY_FILTERS_BY_TYPE[filter]?.includes(type) || false
}

export function matchesDiscoveryCategory(value, selectedCategory) {
  const normalize = (category) => String(category || '')
    .toLowerCase()
    .replace(/[_-]+/g, ' ')
    .replace(/[^a-z0-9 ]/g, ' ')
    .trim()
    .replace(/\s+/g, ' ')

  const valueTokens = normalize(value).split(' ').filter(Boolean)
  const selectedTokens = normalize(selectedCategory).split(' ').filter(Boolean)
  if (!valueTokens.length || !selectedTokens.length) return false

  return selectedTokens.every((selectedToken) =>
    valueTokens.some((valueToken) => valueToken === selectedToken
      || (selectedToken.length > 3 && valueToken === `${selectedToken}s`)
      || (valueToken.length > 3 && selectedToken === `${valueToken}s`))
  )
}
