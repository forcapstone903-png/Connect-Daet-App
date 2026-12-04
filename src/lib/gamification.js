const POINT_REWARDS = Object.freeze({
  COMMENT: 0.01,
  APPROVED_POST: 10,
})

const LEVEL_THRESHOLDS = Object.freeze([0, 120, 350, 800, 1500, 2500])

function normalizePoints(points = 0) {
  const value = Number(points)
  return Number.isFinite(value) ? Math.max(0, value) : 0
}

function getLevelFromPoints(points = 0) {
  const totalPoints = normalizePoints(points)
  for (let index = LEVEL_THRESHOLDS.length - 1; index >= 0; index -= 1) {
    if (totalPoints >= LEVEL_THRESHOLDS[index]) return index + 1
  }
  return 1
}

function getLevelProgressDetails(points = 0) {
  const totalPoints = normalizePoints(points)
  const currentLevel = getLevelFromPoints(totalPoints)
  const currentLevelPoints = LEVEL_THRESHOLDS[currentLevel - 1]
  const nextLevelPoints = LEVEL_THRESHOLDS[currentLevel] ?? null
  const progress = nextLevelPoints === null
    ? 100
    : Math.max(0, Math.min(100, Math.round(
      ((totalPoints - currentLevelPoints) / (nextLevelPoints - currentLevelPoints)) * 100,
    )))

  return {
    currentLevel,
    progress,
    nextLevel: nextLevelPoints === null ? null : currentLevel + 1,
    nextLevelPoints,
    pointsToNextLevel: nextLevelPoints === null ? null : Math.max(0, nextLevelPoints - totalPoints),
  }
}

function getLevelProgress(points = 0) {
  return getLevelProgressDetails(points).progress
}

function getDailyStreak(dates = []) {
  const unique = [...new Set(dates.filter(Boolean))].sort((a, b) => new Date(a) - new Date(b))
  if (!unique.length) {
    return { current: 0, longest: 0 }
  }

  let longest = 1
  let current = 1
  let previousDate = null

  for (const entry of unique) {
    const date = new Date(entry)
    if (Number.isNaN(date.getTime())) continue

    if (previousDate) {
      const diffDays = Math.round((date.getTime() - previousDate.getTime()) / 86400000)
      if (diffDays === 1) {
        current += 1
        longest = Math.max(longest, current)
      } else if (diffDays > 1) {
        current = 1
      }
    }

    previousDate = date
  }

  const today = new Date()
  const todayKey = today.toISOString().slice(0, 10)
  const yesterday = new Date(today.getTime() - 86400000).toISOString().slice(0, 10)
  const hasToday = unique.includes(todayKey)
  const hasYesterday = unique.includes(yesterday)

  const activeCurrent = hasToday || (hasYesterday && unique.includes(yesterday)) ? current : 0

  return { current: activeCurrent || 1, longest }
}

function getRewardBadges(points = 0, milestones = [
  { name: 'First Visit', description: 'Joined the community', points: 0 },
  { name: 'Explorer', description: 'Reach 120 points', points: 120 },
  { name: 'Top Contributor', description: 'Reach 350 points', points: 350 },
  { name: 'Community Guide', description: 'Reach 800 points', points: 800 },
  { name: 'Local Legend', description: 'Reach 1,500 points', points: 1500 },
]) {
  return milestones
    .filter((milestone) => points >= milestone.points)
    .map(({ name, description }) => ({ name, description }))
}

module.exports = {
  POINT_REWARDS,
  getLevelFromPoints,
  getLevelProgress,
  getLevelProgressDetails,
  getDailyStreak,
  getRewardBadges,
}
