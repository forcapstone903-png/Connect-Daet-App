import assert from 'node:assert/strict'
import test from 'node:test'
import {
  clamp100,
  haversineDistanceKm,
  normalizedOverlap,
  normalizeDistance,
  normalizeRecency,
  PEOPLE_RECOMMENDATION_LIMIT,
  rankPeopleByFollowers,
  selectPeopleForRefresh,
  scorePeople,
  scoreStory,
  scorePlace,
  scoreEvent,
} from './personalizedRecommendationScoring.mjs'

test('normalizes factors and weighted scores to 0-100', () => {
  assert.equal(clamp100(-4), 0)
  assert.equal(clamp100(140), 100)
  assert.equal(normalizedOverlap(['Beach', 'Food'], ['Beach']), 50)
  assert.equal(normalizeRecency(Date.now(), Date.now()), 100)
})

test('distance is null when coordinates are missing', () => {
  assert.equal(haversineDistanceKm({ latitude: null, longitude: null }, { latitude: 14, longitude: 122 }), null)
  assert.equal(normalizeDistance(null), 50)
})

test('hybrid weighted scores use the required weights', () => {
  assert.equal(scorePeople({ interests: 100, mutual: 100, activity: 100, popularity: 100 }), 100)
  assert.equal(scoreStory({ interest: 100, engagement: 100, recency: 100, popularity: 100, interaction: 100 }), 100)
  assert.equal(scorePlace({ interest: 100, distance: 100, rating: 100, popularity: 100, interaction: 100 }), 100)
  assert.equal(scoreEvent({ interest: 100, proximity: 100, upcoming: 100, popularity: 100 }), 100)
})

test('selected interests outweigh all other individual recommendation factors', () => {
  assert.ok(scorePeople({ interests: 100 }) > scorePeople({ mutual: 100 }))
  assert.ok(scoreStory({ interest: 100 }) > scoreStory({ engagement: 100, recency: 100, popularity: 100, interaction: 100 }))
  assert.ok(scorePlace({ interest: 100 }) > scorePlace({ distance: 100, rating: 100, popularity: 100, interaction: 100 }))
  assert.ok(scoreEvent({ interest: 100 }) > scoreEvent({ proximity: 100, upcoming: 100, popularity: 100 }))
  assert.equal(normalizedOverlap(['beach'], ['beach', 'food']), 100)
})

test('refresh returns unshown people while alternatives exist, then falls back when exhausted', () => {
  const people = [{ id: 'one' }, { id: 'two' }, { id: 'three' }]
  assert.deepEqual(selectPeopleForRefresh(people, ['one'], 2), [{ id: 'two' }, { id: 'three' }])
  assert.deepEqual(selectPeopleForRefresh(people, ['one', 'two', 'three'], 2), [{ id: 'one' }, { id: 'two' }])
})

test('people recommendations prioritize follower counts and stay within the four-card limit', () => {
  const people = [
    { id: 'newer', follower_count: 2, recommendationScore: 90 },
    { id: 'popular', follower_count: 25, recommendationScore: 20 },
    { id: 'middle', follower_count: 11, recommendationScore: 60 },
    { id: 'fourth', follower_count: 8, recommendationScore: 40 },
    { id: 'fifth', follower_count: 4, recommendationScore: 100 },
  ]
  const ranked = rankPeopleByFollowers(people)
  assert.deepEqual(ranked.slice(0, PEOPLE_RECOMMENDATION_LIMIT).map(({ id }) => id), [
    'popular',
    'middle',
    'fourth',
    'fifth',
  ])
})
