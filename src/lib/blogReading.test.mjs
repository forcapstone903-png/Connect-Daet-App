import test from 'node:test'
import assert from 'node:assert/strict'
import {
  getBlogReadingMissionMessage,
  getBlogReadingProgressPercent,
  getBlogReadingSections,
  getPageScrollProgress,
} from './blogReading.mjs'

test('reading sections use visible text blocks without double-counting nested list paragraphs', () => {
  const result = getBlogReadingSections(
    '<h1>Daet guide</h1><p>First paragraph with <strong>bold</strong>.</p><ul><li><p>Nested list text</p></li><li>Second bullet</li></ul>'
  )

  assert.deepEqual(result.sectionWords, [2, 4, 3, 2])
  assert.equal(result.totalWords, 11)
})

test('reading progress supports plain text blogs without block markup', () => {
  assert.deepEqual(getBlogReadingSections('A simple published blog.'), {
    sectionWords: [4],
    totalWords: 4,
  })
})

test('reading completion percentage is based on qualifying sections', () => {
  assert.equal(getBlogReadingProgressPercent(3, 4), 75)
  assert.equal(getBlogReadingProgressPercent(2, 3), 66)
  assert.equal(getBlogReadingProgressPercent(6, 4), 100)
})

test('page scroll progress covers the full scroll range and handles non-scrollable pages', () => {
  assert.equal(getPageScrollProgress(0, 1200, 600), 0)
  assert.equal(getPageScrollProgress(300, 1200, 600), 0.5)
  assert.equal(getPageScrollProgress(600, 1200, 600), 1)
  assert.equal(getPageScrollProgress(700, 1200, 600), 1)
  assert.equal(getPageScrollProgress(0, 500, 600), 0)
})

test('reading mission notification shows how many blogs remain or confirms completion', () => {
  assert.deepEqual(getBlogReadingMissionMessage({
    awarded: true,
    points_awarded: 10,
    daily_awards: 1,
    daily_limit: 5,
  }), {
    type: 'success',
    message: 'You earned 10 points! Reading mission: 1/5 blogs complete. Read 4 more qualifying blogs today to complete the mission.',
  })

  assert.match(getBlogReadingMissionMessage({
    awarded: true,
    points_awarded: 10,
    daily_awards: 5,
    daily_limit: 5,
  }).message, /completed today's reading mission/)
})
