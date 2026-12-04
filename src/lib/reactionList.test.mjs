import test from 'node:test'
import assert from 'node:assert/strict'
import { filterReactionRows } from './reactionList.mjs'

test('reaction list filters by category and sorts without mutating input', () => {
  const reactions = [
    { reaction_type: 'love', created_at: '2026-01-02T00:00:00Z', user: { full_name: 'Alex Kim' } },
    { reaction_type: 'like', created_at: '2026-01-01T00:00:00Z', user: { full_name: 'Sam Lee' } },
    { reaction_type: 'love', created_at: '2026-01-03T00:00:00Z', user: { full_name: 'Alex Rivera' } },
  ]

  const filtered = filterReactionRows(reactions, {
    reactionType: 'love',
    sort: 'oldest',
  })

  assert.deepEqual(filtered.map((reaction) => reaction.user.full_name), ['Alex Kim', 'Alex Rivera'])
  assert.deepEqual(reactions.map((reaction) => reaction.created_at), [
    '2026-01-02T00:00:00Z',
    '2026-01-01T00:00:00Z',
    '2026-01-03T00:00:00Z',
  ])
})

test('reaction list defaults to newest and tolerates missing timestamps', () => {
  const reactions = [
    { reaction_type: 'love', created_at: '2026-01-01T00:00:00Z', user: { full_name: 'Older' } },
    { reaction_type: 'love', user: { full_name: 'Unknown date' } },
    { reaction_type: 'love', created_at: '2026-01-02T00:00:00Z', user: { full_name: 'Newer' } },
  ]

  assert.deepEqual(
    filterReactionRows(reactions).map((reaction) => reaction.user.full_name),
    ['Newer', 'Older', 'Unknown date'],
  )
})

test('reaction list searches names case-insensitively without matching missing names', () => {
  const reactions = [
    { reaction_type: 'love', created_at: '2026-01-03T00:00:00Z', user: { full_name: 'Alex Rivera' } },
    { reaction_type: 'like', created_at: '2026-01-02T00:00:00Z', user: { full_name: 'Sam Lee' } },
    { reaction_type: 'love', created_at: '2026-01-01T00:00:00Z', user: {} },
  ]

  assert.deepEqual(
    filterReactionRows(reactions, { search: '  aLeX ' }).map((reaction) => reaction.user.full_name),
    ['Alex Rivera'],
  )
  assert.equal(filterReactionRows(reactions, { search: 'alex', reactionType: 'like' }).length, 0)
})
