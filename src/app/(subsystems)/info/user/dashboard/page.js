'use client'

/**
 * Professional, secure dashboard for CONNECT Daet application
 * - Authentication guard & session validation
 * - Database-driven content (no hardcoded data)
 * - Social media feed layout
 * - RLS-protected queries
 * - Error handling with user feedback
 */

import { Fragment } from 'react'
import Link from 'next/link'
import Image from 'next/image'
import { useRouter } from 'next/navigation'
import { startTransition, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertCircle,
  ArrowUp,
  CalendarDays,
  Flame,
  FileText,
  Gift,
  ImagePlus,
  Mail,
  Megaphone,
  MessageSquare,
  MapPin,
  Pin,
  PenLine,
  Play,
  RefreshCw,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Star,
  Clock3,
  TrendingUp,
  UserPlus,
  X,
  Zap,
} from 'lucide-react'
import { getDaetDestinationImage } from '@/lib/daetDestinationImages'
import { supabase } from '@/lib/supabase'
import { getAuthCookieFromDocument } from '@/lib/authCookies'
import { clearUserCache, getCacheKey, invalidateCache, invalidateCachePrefix } from '@/lib/cache'
import { normalizeAnnouncementRecord } from '@/lib/announcementSchema'
import { getEffectiveAnnouncementStatus } from '@/lib/announcementLifecycle.mjs'
import { getAuthorDisplayName } from '@/lib/userSocialDisplay'
import { buildRepostFeedItem } from '@/lib/repostIdentity'
import { isOwnOriginalPost } from '@/lib/postOwnership'
import { PEOPLE_RECOMMENDATION_LIMIT } from '@/lib/personalizedRecommendationScoring.mjs'
import SocialActionBar from '@/app/(subsystems)/info/components/user/SocialActionBar'
import { SpotlightCarousel } from '@/app/(subsystems)/info/components/user/DashboardSpotlight'
import QuoteRepostCard from '@/app/(subsystems)/info/components/user/QuoteRepostCard'
import PostActionMenu from '@/app/(subsystems)/info/components/user/PostActionMenu'
import Comments from '@/app/(subsystems)/info/components/user/Comments'
import DailyFeedback from '@/app/(subsystems)/info/components/user/DailyFeedback'
import UserTopHeader from '@/app/(subsystems)/info/components/user/UserTopHeader'
import AccountStatusNotice from '@/app/(subsystems)/info/components/user/AccountStatusNotice'
import PostTimestamp from '@/app/(subsystems)/info/components/user/PostTimestamp'
import DaetWeatherCard from '@/app/(subsystems)/info/components/user/DaetWeatherCard'
import ConfirmationModal from '@/app/(subsystems)/info/components/ConfirmationModal'
import { buildRecommendationProfile, FEED_RECOMMENDATION_DEFAULTS, getDaetDateString, isUpcomingEvent, rankFeedItems, sortFeedItems } from '@/lib/feedRecommendationEngine'
import { normalizeUserInterests } from '@/lib/userInterests'
import { getAnnouncementPinExpiry, getPinnedAnnouncement, isHiddenByFeedPreferences, prioritizeNewestCommunityPost, prioritizeOwnerFeedItems, prioritizePinnedFeedItems } from '@/lib/feedOrdering'
import { trackUserActivity } from '@/lib/trackActivity'
import { getPostImages, getPostVideos } from '@/lib/postMedia'
import { setPendingPostMediaFiles } from '@/lib/pendingPostMedia'
import { useRealtimeRefresh } from '@/lib/useRealtimeRefresh'
import RealtimeStatus from '@/app/(subsystems)/info/components/user/RealtimeStatus'
import FrequentlyAskedQuestions from '@/app/(subsystems)/info/components/FrequentlyAskedQuestions'

// Database table constants
const TABLES = {
  USERS: 'info_users',
  BLOGS: 'info_blogs',
  EVENTS: 'info_events',
  ANNOUNCEMENTS: 'info_announcements',
  FORUM_THREADS: 'forum_threads',
  CATEGORIES: 'system_categories',
  FEED_PREFERENCES: 'user_feed_preferences',
  ACTIVITY_LOG: 'user_activity_log',
}

const HIDDEN_POSTS_KEY = 'daet_hidden_posts'
const NOT_INTERESTED_KEY = 'daet_not_interested_topics'
const FOLLOW_SUGGESTION_AFTER_POSTS = 3

const FEED_TABS = [
  { value: 'for-you', label: 'For You', scope: true },
  { value: 'featured', label: 'Featured', scope: true },
  { value: 'event', label: 'Events' },
  { value: 'blog', label: 'Blogs' },
  { value: 'forum', label: 'Forums' },
  { value: 'tourist_spot', label: 'Travel' },
  { value: 'other', label: 'Others' },
]

const FEED_SORT_OPTIONS = [
  { value: 'recommended', label: 'Recommended' },
  { value: 'popular', label: 'Popular' },
  { value: 'discussed', label: 'Most discussed' },
  { value: 'newest', label: 'Newest' },
]

const DEDICATED_FEED_CATEGORIES = new Set(['event', 'blog', 'forum', 'tourist_spot'])

function favoriteTypeToFeedType(itemType) {
  if (itemType === 'user_post') return 'post'
  if (itemType === 'spot') return 'tourist_spot'
  if (itemType === 'forum_thread') return 'forum'
  return itemType
}

function readStoredSet(key) {
  if (typeof window === 'undefined') return new Set()
  try {
    const values = JSON.parse(localStorage.getItem(key) || '[]')
    return new Set(Array.isArray(values) ? values : [])
  } catch {
    return new Set()
  }
}

function writeStoredSet(key, values) {
  if (typeof window === 'undefined') return
  localStorage.setItem(key, JSON.stringify([...values]))
}

const getDashboardCacheKey = (userId) => getCacheKey('feed', 'user', userId, 'dashboard')

// Helper functions
function formatDate(value) {
  if (!value) return 'Recently'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return 'Recently'
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}

function getImageUrl(value, fallback = null) {
  if (Array.isArray(value) && value.length > 0 && value[0]) return value[0]
  if (typeof value === 'string' && value.trim()) return value
  return fallback
}

function getInitials(name = '') {
  return (name || 'T')
    .split(' ')
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('') || 'T'
}

function getPopularProfilePosts(profileResult) {
  const content = profileResult?.content || {}
  const entries = [
    ...(content.user_posts || []).map((post) => ({ ...post, postType: 'Post', href: `/info/user/posts/${post.id}` })),
    ...(content.blogs || []).map((post) => ({ ...post, postType: 'Blog', href: `/info/user/blogs/${post.id}` })),
    ...(content.threads || []).map((post) => ({ ...post, postType: 'Forum', href: `/info/user/forums/${post.id}` })),
  ]

  return entries
    .map((post) => ({
      ...post,
      engagement: Number(post.reactions_count || 0) + Number(post.comments_count || 0) * 2,
      image: getPostImages({
        ...post,
        images: [...(Array.isArray(post.images) ? post.images : []), ...(Array.isArray(post.image_urls) ? post.image_urls : [])],
      })[0]?.url || '',
    }))
    .sort((left, right) => right.engagement - left.engagement
      || new Date(right.published_at || right.created_at || 0) - new Date(left.published_at || left.created_at || 0))
    .slice(0, 5)
}

function SuggestedLocationCard({ spot }) {
  const image = getImageUrl(spot.featured_image || spot.images || spot.gallery_images, getDaetDestinationImage(spot.title))

  return (
    <Link
      href={spot.href}
      aria-label={`View ${spot.title} destination details`}
      className="group relative block aspect-[0.78] min-w-[150px] max-w-[190px] flex-1 overflow-hidden rounded-[22px] bg-slate-800 shadow-sm transition hover:-translate-y-0.5 hover:shadow-lg"
    >
      <img src={image} alt="" className="absolute inset-0 h-full w-full object-cover transition duration-500 group-hover:scale-105" />
      <div className="absolute inset-0 bg-gradient-to-b from-slate-950/15 via-transparent to-slate-950/85" />
      <span className="absolute left-3 top-3 rounded-full border border-white/40 bg-slate-950/30 px-2.5 py-1 text-[9px] font-bold uppercase tracking-[0.14em] text-white backdrop-blur-md">
        {spot.category || 'Daet'}
      </span>
      <div className="absolute inset-x-3 bottom-3 text-white">
        <p className="line-clamp-2 text-sm font-black leading-tight drop-shadow">{spot.title}</p>
        <p className="mt-1.5 flex items-center gap-1 text-[10px] font-medium leading-snug text-white/85">
          <MapPin className="h-3 w-3 shrink-0" aria-hidden="true" />
          <span className="line-clamp-2">{spot.location || 'Daet, Camarines Norte'}</span>
        </p>
      </div>
    </Link>
  )
}

export default function UserDashboardPage() {
  const router = useRouter()

  // Auth & User state
  const [authenticated, setAuthenticated] = useState(false)
  const [suspendedLimitedAccess, setSuspendedLimitedAccess] = useState(false)
  const [authError, setAuthError] = useState(null)
  const [userId, setUserId] = useState(null)
  const [userName, setUserName] = useState('Traveler')
  const [userAvatarUrl, setUserAvatarUrl] = useState('')

  // Data state
  const [feed, setFeed] = useState([])
  const [stats, setStats] = useState({ blogs: 0, events: 0, announcements: 0 })
  const [announcements, setAnnouncements] = useState([])
  const [userSignals, setUserSignals] = useState({ activities: [], reactions: [], favorites: [], preferredCategories: [] })

  // UI state
  const [loading, setLoading] = useState(true)
  const [feedScope, setFeedScope] = useState('for-you')
  const [feedCategory, setFeedCategory] = useState('all')
  const [feedSort, setFeedSort] = useState('recommended')
  const [error, setError] = useState(null)

  // Social engagement state (from feature spec: reactions, bookmarks, gamification)
  const [reactions, setReactions] = useState(() => {
    if (typeof window === 'undefined') return {}
    try {
      return JSON.parse(localStorage.getItem('daet_feed_reactions') || '{}')
    } catch {
      return {}
    }
  })
  const [savedItems, setSavedItems] = useState(() => {
    if (typeof window === 'undefined') return new Set()
    try {
      const raw = JSON.parse(localStorage.getItem('daet_saved_items') || '[]')
      return new Set(raw)
    } catch {
      return new Set()
    }
  })
  const [gamification, setGamification] = useState({ points: 0, level: 1, streak: 0 })
  const [toastMessage, setToastMessage] = useState('')
  const [showReactions, setShowReactions] = useState(null)
  const bookmarkRequestsRef = useRef(new Set())
  const mediaPickerRef = useRef(null)
  const [commentCounts, setCommentCounts] = useState({})
  const [hiddenPosts, setHiddenPosts] = useState(() => new Set())
  const [notInterestedTopics, setNotInterestedTopics] = useState(() => new Set())
  const [openPostMenu, setOpenPostMenu] = useState(null)
  const [blogActionConfirm, setBlogActionConfirm] = useState(null)
  const [followedSuggestions, setFollowedSuggestions] = useState(() => new Set())
  const [pendingSuggestedFollows, setPendingSuggestedFollows] = useState(() => new Set())
  const [updatingSuggestedFollows, setUpdatingSuggestedFollows] = useState(() => new Set())
  const [followingUserIds, setFollowingUserIds] = useState(() => new Set())
  const [peopleFollowerCountOverrides, setPeopleFollowerCountOverrides] = useState(() => new Map())
  const [selectedProfileId, setSelectedProfileId] = useState(null)
  const [selectedProfileData, setSelectedProfileData] = useState(null)
  const [selectedProfileLoading, setSelectedProfileLoading] = useState(false)
  const [selectedProfileError, setSelectedProfileError] = useState('')
  const [personalizedRecommendations, setPersonalizedRecommendations] = useState({ people: [], stories: [], places: [], events: [] })
  const [recommendationsLoading, setRecommendationsLoading] = useState(false)
  const [recommendationsError, setRecommendationsError] = useState('')
  const impressionTimersRef = useRef(new Map())
  const trackedImpressionsRef = useRef(new Set())
  const [feedRefreshKey, setFeedRefreshKey] = useState(0)
  const [feedRefreshing, setFeedRefreshing] = useState(false)
  const [feedNow, setFeedNow] = useState(() => Date.now())
  const [feedVisibleCount, setFeedVisibleCount] = useState(10)
  const [feedEndReached, setFeedEndReached] = useState(false)
  const [newRepostIds, setNewRepostIds] = useState(() => new Set())
  const [pendingRepostId, setPendingRepostId] = useState(null)
  const [activeCommentsSheet, setActiveCommentsSheet] = useState(null)
  const [sheetVisible, setSheetVisible] = useState(false)
  const [notificationCommentRequest, setNotificationCommentRequest] = useState(null)
  const [pullDistance, setPullDistance] = useState(0)
  const sheetTouchStartY = useRef(null)
  const pullStartY = useRef(null)
  const pendingDashboardRefreshRef = useRef(null)
  const dashboardRefreshSucceededRef = useRef(true)
  const realtime = useRealtimeRefresh({
    channelName: `user-dashboard-content-${userId || 'unknown'}`,
    tables: [
      TABLES.ANNOUNCEMENTS,
      TABLES.EVENTS,
      'info_tourist_spots',
      TABLES.FORUM_THREADS,
      'forum_replies',
      { table: TABLES.BLOGS, filter: `created_by=eq.${userId}` },
      { table: 'info_user_posts', filter: `user_id=eq.${userId}` },
    ],
    enabled: Boolean(authenticated && userId),
  })
  const { setRefreshCallback } = realtime
  const refreshDashboardSilently = useCallback(() => new Promise((resolve) => {
    pendingDashboardRefreshRef.current = resolve
    setFeedRefreshKey((value) => value + 1)
  }), [])

  useEffect(() => {
    setRefreshCallback(refreshDashboardSilently)
  }, [refreshDashboardSilently, setRefreshCallback])

  useEffect(() => {
    if (!userId) return undefined

    // The acting user is the reposter. The API response carries their profile,
    // and this local fallback covers the window before it is available.
    const reposterAuthor = {
      id: userId,
      full_name: userName || 'You',
      profile_image_url: userAvatarUrl || null,
    }

    const handleRepostChange = (event) => {
      const detail = event.detail || {}
      if (detail.userId !== userId) return

      if (detail.action === 'removed') {
        setFeed((previous) => previous.filter((item) => !(item.is_repost && item.original_post_id === detail.contentId && item.reposted_by === userId)))
        invalidateCache(getDashboardCacheKey(userId))
        return
      }

      const activeAuthor = detail.reposter || reposterAuthor

      if (detail.action === 'restored' && detail.repost?.repost_id) {
        const restored = detail.repost
        const original = restored.original_post || {}
        const restoredItem = {
          ...original,
          id: restored.repost_id,
          original_post_id: restored.original_content_id,
          original_content_id: restored.original_content_id,
          original_content_type: restored.original_content_type || 'user_post',
          repost_id: restored.repost_id,
          reposted_by: restored.reposted_by || restored.user_id,
          repost_quote: restored.repost_quote || restored.quote_text,
          created_by: restored.reposted_by || restored.user_id,
          created_at: restored.created_at,
          reposted_at: restored.created_at,
          published_at: restored.created_at,
          category: 'Repost',
          type: restored.original_content_type === 'blog' ? 'blog' : restored.original_content_type === 'event' ? 'event' : restored.original_content_type === 'tourist_spot' ? 'tourist_spot' : 'post',
          href: restored.original_content_type === 'blog'
            ? `/info/user/blogs/${restored.original_content_id}`
            : restored.original_content_type === 'event'
              ? `/info/user/events/${restored.original_content_id}`
              : restored.original_content_type === 'tourist_spot'
                ? `/info/visitor/tourist-spots/${restored.original_content_id}`
                : `/info/user/posts/${restored.original_content_id}`,
          is_repost: true,
          author: activeAuthor,
          original_author: restored.original_author || original.author || null,
          original_post: { ...original, author: restored.original_author || original.author || null },
        }
        setFeed((previous) => [restoredItem, ...previous.filter((item) => item.repost_id !== restoredItem.repost_id)])
        setFeedVisibleCount((previous) => Math.max(previous, 10))
        invalidateCache(getDashboardCacheKey(userId))
        return
      }

      const repostItem = buildRepostFeedItem({
        repost: detail.repost,
        original: detail.original,
        reposter: detail.reposter || reposterAuthor,
      })
      if (!repostItem) return
      if (detail.action === 'updated') {
        setFeed((previous) => previous.map((item) => item.repost_id === repostItem.repost_id
          ? { ...item, repost_quote: repostItem.repost_quote }
          : item))
        invalidateCache(getDashboardCacheKey(userId))
        return
      }
      setFeed((previous) => [repostItem, ...previous.filter((item) => item.repost_id !== repostItem.repost_id)])
      setNewRepostIds((previous) => new Set(previous).add(repostItem.id))
      setFeedVisibleCount((previous) => Math.max(previous, 10))
      setPendingRepostId(repostItem.repost_id)
      invalidateCache(getDashboardCacheKey(userId))
    }

    window.addEventListener('daet-repost-created', handleRepostChange)
    return () => window.removeEventListener('daet-repost-created', handleRepostChange)
  }, [userId, userName, userAvatarUrl])

  useEffect(() => {
    if (!pendingRepostId) return undefined

    const frame = window.requestAnimationFrame(() => {
      const repostElement = document.querySelector(`[data-repost-id="${pendingRepostId}"]`)
      if (!repostElement) return
      repostElement.scrollIntoView({ behavior: 'smooth', block: 'center' })
      repostElement.classList.add('ring-2', 'ring-emerald-400', 'ring-offset-2')
      window.setTimeout(() => repostElement.classList.remove('ring-2', 'ring-emerald-400', 'ring-offset-2'), 2200)
      setPendingRepostId(null)
    })

    return () => window.cancelAnimationFrame(frame)
  }, [feed, pendingRepostId])

  useEffect(() => {
    const refreshFeed = () => {
      setFeedNow(Date.now())
      setFeedRefreshing(true)
      setFeedRefreshKey((value) => value + 1)
    }
    const handleFeedRefresh = () => {
      refreshFeed()
    }

    const params = new URLSearchParams(window.location.search)
    if (params.has('refreshFeed')) {
      refreshFeed()
      params.delete('refreshFeed')
      const search = params.toString()
      window.history.replaceState(
        null,
        '',
        `${window.location.pathname}${search ? `?${search}` : ''}${window.location.hash}`,
      )
    }

    window.addEventListener('daet-feed-refresh', handleFeedRefresh)
    return () => window.removeEventListener('daet-feed-refresh', handleFeedRefresh)
  }, [])

  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    if (params.get('openComments') !== '1') return
    const timer = window.setTimeout(() => {
      setNotificationCommentRequest({
        contentType: params.get('contentType') || '',
        contentId: params.get('contentId') || '',
        commentId: params.get('commentId') || null,
      })
    }, 0)
    return () => window.clearTimeout(timer)
  }, [])

  useEffect(() => {
    const authorIds = [...new Set(
      feed
      .filter((item) => item.created_by && (
        !item.author
        || item.author.user_type === 'admin'
        || ['administrator', 'system administrator'].includes(String(item.author.full_name || '').trim().toLowerCase())
      ))
      .map((item) => item.created_by)
    )]
    if (!authorIds.length) return undefined

    let active = true
    const hydrateAuthors = async () => {
      const profiles = await Promise.all(authorIds.map(async (authorId) => {
        try {
          const response = await fetch(`/info/api/users/${encodeURIComponent(authorId)}`, { credentials: 'same-origin' })
          const result = await response.json()
          return response.ok && result.success ? result.profile : null
        } catch {
          return null
        }
      }))
      if (!active) return
      const authorMap = new Map(profiles.filter(Boolean).map((profile) => [profile.id, profile]))
      if (!authorMap.size) return
      setFeed((currentFeed) => {
        let changed = false
        const nextFeed = currentFeed.map((item) => {
          const author = item.created_by ? authorMap.get(item.created_by) : null
          if (!author) return item
          const nextAuthor = { ...author, user_type: author.user_type || 'admin' }
          if (item.author?.id === nextAuthor.id && item.author?.full_name === nextAuthor.full_name && item.author?.profile_image_url === nextAuthor.profile_image_url) return item
          changed = true
          return { ...item, author: nextAuthor }
        })
        return changed ? nextFeed : currentFeed
      })
    }
    void hydrateAuthors()
    return () => { active = false }
  }, [feed])

  useEffect(() => {
    if (!userId) return
    startTransition(() => {
      setHiddenPosts(readStoredSet(`${HIDDEN_POSTS_KEY}_${userId}`))
      setNotInterestedTopics(readStoredSet(`${NOT_INTERESTED_KEY}_${userId}`))
    })
  }, [userId])

  useEffect(() => {
    if (!userId) return

    let isMounted = true
    dashboardRefreshSucceededRef.current = true
    const loadFollowedPeople = async () => {
      try {
        const response = await fetch('/info/api/users/following', { credentials: 'same-origin' })
        const result = await response.json()
        if (!isMounted || !response.ok || !result.success) return
        setFollowedSuggestions(new Set(result.following_ids || []))
      } catch (error) {
        if (isMounted) console.error('Followed people load failed:', error)
      }
    }

    void loadFollowedPeople()
    return () => {
      isMounted = false
    }
  }, [userId])

  // Persist reactions and saved items
  useEffect(() => {
    if (typeof window === 'undefined') return
    try {
      localStorage.setItem('daet_feed_reactions', JSON.stringify(reactions))
    } catch {}
  }, [reactions])

  useEffect(() => {
    if (typeof window === 'undefined') return
    try {
      localStorage.setItem('daet_saved_items', JSON.stringify([...savedItems]))
    } catch {}
  }, [savedItems])

  // Load gamification data
  useEffect(() => {
    if (!authenticated || !userId) return
    let isMounted = true

    const loadGamification = async () => {
      try {
        const [{ data: userData }, { data: activityRows }] = await Promise.all([
          supabase.from(TABLES.USERS).select('points, level').eq('id', userId).maybeSingle(),
          supabase.from('user_activity_log').select('created_at').eq('user_id', userId).order('created_at', { ascending: false }).limit(30),
        ])

        let streak = 0
        try {
          // Inline streak computation (same logic as lib/gamification.js getDailyStreak)
          const dates = [...new Set((activityRows || []).map((entry) => entry.created_at?.slice(0, 10)).filter(Boolean))].sort()
          if (dates.length > 0) {
            const today = new Date().toISOString().slice(0, 10)
            const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10)
            const hasToday = dates.includes(today)
            const hasYesterday = dates.includes(yesterday)
            if (hasToday || hasYesterday) {
              const lastDate = new Date(hasToday ? today : yesterday)
              let count = 1
              for (let i = dates.length - 1; i >= 0; i--) {
                const prevDate = new Date(lastDate.getTime() - count * 86400000).toISOString().slice(0, 10)
                if (dates.includes(prevDate)) {
                  count += 1
                } else {
                  break
                }
              }
              streak = count
            }
          }
        } catch {}

        if (!isMounted) return
        setGamification({
          points: Number(userData?.points || 0),
          level: Number(userData?.level || 1),
          streak,
        })
      } catch (error) {
        console.error('Gamification load failed:', error)
      }
    }

    loadGamification()
    return () => {
      isMounted = false
    }
  }, [authenticated, userId])

  const handleReact = async (e, item, reactionType) => {
    e.preventDefault()
    e.stopPropagation()
    if (!userId) return
    const itemKey = `${item.type}-${item.id}`
    const current = reactions[itemKey]
    const nextReactions = { ...reactions }
    const contentType = item.type === 'forum' ? 'forum_thread' : item.type === 'post' ? 'user_post' : item.type
    let didReact = false

    try {
      const response = await fetch('/info/api/reactions', {
        method: current === reactionType ? 'DELETE' : 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ contentType, contentId: item.id, reactionType }),
      })
      const result = await response.json().catch(() => ({}))
      if (!response.ok || !result.success) throw new Error(result.message || 'Unable to update reaction.')

      if (current === reactionType) {
        delete nextReactions[itemKey]
        setToastMessage('Reaction removed')
      } else {
        nextReactions[itemKey] = reactionType
        const labels = { like: 'Thanks for the like!', love: 'Spread the love!', wow: 'Glad for the reaction!' }
        setToastMessage(labels[reactionType] || 'Thanks for the reaction!')
      }
      setReactions(nextReactions)
      invalidateCache(getDashboardCacheKey(userId))
      didReact = true
    } catch (error) {
      console.error('Reaction update failed:', error)
      setToastMessage('Unable to update reaction')
    }

    setShowReactions(null)
    setTimeout(() => setToastMessage(''), 2500)

    // Award points for engagement - async fire-and-forget
    if (userId && didReact && !suspendedLimitedAccess) {
      void trackUserActivity({
        userId,
        activityType: 'react_content',
        entityType: item.type,
        entityId: item.id,
        description: `${reactionType} on ${item.type}`,
        metadata: {
          contentType: item.type,
          reactionType,
          source: 'dashboard',
        },
      })
    }
  }

  const handleBookmark = async (e, item) => {
    e?.preventDefault()
    e?.stopPropagation()
    if (!userId) return
    const itemKey = `${item.type}-${item.id}`
    const itemType = item.type === 'post'
      ? 'user_post'
      : item.type === 'tourist_spot'
        ? 'spot'
        : item.type
    const signalItemType = favoriteTypeToFeedType(itemType)
    if (bookmarkRequestsRef.current.has(itemKey)) return
    bookmarkRequestsRef.current.add(itemKey)
    const nextSaved = new Set(savedItems)
    const wasSaved = nextSaved.has(itemKey)

    try {
      const action = wasSaved ? 'remove' : 'save'
      const response = await fetch('/info/api/user/favorites', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        cache: 'no-store',
        body: JSON.stringify({ action, itemType, itemId: item.id }),
      })
      const result = await response.json().catch(() => ({}))
      if (!response.ok || !result.success) {
        throw new Error(result.message || `Unable to update saved item (${response.status}).`)
      }

      if (nextSaved.has(itemKey)) {
        nextSaved.delete(itemKey)
        setToastMessage('Removed from saved items')
      } else {
        nextSaved.add(itemKey)
        setToastMessage('Saved for later!')
      }
      setSavedItems(nextSaved)
      setUserSignals((current) => ({
        ...current,
        favorites: wasSaved
          ? current.favorites.filter((favorite) => !(favorite.item_type === signalItemType && favorite.item_id === item.id))
          : [...current.favorites.filter((favorite) => !(favorite.item_type === signalItemType && favorite.item_id === item.id)), {
              item_type: signalItemType,
              item_id: item.id,
            }],
      }))
      invalidateCache(getDashboardCacheKey(userId))
    } catch (error) {
      console.error('Save update failed:', error?.message || error)
      setToastMessage(error?.message || 'Unable to update saved items')
    } finally {
      bookmarkRequestsRef.current.delete(itemKey)
    }

    setTimeout(() => setToastMessage(''), 2500)
  }

  const trendingTopics = useMemo(() => {
    const topicMap = new Map()
    feed.forEach((item) => {
      const itemKey = `${item.type}-${item.id}`
      const weight = savedItems.has(itemKey) ? 3 : 1
      const hashtags = String(item.excerpt || item.description || '')
        .match(/#[a-z0-9_]+/gi) || []
      const topics = [item.category || item.type, ...(Array.isArray(item.tags) ? item.tags : []), ...hashtags]
      topics.filter(Boolean).forEach((topic) => {
        const name = String(topic).replace(/^#/, '').trim()
        if (name) topicMap.set(name, (topicMap.get(name) || 0) + weight)
      })
    })
    return [...topicMap.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([name, count]) => ({ name, count }))
  }, [feed, savedItems])

  const suggestions = useMemo(() => {
    const availableFeed = feed.filter((item) => !item.is_repost
      && !item.isRepost
      && (item.type !== 'event' || isUpcomingEvent(item, feedNow))
      && !isHiddenByFeedPreferences(item, userId, hiddenPosts, notInterestedTopics))
    const recommendationProfile = buildRecommendationProfile({
      activities: userSignals.activities,
      reactions: userSignals.reactions,
      favorites: userSignals.favorites,
      preferredCategories: userSignals.preferredCategories,
      follows: [...followingUserIds],
    })
    const rankedItems = rankFeedItems({
      items: availableFeed,
      profile: recommendationProfile,
      userFollows: followingUserIds,
      now: feedNow,
    })
    const eligiblePersonalizedPeople = personalizedRecommendations.people.filter((person) =>
      !followingUserIds.has(person.id)
      && !followedSuggestions.has(person.id)
    )
    const suggestedPeople = eligiblePersonalizedPeople.slice(0, PEOPLE_RECOMMENDATION_LIMIT)
    const suggestedLocations = [...new Map(
      rankedItems.filter((item) => item.type === 'tourist_spot').map((spot) => [spot.id, spot])
    ).values()].slice(0, 4)
    const suggestedContent = rankedItems.filter((item) => item.type === 'blog' || item.type === 'forum').slice(0, 2)
    const suggestedPost = rankedItems.find((item) => item.author?.id !== userId
      && !followingUserIds.has(item.author?.id)
      && !followedSuggestions.has(item.author?.id)) || rankedItems[0] || null
    return {
      suggestedPost,
      suggestedPeople,
      suggestedContent,
      suggestedLocations,
    }
  }, [feed, userId, followingUserIds, followedSuggestions, userSignals, feedNow, hiddenPosts, notInterestedTopics, personalizedRecommendations])
  const selectedProfile = selectedProfileData?.profile?.id === selectedProfileId ? selectedProfileData : null
  const popularProfilePosts = useMemo(() => getPopularProfilePosts(selectedProfile), [selectedProfile])

  const loadPersonalizedRecommendations = useCallback(async (refresh = false, excludePeople = []) => {
    if (!userId) return
    setRecommendationsLoading(true)
    setRecommendationsError('')
    try {
      const exclusionQuery = excludePeople.length
        ? `&excludePeople=${encodeURIComponent(excludePeople.join(','))}`
        : ''
      const response = await fetch(`/info/api/user/recommendations?limit=20${refresh ? '&refresh=1' : ''}${exclusionQuery}`, {
        credentials: 'same-origin',
        cache: 'no-store',
      })
      const result = await response.json().catch(() => ({}))
      if (!response.ok || !result.success) throw new Error(result.message || 'Unable to load recommendations.')
      setPersonalizedRecommendations({
        people: Array.isArray(result.people) ? result.people : [],
        stories: Array.isArray(result.stories) ? result.stories : [],
        places: Array.isArray(result.places) ? result.places : [],
        events: Array.isArray(result.events) ? result.events : [],
      })
    } catch (recommendationError) {
      setRecommendationsError(recommendationError.message || 'Unable to load recommendations.')
    } finally {
      setRecommendationsLoading(false)
    }
  }, [userId])

  useEffect(() => {
    if (!selectedProfileId) return undefined

    const controller = new AbortController()
    const loadSelectedProfile = async () => {
      setSelectedProfileLoading(true)
      try {
        const response = await fetch(`/info/api/users/${encodeURIComponent(selectedProfileId)}`, {
          credentials: 'same-origin',
          cache: 'no-store',
          signal: controller.signal,
        })
        const result = await response.json().catch(() => ({}))
        if (!response.ok || !result.success) {
          throw new Error(result.message || 'Unable to load this profile.')
        }
        setSelectedProfileData(result)
      } catch (profileError) {
        if (profileError.name !== 'AbortError') {
          console.error('Suggested profile load failed:', profileError)
          setSelectedProfileError(profileError.message || 'Unable to load this profile.')
        }
      } finally {
        if (!controller.signal.aborted) setSelectedProfileLoading(false)
      }
    }

    void loadSelectedProfile()
    return () => controller.abort()
  }, [selectedProfileId])

  useEffect(() => {
    queueMicrotask(() => {
      void loadPersonalizedRecommendations()
    })
  }, [loadPersonalizedRecommendations])

  useEffect(() => {
    const handleInterestsUpdated = (event) => {
      const interests = normalizeUserInterests(event.detail?.interests)
      window.queueMicrotask(() => {
        setUserSignals((current) => ({
          ...current,
          preferredCategories: interests,
        }))
      })
      void loadPersonalizedRecommendations(true)
    }

    window.addEventListener('daet-user-interests-updated', handleInterestsUpdated)
    return () => window.removeEventListener('daet-user-interests-updated', handleInterestsUpdated)
  }, [loadPersonalizedRecommendations])

  const followSuggestedPerson = async (personId, isFollowing = followingUserIds.has(personId) || followedSuggestions.has(personId)) => {
    if (!userId) return
    if (updatingSuggestedFollows.has(personId)) return
    const isPending = pendingSuggestedFollows.has(personId)
    setUpdatingSuggestedFollows((previous) => new Set([...previous, personId]))
    try {
      const response = await fetch(`/info/api/users/${personId}/follow`, {
        method: isPending || isFollowing ? 'DELETE' : 'POST',
        credentials: 'same-origin',
      })
      const result = await response.json()
      if (!response.ok || !result.success) throw new Error(result.message || 'Unable to update this follow right now')
      if (isPending) {
        setPendingSuggestedFollows((previous) => {
          const next = new Set(previous)
          next.delete(personId)
          return next
        })
      } else if (result.follow_request_pending) {
        setPendingSuggestedFollows((previous) => new Set([...previous, personId]))
      } else if (result.is_following) {
        setFollowingUserIds((previous) => new Set([...previous, personId]))
        setFollowedSuggestions((previous) => new Set([...previous, personId]))
        setPeopleFollowerCountOverrides((previous) => new Map(previous).set(personId, Number(result.followers_count) || 0))
        setSelectedProfileData((previous) => previous?.profile?.id === personId
          ? { ...previous, is_following: true, followers_count: Number(result.followers_count) || 0 }
          : previous)
      } else if (isFollowing) {
        setFollowingUserIds((previous) => {
          const next = new Set(previous)
          next.delete(personId)
          return next
        })
        setFollowedSuggestions((previous) => {
          const next = new Set(previous)
          next.delete(personId)
          return next
        })
        setPeopleFollowerCountOverrides((previous) => new Map(previous).set(personId, Number(result.followers_count) || 0))
        setSelectedProfileData((previous) => previous?.profile?.id === personId
          ? { ...previous, is_following: false, followers_count: Number(result.followers_count) || 0 }
          : previous)
      } else {
        throw new Error('The follow action did not complete.')
      }
      invalidateCache(getDashboardCacheKey(userId))
      invalidateCachePrefix('profile:user:')
      window.dispatchEvent(new Event('daet-feed-refresh'))
    } catch (followError) {
      console.error('Suggested follow failed:', followError?.message || followError)
      setToastMessage(followError?.message || 'Unable to follow this person right now')
      setTimeout(() => setToastMessage(''), 2500)
    } finally {
      setUpdatingSuggestedFollows((previous) => {
        const next = new Set(previous)
        next.delete(personId)
        return next
      })
    }
  }

  const hidePost = (itemKey) => {
    setHiddenPosts((previous) => {
      const next = new Set([...previous, itemKey])
      writeStoredSet(`${HIDDEN_POSTS_KEY}_${userId}`, next)
      return next
    })
    setOpenPostMenu(null)
    setToastMessage('Post hidden from your feed')
    setTimeout(() => setToastMessage(''), 2500)
  }

  const markNotInterested = (item) => {
    const topicKeys = [
      item.author?.id ? `author:${item.author.id}` : null,
      item.category ? `category:${String(item.category).toLowerCase()}` : null,
    ].filter(Boolean)
    setNotInterestedTopics((previous) => {
      const next = new Set([...previous, ...topicKeys])
      writeStoredSet(`${NOT_INTERESTED_KEY}_${userId}`, next)
      return next
    })
    setOpenPostMenu(null)
    setToastMessage('We will show fewer posts like this')
    setTimeout(() => setToastMessage(''), 2500)
  }

  const updateOwnRepostPrivacy = async (item, visibility) => {
    if (!item?.repost_id || item.reposted_by !== userId) return
    const response = await fetch(`/info/api/reposts/${item.repost_id}`, {
      method: 'PATCH',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ visibility }),
    })
    const result = await response.json().catch(() => ({}))
    if (!response.ok || !result.success) throw new Error(result.message || 'Unable to update repost privacy.')
    setFeed((previous) => previous.map((feedItem) => feedItem.repost_id === item.repost_id ? { ...feedItem, visibility } : feedItem))
    invalidateCache(getDashboardCacheKey(userId))
    invalidateCachePrefix('profile:user:')
    setToastMessage('Repost privacy updated.')
    setTimeout(() => setToastMessage(''), 2500)
  }

  const updateOwnRepost = async (item, action) => {
    if (!item?.repost_id || item.reposted_by !== userId) return
    const isDelete = action === 'delete'
    try {
      const response = await fetch(`/info/api/reposts/${item.repost_id}`, {
        method: isDelete ? 'DELETE' : 'PATCH',
        credentials: 'same-origin',
        headers: isDelete ? undefined : { 'Content-Type': 'application/json' },
        body: isDelete ? undefined : JSON.stringify({ status: 'archived' }),
      })
      const result = await response.json().catch(() => ({}))
      if (!response.ok || !result.success) throw new Error(result.message || 'Unable to update repost.')
      setFeed((previous) => previous.filter((feedItem) => feedItem.repost_id !== item.repost_id))
      setNewRepostIds((previous) => {
        const next = new Set(previous)
        next.delete(item.id)
        return next
      })
      invalidateCache(getDashboardCacheKey(userId))
      window.dispatchEvent(new CustomEvent('daet-repost-visibility-changed', { detail: { action, repost: item } }))
      setToastMessage(isDelete ? 'Repost deleted.' : 'Repost archived. You can restore it from Archive.')
      setTimeout(() => setToastMessage(''), 2500)
    } catch (actionError) {
      console.error('Repost action failed:', actionError)
      setToastMessage(actionError.message || 'Unable to update repost.')
      setTimeout(() => setToastMessage(''), 2500)
    }
  }

  const editOwnRepost = async (item, quoteText) => {
    if (!item?.repost_id || item.reposted_by !== userId) return

    try {
      const response = await fetch(`/info/api/reposts/${item.repost_id}`, {
        method: 'PATCH',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ quoteText: quoteText.trim() || null }),
      })
      const result = await response.json().catch(() => ({}))
      if (!response.ok || !result.success) throw new Error(result.message || 'Unable to edit repost.')
      setFeed((previous) => previous.map((feedItem) => feedItem.repost_id === item.repost_id
        ? { ...feedItem, repost_quote: quoteText.trim() || null }
        : feedItem))
      invalidateCache(getDashboardCacheKey(userId))
      setToastMessage('Repost updated.')
      setTimeout(() => setToastMessage(''), 2500)
    } catch (actionError) {
      setToastMessage(actionError.message || 'Unable to edit repost.')
      setTimeout(() => setToastMessage(''), 2500)
    }
  }

  const updateOwnPost = async (item, action) => {
    if (item?.type !== 'post' || item?.is_repost || item.user_id !== userId) return
    const isDelete = action === 'delete'
    if (!window.confirm(isDelete ? 'Delete post?\n\nThis will permanently remove your post and its repost relationships.' : 'Archive post?\n\nThis will hide your post until you restore it.')) return
    try {
      const response = await fetch(`/info/api/posts/${item.id}`, {
        method: isDelete ? 'DELETE' : 'PATCH',
        credentials: 'same-origin',
        headers: isDelete ? undefined : { 'Content-Type': 'application/json' },
        body: isDelete ? undefined : JSON.stringify({ status: 'archived' }),
      })
      const result = await response.json().catch(() => ({}))
      if (!response.ok || !result.success) throw new Error(result.message || 'Unable to update post.')
      setFeed((previous) => previous.filter((feedItem) => feedItem.id !== item.id && feedItem.original_post_id !== item.id))
      invalidateCache(getDashboardCacheKey(userId))
      setToastMessage(isDelete ? 'Post deleted.' : 'Post archived.')
      setTimeout(() => setToastMessage(''), 2500)
    } catch (actionError) {
      setToastMessage(actionError.message || 'Unable to update post.')
      setTimeout(() => setToastMessage(''), 2500)
    }
  }

  const updateOwnBlog = async (item, action) => {
    if (item?.type !== 'blog' || item?.is_repost || item.created_by !== userId) return
    const isDelete = action === 'delete'

    try {
      const response = await fetch(`/info/api/user/blogs/${item.id}`, {
        method: isDelete ? 'DELETE' : 'PATCH',
        credentials: 'same-origin',
        headers: isDelete ? undefined : { 'Content-Type': 'application/json' },
        body: isDelete ? undefined : JSON.stringify({ status: 'archived' }),
      })
      const result = await response.json().catch(() => ({}))
      if (!response.ok || !result.success) throw new Error(result.message || 'Unable to update blog.')
      setFeed((previous) => previous.filter((feedItem) => feedItem.id !== item.id))
      setOpenPostMenu(null)
      invalidateCache(getDashboardCacheKey(userId))
      setToastMessage(isDelete ? 'Blog deleted.' : 'Blog archived.')
      setTimeout(() => setToastMessage(''), 2500)
    } catch (actionError) {
      setToastMessage(actionError.message || 'Unable to update blog.')
      setTimeout(() => setToastMessage(''), 2500)
    }
  }

  const requestBlogAction = (item, action) => {
    if (item?.type !== 'blog' || item?.is_repost || item.created_by !== userId) return
    setOpenPostMenu(null)
    setBlogActionConfirm({ item, action })
  }

  const confirmBlogAction = async () => {
    const pendingAction = blogActionConfirm
    setBlogActionConfirm(null)
    if (pendingAction) await updateOwnBlog(pendingAction.item, pendingAction.action)
  }

  const editOwnBlog = (item) => {
    if (item?.type !== 'blog' || item?.is_repost || item.created_by !== userId) return
    router.push(`/info/user/blogs/${item.id}/edit`)
    setOpenPostMenu(null)
  }

  const editOwnPost = async (item) => {
    if (item?.type !== 'post' || item?.is_repost || item.user_id !== userId) return
    const title = window.prompt('Edit post title:', item.title || '')
    if (title === null) return
    const content = window.prompt('Edit post content:', item.content || '')
    if (content === null) return
    try {
      const response = await fetch(`/info/api/posts/${item.id}`, {
        method: 'PATCH',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title, content }),
      })
      const result = await response.json().catch(() => ({}))
      if (!response.ok || !result.success) throw new Error(result.message || 'Unable to edit post.')
      setFeed((previous) => previous.map((feedItem) => feedItem.id === item.id ? { ...feedItem, title, content, excerpt: content } : feedItem))
      setOpenPostMenu(null)
      invalidateCache(getDashboardCacheKey(userId))
      setToastMessage('Post updated.')
      setTimeout(() => setToastMessage(''), 2500)
    } catch (actionError) {
      setToastMessage(actionError.message || 'Unable to edit post.')
      setTimeout(() => setToastMessage(''), 2500)
    }
  }

  const updateOwnPostPrivacy = async (item, visibility) => {
    if (item?.type !== 'post' || item?.is_repost || item.user_id !== userId) return
    const response = await fetch(`/info/api/posts/${item.id}`, {
      method: 'PATCH',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ visibility }),
    })
    const result = await response.json().catch(() => ({}))
    if (!response.ok || !result.success) throw new Error(result.message || 'Unable to update post privacy.')
    setFeed((previous) => previous.map((feedItem) => feedItem.id === item.id ? { ...feedItem, visibility } : feedItem))
    invalidateCache(getDashboardCacheKey(userId))
    invalidateCachePrefix('profile:user:')
    setToastMessage('Post privacy updated.')
    setTimeout(() => setToastMessage(''), 2500)
  }

  const updateOwnBlogPrivacy = async (item, visibility) => {
    if (item?.type !== 'blog' || item?.is_repost || item.created_by !== userId) return
    const response = await fetch(`/info/api/blogs/${item.id}`, {
      method: 'PATCH',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ visibility }),
    })
    const result = await response.json().catch(() => ({}))
    if (!response.ok || !result.success) throw new Error(result.message || 'Unable to update blog privacy.')
    setFeed((previous) => previous.map((feedItem) => feedItem.id === item.id ? { ...feedItem, visibility } : feedItem))
    invalidateCache(getDashboardCacheKey(userId))
    invalidateCachePrefix('profile:user:')
    setToastMessage('Blog privacy updated.')
    setTimeout(() => setToastMessage(''), 2500)
  }

  const copyPostLink = async (item) => {
    const url = `${window.location.origin}${item.href}`
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(url)
      } else {
        const textArea = document.createElement('textarea')
        textArea.value = url
        textArea.style.position = 'fixed'
        textArea.style.opacity = '0'
        document.body.appendChild(textArea)
        textArea.select()
        document.execCommand('copy')
        textArea.remove()
      }
      setToastMessage('Post link copied')
    } catch {
      setToastMessage('Unable to copy the post link')
    }
    setOpenPostMenu(null)
    setTimeout(() => setToastMessage(''), 2500)
  }

  // Auth check on mount
  useEffect(() => {
    const checkAuth = async () => {
      try {
        const cookieSession = getAuthCookieFromDocument()
        setSuspendedLimitedAccess(cookieSession?.suspended_limited_access === true)
        const cookieUserId = cookieSession?.user_id || cookieSession?.id || cookieSession?.sub || cookieSession?.userId
        let activeSession = cookieUserId ? {
          user: {
            id: cookieUserId,
            email: cookieSession?.user_email || cookieSession?.email || '',
            user_metadata: {
              full_name: cookieSession?.user_name || cookieSession?.full_name || cookieSession?.name || '',
            },
          },
        } : null

        if (!activeSession) {
          const {
            data: { session },
            error: sessionError,
          } = await supabase.auth.getSession()
          if (sessionError) throw sessionError
          activeSession = session
        }

        if (!activeSession?.user) {
          setAuthError('Please log in to continue')
          router.push('/info/login')
          return
        }

        const sessionUserId = activeSession.user.id
        const sessionUserEmail = activeSession.user.email || cookieSession?.user_email || ''
        const sessionUserName = activeSession.user.user_metadata?.full_name || cookieSession?.user_name || sessionUserEmail.split('@')[0] || 'Traveler'

        setUserId(sessionUserId)
        setUserName(sessionUserName)
        setAuthenticated(true)

        const { data: currentUserProfile } = await supabase
          .from(TABLES.USERS)
          .select('full_name, profile_image_url')
          .eq('id', sessionUserId)
          .maybeSingle()
        setUserName(currentUserProfile?.full_name?.trim() || sessionUserName)
        setUserAvatarUrl(currentUserProfile?.profile_image_url || activeSession.user.user_metadata?.avatar_url || '')

        // Track page visit via the server route so RLS is handled safely.
        void trackUserActivity({
          userId: sessionUserId,
          activityType: 'visit_dashboard',
          entityType: 'dashboard',
          entityId: null,
          description: 'Viewed dashboard',
          metadata: { source: 'dashboard' },
        })
      } catch (err) {
        console.error('Auth error:', err)
        setAuthError(err.message || 'Authentication failed')
        router.push('/info/login')
      }
    }

    checkAuth()
  }, [router])

  // Load dashboard data
  useEffect(() => {
    if (!authenticated || !userId) return

    let isMounted = true

    const loadDashboardStats = async (currentUserId) => {
      try {
        const [blogStats, eventStats, announcementStats] = await Promise.all([
          supabase.from(TABLES.BLOGS).select('id', { count: 'exact', head: true }).eq('status', 'published'),
          supabase.from(TABLES.EVENTS).select('id', { count: 'exact', head: true }).eq('status', 'published').eq('approval_status', 'approved'),
          supabase.from(TABLES.ANNOUNCEMENTS).select('id', { count: 'exact', head: true }).eq('status', 'published').gt('expires_at', new Date().toISOString()),
        ])

        if (blogStats.error || eventStats.error || announcementStats.error) {
          throw new Error('Failed to load statistics')
        }

        const nextStats = {
          blogs: blogStats.count || 0,
          events: eventStats.count || 0,
          announcements: announcementStats.count || 0,
        }

        if (!isMounted) return
        setStats(nextStats)
      } catch (error) {
        console.error('Dashboard stats load error:', error)
      }
    }

    const loadDashboard = async () => {
      const loadUserSignals = async (currentUserId) => {
        try {
          const loadFavorites = async () => {
            const favorites = []
            let page = 1
            let pageCount = 1

            while (page <= pageCount) {
              const response = await fetch(`/info/api/user/favorites?page=${page}&pageSize=100`, {
                credentials: 'same-origin',
                cache: 'no-store',
              })
              const result = await response.json().catch(() => ({}))
              if (!response.ok || !result.success) {
                const error = new Error(result.message || `Unable to load saved items (${response.status}).`)
                error.status = response.status
                throw error
              }
              if (!Array.isArray(result.favorites) || !Number.isInteger(result.pagination?.pages)) {
                throw new Error('The saved items response is invalid.')
              }

              favorites.push(...result.favorites)
              pageCount = result.pagination.pages
              page += 1
            }

            return { data: favorites, error: null }
          }

          const [activityResult, reactionResult, favoriteResult, preferenceResult] = await Promise.all([
            supabase
              .from(TABLES.ACTIVITY_LOG)
              .select('activity_type, entity_type, entity_id, metadata, created_at')
              .eq('user_id', currentUserId)
              .order('created_at', { ascending: false })
              .limit(100),
            supabase
              .from('content_reactions')
              .select('content_type, content_id, reaction_type, created_at')
              .eq('user_id', currentUserId)
              .limit(100),
            loadFavorites().catch((error) => {
              if (error.status !== 503) throw error
              console.warn('Saved-item personalization is temporarily unavailable:', error.message)
              return null
            }),
            supabase
              .from(TABLES.FEED_PREFERENCES)
              .select('preferred_categories')
              .eq('user_id', currentUserId)
              .maybeSingle(),
          ])

          if (!isMounted) return
          const favorites = (favoriteResult?.data || []).map((favorite) => ({
            ...favorite,
            item_type: favoriteTypeToFeedType(favorite.item_type),
          }))
          setReactions(Object.fromEntries((reactionResult.data || []).map((reaction) => [
            `${reaction.content_type === 'forum_thread' ? 'forum' : reaction.content_type === 'user_post' ? 'post' : reaction.content_type}-${reaction.content_id}`,
            reaction.reaction_type,
          ])))
          if (favoriteResult) {
            setSavedItems(new Set(favorites.map((favorite) => `${favorite.item_type}-${favorite.item_id}`)))
          }
          setUserSignals({
            activities: activityResult.data || [],
            reactions: reactionResult.data || [],
            favorites,
            preferredCategories: Array.isArray(preferenceResult.data?.preferred_categories) ? preferenceResult.data.preferred_categories : [],
          })
        } catch (signalError) {
          // Recommendations are optional; the chronological feed remains available.
          console.error('Personalization signals load failed:', signalError)
        }
      }

      void loadUserSignals(userId)

      const fetchCommentCounts = async (items) => {
        const counts = {}
        await Promise.all(
          (items || []).map(async (item) => {
            const contentType = item.type === 'forum'
              ? 'forum_thread'
              : item.type === 'blog'
                ? 'blog'
                : item.type === 'post'
                  ? 'user_post'
                  : item.type === 'announcement'
                    ? 'announcement'
                    : item.type === 'tourist_spot'
                      ? 'tourist_spot'
                      : 'event'
            // Reposts count comments against the original content, using the
            // same ids the cards pass to the comments sheet and share counts.
            const contentId = item.is_repost
              ? (item.original_post_id || item.original_post?.id || item.id)
              : item.id
            const { count } = await supabase
              .from('content_comments')
              .select('id', { count: 'exact', head: true })
              .eq('content_type', contentType)
              .eq('content_id', contentId)
            counts[`${item.type}-${contentId}`] = count || 0
          })
        )
        if (isMounted) setCommentCounts(counts)
      }

      try {
        if (!pendingDashboardRefreshRef.current) setLoading(true)
        setError(null)

        const blockedUsersPromise = supabase
          .from('user_blocks')
          .select('blocker_id, blocked_id')
          .or(`blocker_id.eq.${userId},blocked_id.eq.${userId}`)
          .then(
            (result) => ({ result }),
            (requestError) => ({ requestError }),
          )
        const memberContentResponse = await fetch('/info/api/user/feed', {
          credentials: 'same-origin',
          cache: 'no-store',
        }).then(async (response) => {
          const result = await response.json()
          if (!response.ok || !result.success) {
            throw new Error(result.message || `Unable to load community posts (${response.status}).`)
          }
          return result
        })
        const availablePosts = (memberContentResponse.posts || [])
          .map((post) => ({
            ...post,
            created_by: post.user_id,
            excerpt: post.content,
            published_at: post.created_at,
            category: post.tags?.[0] || 'Community',
            type: 'post',
            href: `/info/user/posts/${post.id}`,
          }))
        const visibleReposts = memberContentResponse.reposts || []
        const repostFeed = visibleReposts
          .map((repost) => {
            const originalPost = repost.original_post
            if (!originalPost) return null
            const originalTitle = originalPost.title || originalPost.name
            const originalContent = originalPost.content || originalPost.description
            const originalOwnerId = originalPost.user_id || originalPost.created_by
            return {
              ...originalPost,
              title: originalTitle,
              content: originalContent,
              id: repost.id,
              original_post_id: originalPost.id,
              original_content_id: originalPost.id,
              original_content_type: repost.original_content_type,
              repost_id: repost.id,
              reposted_by: repost.user_id,
              reposted_at: repost.created_at,
              repost_quote: repost.quote_text,
              visibility: repost.visibility || 'public',
              created_by: repost.user_id,
              created_at: repost.created_at,
              published_at: repost.created_at,
              excerpt: originalContent,
              category: 'Repost',
              type: repost.original_content_type === 'blog' ? 'blog' : repost.original_content_type === 'event' ? 'event' : repost.original_content_type === 'tourist_spot' ? 'tourist_spot' : 'post',
              href: repost.original_content_type === 'blog'
                ? `/info/user/blogs/${originalPost.id}`
                : repost.original_content_type === 'event'
                  ? `/info/user/events/${originalPost.id}`
                  : repost.original_content_type === 'tourist_spot'
                    ? `/info/visitor/tourist-spots/${originalPost.id}`
                    : `/info/user/posts/${originalPost.id}`,
              is_repost: true,
              original_author_id: originalOwnerId,
              original_post: { ...originalPost, title: originalTitle, content: originalContent },
            }
          })
          .filter(Boolean)
        const initialCommunityFeed = [...availablePosts, ...repostFeed]
          .sort((a, b) => new Date(b.published_at || 0) - new Date(a.published_at || 0))
        if (isMounted && initialCommunityFeed.some((item) => !item.is_repost)) {
          setFeed(initialCommunityFeed)
          setLoading(false)
        }
        void fetchCommentCounts(initialCommunityFeed)

        const { result: blockedUsersResult, requestError: blockedUsersRequestError } = await blockedUsersPromise
        if (blockedUsersRequestError) throw blockedUsersRequestError
        const { data: blockedUserRows, error: blockedUsersError } = blockedUsersResult
        if (blockedUsersError) throw blockedUsersError
        const blockedUserIds = new Set((blockedUserRows || []).map((row) => (
          row.blocker_id === userId ? row.blocked_id : row.blocker_id
        )).filter(Boolean))
        const excludeBlockedAuthors = (query) => (
          blockedUserIds.size
            ? query.or(`created_by.is.null,created_by.not.in.(${[...blockedUserIds].join(',')})`)
            : query
        )
        const daetToday = getDaetDateString()

        const [categoriesResult, announcementsResult, feedResult] = await Promise.all([
          supabase
            .from(TABLES.CATEGORIES)
            .select('id, name, icon_emoji, sort_order')
            .eq('is_active', true)
            .order('sort_order', { ascending: true })
            .limit(6),
          supabase
            .from(TABLES.ANNOUNCEMENTS)
            .select('id, title, announcement_type, severity, audience, priority, published_at, expires_at, image_url, video_url, content, created_by, updated_at, status')
            .eq('status', 'published')
            .gt('expires_at', new Date().toISOString())
            .order('published_at', { ascending: false })
            .limit(4),
          Promise.all([
            excludeBlockedAuthors(supabase
              .from(TABLES.BLOGS)
              .select('id, title, excerpt, category, tags, featured, featured_image, images, videos, media_layout, published_at, updated_at, views, likes, comments_count, created_by')
              .eq('status', 'published')
              .order('published_at', { ascending: false })
              .limit(40)),
            excludeBlockedAuthors(supabase
              .from(TABLES.EVENTS)
              .select('id, title, description, category, start_date, end_date, start_time, end_time, location, venue, latitude, longitude, is_free, ticket_price, current_attendees, featured, featured_image, images, videos, organizer, published_at, updated_at, created_by, status')
              .eq('status', 'published')
              .eq('approval_status', 'approved')
              .gte('start_date', daetToday)
              .order('start_date', { ascending: true })
              .limit(40)),
            excludeBlockedAuthors(supabase
              .from(TABLES.FORUM_THREADS)
              .select('id, title, content, category_id, category:forum_categories(name), reply_count, last_activity_at, created_at, updated_at, created_by, status')
              .eq('status', 'active')
              .order('last_activity_at', { ascending: false })
              .limit(40)),
            excludeBlockedAuthors(supabase
              .from('info_tourist_spots')
              .select('id, name, description, category, location, rating, review_count, visit_count, tags, entry_fee, opening_hours, best_visit_time, featured, featured_image, images, videos, created_by, status, created_at')
              .eq('status', 'active')
              .order('created_at', { ascending: false })
              .limit(40)),
            fetch('/info/api/users/following', { credentials: 'same-origin', cache: 'no-store' }).then(async (response) => {
              const result = await response.json()
              if (!response.ok || !result.success) {
                throw new Error(result.message || `Unable to load followed accounts (${response.status}).`)
              }
              return { data: (result.following_ids || []).map((followingId) => ({ following_id: followingId })), error: null }
            }),
          ]),
        ])

        if (categoriesResult.error) throw categoriesResult.error
        if (announcementsResult.error) throw announcementsResult.error

        const [blogsFeed, eventsFeed, threadsFeed, touristSpotsFeed, followsFeed] = feedResult
        if (blogsFeed.error || eventsFeed.error || threadsFeed.error || touristSpotsFeed.error || followsFeed.error) {
          throw new Error('Failed to load feed content')
        }

        const followedUserIds = new Set([
          userId,
          ...(followsFeed.data || []).map((row) => row.following_id).filter(Boolean),
        ])
        setFollowingUserIds(new Set([...followedUserIds].filter((id) => id !== userId)))
        const touristSpotPosts = (touristSpotsFeed.data || [])
          .filter((spot) => !String(spot.description || '').startsWith('Sample listing for testing'))
          .map((spot) => ({
          ...spot,
          id: spot.id,
          title: spot.name,
          excerpt: spot.description,
          description: spot.description,
          content: spot.description,
          published_at: spot.created_at,
          category: spot.category,
          location: spot.location,
          rating: spot.rating,
          entrance_fee: spot.entry_fee,
          opening_hours: spot.opening_hours,
          best_time_to_visit: spot.best_visit_time,
          featured_image: spot.featured_image,
          images: Array.isArray(spot.images) && spot.images.length > 0 ? spot.images : (spot.featured_image ? [spot.featured_image] : []),
          gallery_images: Array.isArray(spot.images) && spot.images.length > 0 ? spot.images : (spot.featured_image ? [spot.featured_image] : []),
          }))

        const nextAnnouncements = (announcementsResult.data || []).map(normalizeAnnouncementRecord)
        const authorIds = [
          ...(blogsFeed.data || []).map((item) => item.created_by),
          ...(eventsFeed.data || []).map((item) => item.created_by),
          ...(threadsFeed.data || []).map((item) => item.created_by),
          ...(touristSpotPosts || []).map((item) => item.created_by),
          ...availablePosts.map((item) => item.user_id),
          ...repostFeed.map((item) => item.created_by),
          ...repostFeed.map((item) => item.original_author_id),
          ...(nextAnnouncements || []).map((item) => item.created_by),
        ].filter(Boolean)
        const uniqueAuthorIds = [...new Set(authorIds)]
        const [{ data: authors, error: authorsError }, { data: authorProfiles, error: authorProfilesError }] = uniqueAuthorIds.length
          ? await Promise.all([
            supabase.from(TABLES.USERS).select('id, full_name, profile_image_url, user_type').in('id', uniqueAuthorIds),
            supabase.from('profiles').select('user_id, full_name, profile_image_url').in('user_id', uniqueAuthorIds),
          ])
          : [{ data: [], error: null }, { data: [], error: null }]
        if (authorsError) throw authorsError
        if (authorProfilesError) throw authorProfilesError
        const authorProfileMap = new Map((authorProfiles || []).map((profile) => [profile.user_id, profile]))
        const authorRows = (authors || []).map((author) => {
          const profile = authorProfileMap.get(author.id)
          return {
            ...author,
            full_name: author.full_name?.trim() || profile?.full_name?.trim(),
            profile_image_url: profile?.profile_image_url || author.profile_image_url,
          }
        })
        const authorMap = new Map(authorRows.map((author) => [author.id, author]))
        const hasUnattributedEditorialContent = (blogsFeed.data || []).some((blog) =>
          !blog.created_by && blog.tags?.includes('admin-curated')
        ) || (touristSpotsFeed.data || []).some((spot) => !spot.created_by)
        let editorialAdmin = null
        if (hasUnattributedEditorialContent) {
          const { data: matchingProfiles, error: matchingProfilesError } = await supabase
            .from('profiles')
            .select('user_id, full_name, profile_image_url')
            .ilike('full_name', 'marvin sarmiento')
          if (matchingProfilesError) {
            console.error('Editorial admin profile lookup failed:', matchingProfilesError)
          } else if (matchingProfiles?.length) {
            const { data: matchingUsers, error: matchingUsersError } = await supabase
              .from(TABLES.USERS)
              .select('id, full_name, profile_image_url, user_type, status')
              .in('id', matchingProfiles.map((profile) => profile.user_id))
            if (matchingUsersError) {
              console.error('Editorial admin account lookup failed:', matchingUsersError)
            } else {
              const verifiedAdmins = (matchingUsers || [])
                .filter((user) => user.user_type === 'admin' && user.status === 'active')
                .map((user) => {
                  const profile = matchingProfiles.find((item) => item.user_id === user.id)
                  return {
                    ...user,
                    full_name: profile?.full_name?.trim() || user.full_name,
                    profile_image_url: profile?.profile_image_url || user.profile_image_url,
                  }
                })
              if (verifiedAdmins.length === 1) [editorialAdmin] = verifiedAdmins
            }
          }
        }
        const withAuthor = (item, contentType) => ({
          ...item,
          author: authorMap.get(item.created_by)
            || ((!item.created_by && (contentType === 'tourist_spot' || (contentType === 'blog' && item.tags?.includes('admin-curated'))))
              ? editorialAdmin
              : null),
        })

        const mixedFeedIdentities = new Set()
        const mixedFeed = [
          ...(blogsFeed.data || []).map((blog) => ({
            ...withAuthor(blog, 'blog'),
            type: 'blog',
            href: `/info/user/blogs/${blog.id}`,
          })),
          ...(eventsFeed.data || []).map((event) => ({
            ...withAuthor(event),
            type: 'event',
            href: `/info/user/events/${event.id}`,
          })),
          ...(threadsFeed.data || []).map((thread) => ({
            ...withAuthor(thread),
            category: thread.category?.name || 'Community Activities',
            type: 'forum',
            href: `/info/user/forums/${thread.id}`,
          })),
          ...(touristSpotPosts || []).map((spot) => ({
            ...withAuthor(spot, 'tourist_spot'),
            type: 'tourist_spot',
            href: `/info/visitor/tourist-spots/${spot.id}`,
            title: spot.name,
            description: spot.description,
            content: spot.description,
            location: spot.location,
            rating: spot.rating,
            entrance_fee: spot.entry_fee,
            opening_hours: spot.opening_hours,
            best_time_to_visit: spot.best_visit_time,
            gallery_images: Array.isArray(spot.images) && spot.images.length > 0 ? spot.images : (spot.featured_image ? [spot.featured_image] : []),
          })),
          ...availablePosts.map((post) => ({
            ...withAuthor(post),
            type: 'post',
            href: `/info/user/posts/${post.id}`,
          })),
          ...repostFeed.map((repost) => ({
            ...withAuthor(repost),
            type: repost.type,
            href: repost.href,
            is_repost: true,
            original_author: authorMap.get(repost.original_author_id) || null,
            original_post: { ...repost.original_post, author: authorMap.get(repost.original_author_id) || null },
          })),
          ...(nextAnnouncements || []).map((announcement) => ({
            ...withAuthor(announcement),
            author: authorMap.get(announcement.created_by) || {
              id: announcement.created_by,
              full_name: 'Daet Tourism Admin',
              user_type: 'admin',
            },
            type: 'announcement',
            href: `/info/user/announcements/${announcement.id}`,
          })),
        ].sort((a, b) => new Date(b.published_at || b.last_activity_at || 0) - new Date(a.published_at || a.last_activity_at || 0))
          .filter((item) => {
            if (item.type === 'event' && !isUpcomingEvent(item)) return false
            const authorId = item.original_author_id || item.author?.id || item.created_by
            if (blockedUserIds.has(authorId) || blockedUserIds.has(item.reposted_by)) return false
            const identity = `${item.type}:${item.id}`
            if (!item.id || mixedFeedIdentities.has(identity)) return false
            mixedFeedIdentities.add(identity)
            return true
          })

        if (!isMounted) return

        setAnnouncements(nextAnnouncements)
        setStats({ blogs: 0, events: 0, announcements: nextAnnouncements.length })
        setFeed(mixedFeed)
        setLoading(false)
        setFeedRefreshing(false)

        void loadDashboardStats(userId)
        void fetchCommentCounts(mixedFeed)
      } catch (err) {
        dashboardRefreshSucceededRef.current = false
        if (!isMounted) return
        console.error('Dashboard load error:', err)
        setError(err.message || 'Failed to load dashboard')
        setFeedRefreshing(false)
      } finally {
        if (isMounted && !error) {
          setLoading(false)
          setFeedRefreshing(false)
        }
        if (isMounted) setLoading(false)
        const resolveRefresh = pendingDashboardRefreshRef.current
        pendingDashboardRefreshRef.current = null
        resolveRefresh?.(isMounted && dashboardRefreshSucceededRef.current)
      }
    }

    loadDashboard()

    return () => {
      isMounted = false
    }
  }, [authenticated, userId, feedRefreshKey])

  const resetPullToRefresh = () => {
    pullStartY.current = null
    setPullDistance(0)
  }

  const handleDashboardTouchStart = (event) => {
    if (feedRefreshing || window.scrollY > 0) return
    pullStartY.current = event.touches?.[0]?.clientY ?? null
  }

  const handleDashboardTouchMove = (event) => {
    if (pullStartY.current === null || feedRefreshing) return

    const clientY = event.touches?.[0]?.clientY
    if (clientY === undefined || clientY < pullStartY.current) return

    const delta = clientY - pullStartY.current
    if (delta > 0) {
      setPullDistance(Math.min(delta * 0.72, 120))
    }
  }

  const handleDashboardTouchEnd = () => {
    if (pullDistance >= 72) {
      window.dispatchEvent(new Event('daet-feed-refresh'))
    }
    resetPullToRefresh()
  }

  const filteredFeed = useMemo(() => {
    let result = feed.filter((item) => {
      if (item.is_repost || item.isRepost) return false
      if (item.type === 'announcement' && getEffectiveAnnouncementStatus(item, feedNow) !== 'published') return false
      if (item.type === 'event' && !isUpcomingEvent(item, feedNow)) return false
      if (isHiddenByFeedPreferences(item, userId, hiddenPosts, notInterestedTopics)) return false
      if (feedCategory === 'other') {
        if (DEDICATED_FEED_CATEGORIES.has(item.type)) return false
      } else if (feedCategory !== 'all' && item.type !== feedCategory) {
        return false
      }
      if (feedScope === 'featured' && !item.featured) return false
      return true
    })

    result = prioritizePinnedFeedItems(result, savedItems, newRepostIds)

    const categoryWeights = new Map()
    const typeWeights = new Map()
    const interactedIds = new Set()
    const reactionIds = new Set(userSignals.reactions.map((signal) => {
      const contentType = signal.content_type === 'forum_thread' ? 'forum' : signal.content_type
      return `${contentType}-${signal.content_id}`
    }))
    const favoriteIds = new Set(userSignals.favorites.map((favorite) => `${favorite.item_type}-${favorite.item_id}`))

    const addWeight = (map, key, amount) => {
      if (!key) return
      const normalizedKey = String(key).toLowerCase()
      map.set(normalizedKey, (map.get(normalizedKey) || 0) + amount)
    }

    userSignals.preferredCategories.forEach((category) => addWeight(categoryWeights, category, 8))
    userSignals.activities.forEach((activity) => {
      const entityType = activity.entity_type === 'forum_thread' ? 'forum' : activity.entity_type
      const isImpression = activity.activity_type === 'content_impression'
      addWeight(typeWeights, activity.metadata?.contentType || entityType, isImpression ? 0.02 : activity.activity_type === 'visit_dashboard' ? 0 : 2)
      if (activity.entity_id && !isImpression) interactedIds.add(`${entityType}-${activity.entity_id}`)
      if (activity.metadata?.category) addWeight(categoryWeights, activity.metadata.category, isImpression ? 0.03 : 4)
    })

    userSignals.reactions.forEach((reaction) => {
      const normalizedType = reaction.content_type === 'forum_thread'
        ? 'forum'
        : reaction.content_type === 'user_post'
          ? 'post'
          : reaction.content_type
      addWeight(typeWeights, normalizedType, 5)
      interactedIds.add(`${normalizedType}-${reaction.content_id}`)
    })

    userSignals.favorites.forEach((favorite) => {
      addWeight(typeWeights, favorite.item_type, 6)
      interactedIds.add(`${favorite.item_type}-${favorite.item_id}`)
    })

    const normalizeContentType = (contentType) => {
      if (contentType === 'forum_thread') return 'forum'
      if (contentType === 'user_post') return 'post'
      if (contentType === 'spot') return 'tourist_spot'
      return contentType
    }
    const feedItemsByKey = new Map(feed.map((item) => [
      `${normalizeContentType(item.type)}-${item.id}`,
      item,
    ]))
    const enrichedActivities = [...userSignals.activities]
    const addEngagedItemActivity = (contentType, contentId) => {
      const item = feedItemsByKey.get(`${normalizeContentType(contentType)}-${contentId}`)
      if (!item) return
      enrichedActivities.push({
        entity_type: normalizeContentType(contentType),
        activity_type: 'engaged_content',
        metadata: {
          contentType: normalizeContentType(contentType),
          authorId: item.author?.id || item.created_by,
          category: item.category || item.tags?.[0],
          destination: item.location || item.destination,
        },
      })
    }
    userSignals.reactions.forEach((reaction) => addEngagedItemActivity(reaction.content_type, reaction.content_id))
    userSignals.favorites.forEach((favorite) => addEngagedItemActivity(favorite.item_type, favorite.item_id))

    const recommendationProfile = buildRecommendationProfile({
      activities: enrichedActivities,
      reactions: userSignals.reactions,
      favorites: userSignals.favorites,
      preferredCategories: userSignals.preferredCategories,
      follows: [...followingUserIds],
      profile: {
        contentTypes: Object.fromEntries([...typeWeights.entries()].map(([key, value]) => [key, value / 10])),
        categories: Object.fromEntries([...categoryWeights.entries()].map(([key, value]) => [key, value / 10])),
        authors: {},
        destinations: {},
        topics: Object.fromEntries([...categoryWeights.entries()].map(([key, value]) => [key, value / 12])),
        interactions: Object.fromEntries([...interactedIds].map((key) => [key, 0.6])),
      },
    })

    const rankedResult = rankFeedItems({
      items: result,
      profile: recommendationProfile,
      userFollows: followingUserIds,
      now: feedNow,
      coldStart: result.length > 0 && Object.keys(recommendationProfile.categories || {}).length === 0,
    }).map(({ recommendationScore, recommendationKey, contributionBreakdown, ...item }) => item)

    const pinnedAnnouncement = feedScope === 'for-you' && feedCategory === 'all'
      ? getPinnedAnnouncement(rankedResult, feedNow)
      : null
    const hasSavedInterests = recommendationProfile.preferredCategories.length > 0
    let orderedResult
    if (feedScope === 'for-you' && hasSavedInterests) {
      orderedResult = pinnedAnnouncement
        ? [pinnedAnnouncement, ...rankedResult.filter((item) => item.id !== pinnedAnnouncement.id)]
        : rankedResult
    } else {
      orderedResult = prioritizeNewestCommunityPost(prioritizeOwnerFeedItems(rankedResult, userId, pinnedAnnouncement?.id))
    }
    if (feedSort === 'recommended') return orderedResult

    const sortedResult = sortFeedItems(orderedResult, feedSort)
    return pinnedAnnouncement
      ? [pinnedAnnouncement, ...sortedResult.filter((item) => item.id !== pinnedAnnouncement.id)]
      : sortedResult
  }, [feed, feedScope, feedCategory, feedSort, userSignals, hiddenPosts, notInterestedTopics, feedNow, newRepostIds, savedItems, followingUserIds, userId])

  const pinnedAnnouncementId = feedScope === 'for-you'
    && feedCategory === 'all'
    && filteredFeed[0]?.type === 'announcement'
    && getPinnedAnnouncement([filteredFeed[0]], feedNow)
    ? filteredFeed[0].id
    : null

  useEffect(() => {
    const now = Date.now()
    const pinnedAnnouncement = getPinnedAnnouncement(feed, now)
    const expiryDeadlines = feed
      .filter((item) => item.type === 'announcement')
      .map((item) => Date.parse(item.expires_at || ''))
      .filter((expiresAt) => Number.isFinite(expiresAt) && expiresAt > now)
    const pinExpiry = pinnedAnnouncement ? getAnnouncementPinExpiry(pinnedAnnouncement) : null
    if (pinExpiry !== null && pinExpiry > now) expiryDeadlines.push(pinExpiry)
    if (!expiryDeadlines.length) return undefined

    const nextDeadline = Math.min(...expiryDeadlines)
    const timer = window.setTimeout(() => setFeedNow(Date.now()), Math.max(nextDeadline - now + 1, 0))
    const refreshClockWhenVisible = () => {
      if (document.visibilityState === 'visible') setFeedNow(Date.now())
    }
    document.addEventListener('visibilitychange', refreshClockWhenVisible)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', refreshClockWhenVisible)
    }
  }, [feed, feedNow])

  const openCommentsSheet = (sheetData) => {
    setActiveCommentsSheet(sheetData)
    setSheetVisible(false)
    window.dispatchEvent(new CustomEvent('daet-comments-sheet-state', { detail: { open: true } }))
    window.requestAnimationFrame(() => setSheetVisible(true))
  }

  const closeCommentsSheet = () => {
    setSheetVisible(false)
    window.setTimeout(() => {
      setActiveCommentsSheet(null)
      window.dispatchEvent(new CustomEvent('daet-comments-sheet-state', { detail: { open: false } }))
    }, 280)
  }

  useEffect(() => {
    if (!activeCommentsSheet) return undefined
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = previousOverflow
    }
  }, [activeCommentsSheet])

  useEffect(() => {
    if (!notificationCommentRequest || loading) return
    const requestedItem = feed.find((item) => {
      const itemContentType = item.type === 'forum' ? 'forum_thread' : item.type === 'blog' ? 'blog' : item.type === 'post' ? 'user_post' : item.type
      return item.id === notificationCommentRequest.contentId && itemContentType === notificationCommentRequest.contentType
    })
    if (!requestedItem) return

    const author = requestedItem.author || {}
    const timer = window.setTimeout(() => {
      openCommentsSheet({
        contentType: notificationCommentRequest.contentType,
        contentId: requestedItem.id,
        userId,
        contentOwnerId: requestedItem.created_by || author.id || userId,
        contentTitle: requestedItem.title,
        commentId: notificationCommentRequest.commentId,
      })
      setNotificationCommentRequest(null)
      router.replace('/info/user/dashboard', { scroll: false })
    }, 0)
    return () => window.clearTimeout(timer)
  }, [feed, loading, notificationCommentRequest, router, userId])

  const visibleFeed = useMemo(() => filteredFeed.slice(0, feedVisibleCount), [filteredFeed, feedVisibleCount])
  const hasMoreFeed = feedVisibleCount < filteredFeed.length
  const followSuggestionIndex = FOLLOW_SUGGESTION_AFTER_POSTS - 1

  useEffect(() => {
    if (!userId || typeof IntersectionObserver === 'undefined') return undefined

    const impressionTimers = impressionTimersRef.current
    const itemsByImpressionId = new Map(visibleFeed.map((item) => [
      `${item.type}-${item.id}-${userId}`,
      item,
    ]))
    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        const impressionId = entry.target.getAttribute('data-impression-id')
        if (!impressionId || trackedImpressionsRef.current.has(impressionId)) return

        if (entry.isIntersecting && entry.intersectionRatio >= 0.5) {
          if (impressionTimersRef.current.has(impressionId)) return
          const item = itemsByImpressionId.get(impressionId)
          if (!item) return

          const timer = window.setTimeout(() => {
            impressionTimersRef.current.delete(impressionId)
            trackedImpressionsRef.current.add(impressionId)
            const contentType = item.is_repost
              ? item.original_content_type
              : item.type === 'post' ? 'user_post' : item.type === 'forum' ? 'forum_thread' : item.type
            const contentId = item.original_content_id || item.original_post_id || item.id
            void trackUserActivity({
              userId,
              activityType: 'content_impression',
              entityType: contentType,
              entityId: contentId,
              description: 'Viewed content in the Home feed.',
              metadata: {
                contentType,
                authorId: item.original_author_id || item.author?.id || item.created_by || null,
                category: item.original_post?.category || item.category || item.type,
              },
            })
          }, 1200)
          impressionTimersRef.current.set(impressionId, timer)
        } else {
          const timer = impressionTimersRef.current.get(impressionId)
          if (timer) window.clearTimeout(timer)
          impressionTimersRef.current.delete(impressionId)
        }
      })
    }, { threshold: 0.5 })

    document.querySelectorAll('[data-impression-id]').forEach((element) => observer.observe(element))
    return () => {
      observer.disconnect()
      impressionTimers.forEach((timer) => window.clearTimeout(timer))
      impressionTimers.clear()
    }
  }, [visibleFeed, userId])

  const renderPeopleSuggestionCard = () => {
    if (suspendedLimitedAccess) return null
    if (feedScope !== 'for-you' || feedCategory !== 'all') return null

    return (
      <section className="people-suggestions usr-card rounded-[18px] border border-sky-100 bg-sky-50 p-3 sm:p-4" aria-label="People to follow">
        <div className="mb-3 flex items-center gap-2 text-sky-800">
          <UserPlus className="h-4 w-4" aria-hidden="true" />
          <h2 className="people-suggestions-heading text-sm font-black">People to follow</h2>
          <Link
            href="/info/user/people-to-follow"
            className="ml-auto inline-flex h-8 items-center rounded-full px-2 text-[11px] font-bold hover:bg-white"
          >
            View all
          </Link>
        </div>
        <div className={`grid gap-4 ${selectedProfileId ? 'grid-cols-1 lg:grid-cols-[minmax(0,1.15fr)_minmax(300px,0.85fr)]' : 'grid-cols-1'}`}>
          <div className="min-w-0">
            {recommendationsError && !suggestions.suggestedPeople.length ? (
              <p className="rounded-xl bg-white px-3 py-4 text-center text-sm text-rose-700" role="status">{recommendationsError}</p>
            ) : suggestions.suggestedPeople.length ? (
              <div className={`grid gap-3 pb-1 ${selectedProfileId ? 'grid-cols-2' : 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-4'}`}>
                {suggestions.suggestedPeople.map((person) => {
                  const isFollowing = followingUserIds.has(person.id) || followedSuggestions.has(person.id)
                  const hasPendingRequest = pendingSuggestedFollows.has(person.id)
                  const isUpdatingFollow = updatingSuggestedFollows.has(person.id)
                  const followerCount = peopleFollowerCountOverrides.get(person.id)
                    ?? Number(person.follower_count
                      ?? person.followers_count
                      ?? 0)
                  const bio = typeof person.bio === 'string' ? person.bio.trim() : ''
                  return (
                    <article key={person.id} className="people-suggestion-card flex min-w-0 flex-col overflow-hidden rounded-2xl border border-sky-100 bg-white p-2.5 shadow-sm">
                      <button
                        type="button"
                        onClick={() => {
                          if (selectedProfileId === person.id) return
                          setSelectedProfileId(person.id)
                          setSelectedProfileData(null)
                          setSelectedProfileError('')
                          setSelectedProfileLoading(true)
                        }}
                        aria-label={`View ${person.full_name || 'community member'}'s profile`}
                        aria-expanded={selectedProfileId === person.id}
                        className="group flex min-w-0 flex-1 flex-col text-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-sky-500"
                      >
                        <span className="relative mx-auto block h-20 w-20 overflow-hidden rounded-full bg-gradient-to-br from-sky-100 to-blue-200 sm:h-24 sm:w-24">
                          {person.profile_image_url ? (
                            <Image
                              src={person.profile_image_url}
                              alt=""
                              fill
                              sizes="96px"
                              unoptimized
                              className="object-cover transition-transform duration-300 group-hover:scale-105"
                            />
                          ) : (
                            <span className="flex h-full w-full items-center justify-center text-2xl font-bold text-sky-800">
                              {getInitials(person.full_name)}
                            </span>
                          )}
                        </span>
                        <span className="flex flex-1 flex-col items-center px-1 py-2">
                          <span className="people-suggestion-name line-clamp-2 text-sm font-bold leading-snug text-slate-900">
                            {person.full_name || 'Community member'}
                          </span>
                          <span className="people-suggestion-count mt-1 inline-flex items-center gap-1 text-xs font-semibold text-amber-600">
                            <Star className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                            <span>{Number(followerCount).toLocaleString()} followers</span>
                          </span>
                          <span className="people-suggestion-bio mt-1.5 min-h-8 leading-snug text-slate-600">
                            {bio ? <span className="line-clamp-2">{bio}</span> : null}
                          </span>
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void followSuggestedPerson(person.id, isFollowing)}
                        disabled={isUpdatingFollow}
                        className={`people-suggestion-follow usr-press mt-1 inline-flex min-h-10 items-center justify-center rounded-full px-4 text-xs font-bold transition-colors ${
                          isFollowing
                            ? 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                            : 'bg-sky-600 text-white hover:bg-sky-700'
                        }`}
                      >
                        {isUpdatingFollow ? 'Updating…' : isFollowing ? 'Following' : hasPendingRequest ? 'Cancel request' : 'Follow'}
                      </button>
                    </article>
                  )
                })}
              </div>
            ) : (
              <p className="rounded-xl bg-white px-3 py-4 text-center text-sm text-slate-500">
                {recommendationsLoading ? 'Finding people to follow…' : 'No eligible people to show right now.'}
              </p>
            )}
          </div>
          {selectedProfileId && (
            <aside
              key={selectedProfileId}
              className="min-w-0 overflow-hidden rounded-2xl border border-sky-100 bg-white shadow-sm animate-[content-studio-drawer-in_.24s_ease-out] motion-reduce:animate-none"
              aria-label="Selected profile"
            >
              <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
                <h3 className="text-sm font-bold text-slate-900">Profile</h3>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedProfileId(null)
                    setSelectedProfileData(null)
                    setSelectedProfileError('')
                    setSelectedProfileLoading(false)
                  }}
                  className="inline-flex h-8 items-center gap-1 rounded-full px-3 text-xs font-bold text-slate-600 hover:bg-slate-100"
                  aria-label="Close profile panel"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                  Close
                </button>
              </div>
              {selectedProfileLoading && !selectedProfile ? (
                <p className="px-4 py-8 text-center text-sm text-slate-500" role="status">Loading profile…</p>
              ) : selectedProfileError ? (
                <p className="px-4 py-8 text-center text-sm text-rose-700" role="alert">{selectedProfileError}</p>
              ) : selectedProfile ? (
                <div className="max-h-[70vh] overflow-y-auto">
                  <div className="relative h-28 bg-gradient-to-r from-sky-200 to-blue-300">
                    {selectedProfile.profile.cover_photo_url && (
                      <Image
                        src={selectedProfile.profile.cover_photo_url}
                        alt=""
                        fill
                        sizes="(max-width: 1024px) 100vw, 40vw"
                        unoptimized
                        className="object-cover"
                      />
                    )}
                  </div>
                  <div className="px-4 pb-4">
                    <div className="-mt-10 flex items-end justify-between gap-3">
                      <span className="relative block h-20 w-20 shrink-0 overflow-hidden rounded-full border-4 border-white bg-sky-100">
                        {selectedProfile.profile.profile_image_url ? (
                          <Image src={selectedProfile.profile.profile_image_url} alt="" fill sizes="80px" unoptimized className="object-cover" />
                        ) : (
                          <span className="flex h-full items-center justify-center text-xl font-bold text-sky-800">
                            {getInitials(selectedProfile.profile.full_name)}
                          </span>
                        )}
                      </span>
                      <button
                        type="button"
                        onClick={() => void followSuggestedPerson(
                          selectedProfile.profile.id,
                          Boolean(selectedProfile.is_following || followingUserIds.has(selectedProfile.profile.id) || followedSuggestions.has(selectedProfile.profile.id))
                        )}
                        disabled={updatingSuggestedFollows.has(selectedProfile.profile.id)}
                        className={`mb-1 mr-2 inline-flex min-h-9 translate-y-1 items-center justify-center rounded-full px-4 text-xs font-bold ${
                          selectedProfile.is_following || followingUserIds.has(selectedProfile.profile.id) || followedSuggestions.has(selectedProfile.profile.id)
                            ? 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                            : 'bg-sky-600 text-white hover:bg-sky-700'
                        }`}
                      >
                        {updatingSuggestedFollows.has(selectedProfile.profile.id)
                          ? 'Updating…'
                          : selectedProfile.is_following || followingUserIds.has(selectedProfile.profile.id) || followedSuggestions.has(selectedProfile.profile.id)
                            ? 'Following'
                            : pendingSuggestedFollows.has(selectedProfile.profile.id) ? 'Cancel request' : 'Follow'}
                      </button>
                    </div>
                    <h4 className="mt-3 text-lg font-black leading-tight text-slate-900">
                      {selectedProfile.profile.full_name || 'Community member'}
                    </h4>
                    {selectedProfile.profile.username && (
                      <p className="mt-0.5 text-sm text-sky-700">@{selectedProfile.profile.username}</p>
                    )}
                    <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-slate-600">
                      {selectedProfile.profile.bio || 'No bio added yet.'}
                    </p>
                    <div className="mt-3 flex gap-5 text-xs text-slate-600">
                      <span><strong className="text-slate-900">{Number(selectedProfile.followers_count || 0).toLocaleString()}</strong> followers</span>
                      <span><strong className="text-slate-900">{Number(selectedProfile.following_count || 0).toLocaleString()}</strong> following</span>
                    </div>
                    <h5 className="mt-5 border-t border-slate-100 pt-4 text-sm font-bold text-slate-900">Popular posts</h5>
                    {popularProfilePosts.length ? (
                      <div className="mt-3 space-y-3">
                        {popularProfilePosts.map((post) => (
                          <Link
                            key={`${post.postType}:${post.id}`}
                            href={post.href}
                            className="block overflow-hidden rounded-xl border border-slate-100 bg-slate-50 transition-colors hover:bg-sky-50"
                          >
                            {post.image && (
                              <span className="relative block h-32 bg-slate-200">
                                <Image src={post.image} alt="" fill sizes="(max-width: 1024px) 100vw, 40vw" unoptimized className="object-cover" />
                              </span>
                            )}
                            <span className="block p-3">
                              <span className="text-[10px] font-bold uppercase tracking-wide text-sky-700">{post.postType}</span>
                              <span className="mt-1 block line-clamp-2 text-sm font-semibold text-slate-900">{post.title || post.content || 'Community post'}</span>
                              <span className="mt-2 flex items-center gap-4 text-xs text-slate-500">
                                <span>{Number(post.reactions_count || 0).toLocaleString()} reactions</span>
                                <span className="inline-flex items-center gap-1"><MessageSquare className="h-3 w-3" aria-hidden="true" />{Number(post.comments_count || 0).toLocaleString()} comments</span>
                              </span>
                            </span>
                          </Link>
                        ))}
                      </div>
                    ) : (
                      <p className="mt-2 text-xs text-slate-500">No public posts yet.</p>
                    )}
                  </div>
                </div>
              ) : null}
            </aside>
          )}
        </div>
      </section>
    )
  }

  // Time-aware greeting. This only runs on the client (the page renders the
  // auth loader until the session resolves), so there is no hydration drift.
  const currentHour = new Date().getHours()
  const greeting = currentHour < 12 ? 'Good morning' : currentHour < 18 ? 'Good afternoon' : 'Good evening'
  const firstName = String(userName || 'Traveler').trim().split(/\s+/)[0] || 'Traveler'
  const todayLabel = new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' })

  const statTiles = [
    { key: 'blogs', label: 'Blogs', value: stats.blogs, icon: PenLine, href: '/info/visitor' },
    { key: 'events', label: 'Events', value: stats.events, icon: CalendarDays, href: '/info/visitor/events' },
    { key: 'announcements', label: 'Notices', value: stats.announcements, icon: Megaphone, href: '/info/user/announcements' },
  ]

  const quickActions = [
    { href: '/info/user/blogs/new', label: 'Write a story', icon: PenLine, tone: 'bg-violet-50 text-violet-700 hover:bg-violet-100' },
    { label: 'Photo or video', icon: ImagePlus, tone: 'bg-sky-50 text-sky-700 hover:bg-sky-100', mediaPicker: true },
    { href: '/info/visitor/events', label: 'Events', icon: CalendarDays, tone: 'bg-amber-50 text-amber-700 hover:bg-amber-100' },
    { href: '/info/user/rewards', label: 'Rewards', icon: Gift, tone: 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100' },
  ]
  const handleMediaFilesSelected = (event) => {
    const files = Array.from(event.currentTarget.files || [])
    event.currentTarget.value = ''
    if (!files.length) return
    setPendingPostMediaFiles(files, userId)
    router.push('/info/user/blogs/new?share=media')
  }

  const firstStory = personalizedRecommendations.stories[0]
  const firstPlace = personalizedRecommendations.places[0]
  const firstEvent = personalizedRecommendations.events[0]
  const recommendedSlides = [
    firstStory && {
      id: `story-${firstStory.id}`,
      eyebrow: 'Story for you',
      title: firstStory.title,
      description: firstStory.excerpt || firstStory.reason,
      image: getImageUrl(firstStory.featured_image, '/daet-rizal-monument-hero.png'),
      href: `/info/user/blogs/${firstStory.id}`,
      action: 'Read now',
    },
    firstPlace && {
      id: `place-${firstPlace.id}`,
      eyebrow: 'Place for you',
      title: firstPlace.name,
      description: firstPlace.description || firstPlace.location || firstPlace.reason,
      image: getImageUrl(firstPlace.featured_image, getDaetDestinationImage(firstPlace.name)),
      href: `/info/visitor/tourist-spots/${firstPlace.id}`,
      action: 'Explore place',
    },
    firstEvent && {
      id: `event-${firstEvent.id}`,
      eyebrow: 'Event for you',
      title: firstEvent.title,
      description: firstEvent.description || firstEvent.location || firstEvent.reason,
      image: getImageUrl(firstEvent.featured_image, getDaetDestinationImage(firstEvent.location || firstEvent.title)),
      href: `/info/user/events/${firstEvent.id}`,
      action: 'View event',
    },
  ].filter(Boolean)

  useEffect(() => {
    const handleDocumentScroll = () => {
      if (window.innerHeight + window.scrollY < document.documentElement.scrollHeight - 180) return

      if (hasMoreFeed) {
        setFeedVisibleCount((count) => Math.min(count + 10, filteredFeed.length))
      } else if (filteredFeed.length > 0) {
        setFeedEndReached(true)
      }
    }

    window.addEventListener('scroll', handleDocumentScroll, { passive: true })
    return () => window.removeEventListener('scroll', handleDocumentScroll)
  }, [filteredFeed.length, hasMoreFeed])

  if (!authenticated) {
    return (
      <main
        className="dashboard-auth-loading tourism-shell min-h-screen bg-slate-50"
        aria-busy="true"
        aria-label="Loading your feed"
      >
        <span className="sr-only">Preparing your feed</span>

        <header className="fixed inset-x-0 top-0 z-20 h-[100px] border-b border-slate-200 bg-white px-6 lg:h-16">
          <div className="mx-auto flex h-full max-w-[1500px] items-center gap-4">
            <div className="usr-skeleton h-11 w-11 shrink-0 rounded-full lg:h-10 lg:w-10" />
            <div className="usr-skeleton h-7 w-36 rounded-full lg:h-6 lg:w-44" />
          </div>
        </header>

        <aside className="fixed bottom-0 left-0 top-16 hidden w-[var(--user-sidebar-width)] flex-col border-r border-slate-200 bg-white px-5 py-6 lg:flex" aria-hidden="true">
          <div className="flex items-center gap-3 border-b border-slate-200 pb-5">
            <div className="usr-skeleton h-10 w-10 rounded-full" />
            <div className="usr-skeleton h-4 w-36 rounded-full" />
          </div>
          <div className="mt-5 space-y-3">
            {[1, 2, 3, 4, 5, 6, 7].map((item) => (
              <div key={item} className="flex items-center gap-3 rounded-xl px-2 py-2.5">
                <div className="usr-skeleton h-5 w-5 rounded-md" />
                <div className="usr-skeleton h-3 rounded-full" style={{ width: `${item % 3 === 0 ? 92 : item % 2 === 0 ? 120 : 106}px` }} />
              </div>
            ))}
          </div>
        </aside>

        <div className="mx-auto grid min-h-screen grid-cols-1 gap-6 px-3 pb-8 pt-[116px] sm:px-5 lg:ml-[var(--user-sidebar-width)] lg:max-w-[1500px] lg:px-8 lg:pt-24 xl:grid-cols-[minmax(0,1fr)_300px]">
          <section className="min-w-0 space-y-3" aria-hidden="true">
            {[1, 2, 3].map((item) => (
              <article
                key={item}
                className="usr-enter usr-card rounded-[22px] border border-slate-200 bg-white p-4"
                style={{ animationDelay: `${item * 70}ms` }}
              >
                <div className="flex items-center gap-3">
                  <div className="usr-skeleton h-11 w-11 rounded-full" />
                  <div className="min-w-0 flex-1">
                    <div className="usr-skeleton h-3 w-32 rounded-full" />
                    <div className="usr-skeleton mt-2 h-2.5 w-20 rounded-full" />
                  </div>
                  <div className="usr-skeleton h-5 w-5 rounded-full" />
                </div>
                <div className="usr-skeleton mt-5 h-4 w-3/4 rounded-full" />
                <div className="usr-skeleton mt-3 h-3 w-full rounded-full" />
                <div className="usr-skeleton mt-2 h-3 w-5/6 rounded-full" />
                <div className="usr-skeleton mt-5 h-44 w-full rounded-[14px] sm:h-56" />
                <div className="mt-5 flex items-center justify-between border-t border-slate-100 pt-4">
                  <div className="usr-skeleton h-7 w-16 rounded-full" />
                  <div className="usr-skeleton h-7 w-16 rounded-full" />
                  <div className="usr-skeleton h-7 w-16 rounded-full" />
                </div>
              </article>
            ))}
          </section>

          <aside className="hidden space-y-4 xl:block" aria-hidden="true">
            <div className="rounded-[22px] border border-slate-200 bg-white p-4">
              <div className="usr-skeleton h-4 w-28 rounded-full" />
              {[1, 2, 3].map((item) => (
                <div key={item} className="mt-4 flex items-center gap-3">
                  <div className="usr-skeleton h-9 w-9 rounded-full" />
                  <div className="flex-1">
                    <div className="usr-skeleton h-3 w-24 rounded-full" />
                    <div className="usr-skeleton mt-2 h-2.5 w-16 rounded-full" />
                  </div>
                </div>
              ))}
            </div>
            <div className="rounded-[22px] border border-slate-200 bg-white p-4">
              <div className="usr-skeleton h-4 w-36 rounded-full" />
              <div className="usr-skeleton mt-4 h-24 w-full rounded-xl" />
            </div>
          </aside>
        </div>
      </main>
    )
  }

  if (authError) {
    return (
      <main className="tourism-shell flex min-h-screen items-center justify-center px-4">
        <div className="usr-enter w-full max-w-md rounded-[24px] border border-red-200 bg-red-50 p-8 text-center shadow-sm">
          <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-white text-red-600">
            <AlertCircle className="h-5 w-5" aria-hidden="true" />
          </span>
          <p className="mt-4 text-sm font-bold text-red-800">{authError}</p>
          <Link href="/info/login" className="usr-press mt-4 inline-flex items-center justify-center rounded-full bg-red-600 px-5 py-2.5 text-xs font-bold text-white hover:bg-red-700">
            Go to sign in
          </Link>
        </div>
      </main>
    )
  }

  return (
    <main className="tourism-shell dashboard-shell medium-home relative min-h-screen w-full overflow-x-clip overscroll-y-contain" onTouchStart={handleDashboardTouchStart} onTouchMove={handleDashboardTouchMove} onTouchEnd={handleDashboardTouchEnd} onTouchCancel={resetPullToRefresh}>
      <UserTopHeader edgeToEdgeMobile />
      <AccountStatusNotice />
      {toastMessage && (
        <div role="status" aria-live="polite" className="usr-toast fixed left-1/2 top-[76px] z-[2147483647] max-w-[calc(100%-2rem)] -translate-x-1/2 truncate rounded-full bg-slate-950 px-4 py-2.5 text-center text-xs font-semibold text-white shadow-xl lg:top-6">
          {toastMessage}
        </div>
      )}

      {(pullDistance > 0 || feedRefreshing) && (
        <div className="pointer-events-none fixed left-1/2 top-4 z-[70] -translate-x-1/2 lg:top-20">
          <div className="usr-pop-in flex items-center gap-2 rounded-full border border-slate-200 bg-white/95 px-3.5 py-2 text-[10px] font-bold uppercase tracking-[0.18em] text-sky-700 shadow-lg backdrop-blur-md">
            <RefreshCw className={`h-3.5 w-3.5 ${feedRefreshing ? 'usr-spin' : ''}`} aria-hidden="true" />
            <span>{feedRefreshing ? 'Refreshing' : pullDistance >= 72 ? 'Release to refresh' : 'Pull to refresh'}</span>
          </div>
        </div>
      )}

      <div className="mx-auto w-full max-w-[1280px] px-0 pb-24 pt-0 sm:px-0 sm:pt-3 lg:mx-0 lg:max-w-none lg:px-6 lg:pb-10">
        <div className="mb-2 flex justify-end px-3 sm:px-4">
          <RealtimeStatus status={realtime.connectionStatus} lastSuccessfulRefresh={realtime.lastSuccessfulRefresh} />
        </div>
        <ConfirmationModal
          isOpen={Boolean(blogActionConfirm)}
          title={blogActionConfirm?.action === 'delete' ? 'Delete blog?' : 'Archive blog?'}
          message={blogActionConfirm?.action === 'delete'
            ? 'This permanently removes your blog.'
            : 'This hides your blog until you restore it.'}
          confirmText={blogActionConfirm?.action === 'delete' ? 'Delete post' : 'Archive post'}
          cancelText="Cancel"
          isDangerous={blogActionConfirm?.action === 'delete'}
          onConfirm={confirmBlogAction}
          onCancel={() => setBlogActionConfirm(null)}
        />

        {error && (
          <div className="mb-4 flex gap-3 rounded-[18px] border border-red-200 bg-red-50 p-4 text-sm text-red-700">
            <AlertCircle className="h-5 w-5 shrink-0" />
            <div><p className="font-semibold">Could not load your feed</p><p>{error}</p></div>
          </div>
        )}

        <div className="dashboard-feed-layout">
          <div className="dashboard-feed-main min-w-0 overflow-x-clip lg:pr-3">
        <section className="medium-home-intro medium-home-welcome-banner usr-card mb-3" aria-label="Welcome to Connect Daet">
          <Image
            src="/daet-rizal-monument-hero.png"
            alt=""
            fill
            sizes="(max-width: 767px) 100vw, (max-width: 1279px) 80vw, 900px"
            fetchPriority="high"
            className="medium-home-welcome-image"
          />
          <div className="medium-home-welcome-overlay" aria-hidden="true" />
          <div className="medium-home-welcome-content">
            <p className="medium-home-welcome-location"><MapPin className="h-3.5 w-3.5" aria-hidden="true" /> Daet, Camarines Norte <span aria-hidden="true">·</span> {todayLabel}</p>
            <h1>Welcome to Connect Daet!</h1>
            <p className="medium-home-welcome-tagline">Discover <span aria-hidden="true">·</span> Share <span aria-hidden="true">·</span> Belong</p>
            <p className="medium-home-welcome-greeting">{greeting}, {firstName}. Your community is waiting.</p>
            <Link href="/info/visitor/tourist-spots" className="medium-home-welcome-cta">
              <MapPin className="h-4 w-4" aria-hidden="true" />
              Explore Daet
            </Link>
          </div>
        </section>

        {!suspendedLimitedAccess && <section className="medium-home-composer usr-card mb-3 rounded-[22px] p-3 sm:p-4">
          <div className="flex items-center gap-4 px-1">
            <span className="dashboard-profile-avatar flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full bg-[#16766f] text-[11px] font-black text-white">
              {userAvatarUrl ? <img src={userAvatarUrl} alt="" className="h-full w-full object-cover" /> : getInitials(userName)}
            </span>
            <Link href="/info/user/blogs/new?share=community_post" className="usr-press flex min-h-[54px] flex-1 items-center rounded-full border border-slate-200 bg-slate-50 px-5 py-3 text-sm font-medium text-slate-500 transition hover:border-sky-300 hover:bg-white hover:text-slate-700">
              Share something with Daet...
            </Link>
            <Link href="/info/user/blogs/new?share=community_post" aria-label="Create a post" title="Create a post" className="usr-press flex h-[54px] w-[54px] shrink-0 items-center justify-center rounded-2xl bg-blue-600 text-white shadow-[0_8px_18px_rgba(37,99,235,0.22)] transition hover:bg-blue-700">
              <Zap className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-2 border-t border-slate-200 pt-3 sm:grid-cols-4">
            {quickActions.map(({ href, label, icon: Icon, tone, mediaPicker }) => mediaPicker ? (
              <button
                key={label}
                type="button"
                onClick={() => mediaPickerRef.current?.click()}
                className={`usr-press usr-lift flex items-center justify-center gap-2 rounded-xl border border-transparent px-3 py-2.5 text-[11px] font-bold ${tone}`}
              >
                <Icon className="h-4 w-4" aria-hidden="true" />
                <span className="truncate">{label}</span>
              </button>
            ) : (
              <Link key={href} href={href} className={`usr-press usr-lift flex items-center justify-center gap-2 rounded-xl border border-transparent px-3 py-2.5 text-[11px] font-bold ${tone}`}>
                <Icon className="h-4 w-4" aria-hidden="true" />
                <span className="truncate">{label}</span>
              </Link>
            ))}
          </div>
          <input
            ref={mediaPickerRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/quicktime,video/webm"
            multiple
            onChange={handleMediaFilesSelected}
            className="sr-only"
            aria-label="Choose photos or videos"
          />
        </section>}

        {!loading && (
          <section className="usr-card usr-enter mb-3 rounded-[22px] p-4 sm:p-5" aria-label="Personalized recommendations">
            <div className="mb-3 flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-sky-600" aria-hidden="true" />
              <h2 className="text-base font-black leading-tight text-slate-900">Recommended for you</h2>
            </div>
            {recommendationsError ? (
              <p role="alert" className="rounded-xl bg-red-50 p-3 text-xs text-red-700">{recommendationsError}</p>
            ) : recommendationsLoading ? (
              <div className="usr-skeleton h-48 rounded-xl sm:h-56" aria-label="Loading recommendations" role="status">
                <span className="sr-only">Loading recommendations</span>
              </div>
            ) : (
              recommendedSlides.length
                ? <SpotlightCarousel slides={recommendedSlides} label="Recommended for you" variant="recommendation" />
                : <p className="rounded-xl border border-dashed border-slate-200 px-4 py-8 text-center text-sm text-slate-500">No recommendations are available right now.</p>
            )}
          </section>
        )}

        <div className="medium-home-tabs-wrap sticky top-[90px] z-30 mb-3 lg:top-16">
          <div className="medium-home-tabs-row">
            <div className="usr-rail medium-home-tabs" role="tablist" aria-label="Home feed">
              {FEED_TABS.map(({ value, label, scope }) => (
                <button
                  key={value}
                  type="button"
                  role="tab"
                  aria-selected={value === 'for-you'
                    ? feedScope === value && feedCategory === 'all'
                    : scope
                      ? feedScope === value
                      : feedScope === 'for-you' && feedCategory === value}
                  onClick={() => {
                    if (scope) {
                      setFeedScope(value)
                      setFeedCategory('all')
                    } else {
                      setFeedScope('for-you')
                      setFeedCategory(value)
                    }
                    setFeedVisibleCount(10)
                  }}
                  className="medium-home-tab"
                >
                  {label}
                </button>
              ))}
            </div>
            <label className="medium-home-sort-control">
              <SlidersHorizontal size={15} aria-hidden="true" />
              <span className="sr-only">Sort feed</span>
              <select
                aria-label="Sort feed"
                value={feedSort}
                onChange={(event) => {
                  setFeedSort(event.target.value)
                  setFeedVisibleCount(10)
                  setFeedEndReached(false)
                }}
              >
                {FEED_SORT_OPTIONS.map(({ value, label }) => (
                  <option key={value} value={value}>{label}</option>
                ))}
              </select>
            </label>
          </div>
        </div>

        <div>
          <section className="min-w-0 space-y-3">

            <div className="medium-home-feedback"><DailyFeedback userId={userId} /></div>

            {!loading && (suggestions.suggestedPost || suggestions.suggestedContent.length > 0 || suggestions.suggestedLocations.length > 0) && (
              <section className="medium-home-suggestions usr-card usr-enter rounded-[22px] p-4 sm:p-5 lg:hidden">
                <div className="mb-3 flex items-center gap-2"><Sparkles className="h-4 w-4 text-sky-600" aria-hidden="true" /><h2 className="text-base font-black leading-tight text-slate-900">Suggested for you</h2></div>
                <div className="grid gap-3 sm:grid-cols-2">
                  {suggestions.suggestedPost && (
                    <Link href={suggestions.suggestedPost.href} className="rounded-xl bg-sky-50 p-3 transition hover:bg-sky-100">
                      <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-sky-700">Suggested post</p>
                      <p className="mt-1 line-clamp-2 text-[13px] font-bold leading-5 text-slate-900">{suggestions.suggestedPost.title}</p>
                      <p className="mt-1 text-[11px] text-slate-500">From {suggestions.suggestedPost.author?.full_name || 'the Daet community'}</p>
                    </Link>
                  )}

                  {suggestions.suggestedContent.length > 0 && (
                    <div className="rounded-xl bg-amber-50 p-3"><p className="text-[10px] font-bold uppercase tracking-[0.16em] text-amber-700">Suggested content</p><div className="mt-2 space-y-1">{suggestions.suggestedContent.map((item) => <Link key={`${item.type}-${item.id}`} href={item.href} className="block truncate text-[13px] font-bold leading-5 text-slate-800 hover:text-amber-700">{item.title}</Link>)}</div></div>
                  )}

                  {suggestions.suggestedLocations.length > 0 && (
                    <div className="rounded-xl bg-violet-50 p-3">
                      <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-violet-700">Daet places to explore</p>
                      <div className="mt-2 flex gap-2.5 overflow-x-auto pb-1">
                        {suggestions.suggestedLocations.map((spot) => <SuggestedLocationCard key={spot.id} spot={spot} />)}
                      </div>
                    </div>
                  )}
                </div>
              </section>
            )}

            {loading ? (
              <div className="space-y-3" aria-busy="true" aria-live="polite">
                {[1, 2, 3].map((i) => (
                  <div key={i} className="usr-card usr-enter rounded-[22px] p-4" style={{ animationDelay: `${i * 60}ms` }}>
                    <div className="flex items-center gap-3">
                      <div className="usr-skeleton h-10 w-10 rounded-full" />
                      <div className="min-w-0 flex-1">
                        <div className="usr-skeleton h-3 w-32 rounded-full" />
                        <div className="usr-skeleton mt-2 h-2.5 w-20 rounded-full" />
                      </div>
                    </div>
                    <div className="usr-skeleton mt-4 h-3 w-3/4 rounded-full" />
                    <div className="usr-skeleton mt-2 h-3 w-full rounded-full" />
                    <div className="usr-skeleton mt-2 h-3 w-4/5 rounded-full" />
                    <div className="usr-skeleton mt-4 h-40 w-full rounded-[14px]" />
                  </div>
                ))}
                <span className="sr-only">Loading your feed</span>
              </div>
            ) : filteredFeed.length === 0 ? (
              <div className="usr-card rounded-[22px] border-dashed p-8 text-center">
                <MapPin className="mx-auto h-8 w-8 text-slate-400" aria-hidden="true" />
                <p className="mt-3 text-sm font-bold text-slate-800">Nothing here yet</p>
                <p className="mt-1 text-xs text-slate-500">
                  {feedScope === 'featured'
                    ? 'There are no featured items in this category yet. Try another category or switch to For you.'
                    : 'Try another topic, clear the filters, or search the community.'}
                </p>
              </div>
            ) : (
              <div className="usr-stagger space-y-3">
                {visibleFeed.map((item, index) => {
                  const itemKey = `${item.type}-${item.id}`
                  const contentType = item.type === 'forum' ? 'forum_thread' : item.type === 'blog' ? 'blog' : item.type === 'post' ? 'user_post' : item.type === 'announcement' ? 'announcement' : item.type === 'tourist_spot' ? 'tourist_spot' : 'event'
                  const reportTableByType = {
                    blog: 'info_blogs',
                    event: 'info_events',
                    forum_thread: 'forum_threads',
                    user_post: 'info_user_posts',
                    announcement: 'info_announcements',
                    tourist_spot: 'info_tourist_spots',
                  }
                  // Comments, reactions and share counts all key on the
                  // original content: info_comments rows are foreign-keyed to
                  // the original content tables, so a repost row id can never
                  // be an engagement target.
                  const actionContentId = item.is_repost
                    ? (item.original_post_id || item.original_post?.id || item.id)
                    : (item.original_post_id || item.id)
                  const actionContentType = item.is_repost ? (item.original_content_type || contentType) : contentType
                  const isSaved = savedItems.has(itemKey)
                  const author = item.author || (item.type === 'event' ? { id: item.created_by, full_name: 'Daet Tourism Admin', user_type: 'admin' } : null)
                  const reportOwnerId = item.is_repost ? item.reposted_by || item.user_id : author?.id
                  const reportItemTable = item.is_repost ? 'reposts' : reportTableByType[actionContentType]
                  const reportItemId = item.is_repost ? item.repost_id || item.id : actionContentId
                  const canReportItem = Boolean(
                    userId && reportOwnerId && String(reportOwnerId) !== String(userId) && reportItemTable
                  )
                  const isOwnAuthor = Boolean(userId && author?.id && String(author.id) === String(userId))
                  const isFollowingAuthor = author?.id
                    ? followingUserIds.has(author.id) || followedSuggestions.has(author.id)
                    : null
                  const authorName = getAuthorDisplayName(author || {}, item.type === 'forum' || item.type === 'post' ? 'Community member' : 'Daet storyteller')
                  const contentTypeLabel = {
                    blog: 'Story',
                    forum: 'Forum',
                    event: 'Event',
                    tourist_spot: 'Tourist spot',
                    announcement: 'Announcement',
                    post: 'Post',
                  }[item.type] || 'Community post'
                  const itemDate = item.reposted_at || item.last_activity_at || item.published_at || item.created_at || item.start_date
                  const eventMediaUrl = (item.type === 'event' || item.type === 'tourist_spot') ? getImageUrl(item.featured_image || item.images || item.gallery_images || item.videos, null) : null
                  const eventVideoUrl = item.type === 'event' && Array.isArray(item.videos) && item.videos.length > 0 ? item.videos[0] : item.video_url || null
                  const postGallery = ['blog', 'post'].includes(item.type) ? getPostImages(item) : []
                  const postImageUrl = ['blog', 'post'].includes(item.type)
                    ? item.featured_image || (item.images || [])[0]
                    : item.type === 'announcement'
                      ? item.image_url
                      : item.type === 'tourist_spot'
                        ? getImageUrl(item.featured_image || item.images || item.gallery_images, null)
                        : eventMediaUrl
                  const postVideoUrl = ['blog', 'post'].includes(item.type)
                    ? getPostVideos(item)[0]
                    : item.type === 'announcement' ? item.video_url : eventVideoUrl
                  const postThumbnailUrl = typeof postImageUrl === 'string'
                    ? postImageUrl
                    : postImageUrl?.url || postImageUrl?.image_url || postImageUrl?.path || postGallery[0]?.url || null
                  const postThumbnailVideoUrl = typeof postVideoUrl === 'string' ? postVideoUrl : postVideoUrl?.url
                  const contentText = String(item.excerpt || item.description || item.content || '').trim()
                  const ownsOriginalPost = isOwnOriginalPost(item, userId)
                  const canManageOriginalPost = ownsOriginalPost && ['post', 'user_post'].includes(item.type)
                  const canManageOwnBlog = ownsOriginalPost && item.type === 'blog'

                  if (process.env.NODE_ENV !== 'production' && openPostMenu === itemKey) {
                    console.debug('[POST OWNERSHIP]', {
                      postId: item.id,
                      postAuthorId: item.user_id || item.created_by || item.original_author_id,
                      currentUserId: userId,
                      isOwnPost: ownsOriginalPost,
                      isRepost: Boolean(item.is_repost),
                      reposterId: item.reposted_by,
                    })
                  }

                  if (item.is_repost) {
                    return (
                      <Fragment key={itemKey}>
                        <article data-post-id={item.original_post_id || item.id} data-repost-id={item.repost_id || item.id} data-impression-id={`${itemKey}-${userId || 'guest'}`} data-type={item.type} className="usr-card feed-card medium-home-post usr-enter">
                          <div className="medium-home-post-inner">
                            <QuoteRepostCard
                              item={item}
                              reposter={author}
                              reposterName={authorName}
                              reposterFollowing={isFollowingAuthor}
                              originalAuthorFollowing={item.original_author_id ? followingUserIds.has(item.original_author_id) : undefined}
                              userId={userId}
                              commentCount={commentCounts[`${item.type}-${actionContentId}`] || 0}
                              isSaved={isSaved}
                              onToggleComments={() => router.push(item.href)}
                              onToggleSave={(event) => handleBookmark(event, item)}
                              onEdit={(quoteText) => void editOwnRepost(item, quoteText)}
                              onPrivacyChange={(visibility) => updateOwnRepostPrivacy(item, visibility)}
                              onDelete={() => void updateOwnRepost(item, 'delete')}
                              onArchive={() => void updateOwnRepost(item, 'archive')}
                              onHide={() => hidePost(itemKey)}
                              onNotInterested={() => markNotInterested(item)}
                              onCopyLink={() => void copyPostLink(item)}
                              compactFeed
                            />
                          </div>
                        </article>
                        {index === followSuggestionIndex && renderPeopleSuggestionCard()}
                      </Fragment>
                    )
                  }

                  return (
                    <Fragment key={itemKey}>
                    <article data-post-id={item.id} data-impression-id={`${itemKey}-${userId || 'guest'}`} data-type={item.type} data-severity={item.type === 'announcement' ? String(item.severity || 'info').toLowerCase() : undefined} className="usr-card feed-card medium-home-post usr-enter">
                      <div className="medium-home-post-inner">
                        <div className="medium-home-post-head">
                          <Link href={author?.id ? `/info/user/profile/${author.id}` : '/info/user/profile'} className="medium-home-post-avatar" aria-label={`View ${authorName}'s profile`}>
                            {author?.profile_image_url ? <img src={author.profile_image_url} alt="" /> : getInitials(authorName)}
                          </Link>
                          <div className="medium-home-post-byline medium-home-post-byline--with-type">
                            <div className="medium-home-post-byline-main">
                              <Link href={author?.id ? `/info/user/profile/${author.id}` : '/info/user/profile'} className="medium-home-author-name">{authorName}</Link>
                              {isFollowingAuthor !== null && author?.user_type !== 'admin' && (
                                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[9px] font-semibold text-slate-500">
                                  {isOwnAuthor ? 'You' : isFollowingAuthor ? 'Following' : 'Not following'}
                                </span>
                              )}
                              {item.id === pinnedAnnouncementId && (
                                <span title="Pinned for one day after publication" className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[9px] font-bold text-amber-800">
                                  <Pin className="h-2.5 w-2.5" aria-hidden="true" />
                                  Pinned
                                </span>
                              )}
                              {author?.user_type === 'admin' && <ShieldCheck className="h-3 w-3 text-emerald-500" aria-label="Verified organization" />}
                              <span aria-hidden="true">·</span>
                              <PostTimestamp value={itemDate} />
                            </div>
                            <span className="medium-home-content-type">{contentTypeLabel}</span>
                          </div>
                        </div>

                        <div className={`medium-home-post-body${postThumbnailUrl || postThumbnailVideoUrl ? ' has-thumbnail' : ''}`}>
                          <div className="medium-home-post-copy">
                            <Link href={item.href} aria-label={`Open ${item.title || contentTypeLabel}`} className="medium-home-post-title">
                              <h2>{item.title || contentTypeLabel}</h2>
                            </Link>
                            {contentText && (item.type === 'blog' ? (
                              <p className="medium-home-post-excerpt">
                                {contentText}{' '}
                                <Link href={item.href} className="whitespace-nowrap font-semibold text-sky-700 hover:underline">
                                  Read more
                                </Link>
                              </p>
                            ) : (
                              <Link href={item.href} className="block" aria-label={`Read ${contentTypeLabel} content`}>
                                <p className="medium-home-post-excerpt">{contentText}</p>
                              </Link>
                            ))}
                            {item.type === 'post' && (
                              <Link href={item.href} className="mt-2 inline-flex text-xs font-bold text-sky-700 hover:underline">
                                Read full post
                              </Link>
                            )}
                          </div>
                          {(postThumbnailUrl || postThumbnailVideoUrl) && (
                            <Link href={item.href} className="medium-home-post-thumbnail" aria-label={`Open ${item.title || contentTypeLabel}`}>
                              {postThumbnailUrl
                                ? <img src={postThumbnailUrl} alt="" />
                                : (
                                  <>
                                    <video src={postThumbnailVideoUrl} muted playsInline preload="metadata" />
                                    <span className="post-video-indicator" aria-hidden="true"><Play size={9} fill="currentColor" /> VIDEO</span>
                                  </>
                                )}
                            </Link>
                          )}
                        </div>

                        <div className="feed-actions">
                          <SocialActionBar
                            contentType={actionContentType}
                            contentId={actionContentId}
                            userId={userId}
                            heartOnly
                            compactFeed
                            postOptions={
                              <span className="medium-home-post-options">
                                <PostActionMenu
                                  visibility={item.visibility}
                                  contentType={actionContentType}
                                  contentId={actionContentId}
                                  reportItemTable={canReportItem ? reportItemTable : undefined}
                                  reportItemId={canReportItem ? reportItemId : undefined}
                                  userId={userId}
                                  contentTitle={item.title}
                                  shareUrl={item.href}
                                  onEdit={canManageOriginalPost ? () => void editOwnPost(item) : canManageOwnBlog ? () => editOwnBlog(item) : undefined}
                                  onPrivacyChange={canManageOriginalPost
                                    ? (visibility) => updateOwnPostPrivacy(item, visibility)
                                    : canManageOwnBlog ? (visibility) => updateOwnBlogPrivacy(item, visibility) : undefined}
                                  onArchive={canManageOriginalPost
                                    ? () => void updateOwnPost(item, 'archive')
                                    : canManageOwnBlog ? () => requestBlogAction(item, 'archive') : undefined}
                                  onDelete={canManageOriginalPost
                                    ? () => void updateOwnPost(item, 'delete')
                                    : canManageOwnBlog ? () => requestBlogAction(item, 'delete') : undefined}
                                  onHide={!ownsOriginalPost ? () => hidePost(itemKey) : undefined}
                                  onNotInterested={() => markNotInterested(item)}
                                  onCopyLink={() => void copyPostLink(item)}
                                  isSaved={isSaved}
                                  onToggleSave={() => handleBookmark(null, item)}
                                />
                              </span>
                            }
                            originalPost={{ ...item, id: actionContentId, author: item.is_repost ? item.original_author : item.author }}
                            commentCount={commentCounts[`${item.type}-${actionContentId}`] || 0}
                            onToggleComments={() => router.push(item.href)}
                            isSaved={isSaved}
                            onToggleSave={(event) => handleBookmark(event, item)}
                          />
                        </div>
                      </div>
                    </article>
                    {index === followSuggestionIndex && renderPeopleSuggestionCard()}
                    </Fragment>
                  )
                })}
              </div>
            )}
            {!loading && filteredFeed.length > 0 && (hasMoreFeed || feedEndReached) && (
              <div className="usr-card rounded-[18px] border-dashed p-5 text-center">
                {hasMoreFeed ? (
                  <>
                    <p className="text-xs font-semibold text-slate-600">More community posts are ready.</p>
                    <button
                      type="button"
                      onClick={() => setFeedVisibleCount((count) => Math.min(count + 10, filteredFeed.length))}
                      className="usr-press usr-lift mt-3 inline-flex items-center gap-2 rounded-full bg-[#16766f] px-5 py-2.5 text-xs font-bold text-white hover:bg-[#0e514d]"
                    >
                      <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                      Load more stories
                    </button>
                  </>
                ) : (
                  <>
                    <p className="text-xs font-semibold text-slate-600">You have reached the end of this feed.</p>
                    <button
                      type="button"
                      onClick={() => window.dispatchEvent(new Event('daet-feed-refresh'))}
                      className="usr-press usr-lift mt-3 inline-flex items-center gap-2 rounded-full border border-slate-200 px-5 py-2.5 text-xs font-bold text-slate-700 hover:border-sky-300 hover:text-sky-700"
                    >
                      <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                      Refresh feed
                    </button>
                  </>
                )}
              </div>
            )}
          </section>

          </div>
          </div>

          <aside className="dashboard-feed-sidebar hidden min-w-0 space-y-3 xl:block xl:pr-1">
            <section className="usr-card usr-enter rounded-[18px] p-4">
              <div className="flex items-center justify-between">
                <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-sky-700">Your rhythm</p>
                <Flame className="usr-flame h-4 w-4 text-amber-500" aria-hidden="true" />
              </div>
              <div className="mt-3 grid grid-cols-3 gap-2 text-center">
                {[
                  { key: 'points', label: 'Points', value: gamification.points },
                  { key: 'level', label: 'Level', value: gamification.level },
                  { key: 'streak', label: 'Streak', value: gamification.streak },
                ].map((item) => (
                  <div key={item.key} className="usr-stat px-1.5 py-2.5">
                    <p key={item.value} className="usr-count-pop text-lg font-black leading-none text-slate-950">{item.value}</p>
                    <p className="mt-1 text-[9px] font-bold uppercase tracking-[0.1em] text-slate-500">{item.label}</p>
                  </div>
                ))}
              </div>
              <Link href="/info/user/rewards" className="usr-press usr-lift mt-3 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-3 py-2.5 text-xs font-bold text-white hover:bg-slate-800">
                <Star className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />View rewards
              </Link>
            </section>
            <DaetWeatherCard />

            {!loading && (suggestions.suggestedPost || suggestions.suggestedContent.length || suggestions.suggestedLocations.length) && (
              <section className="usr-card usr-enter dashboard-place-panel rounded-[18px] p-4">
                <div className="mb-3 flex items-center gap-2">
                  <MapPin className="h-4 w-4 text-sky-600" aria-hidden="true" />
                  <h2 className="text-sm font-black text-slate-900">Places to explore</h2>
                  <Link href="/info/visitor/tourist-spots" className="ml-auto shrink-0 whitespace-nowrap text-[10px] font-bold text-blue-700 hover:underline">See all</Link>
                </div>
                <div className="space-y-2.5">
                  {suggestions.suggestedPost && (
                    <Link href={suggestions.suggestedPost.href} className="dashboard-place-story usr-press block rounded-xl p-3">
                      <p className="text-[9px] font-bold uppercase tracking-[0.14em]">From the community</p>
                      <p className="mt-1 line-clamp-2 text-xs font-bold leading-5">{suggestions.suggestedPost.title}</p>
                    </Link>
                  )}
                  {suggestions.suggestedLocations.length > 0 && (
                    <div className="space-y-2">
                      {suggestions.suggestedLocations.slice(0, 3).map((spot) => {
                        const spotImage = getImageUrl(spot.featured_image || spot.images || spot.gallery_images, getDaetDestinationImage(spot.title))
                        return (
                          <Link key={spot.id} href={spot.href} className="dashboard-place-link usr-press">
                            <Image src={spotImage} alt="" width={156} height={108} sizes="78px" loading="lazy" unoptimized />
                            <span className="min-w-0">
                              <span className="block truncate text-xs font-bold">{spot.title}</span>
                              <span className="mt-0.5 block truncate text-[10px]">{spot.location || 'Daet, Camarines Norte'}</span>
                            </span>
                          </Link>
                        )
                      })}
                    </div>
                  )}
                </div>
              </section>
            )}


          </aside>
        </div>
        <FrequentlyAskedQuestions audience="user" />
        <button type="button" onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })} aria-label="Back to top" title="Back to top" className="usr-press usr-lift fixed bottom-8 right-8 z-20 hidden h-11 w-11 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-600 shadow-lg hover:text-sky-700 lg:flex">
          <ArrowUp className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      {activeCommentsSheet && (
        <div
          className={`fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-[2px] transition-opacity duration-300 ${sheetVisible ? 'opacity-100' : 'opacity-0'}`}
          onClick={closeCommentsSheet}
        >
          <div
            className={`absolute inset-x-0 bottom-0 mx-auto flex h-[82vh] max-h-[900px] w-full max-w-[760px] flex-col rounded-t-[28px] border border-slate-200 bg-white shadow-[0_-20px_55px_rgba(15,23,42,0.18)] transition-transform duration-300 ease-out ${sheetVisible ? 'translate-y-0' : 'translate-y-full'}`}
            onClick={(event) => event.stopPropagation()}
            onTouchStart={(event) => { sheetTouchStartY.current = event.touches[0]?.clientY || null }}
            onTouchEnd={(event) => {
              const startY = sheetTouchStartY.current
              const endY = event.changedTouches[0]?.clientY
              sheetTouchStartY.current = null
              if (startY !== null && typeof endY === 'number' && endY - startY > 80) closeCommentsSheet()
            }}
          >
            <div className="shrink-0 border-b border-slate-200 px-4 pb-3 pt-2 sm:px-5">
              <div className="mx-auto mb-2 h-1.5 w-12 rounded-full bg-slate-300" />
              <div className="flex items-center justify-between">
              <div className="flex min-w-0 items-center gap-3">
                <button
                  type="button"
                  onClick={closeCommentsSheet}
                  aria-label="Close comments"
                  className="flex h-9 w-9 items-center justify-center rounded-full bg-slate-100 text-slate-600 transition hover:bg-slate-200"
                >
                  <X className="h-4 w-4" />
                </button>
                <div className="min-w-0">
                  <p className="truncate text-xs font-bold uppercase tracking-[0.18em] text-sky-700">Comments</p>
                  <p className="truncate text-sm font-bold text-slate-900">{activeCommentsSheet.contentTitle || 'Discussion'}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={closeCommentsSheet}
                className="rounded-full bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-200"
              >
                Close
              </button>
              </div>
            </div>

            <div className="min-h-0 flex-1 overflow-hidden px-2 pb-2 pt-2 sm:px-4 sm:pb-4">
              <Comments
                contentType={activeCommentsSheet.contentType}
                contentId={activeCommentsSheet.contentId}
                userId={activeCommentsSheet.userId}
                contentOwnerId={activeCommentsSheet.contentOwnerId}
                contentTitle={activeCommentsSheet.contentTitle}
                sheetMode
                focusCommentId={activeCommentsSheet.commentId}
              />
            </div>
          </div>
        </div>
      )}
    </main>
  )
} 