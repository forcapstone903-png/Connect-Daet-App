import test from 'node:test'
import assert from 'node:assert/strict'
import {
  isDiscoveryFilterSupported,
  isDiscoverySortSupported,
  matchesDiscoveryCategory,
} from './discoveryFilters.mjs'

test('discovery category filters match labels to stored category slugs', () => {
  assert.equal(matchesDiscoveryCategory('travel_guides', 'Travel'), true)
  assert.equal(matchesDiscoveryCategory('Food & Dining', 'Food'), true)
  assert.equal(matchesDiscoveryCategory('culture', 'Food'), false)
})

test('discovery sort options are limited to sorts implemented for each type', () => {
  assert.equal(isDiscoverySortSupported('blogs', 'viewed'), true)
  assert.equal(isDiscoverySortSupported('blogs', 'distance'), false)
  assert.equal(isDiscoverySortSupported('spots', 'rated'), true)
})

test('discovery filters report when they do not apply to a selected type', () => {
  assert.equal(isDiscoveryFilterSupported('blogs', 'category'), true)
  assert.equal(isDiscoveryFilterSupported('blogs', 'date'), false)
  assert.equal(isDiscoveryFilterSupported('events', 'free'), true)
  assert.equal(isDiscoveryFilterSupported('people', 'saved'), false)
  assert.equal(isDiscoveryFilterSupported('threads', 'following'), true)
  assert.equal(isDiscoveryFilterSupported('threads', 'saved'), true)
})
