import { createClient } from '@supabase/supabase-js'
import { NextResponse } from 'next/server'
import { getServerSession } from '@/lib/serverAuth'
import { canDiscoverPerson, canViewDiscoveryProfile, matchesPeopleFollowingFilter, toPublicDiscoveryPerson } from '@/lib/discoveryPrivacy.mjs'
import { normalizedOverlap, normalizePopularity, normalizeRecency, haversineDistanceKm, normalizeDistance, scoreStory, scorePlace, scoreEvent } from '@/lib/personalizedRecommendationScoring.mjs'
import { isDiscoveryFilterSupported, isDiscoverySortSupported, matchesDiscoveryCategory } from '@/lib/discoveryFilters.mjs'
import { fetchAllDiscoveryRows, fetchDiscoveryRowsForIds, splitIntoBatches } from '@/lib/discoveryQuery.mjs'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

function respond(body, status = 200) {
  return NextResponse.json(body, { status, headers: { 'Cache-Control': 'private, no-store, max-age=0' } })
}

function terms(value) {
  return String(value || '').toLowerCase().split(/[,\s]+/).filter((term) => term.length >= 2)
}

function matchesText(record, fields, q) {
  if (!q) return true
  const haystack = fields.map((field) => String(record[field] || '')).join(' ').toLowerCase()
  return terms(q).every((term) => haystack.includes(term))
}

export async function GET(request) {
  const session = getServerSession(request)
  const userId = session?.user_id || null
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim()
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()
  if (!url || !key) return respond({ success: false, message: 'Discovery service is not configured.' }, 500)

  const params = new URL(request.url).searchParams
  const type = String(params.get('type') || 'all').trim()
  const q = String(params.get('q') || '').trim().slice(0, 120)
  const categories = [...new Set(String(params.get('categories') || '').split(',').map((value) => value.trim()).filter(Boolean))].slice(0, 10)
  const location = String(params.get('location') || '').trim().slice(0, 120)
  const sort = String(params.get('sort') || 'relevance').trim()
  const dateRange = String(params.get('date') || 'all').trim()
  const freeOnly = params.get('free') === '1'
  const followingOnly = params.get('following') === '1'
  const savedOnly = params.get('saved') === '1'
  const requestedPage = Math.max(1, Number.parseInt(params.get('page') || '1', 10) || 1)
  const pageSize = Math.min(50, Math.max(1, Number.parseInt(params.get('pageSize') || '20', 10) || 20))

  if (!['all', 'people', 'spots', 'events', 'blogs', 'threads'].includes(type)) {
    return respond({ success: false, message: 'Invalid discovery type.' }, 400)
  }
  if (!isDiscoverySortSupported(type, sort)) {
    return respond({ success: false, message: 'Invalid discovery sort.' }, 400)
  }
  if (!['all', 'today', 'week', 'month'].includes(dateRange)) {
    return respond({ success: false, message: 'Invalid discovery date range.' }, 400)
  }
  const requestedFilters = [
    ['category', categories.length > 0],
    ['date', dateRange !== 'all'],
    ['free', freeOnly],
    ['following', followingOnly],
    ['location', Boolean(location)],
    ['saved', savedOnly],
  ]
  const unsupportedFilter = requestedFilters.find(([filter, requested]) =>
    requested && !isDiscoveryFilterSupported(type, filter)
  )
  if (unsupportedFilter) {
    return respond({ success: false, message: `The ${unsupportedFilter[0]} filter is unavailable for ${type}.` }, 400)
  }

  const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
  const now = Date.now()

  try {
    const [preferenceResult, followResult, favoriteResult, blockResult, viewerResult] = await Promise.all([
      userId
        ? db.from('user_feed_preferences').select('preferred_categories').eq('user_id', userId).maybeSingle()
        : { data: null, error: null },
      userId
        ? db.from('user_follows').select('follower_id,following_id').or(`follower_id.eq.${userId},following_id.eq.${userId}`)
        : { data: [], error: null },
      userId
        ? db.from('user_favorites').select('item_type,item_id').eq('user_id', userId)
        : { data: [], error: null },
      userId
        ? db.from('user_blocks').select('blocker_id,blocked_id').or(`blocker_id.eq.${userId},blocked_id.eq.${userId}`)
        : { data: [], error: null },
      userId
        ? db.from('info_users').select('city').eq('id', userId).maybeSingle()
        : { data: null, error: null },
    ])
    const relationshipError = [
      preferenceResult.error,
      followResult.error,
      favoriteResult.error,
      blockResult.error,
      viewerResult.error,
    ].find(Boolean)
    if (relationshipError) throw relationshipError

    const preferred = (preferenceResult.data?.preferred_categories || []).map((value) => String(value).trim()).filter(Boolean)
    const followedIds = new Set((followResult.data || []).filter((row) => row.follower_id === userId).map((row) => row.following_id))
    const blockedIds = new Set((blockResult.data || []).flatMap((row) => [row.blocker_id, row.blocked_id]).filter((id) => id && id !== userId))
    const savedIds = new Set((favoriteResult.data || []).map((item) => `${item.item_type}:${item.item_id}`))
    const profileCache = new Map()
    const loadProfiles = async (userIds) => {
      const missingIds = [...new Set(userIds.filter(Boolean))].filter((id) => !profileCache.has(id))
      if (!missingIds.length) return profileCache
      const profileBatches = await Promise.all(splitIntoBatches(missingIds).map(async (batch) => {
        const { data, error } = await db
          .from('profiles')
          .select('user_id,is_public,privacy_level,privacy_preferences')
          .in('user_id', batch)
        if (error) throw error
        return data || []
      }))
      const profilesById = new Map(profileBatches.flat().map((profile) => [profile.user_id, profile]))
      missingIds.forEach((id) => profileCache.set(id, profilesById.get(id) || null))
      return profileCache
    }
    const visibleAuthorRows = async (rows) => {
      await loadProfiles(rows.map((item) => item.created_by))
      return rows.filter((item) => canViewDiscoveryProfile(
        profileCache.get(item.created_by),
        item.created_by,
        userId,
        followedIds,
        blockedIds
      ))
    }

    let people = []
    let spots = []
    let events = []
    let blogs = []
    let threads = []

    if (type === 'all' || type === 'people') {
      const buildPeopleQuery = () => {
        let query = db
          .from('info_users')
          .select('id,full_name,profile_image_url,bio,city,country,status,user_type,created_at,last_login')
          .eq('status', 'active')
        if (userId) query = query.neq('id', userId)
        return query
      }
      const data = followingOnly
        ? await fetchDiscoveryRowsForIds([...followedIds], (batch) => buildPeopleQuery()
          .in('id', batch)
          .order('id', { ascending: true }))
        : await fetchAllDiscoveryRows(() => buildPeopleQuery().order('id', { ascending: true }))
      const candidates = (data || []).filter((person) =>
        !blockedIds.has(person.id)
        && matchesPeopleFollowingFilter(person.id, followingOnly, followedIds)
        && !['admin', 'administrator', 'moderator', 'tourism_officer'].includes(String(person.user_type || '').toLowerCase())
        && matchesText(person, ['full_name', 'bio', 'city', 'country'], q)
      )
      await loadProfiles(candidates.map((person) => person.id))
      const visibleCandidates = candidates.filter((person) => canDiscoverPerson(
        profileCache.get(person.id),
        person.id,
        userId,
        followedIds,
        blockedIds
      ))
      const ids = visibleCandidates.map((person) => person.id)
      const followedIdBatches = splitIntoBatches([...followedIds])
      const [preferenceRows, followerRows, mutualRows] = await Promise.all([
        fetchDiscoveryRowsForIds(ids, (batch) => db.from('user_feed_preferences')
          .select('user_id,preferred_categories')
          .in('user_id', batch)
          .order('user_id', { ascending: true })),
        fetchDiscoveryRowsForIds(ids, (batch) => db.from('user_follows')
          .select('following_id,follower_id')
          .in('following_id', batch)
          .order('following_id', { ascending: true })
          .order('follower_id', { ascending: true })),
        ids.length && followedIdBatches.length
          ? Promise.all(splitIntoBatches(ids).flatMap((idsBatch) =>
            followedIdBatches.map((followedBatch) => fetchAllDiscoveryRows(() => db
              .from('user_follows')
              .select('following_id,follower_id')
              .in('following_id', idsBatch)
              .in('follower_id', followedBatch)
              .order('following_id', { ascending: true })
              .order('follower_id', { ascending: true }))
            ))
          ).then((batches) => batches.flat())
          : Promise.resolve([]),
      ])
      const interestMap = new Map(preferenceRows.map((row) => [row.user_id, row.preferred_categories || []]))
      const followerCounts = new Map()
      for (const row of followerRows) followerCounts.set(row.following_id, (followerCounts.get(row.following_id) || 0) + 1)
      const mutualCounts = new Map()
      for (const row of mutualRows) mutualCounts.set(row.following_id, (mutualCounts.get(row.following_id) || 0) + 1)
      const maxFollowers = [...followerCounts.values()].reduce((max, count) => Math.max(max, count), 1)
      const maxMutuals = [...mutualCounts.values()].reduce((max, count) => Math.max(max, count), 1)
      people = visibleCandidates.map((person) => {
        const interest = normalizedOverlap(preferred, interestMap.get(person.id) || [])
        const mutual = normalizePopularity(mutualCounts.get(person.id) || 0, maxMutuals)
        const activity = normalizeRecency(person.last_login, now, 14)
        const popularity = normalizePopularity(followerCounts.get(person.id) || 0, maxFollowers)
        return { ...person, follower_count: followerCounts.get(person.id) || 0, recommendationScore: interest * 0.30 + mutual * 0.25 + activity * 0.25 + popularity * 0.20, mutualCount: mutualCounts.get(person.id) || 0 }
      })
      if (location) people = people.filter((person) => `${person.city || ''} ${person.country || ''}`.toLowerCase().includes(location.toLowerCase()))
      if (followingOnly) people = people.filter((person) => followedIds.has(person.id))
      if (sort === 'mutual') people.sort((a, b) => b.mutualCount - a.mutualCount)
      else if (sort === 'most_followed') people.sort((a, b) => (b.follower_count || 0) - (a.follower_count || 0))
      else if (sort === 'active') people.sort((a, b) => new Date(b.last_login || 0) - new Date(a.last_login || 0))
      else if (sort === 'joined') people.sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0))
      else people.sort((a, b) => b.recommendationScore - a.recommendationScore)
      people = people.map(toPublicDiscoveryPerson)
    }

    if (type === 'all' || type === 'blogs') {
      const data = await fetchAllDiscoveryRows(() => db
        .from('info_blogs')
        .select('id,title,excerpt,content,category,tags,featured_image,published_at,created_at,views,likes,comments_count,created_by,status,approval_status')
        .eq('status', 'published')
        .eq('approval_status', 'approved')
        .or(`published_at.is.null,published_at.lte.${new Date().toISOString()}`)
        .order('published_at', { ascending: false, nullsFirst: false })
        .order('created_at', { ascending: false })
        .order('id', { ascending: false }))
      let visibleStories = await visibleAuthorRows(data)
      if (location && visibleStories.length) {
        const authorIds = [...new Set(visibleStories.map((story) => story.created_by).filter(Boolean))]
        const { data: authorLocations, error: locationError } = authorIds.length
          ? await db.from('info_users').select('id,city,country').in('id', authorIds)
          : { data: [], error: null }
        if (locationError) throw locationError
        const locationByAuthor = new Map((authorLocations || []).map((author) => [
          author.id,
          `${author.city || ''} ${author.country || ''}`.toLowerCase(),
        ]))
        visibleStories = visibleStories.filter((story) =>
          (locationByAuthor.get(story.created_by) || '').includes(location.toLowerCase())
        )
      }
      blogs = visibleStories.filter((story) => {
        if (!matchesText(story, ['title', 'excerpt', 'content', 'category'], q)) return false
        if (categories.length && !categories.some((category) =>
          matchesDiscoveryCategory(story.category, category)
          || (story.tags || []).some((tag) => matchesDiscoveryCategory(tag, category)))) return false
        if (savedOnly && !savedIds.has(`blog:${story.id}`)) return false
        if (followingOnly && !followedIds.has(story.created_by)) return false
        return true
      }).map((story) => {
        const tags = [...(story.tags || []), story.category].filter(Boolean)
        const interest = normalizedOverlap(preferred, tags)
        const engagement = normalizePopularity((story.likes || 0) + (story.comments_count || 0) * 2 + (story.views || 0) * 0.1, Math.max(1, ...(data || []).map((item) => (item.likes || 0) + (item.comments_count || 0) * 2 + (item.views || 0) * 0.1)))
        const recency = normalizeRecency(story.published_at || story.created_at, now, 30)
        const popularity = normalizePopularity((story.likes || 0) + (story.comments_count || 0), Math.max(1, ...(data || []).map((item) => (item.likes || 0) + (item.comments_count || 0))))
        return { ...story, recommendationScore: scoreStory({ interest, engagement, recency, popularity }) }
      })
      if (sort === 'recent') blogs.sort((a, b) => new Date(b.published_at || b.created_at || 0) - new Date(a.published_at || a.created_at || 0))
      else if (sort === 'liked') blogs.sort((a, b) => (b.likes || 0) - (a.likes || 0))
      else if (sort === 'commented') blogs.sort((a, b) => (b.comments_count || 0) - (a.comments_count || 0))
      else if (sort === 'viewed') blogs.sort((a, b) => (b.views || 0) - (a.views || 0))
      else if (sort === 'popular') blogs.sort((a, b) => ((b.likes || 0) + (b.comments_count || 0) + (b.views || 0)) - ((a.likes || 0) + (a.comments_count || 0) + (a.views || 0)))
      else blogs.sort((a, b) => b.recommendationScore - a.recommendationScore)
      blogs = blogs.map(({ content, ...story }) => story)
    }

    if (type === 'all' || type === 'spots') {
      const { data } = await db
        .from('info_tourist_spots')
        .select('id,name,description,category,location,barangay,latitude,longitude,rating,review_count,visit_count,tags,entry_fee,featured_image,status,created_at,created_by')
        .eq('status', 'active')
        .limit(300)
      const visibleSpots = await visibleAuthorRows(data || [])
      spots = visibleSpots.filter((place) => {
        if (!matchesText(place, ['name', 'description', 'category', 'location', 'barangay'], q)) return false
        if (categories.length && !categories.some((category) => String(place.category || '').toLowerCase() === category.toLowerCase() || (place.tags || []).some((tag) => String(tag).toLowerCase() === category.toLowerCase()))) return false
        if (location && !`${place.location || ''} ${place.barangay || ''}`.toLowerCase().includes(location.toLowerCase())) return false
        if (followingOnly && !followedIds.has(place.created_by)) return false
        if (savedOnly && !savedIds.has(`spot:${place.id}`)) return false
        return true
      }).map((place) => {
        const interest = normalizedOverlap(preferred, [...(place.tags || []), place.category])
        const origin = viewerResult.data?.latitude && viewerResult.data?.longitude
          ? { latitude: viewerResult.data.latitude, longitude: viewerResult.data.longitude }
          : null
        const distanceKm = haversineDistanceKm(origin, place)
        const rating = normalizePopularity(place.rating || 0, 5)
        const popularity = normalizePopularity((place.visit_count || 0) + (place.review_count || 0), Math.max(1, ...(data || []).map((item) => (item.visit_count || 0) + (item.review_count || 0))))
        return { ...place, distanceKm, recommendationScore: scorePlace({ interest, distance: distanceKm !== null ? normalizeDistance(distanceKm) : 50, rating, popularity }) }
      })
      if (sort === 'rated') spots.sort((a, b) => (b.rating || 0) - (a.rating || 0))
      else if (sort === 'reviewed') spots.sort((a, b) => (b.review_count || 0) - (a.review_count || 0))
      else if (sort === 'popular') spots.sort((a, b) => (b.visit_count || 0) - (a.visit_count || 0))
      else if (sort === 'recent') spots.sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0))
      else if (sort === 'distance') spots.sort((a, b) => (a.distanceKm === null ? Infinity : a.distanceKm) - (b.distanceKm === null ? Infinity : b.distanceKm))
      else spots.sort((a, b) => b.recommendationScore - a.recommendationScore)
    }

    if (type === 'all' || type === 'events') {
      const { data } = await db
        .from('info_events')
        .select('id,title,description,category,location,venue,latitude,longitude,start_date,end_date,start_time,featured_image,current_attendees,is_free,ticket_price,status,approval_status,created_at,created_by')
        .eq('status', 'published')
        .eq('approval_status', 'approved')
        .limit(300)
      const visibleEvents = await visibleAuthorRows(data || [])
      const today = new Date()
      today.setHours(0, 0, 0, 0)
      events = visibleEvents.filter((event) => {
        const end = event.end_date ? new Date(`${event.end_date}T23:59:59`) : new Date(`${event.start_date}T23:59:59`)
        if (end < today) return false
        if (!matchesText(event, ['title', 'description', 'category', 'location', 'venue'], q)) return false
        if (categories.length && !categories.some((category) => String(event.category || '').toLowerCase() === category.toLowerCase())) return false
        if (location && !`${event.location || ''} ${event.venue || ''}`.toLowerCase().includes(location.toLowerCase())) return false
        if (freeOnly && event.is_free !== true) return false
        if (followingOnly && !followedIds.has(event.created_by)) return false
        if (savedOnly && !savedIds.has(`event:${event.id}`)) return false
        if (dateRange === 'today') {
          const todayText = today.toISOString().slice(0, 10)
          if (String(event.start_date).slice(0, 10) !== todayText) return false
        }
        if (dateRange === 'week') {
          const endWeek = new Date(today)
          endWeek.setDate(endWeek.getDate() + 7)
          if (new Date(`${event.start_date}T00:00:00`) > endWeek) return false
        }
        if (dateRange === 'month') {
          const endMonth = new Date(today)
          endMonth.setMonth(endMonth.getMonth() + 1)
          if (new Date(`${event.start_date}T00:00:00`) > endMonth) return false
        }
        return true
      }).map((event) => {
        const interest = normalizedOverlap(preferred, [event.category, event.title])
        const start = new Date(`${event.start_date}T00:00:00`)
        const days = Number.isFinite(start.getTime()) ? Math.max(0, (start.getTime() - today.getTime()) / 86400000) : 365
        const upcoming = Math.max(0, Math.min(100, 100 - days / 365 * 100))
        const popularity = normalizePopularity(event.current_attendees || 0, Math.max(1, ...(data || []).map((item) => item.current_attendees || 0)))
        const sameLocation = `${event.location || ''} ${event.venue || ''}`.toLowerCase().includes(String(viewerResult.data?.city || '').toLowerCase())
        return { ...event, recommendationScore: scoreEvent({ interest, proximity: sameLocation ? 100 : 50, upcoming, popularity }) }
      })
      if (sort === 'popular') events.sort((a, b) => (b.current_attendees || 0) - (a.current_attendees || 0))
      else if (sort === 'recent') events.sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0))
      else events.sort((a, b) => new Date(a.start_date || 0) - new Date(b.start_date || 0) || b.recommendationScore - a.recommendationScore)
    }

    if (type === 'all' || type === 'threads') {
      let builder = db
        .from('forum_threads')
        .select('id,title,content,created_by,last_activity_at,created_at,reply_count,status')
        .in('status', ['published', 'closed'])
        .limit(300)
      const { data } = await builder
      const visibleThreads = await visibleAuthorRows(data || [])
      threads = visibleThreads.filter((thread) =>
        matchesText(thread, ['title', 'content'], q)
        && (!followingOnly || followedIds.has(thread.created_by))
        && (!savedOnly || savedIds.has(`forum:${thread.id}`))
      )
      if (sort === 'popular') threads.sort((a, b) => (b.reply_count || 0) - (a.reply_count || 0))
      else if (sort === 'recent') threads.sort((a, b) => new Date(b.last_activity_at || b.created_at || 0) - new Date(a.last_activity_at || a.created_at || 0))
    }

    const combined = [
      ...people.map((item) => ({ type: 'people', id: item.id, item })),
      ...spots.map((item) => ({ type: 'spots', id: item.id, item })),
      ...events.map((item) => ({ type: 'events', id: item.id, item })),
      ...blogs.map((item) => ({ type: 'blogs', id: item.id, item })),
      ...threads.map((item) => ({ type: 'threads', id: item.id, item })),
    ]
    const pages = Math.ceil(combined.length / pageSize)
    const page = Math.min(requestedPage, Math.max(1, pages))
    const start = (page - 1) * pageSize
    const paged = combined.slice(start, start + pageSize)
    const pageBlogs = type === 'blogs'
      ? paged.filter((item) => item.type === 'blogs').map((item) => item.item)
      : blogs

    return respond({
      success: true,
      people,
      spots,
      events,
      blogs: pageBlogs,
      threads,
      combined: paged,
      count: combined.length,
      pagination: { page, pageSize, pages },
    })
  } catch (error) {
    const errorMessage = error && typeof error === 'object' && 'message' in error
      ? String(error.message)
      : String(error)
    console.error('Discovery filtering failed:', errorMessage)
    return respond({ success: false, message: 'Unable to load filtered recommendations.' }, 500)
  }
}
