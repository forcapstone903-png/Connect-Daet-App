const assert = require('node:assert/strict')
const test = require('node:test')
const { getLevelFromPoints, getLevelProgress, getLevelProgressDetails } = require('./gamification')

test('calculates level progress within the current level range', () => {
  const cases = [
    [10.07, 1, 8],
    [120, 2, 0],
    [235, 2, 50],
    [350, 3, 0],
    [575, 3, 50],
    [800, 4, 0],
    [1150, 4, 50],
    [1500, 5, 0],
    [2000, 5, 50],
    [2500, 6, 100],
  ]

  for (const [points, level, progress] of cases) {
    assert.equal(getLevelFromPoints(points), level)
    assert.equal(getLevelProgress(points), progress)
  }
})

test('reports points remaining to the next level and handles the maximum level', () => {
  assert.deepEqual(getLevelProgressDetails(10.07), {
    currentLevel: 1,
    progress: 8,
    nextLevel: 2,
    nextLevelPoints: 120,
    pointsToNextLevel: 109.93,
  })

  assert.deepEqual(getLevelProgressDetails(2500), {
    currentLevel: 6,
    progress: 100,
    nextLevel: null,
    nextLevelPoints: null,
    pointsToNextLevel: null,
  })
})
