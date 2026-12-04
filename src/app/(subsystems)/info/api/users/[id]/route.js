import { NextResponse } from 'next/server'
import { getServerSession } from '@/lib/serverAuth'
import { createSupabaseServiceRoleClient } from '@/lib/supabaseAdmin'
import { filterValidUuidValues } from '@/lib/uuid'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const adminSupabase = createSupabaseServiceRoleClient()

function canViewVisibility(visibility, authorId, viewerId, followedUserIds) {
  if (authorId === viewerId) return true
  if (visibility === 'private') return false
  if (visibility === 'followers') return followedUserIds.has(authorId)
  return true
}

function isMissingUsernameColumn(error) {
  const details = [error?.message, error?.details, error?.hint].filter(Boolean).join(' ')
  return error?.code === '42703'
    || error?.code === 'PGRST204'
    || /(?:column|schema cache).*username|username.*(?:column|does not exist|schema cache)/i.test(details)
}

async function getProfileUser(profileId) {
  let result = await adminSupabase
    .from('info_users')
    .select('id, full_name, username, profile_image_url, bio, city, country, points, level, user_type, status, created_at')
    .eq('id', profileId)
    .maybeSingle()

  if (result.error && isMissingUsernameColumn(result.error)) {
    result = await adminSupabase
      .from('info_users')
      .select('id, full_name, profile_image_url, bio, city, country, points, level, user_type, status, created_at')
      .eq('id', profileId)
      .maybeSingle()
  }
  return result
}

export async function GET(request, { params }) {
  if (!adminSupabase) {
    return NextResponse.json({ success: false, message: 'Profile service is not configured.' }, { status: 500 })
  }

  const resolvedParams = await params
  const profileId = resolvedParams?.id
  if (!profileId) {
    return NextResponse.json({ success: false, message: 'Profile id is required.' }, { status: 400 })
  }
  const viewerId = getServerSession(request)?.user_id || null
  const archivedOnly = new URL(request.url).searchParams.get('archived') === 'true'

  try {
    const [{ data: userData, error: userError }, { data: profileData, error: profileError }, { data: followRow, error: followError }, { data: followRequestRow, error: followRequestError }, { data: reverseFollowRow, error: reverseFollowError }, trustResult] = await Promise.all([
      getProfileUser(profileId),
      adminSupabase
        .from('profiles')
        .select('user_id, full_name, profile_image_url, cover_photo_url, bio, city, country, privacy_level, is_public')
        .eq('user_id', profileId)
        .maybeSingle(),
      viewerId && viewerId !== profileId
        ? adminSupabase
            .from('user_follows')
            .select('id')
            .eq('follower_id', viewerId)
            .eq('following_id', profileId)
            .maybeSingle()
        : Promise.resolve({ data: null }),
      viewerId && viewerId !== profileId
        ? adminSupabase
            .from('follow_requests')
            .select('id')
            .eq('follower_id', viewerId)
            .eq('following_id', profileId)
            .eq('status', 'pending')
            .maybeSingle()
        : Promise.resolve({ data: null }),
      viewerId && viewerId !== profileId
        ? adminSupabase
            .from('user_follows')
            .select('id')
            .eq('follower_id', profileId)
            .eq('following_id', viewerId)
            .maybeSingle()
        : Promise.resolve({ data: null }),
      adminSupabase
        .from('user_trust_profiles')
        .select('is_verified')
        .eq('user_id', profileId)
        .maybeSingle(),
    ])

    if (userError) throw userError
    if (profileError) throw profileError
    if (followError) throw followError
    if (reverseFollowError) throw reverseFollowError
    if (followRequestError) throw followRequestError
    if (trustResult.error && !['42P01', 'PGRST205'].includes(trustResult.error.code)) throw trustResult.error
    if (!userData || userData.status !== 'active') {
      return NextResponse.json({ success: false, message: 'This profile could not be found.' }, { status: 404 })
    }

    const isOwnProfile = viewerId === profileId
    const privacyLevel = profileData?.is_public === false
      ? (['followers', 'private'].includes(profileData.privacy_level) ? profileData.privacy_level : 'followers')
      : profileData?.privacy_level || 'public'
    const canViewProfileContent = isOwnProfile || privacyLevel === 'public' || Boolean(followRow)
    const followedProfileIds = new Set(followRow ? [profileId] : [])

    const [{ data: userPosts }, { data: blogs }, { data: threads }, { data: events }, { data: reposts }, { data: followRows }, { count: followersCount, error: followersCountError }, { count: followingCount, error: followingCountError }, { data: blockedRows, error: blockedError }] = await Promise.all([
      (async () => {
        const query = adminSupabase
          .from('info_user_posts')
          .select('id, user_id, title, content, status, created_at, updated_at, visibility')
          .eq('user_id', profileId)
          .order('created_at', { ascending: false })
          .limit(20)

        if (archivedOnly && viewerId === profileId) {
          const { data, error } = await query.in('status', ['archived'])
          if (!error) return { data: data || [], error: null }
          if (String(error.message || '').toLowerCase().includes('info_user_posts') && String(error.message || '').toLowerCase().includes('status')) {
            const { data: legacyData, error: legacyError } = await adminSupabase
              .from('info_user_posts')
              .select('id, user_id, title, content, created_at, updated_at, visibility')
              .eq('user_id', profileId)
              .order('created_at', { ascending: false })
              .limit(20)
            return { data: legacyData || [], error: legacyError }
          }
          return { data: [], error }
        }

        const visibleStatuses = isOwnProfile
          ? ['active', 'published', 'pending', 'rejected']
          : ['active', 'published']
        const { data, error } = await query.in('status', visibleStatuses)
        if (!error) return { data: data || [], error: null }
        if (String(error.message || '').toLowerCase().includes('info_user_posts') && String(error.message || '').toLowerCase().includes('status')) {
          const { data: legacyData, error: legacyError } = await adminSupabase
            .from('info_user_posts')
            .select('id, user_id, title, content, created_at, updated_at, visibility')
            .eq('user_id', profileId)
            .order('created_at', { ascending: false })
            .limit(20)
          return { data: legacyData || [], error: legacyError }
        }
        return { data: [], error }
      })(),
      adminSupabase
        .from('info_blogs')
        .select('id, title, excerpt, content, featured_image, images, videos, created_at, published_at, category, slug')
        .eq('created_by', profileId)
        .eq('status', 'published')
        .eq('approval_status', 'approved')
        .or(`published_at.is.null,published_at.lte.${new Date().toISOString()}`)
        .order('published_at', { ascending: false })
        .limit(20),
      adminSupabase
        .from('forum_threads')
        .select('id, title, content, image_urls, created_at, category_id')
        .eq('created_by', profileId)
        .in('status', ['active', 'published'])
        .order('created_at', { ascending: false })
        .limit(20),
      adminSupabase
        .from('info_events')
        .select('id, title, description, featured_image, images, videos, start_date, created_at, status')
        .eq('created_by', profileId)
        .eq('status', 'published')
        .eq('approval_status', 'approved')
        .order('start_date', { ascending: false })
        .limit(20),
      adminSupabase
        .from('reposts')
        .select('id, user_id, original_content_type, original_content_id, quote_text, created_at, status, visibility')
        .eq('user_id', profileId)
        .eq('status', archivedOnly && viewerId === profileId ? 'archived' : 'active')
        .order('created_at', { ascending: false })
        .limit(20),
      adminSupabase
        .from('user_follows')
        .select('follower_id, following_id')
        .or(`follower_id.eq.${profileId},following_id.eq.${profileId}`),
      adminSupabase
        .from('user_follows')
        .select('id', { count: 'exact', head: true })
        .eq('following_id', profileId),
      adminSupabase
        .from('user_follows')
        .select('id', { count: 'exact', head: true })
        .eq('follower_id', profileId),
      viewerId
        ? adminSupabase.from('user_blocks').select('blocked_id').eq('blocker_id', viewerId)
        : Promise.resolve({ data: [], error: null }),
    ])

    if (followersCountError) throw followersCountError
    if (followingCountError) throw followingCountError
    if (blockedError && blockedError.code !== '42P01') throw blockedError

    const [{ data: touristSpots, error: touristSpotsError }, { data: earnedBadges, error: earnedBadgesError }] = await Promise.all([
      adminSupabase
        .from('info_tourist_spots')
        .select('id, name, description, category, location, latitude, longitude, featured_image, images, videos, created_at')
        .eq('created_by', profileId)
        .eq('status', 'active')
        .order('created_at', { ascending: false })
        .limit(20),
      adminSupabase
        .from('user_badges')
        .select('id, badge_name, badge_icon, description, earned_at')
        .eq('user_id', profileId)
        .order('earned_at', { ascending: false }),
    ])
    if (touristSpotsError) throw touristSpotsError
    if (earnedBadgesError) throw earnedBadgesError

    const visibleUserPosts = (userPosts || []).filter((post) =>
      canViewVisibility(post.visibility, profileId, viewerId, followedProfileIds)
    )
    const visibleReposts = (reposts || []).filter((repost) =>
      canViewVisibility(repost.visibility, profileId, viewerId, followedProfileIds)
    )
    const repostIdsByType = (type) => [...new Set(visibleReposts.filter((repost) => repost.original_content_type === type).map((repost) => repost.original_content_id).filter(Boolean))]
    const repostOriginalQueries = [
      ['user_post', 'info_user_posts', 'id, user_id, title, content, created_at, updated_at, visibility', 'created_at'],
      ['blog', 'info_blogs', 'id, created_by, title, excerpt, content, featured_image, images, videos, media_layout, published_at, created_at, category', 'published_at'],
      ['forum_thread', 'forum_threads', 'id, created_by, title, content, created_at, category_id', 'created_at'],
      ['event', 'info_events', 'id, created_by, title, description, featured_image, images, videos, start_date, created_at, category, status, approval_status', 'start_date'],
      ['tourist_spot', 'info_tourist_spots', 'id, created_by, name, description, category, location, rating, entry_fee, opening_hours, best_visit_time, featured, featured_image, images, videos, created_at, status', 'created_at'],
    ].map(async ([type, table, fields, orderField]) => {
      const ids = repostIdsByType(type)
      if (!ids.length) return [type, []]
      const query = adminSupabase.from(table).select(fields).in('id', ids)
      if (!archivedOnly && (type === 'user_post' || type === 'forum_thread')) query.in('status', ['active', 'published'])
      if (!archivedOnly && (type === 'blog' || type === 'event')) query.eq('status', 'published')
      if (type === 'blog' || type === 'event') query.eq('approval_status', 'approved')
      if (!archivedOnly && type === 'tourist_spot') query.eq('status', 'active')
      const { data } = await query.order(orderField, { ascending: false })
      return [type, data || []]
    })
    const repostOriginalEntries = await Promise.all(repostOriginalQueries)
    const originalUserPostAuthors = [...new Set(
      repostOriginalEntries
        .filter(([type]) => type === 'user_post')
        .flatMap(([, items]) => items.map((item) => item.user_id).filter(Boolean))
    )]
    const { data: originalFollowRows, error: originalFollowError } = viewerId && originalUserPostAuthors.length
      ? await adminSupabase
          .from('user_follows')
          .select('following_id')
          .eq('follower_id', viewerId)
          .in('following_id', originalUserPostAuthors)
      : { data: [], error: null }
    if (originalFollowError) throw originalFollowError
    const followedOriginalAuthors = new Set((originalFollowRows || []).map((row) => row.following_id))
    const visibleRepostOriginalEntries = repostOriginalEntries.map(([type, items]) => [
      type,
      type === 'user_post'
        ? items.filter((post) => canViewVisibility(post.visibility, post.user_id, viewerId, followedOriginalAuthors))
        : items,
    ])
    const repostOriginalByKey = new Map()
    visibleRepostOriginalEntries.forEach(([type, items]) => {
      items.forEach((item) => repostOriginalByKey.set(`${type}:${item.id}`, item))
    })
    const repostAuthorIds = [...new Set(visibleRepostOriginalEntries.flatMap(([, items]) => items.map((item) => item.user_id || item.created_by).filter(Boolean)))]
    const { data: repostAuthors } = repostAuthorIds.length
      ? await adminSupabase.from('info_users').select('id, full_name, profile_image_url, user_type').in('id', repostAuthorIds)
      : { data: [] }
    const repostAuthorsById = new Map((repostAuthors || []).map((author) => [author.id, author]))

    const contentRefs = [
      ...(userPosts || []).map((item) => ({ type: 'user_post', id: item.id })),
      ...(blogs || []).map((item) => ({ type: 'blog', id: item.id })),
      ...(threads || []).map((item) => ({ type: 'forum_thread', id: item.id })),
      ...(events || []).map((item) => ({ type: 'event', id: item.id })),
    ]
    const contentIds = filterValidUuidValues([...new Set(contentRefs.map((item) => item.id))])
    const [{ data: reactions }, { data: comments }] = contentIds.length
      ? await Promise.all([
        adminSupabase.from('content_reactions').select('content_type, content_id').in('content_id', contentIds),
        adminSupabase.from('content_comments').select('content_type, content_id').in('content_id', contentIds).eq('status', 'active'),
      ])
      : [{ data: [] }, { data: [] }]
    const engagementByKey = new Map()
    const addEngagement = (rows, field) => {
      ;(rows || []).forEach((row) => {
        const key = `${row.content_type}:${row.content_id}`
        const current = engagementByKey.get(key) || { reactions_count: 0, comments_count: 0 }
        current[field] += 1
        engagementByKey.set(key, current)
      })
    }
    addEngagement(reactions, 'reactions_count')
    addEngagement(comments, 'comments_count')
    const attachEngagement = (items, type) => (items || []).map((item) => ({
      ...item,
      ...(engagementByKey.get(`${type}:${item.id}`) || { reactions_count: 0, comments_count: 0 }),
    }))

    const repostContent = visibleReposts.map((repost) => {
      const original = repostOriginalByKey.get(`${repost.original_content_type}:${repost.original_content_id}`)
      if (!original) return null
      const originalAuthorId = original.user_id || original.created_by
      return {
        ...original,
        title: original.title || original.name,
        content: original.content || original.description,
        id: repost.id,
        repost_id: repost.id,
        reposted_by: repost.user_id,
        repost_quote: repost.quote_text,
        created_at: repost.created_at,
        reposted_at: repost.created_at,
        original_content_id: original.id,
        original_content_type: repost.original_content_type,
        original_author: repostAuthorsById.get(originalAuthorId) || { id: originalAuthorId, full_name: 'Community member' },
        original_post: {
          ...original,
          title: original.title || original.name,
          content: original.content || original.description,
          author: repostAuthorsById.get(originalAuthorId) || { id: originalAuthorId, full_name: 'Community member' },
        },
      }
    }).filter(Boolean)

    const relatedIds = canViewProfileContent
      ? [...new Set((followRows || []).flatMap((row) => [row.follower_id, row.following_id]).filter((id) => id && id !== profileId))]
      : []
    const { data: relatedUsers } = relatedIds.length
      ? await adminSupabase.from('info_users').select('id, full_name, profile_image_url, user_type').in('id', relatedIds)
      : { data: [] }
    const relatedUsersById = new Map((relatedUsers || []).map((user) => [user.id, user]))
    const followers = canViewProfileContent
      ? (followRows || []).filter((row) => row.following_id === profileId).map((row) => relatedUsersById.get(row.follower_id) || { id: row.follower_id, full_name: 'Community member' })
      : []
    const following = canViewProfileContent
      ? (followRows || []).filter((row) => row.follower_id === profileId).map((row) => relatedUsersById.get(row.following_id) || { id: row.following_id, full_name: 'Community member' })
      : []
    const followerIds = new Set((followRows || []).filter((row) => row.following_id === profileId).map((row) => row.follower_id))
    const friends = canViewProfileContent ? (followRows || [])
      .filter((row) => row.follower_id === profileId && followerIds.has(row.following_id))
      .map((row) => relatedUsersById.get(row.following_id) || { id: row.following_id, full_name: 'Community member' })
      : []

    return NextResponse.json({
      success: true,
      viewer_id: viewerId,
      is_following: Boolean(followRow),
      is_followed_by: Boolean(reverseFollowRow),
      is_mutual: Boolean(followRow && reverseFollowRow),
      follow_request_pending: Boolean(followRequestRow),
      followers,
      following,
      friends,
      friends_count: friends.length,
      followers_count: canViewProfileContent ? followersCount || 0 : 0,
      following_count: canViewProfileContent ? followingCount || 0 : 0,
      blocked_ids: (blockedRows || []).map((row) => row.blocked_id),
      profile: canViewProfileContent ? {
        ...userData,
        is_verified: trustResult.data?.is_verified === true,
        full_name: profileData?.full_name || userData.full_name,
        profile_image_url: userData.profile_image_url || profileData?.profile_image_url || null,
        cover_photo_url: profileData?.cover_photo_url || null,
        bio: profileData?.bio || userData.bio,
        city: profileData?.city || userData.city,
        country: profileData?.country || userData.country,
        earned_badges: earnedBadges || [],
        is_private: privacyLevel !== 'public',
      } : {
        id: userData.id,
        full_name: profileData?.full_name || userData.full_name,
        profile_image_url: userData.profile_image_url || profileData?.profile_image_url || null,
        is_verified: trustResult.data?.is_verified === true,
        is_private: true,
      },
      content: {
        user_posts: canViewProfileContent && !(archivedOnly && viewerId === profileId) ? attachEngagement(visibleUserPosts, 'user_post') : [],
        archived_user_posts: canViewProfileContent && archivedOnly && viewerId === profileId ? visibleUserPosts : [],
        blogs: canViewProfileContent ? attachEngagement(blogs, 'blog') : [],
        threads: canViewProfileContent ? attachEngagement(threads, 'forum_thread') : [],
        events: canViewProfileContent ? attachEngagement(events, 'event') : [],
        tourist_spots: canViewProfileContent ? touristSpots || [] : [],
        reposts: canViewProfileContent && !(archivedOnly && viewerId === profileId) ? repostContent : [],
        archived_reposts: canViewProfileContent && archivedOnly && viewerId === profileId ? repostContent : [],
      },
    }, { headers: { 'Cache-Control': 'private, no-store, no-cache, must-revalidate' } })
  } catch (error) {
    console.error('Public profile API failed:', error)
    return NextResponse.json({ success: false, message: 'Unable to load this profile right now.' }, { status: 500 })
  }
}
