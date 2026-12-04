const SECTION_TOKEN_PATTERN = /<\/?\s*(p|li|blockquote|h1|h2|figcaption)\b[^>]*>/gi

function countTextWords(html) {
  const text = String(html || '')
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;|&#160;/gi, ' ')
    .replace(/&amp;/gi, '&')
  const trimmed = text.trim()
  return trimmed ? trimmed.split(/\s+/).length : 0
}

export function getBlogReadingSections(html) {
  const source = String(html || '')
  const stack = []
  const candidates = []

  for (const match of source.matchAll(SECTION_TOKEN_PATTERN)) {
    const tag = match[1].toLowerCase()
    const isClosing = /^<\//.test(match[0])

    if (!isClosing) {
      stack.push({
        tag,
        contentStart: match.index + match[0].length,
        hasNestedSection: false,
      })
      continue
    }

    let nodeIndex = stack.length - 1
    while (nodeIndex >= 0 && stack[nodeIndex].tag !== tag) nodeIndex -= 1
    if (nodeIndex < 0) continue

    const [node] = stack.splice(nodeIndex, 1)
    if (!node.hasNestedSection) {
      const words = countTextWords(source.slice(node.contentStart, match.index))
      if (words > 0) candidates.push(words)
    }
    if (stack.length) stack[stack.length - 1].hasNestedSection = true
  }

  const sectionWords = candidates.length ? candidates : [countTextWords(html)].filter((words) => words > 0)

  return {
    sectionWords,
    totalWords: sectionWords.reduce((total, words) => total + words, 0),
  }
}

export function getBlogReadingProgressPercent(completedSections, totalSections) {
  if (!Number.isInteger(completedSections) || completedSections < 0
      || !Number.isInteger(totalSections) || totalSections < 1) {
    return 0
  }
  return Math.min(100, Math.floor((completedSections / totalSections) * 100))
}

export function getPageScrollProgress(scrollTop, scrollHeight, viewportHeight) {
  const maximumScroll = Math.max(0, scrollHeight - viewportHeight)
  if (maximumScroll === 0) return 0
  return Math.min(1, Math.max(0, scrollTop) / maximumScroll)
}

export function getBlogReadingMissionMessage(progress) {
  const completed = Number(progress?.daily_awards)
  const limit = Number(progress?.daily_limit)
  if (!Number.isInteger(completed) || !Number.isInteger(limit) || limit < 1) return null

  if (progress.awarded) {
    const remaining = Math.max(0, limit - completed)
    const missionUpdate = remaining > 0
      ? `Read ${remaining} more qualifying blog${remaining === 1 ? '' : 's'} today to complete the mission.`
      : "You've completed today's reading mission!"
    return {
      type: 'success',
      message: `You earned ${Number(progress.points_awarded || 0)} points! Reading mission: ${completed}/${limit} blogs complete. ${missionUpdate}`,
    }
  }

  if (completed >= limit) {
    return {
      type: 'info',
      message: `You've already completed today's reading mission (${limit}/${limit}). You can earn more reading points tomorrow.`,
    }
  }

  return null
}
