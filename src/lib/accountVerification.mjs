function firstNonEmptyText(...values) {
  return values.map((value) => String(value || '').trim()).find(Boolean) || ''
}

export function getAccountVerificationChecks({
  user = {},
  profile = {},
  accountAgeDays = 0,
  hasActiveRestriction = false,
  warningCount = 0,
} = {}) {
  const fullName = firstNonEmptyText(profile.full_name, user.full_name)
  const bio = firstNonEmptyText(profile.bio, user.bio)
  const city = firstNonEmptyText(profile.city, user.city)
  const country = firstNonEmptyText(profile.country, user.country)
  const profileComplete = Boolean(fullName && bio && (city || country))
  const profilePictureAdded = Boolean(firstNonEmptyText(user.profile_image_url, profile.profile_image_url))
  const coverPhotoAdded = Boolean(firstNonEmptyText(profile.cover_photo_url))

  return [
    { id: 'active-account', label: 'Account is active', passed: user.status === 'active' },
    { id: 'email-verified', label: 'Email address is verified', passed: user.email_verified === true },
    { id: 'profile-picture', label: 'Profile picture is set', passed: profilePictureAdded },
    { id: 'cover-photo', label: 'Cover photo is set', passed: coverPhotoAdded },
    { id: 'profile-complete', label: 'Profile has a name, bio, and location', passed: profileComplete },
    { id: 'account-age', label: 'Account is at least 7 days old', passed: Number(accountAgeDays) >= 7 },
    { id: 'no-restriction', label: 'No active posting restriction', passed: hasActiveRestriction !== true },
    { id: 'moderation-history', label: 'No prior moderation warnings', passed: Number(warningCount) === 0 },
  ]
}

export function areAccountVerificationChecksComplete(checks) {
  return Array.isArray(checks) && checks.length > 0 && checks.every((check) => check.passed === true)
}

export function isVerificationBlockedByStaff(trust, userId) {
  return trust?.is_verified !== true
    && Boolean(trust?.updated_by)
    && trust.updated_by !== userId
}
