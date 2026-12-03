const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const SELECTION_FIELDS = Object.freeze([
  ['place_id', 'show_place'],
  ['event_id', 'show_event'],
  ['blog_id', 'show_blog'],
])

export function normalizeDashboardSpotlightInput(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { error: 'Spotlight settings must be an object.' }
  }

  const value = {}
  for (const [idField, showField] of SELECTION_FIELDS) {
    if (typeof input[showField] !== 'boolean') {
      return { error: `The ${showField.replace('show_', '')} visibility must be true or false.` }
    }

    const id = input[idField]
    if (id === null || id === '') {
      value[idField] = null
    } else if (typeof id === 'string' && UUID_PATTERN.test(id.trim())) {
      value[idField] = id.trim()
    } else {
      return { error: `The ${idField.replace('_id', '')} must be a valid content ID or empty.` }
    }

    value[showField] = input[showField]
  }

  return { value }
}
