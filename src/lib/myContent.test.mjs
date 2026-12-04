import assert from 'node:assert/strict'
import test from 'node:test'
import { buildMyContentItems, filterMyContentItems } from './myContent.mjs'

test('my content listing combines posts, blogs, discussions, events, and tourist spots by date', () => {
  const items = buildMyContentItems({
    blogs: [{ id: 'blog-1', title: 'Story', status: 'draft', approval_status: 'pending', created_at: '2026-01-01' }],
    posts: [{ id: 'post-1', title: 'Update', status: 'published', created_at: '2026-01-05' }],
    forums: [{ id: 'forum-1', title: 'Question', status: 'active', created_at: '2026-01-04' }],
    events: [{ id: 'event-1', title: 'Gathering', status: 'published', approval_status: 'approved', created_at: '2026-01-03' }],
    touristSpots: [{ id: 'spot-1', name: 'Falls', status: 'active', created_at: '2026-01-02' }],
  })

  assert.deepEqual(items.map((item) => item.type), [
    'Community post',
    'Forum discussion',
    'Event',
    'Tourist spot',
    'Blog',
  ])
  assert.equal(items.find((item) => item.id === 'blog-1').actionLabel, 'Edit')
  assert.equal(items.find((item) => item.id === 'event-1').href, '/info/user/events/event-1')
  assert.equal(items.find((item) => item.id === 'spot-1').href, '/info/visitor/tourist-spots/spot-1')
  assert.equal(items.find((item) => item.id === 'blog-1').canArchive, false)
  assert.equal(items.find((item) => item.id === 'event-1').canArchive, true)
})

test('published content can be archived and archived approval-backed content stays labeled archived', () => {
  const items = buildMyContentItems({
    blogs: [{ id: 'blog-1', title: 'Story', status: 'published', approval_status: 'approved' }],
    posts: [{ id: 'post-1', title: 'Update', status: 'published' }],
    forums: [{ id: 'forum-1', title: 'Question', status: 'published' }],
    events: [{ id: 'event-1', title: 'Gathering', status: 'published', approval_status: 'approved' }],
    touristSpots: [{ id: 'spot-1', name: 'Falls', status: 'active' }],
  })
  assert.equal(items.every((item) => item.canArchive), true)

  const archivedItems = buildMyContentItems({
    blogs: [{ id: 'blog-1', title: 'Story', status: 'archived', approval_status: 'approved' }],
    events: [{ id: 'event-1', title: 'Gathering', status: 'archived', approval_status: 'approved' }],
  })
  assert.deepEqual(archivedItems.map((item) => item.status), ['archived', 'archived'])
  assert.equal(archivedItems.some((item) => item.canArchive), false)
})

test('my content category pages only show their matching summaries', () => {
  const items = buildMyContentItems({
    blogs: [{ id: 'blog-1', title: 'Story', status: 'draft' }],
    posts: [{ id: 'post-1', title: 'Update', status: 'published' }],
    forums: [{ id: 'forum-1', title: 'Question', status: 'active' }],
    events: [{ id: 'event-1', title: 'Gathering', status: 'published', approval_status: 'approved' }],
    touristSpots: [{ id: 'spot-1', name: 'Falls', status: 'active' }],
  })

  assert.deepEqual(filterMyContentItems(items, 'forum').map((item) => item.type), ['Forum discussion'])
  assert.deepEqual(filterMyContentItems(items, 'tourist-spots').map((item) => item.type), ['Tourist spot'])
  assert.deepEqual(filterMyContentItems(items, 'blogs').map((item) => item.type).sort(), ['Blog', 'Community post'])
  assert.deepEqual(filterMyContentItems(items, 'events').map((item) => item.type), ['Event'])
  assert.deepEqual(filterMyContentItems(items, 'invalid'), [])
})
