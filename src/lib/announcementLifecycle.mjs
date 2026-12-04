export const ANNOUNCEMENT_LIFETIME_MS = 24 * 60 * 60 * 1000

export function getAnnouncementExpiresAt(publishedAt) {
  const timestamp = Date.parse(publishedAt || '')
  return Number.isFinite(timestamp)
    ? new Date(timestamp + ANNOUNCEMENT_LIFETIME_MS).toISOString()
    : null
}

export function getEffectiveAnnouncementStatus(announcement, now = Date.now()) {
  const status = announcement?.status || 'draft'
  if (status !== 'published') return status

  const expiresAt = Date.parse(announcement.expires_at || '')
  return Number.isFinite(expiresAt) && expiresAt > now ? 'published' : 'archived'
}
