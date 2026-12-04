import assert from 'node:assert/strict'
import test from 'node:test'
import {
  canDiscoverPerson,
  canViewDiscoveryProfile,
  matchesPeopleFollowingFilter,
  toPublicDiscoveryPerson,
} from './discoveryPrivacy.mjs'

const followedIds = new Set(['followed'])
const blockedIds = new Set(['blocked'])

test('discovery profile visibility follows public and follower-only privacy settings', () => {
  assert.equal(canViewDiscoveryProfile(null, 'public', 'viewer', followedIds, blockedIds), true)
  assert.equal(canViewDiscoveryProfile({ privacy_level: 'followers' }, 'followed', 'viewer', followedIds, blockedIds), true)
  assert.equal(canViewDiscoveryProfile({ privacy_level: 'private' }, 'private', 'viewer', followedIds, blockedIds), false)
  assert.equal(canViewDiscoveryProfile({ is_public: false }, 'followed', 'viewer', followedIds, blockedIds), true)
  assert.equal(canViewDiscoveryProfile({ privacy_level: 'private' }, 'viewer', 'viewer', followedIds, blockedIds), true)
  assert.equal(canViewDiscoveryProfile(null, 'blocked', 'viewer', followedIds, blockedIds), false)
})

test('people discovery respects searchable profile preferences', () => {
  assert.equal(canDiscoverPerson({ privacy_preferences: { searchable: false } }, 'public', 'viewer', followedIds, blockedIds), false)
  assert.equal(canDiscoverPerson({ privacy_level: 'private' }, 'followed', 'viewer', followedIds, blockedIds), true)
})

test('people following filter returns followed accounts and hides them from suggestions', () => {
  assert.equal(matchesPeopleFollowingFilter('followed', true, followedIds), true)
  assert.equal(matchesPeopleFollowingFilter('public', true, followedIds), false)
  assert.equal(matchesPeopleFollowingFilter('followed', false, followedIds), false)
  assert.equal(matchesPeopleFollowingFilter('public', false, followedIds), true)
})

test('public discovery person omits last-login activity while retaining public fields', () => {
  const publicPerson = toPublicDiscoveryPerson({
    id: 'person',
    full_name: 'Community Member',
    last_login: '2026-12-03T00:00:00Z',
    recommendationScore: 80,
  })

  assert.deepEqual(publicPerson, {
    id: 'person',
    full_name: 'Community Member',
    recommendationScore: 80,
  })
  assert.equal(Object.hasOwn(publicPerson, 'last_login'), false)
})
