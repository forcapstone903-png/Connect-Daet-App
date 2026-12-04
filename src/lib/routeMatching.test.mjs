import assert from 'node:assert/strict'
import test from 'node:test'
import { getActiveNavigationHref } from './routeMatching.mjs'

const userNavigation = [
  { href: '/info/user/dashboard', exact: true },
  { href: '/info/user/profile' },
  { href: '/info/user/blogs/new', exact: true },
]

test('matches nested pages only at route boundaries', () => {
  assert.equal(getActiveNavigationHref('/info/user/profile/edit', userNavigation), '/info/user/profile')
  assert.equal(getActiveNavigationHref('/info/user/profiled', userNavigation), null)
})

test('selects only the most specific matching navigation item', () => {
  const items = [
    { href: '/info/user' },
    { href: '/info/user/profile' },
  ]

  assert.equal(getActiveNavigationHref('/info/user/profile/archive', items), '/info/user/profile')
})

test('matches query-specific items and prefers them over a general route', () => {
  const items = [
    { href: '/info/visitor/search' },
    { href: '/info/visitor/search?type=blogs' },
  ]

  assert.equal(
    getActiveNavigationHref('/info/visitor/search', items, new URLSearchParams('type=blogs')),
    '/info/visitor/search?type=blogs',
  )
  assert.equal(
    getActiveNavigationHref('/info/visitor/search', items, new URLSearchParams('type=events')),
    '/info/visitor/search',
  )
})

test('highlights the blog directory sidebar item only on the blogs filter', () => {
  const items = [
    { href: '/info/user/forums' },
    { href: '/info/user/search?type=blogs' },
  ]

  assert.equal(
    getActiveNavigationHref('/info/user/search', items, new URLSearchParams('type=blogs')),
    '/info/user/search?type=blogs',
  )
  assert.equal(
    getActiveNavigationHref('/info/user/search', items, new URLSearchParams('type=events')),
    null,
  )
})

test('reads query params from URL-shaped paths and ignores fragments', () => {
  const item = { href: '/info/visitor/search?type=blogs#stories' }

  assert.equal(
    getActiveNavigationHref('/info/visitor/search?type=blogs#top', [item]),
    item.href,
  )
  assert.equal(
    getActiveNavigationHref('/info/visitor/search?type=events#top', [item]),
    null,
  )
  assert.equal(
    getActiveNavigationHref(
      '/info/visitor/search?type=blogs',
      [item],
      new URLSearchParams('type=events'),
    ),
    null,
  )
})

test('does not highlight visitor blogs on other search routes', () => {
  const blogs = {
    href: '/info/visitor/search?type=blogs',
    matchPaths: ['/info/visitor/search', '/info/visitor/blog'],
  }

  assert.equal(
    getActiveNavigationHref('/info/visitor/search', [blogs], new URLSearchParams('type=blogs')),
    blogs.href,
  )
  assert.equal(
    getActiveNavigationHref('/info/visitor/search', [blogs], new URLSearchParams('type=events')),
    null,
  )
  assert.equal(
    getActiveNavigationHref('/info/visitor/search', [blogs], new URLSearchParams('q=beach')),
    null,
  )
  assert.equal(
    getActiveNavigationHref('/info/visitor/blog/story-id', [blogs]),
    blogs.href,
  )
})

test('honors exact query matching and default query values', () => {
  const item = { href: '/info/admin/settings/general', exact: true }
  const defaultedItem = {
    href: '/info/admin/blogs?status=all',
    exact: true,
    defaultParams: { status: 'all' },
  }

  assert.equal(getActiveNavigationHref(item.href, [item], new URLSearchParams('extra=1')), null)
  assert.equal(getActiveNavigationHref(defaultedItem.href, [defaultedItem]), defaultedItem.href)
})

test('supports route aliases for nested public pages', () => {
  const stories = {
    href: '/info/visitor/search',
    matchPaths: ['/info/visitor/search', '/info/visitor/blog'],
  }

  assert.equal(getActiveNavigationHref('/info/visitor/blog/post-id', [stories]), stories.href)
})