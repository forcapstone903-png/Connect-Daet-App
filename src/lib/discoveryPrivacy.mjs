function getPrivacyLevel(profile) {
  if (profile?.is_public === false) {
    return ['followers', 'private'].includes(profile.privacy_level) ? profile.privacy_level : 'followers'
  }
  return profile?.privacy_level || 'public'
}

export function canViewDiscoveryProfile(profile, accountId, viewerId, followedIds, blockedIds) {
  if (!accountId) return true
  if (blockedIds.has(accountId)) return false
  if (accountId === viewerId) return true
  return getPrivacyLevel(profile) === 'public' || followedIds.has(accountId)
}

export function canDiscoverPerson(profile, accountId, viewerId, followedIds, blockedIds) {
  return profile?.privacy_preferences?.searchable !== false
    && canViewDiscoveryProfile(profile, accountId, viewerId, followedIds, blockedIds)
}

export function matchesPeopleFollowingFilter(accountId, followingOnly, followedIds) {
  return followingOnly ? followedIds.has(accountId) : !followedIds.has(accountId)
}

export function toPublicDiscoveryPerson(person) {
  return Object.fromEntries(Object.entries(person).filter(([key]) => key !== 'last_login'))
}
