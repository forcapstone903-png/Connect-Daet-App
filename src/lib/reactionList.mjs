export function filterReactionRows(reactions = [], { reactionType = 'all', sort = 'newest', search = '' } = {}) {
  const searchTerm = String(search).trim().toLowerCase()

  return reactions
    .filter((reaction) => reactionType === 'all' || reaction.reaction_type === reactionType)
    .filter((reaction) => !searchTerm || String(reaction.user?.full_name || '').toLowerCase().includes(searchTerm))
    .sort((left, right) => {
      const leftTime = Date.parse(left.created_at) || 0
      const rightTime = Date.parse(right.created_at) || 0
      return sort === 'oldest' ? leftTime - rightTime : rightTime - leftTime
    })
}
