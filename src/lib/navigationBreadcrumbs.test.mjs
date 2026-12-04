import assert from 'node:assert/strict'
import test from 'node:test'
import { getNavigationBreadcrumbs } from './navigationBreadcrumbs.mjs'

function expectedBreadcrumbs(home, parents, current) {
  return [
    { label: home[0], href: home[1] },
    ...parents.map(([label, href]) => ({ label, href })),
    { label: current },
  ]
}

test('matches breadcrumb routes consistently with query strings and trailing slashes', () => {
  assert.deepEqual(
    getNavigationBreadcrumbs('/info/visitor/blog/example-story/?source=search'),
    [
      { label: 'Explore Daet', href: '/info/visitor' },
      { label: 'Stories', href: '/info/visitor/search?type=blogs' },
      { label: 'Story Details' },
    ],
  )
})

test('builds breadcrumbs for user and visitor detail routes', () => {
  const cases = [
    [
      '/info/user/events',
      ['Dashboard', '/info/user/dashboard'],
      [],
      'Events',
    ],
    [
      '/info/user/events/event-1',
      ['Dashboard', '/info/user/dashboard'],
      [['Events', '/info/user/events']],
      'Event Details',
    ],
    [
      '/info/user/forums',
      ['Dashboard', '/info/user/dashboard'],
      [],
      'Forums',
    ],
    [
      '/info/user/forums/topic-1',
      ['Dashboard', '/info/user/dashboard'],
      [['Forums', '/info/user/forums']],
      'Discussion Details',
    ],
    [
      '/info/user/tourist-spots',
      ['Dashboard', '/info/user/dashboard'],
      [],
      'Places',
    ],
    [
      '/info/user/tourist-spots/spot-1',
      ['Dashboard', '/info/user/dashboard'],
      [['Places', '/info/user/tourist-spots']],
      'Destination Details',
    ],
    [
      '/info/user/posts/post-1',
      ['Dashboard', '/info/user/dashboard'],
      [
        ['Community', '/info/user/dashboard#community'],
        ['Posts', '/info/user/dashboard#community-posts'],
      ],
      'Post Details',
    ],
    [
      '/info/user/blogs/new',
      ['Dashboard', '/info/user/dashboard'],
      [['My Stories', '/info/user/blog-submissions']],
      'Create Post',
    ],
    [
      '/info/user/blogs/story-1/edit',
      ['Dashboard', '/info/user/dashboard'],
      [['My Stories', '/info/user/blog-submissions']],
      'Edit Story',
    ],
    [
      '/info/user/blogs/story-1',
      ['Dashboard', '/info/user/dashboard'],
      [],
      'Story Details',
    ],
    [
      '/info/user/profile/edit',
      ['Dashboard', '/info/user/dashboard'],
      [['Profile', '/info/user/profile']],
      'Edit',
    ],
    [
      '/info/user/profile/connections',
      ['Dashboard', '/info/user/dashboard'],
      [['Profile', '/info/user/profile']],
      'Connections',
    ],
    [
      '/info/user/profile/archive',
      ['Dashboard', '/info/user/dashboard'],
      [['Profile', '/info/user/profile']],
      'Archive',
    ],
    [
      '/info/user/profile/member-1',
      ['Dashboard', '/info/user/dashboard'],
      [['Connections', '/info/user/profile/connections']],
      'Profile Details',
    ],
    [
      '/info/user/messaging/person-1/pinned',
      ['Dashboard', '/info/user/dashboard'],
      [
        ['Messages', '/info/user/messaging'],
        ['Conversation', '/info/user/messaging/person-1'],
      ],
      'Pinned Messages',
    ],
    [
      '/info/user/messaging/archived',
      ['Dashboard', '/info/user/dashboard'],
      [['Messages', '/info/user/messaging']],
      'Archived Messages',
    ],
    [
      '/info/user/messaging/person-1',
      ['Dashboard', '/info/user/dashboard'],
      [['Messages', '/info/user/messaging']],
      'Conversation',
    ],
    [
      '/info/user/announcements/notice-1',
      ['Dashboard', '/info/user/dashboard'],
      [['Announcements', '/info/user/announcements']],
      'Announcement Details',
    ],
    [
      '/info/visitor/tourist-spots/spot-1',
      ['Explore Daet', '/info/visitor'],
      [['Places', '/info/visitor/tourist-spots']],
      'Destination Details',
    ],
    [
      '/info/visitor/events/event-1',
      ['Explore Daet', '/info/visitor'],
      [['Events', '/info/visitor/events']],
      'Event Details',
    ],
    [
      '/info/visitor/alerts/alert-1',
      ['Explore Daet', '/info/visitor'],
      [['Alerts', '/info/visitor/alerts']],
      'Alert Details',
    ],
    [
      '/info/visitor/forum/topic-1',
      ['Explore Daet', '/info/visitor'],
      [['Forum', '/info/visitor/forum']],
      'Discussion Details',
    ],
  ]

  for (const [pathname, home, parents, current] of cases) {
    assert.deepEqual(
      getNavigationBreadcrumbs(pathname),
      expectedBreadcrumbs(home, parents, current),
      pathname,
    )
  }
})

test('builds breadcrumbs for admin route categories', () => {
  const home = ['Dashboard', '/info/admin/dashboard']
  const cases = [
    ['/info/admin/settings/security', [['Settings', '/info/admin/settings']], 'Security'],
    ['/info/admin/account/sessions', [['My Account', '/info/admin/account']], 'Sessions'],
    ['/info/admin/data/backups', [['Data', '/info/admin/data']], 'Backups'],
    ['/info/admin/analytics/visitors', [['Analytics', '/info/admin/analytics']], 'Visitors'],
    ['/info/admin/notifications/inbox', [['Notifications', '/info/admin/notifications']], 'Inbox'],
    ['/info/admin/forum-submissions', [['Community', '/info/admin/forum']], 'Forum Submissions'],
    ['/info/admin/post-moderation', [['Moderation', '/info/admin/moderation']], 'Post Moderation'],
    ['/info/admin/inquiry-forum', [['Moderation', '/info/admin/moderation']], 'Inquiry Forum'],
    [
      '/info/admin/moderation/notifications',
      [['Moderation', '/info/admin/moderation']],
      'Post Notifications',
    ],
    [
      '/info/admin/notifications/send',
      [['Notifications', '/info/admin/notifications']],
      'Send Announcement',
    ],
    ['/info/admin/community/discussions', [['Community', '/info/admin/community']], 'Discussions'],
    ['/info/admin/event-approvals', [['Events', '/info/admin/events']], 'Event Approvals'],
    ['/info/admin/blogs', [['Moderation', '/info/admin/moderation']], 'Blog Approvals'],
    ['/info/admin/forum', [['Community', '/info/admin/community']], 'Forum'],
    [
      '/info/admin/tourist-spots',
      [['Tourism', '/info/admin/tourism-dashboard']],
      'Places',
    ],
    ['/info/admin/alerts', [['Tourism', '/info/admin/tourism-dashboard']], 'Alerts'],
    ['/info/admin/events', [['Tourism', '/info/admin/tourism-dashboard']], 'Events'],
    [
      '/info/admin/faqs',
      [['Public Information', '/info/admin/faqs']],
      'Frequently Asked Questions',
    ],
    ['/info/admin/feedback', [['Public Information', '/info/admin/faqs']], 'Feedback'],
    ['/info/admin/reviews', [['Public Information', '/info/admin/faqs']], 'Reviews'],
    [
      '/info/admin/community-guidelines',
      [['Moderation', '/info/admin/moderation']],
      'Community Guidelines',
    ],
  ]

  for (const [pathname, parents, current] of cases) {
    assert.deepEqual(
      getNavigationBreadcrumbs(pathname),
      expectedBreadcrumbs(home, parents, current),
      pathname,
    )
  }
})

test('returns no breadcrumbs for home pages and routes outside the supported sections', () => {
  for (const pathname of [
    '/info/admin/dashboard?tab=overview',
    '/info/admin/tourism-dashboard/',
    '/info/user/dashboard/',
    '/info/visitor/',
    '/info/about',
    '/info/administer/users',
    '/unrelated/path',
  ]) {
    assert.deepEqual(getNavigationBreadcrumbs(pathname), [], pathname)
  }
})

test('uses role-specific admin homes and only shows accessible parent links', () => {
  const pathname = '/info/admin/event-approvals'

  assert.deepEqual(getNavigationBreadcrumbs(pathname, { role: 'admin' }), [
    { label: 'Dashboard', href: '/info/admin/dashboard' },
    { label: 'Events', href: '/info/admin/events' },
    { label: 'Event Approvals' },
  ])
  assert.deepEqual(getNavigationBreadcrumbs(pathname, { role: 'tourism_officer' }), [
    { label: 'Dashboard', href: '/info/admin/tourism-dashboard' },
    { label: 'Events', href: '/info/admin/events' },
    { label: 'Event Approvals' },
  ])
  assert.deepEqual(getNavigationBreadcrumbs(pathname, { role: 'moderator' }), [
    { label: 'Dashboard', href: '/info/admin/moderator-dashboard' },
    { label: 'Event Approvals' },
  ])
  assert.deepEqual(getNavigationBreadcrumbs(pathname, {
    role: 'moderator',
    permissionOverrides: { grant: ['tourism.manage'] },
  }), [
    { label: 'Dashboard', href: '/info/admin/moderator-dashboard' },
    { label: 'Events', href: '/info/admin/events' },
    { label: 'Event Approvals' },
  ])
})

test('falls back to an accessible admin home when overrides revoke the role home permission', () => {
  assert.deepEqual(getNavigationBreadcrumbs('/info/admin/tourist-spots', {
    role: 'tourism_officer',
    permissionOverrides: { revoke: ['tourism.manage'] },
  }), [
    { label: 'Dashboard', href: '/info/admin/dashboard' },
    { label: 'Places' },
  ])
})

test('supports explicit breadcrumb home overrides without duplicating a parent', () => {
  assert.deepEqual(getNavigationBreadcrumbs('/info/admin/tourist-spots', {
    role: 'tourism_officer',
    homeHref: '/info/admin/tourism-dashboard',
    homeLabel: 'Tourism home',
  }), [
    { label: 'Tourism home', href: '/info/admin/tourism-dashboard' },
    { label: 'Places' },
  ])
})