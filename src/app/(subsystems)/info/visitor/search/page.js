'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { Search as SearchIcon, MapPin, CalendarDays, MessageSquare, Newspaper, X, Sparkles, ArrowRight, SlidersHorizontal, UserRound, AtSign, ExternalLink, UserPlus, UserCheck, Heart, Eye } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import UserTopHeader from '@/app/(subsystems)/info/components/user/UserTopHeader'
import UserProfileLink from '@/app/(subsystems)/info/components/user/UserProfileLink'
import VisitorPagination, { useVisitorPage } from '@/app/(subsystems)/info/components/visitor/VisitorPagination'
import { invalidateCachePrefix } from '@/lib/cache'
import { DISCOVERY_SORTS_BY_TYPE, isDiscoveryFilterSupported, isDiscoverySortSupported } from '@/lib/discoveryFilters.mjs'
import { useUserSearchSuggestions } from '@/lib/useUserSearchSuggestions'
import VisitorBackButton from '@/app/(subsystems)/info/components/visitor/VisitorBackButton'
import { Suspense } from 'react'
import styles from './SearchPage.module.css'

const defaultSpotImage = 'https://images.unsplash.com/photo-1500530855697-b586d89ba3ee?auto=format&fit=crop&w=900&q=80'
const popularSearches = ['Bagasbas Beach', 'Calaguas', 'Daet events', 'local food', 'travel stories']
const BLOGS_PAGE_SIZE = 9
const sortLabels = {
  relevance: 'Recommended / Relevance',
  recent: 'Newest',
  popular: 'Most popular',
  rated: 'Highest rated',
  reviewed: 'Most reviewed',
  liked: 'Most liked',
  commented: 'Most commented',
  viewed: 'Most viewed',
  distance: 'Nearest',
  mutual: 'Most mutual followers',
  most_followed: 'Most followed',
  active: 'Most active',
  joined: 'Recently joined',
}

function SearchContent() {
  return <SearchContentView />
}

function SearchContentView() {
  const searchParams = useSearchParams()
  const initialQuery = searchParams?.get('q') || ''
  const initialType = searchParams?.get('type') || ''
  const router = useRouter()
  const pathname = usePathname()
  const searchPath = pathname.startsWith('/info/user/') || pathname.startsWith('/info/admin/')
    ? '/info/user/search'
    : '/info/visitor/search'
  const [query, setQuery] = useState(initialQuery)
  const [searchFocused, setSearchFocused] = useState(false)
  const { users: suggestedUsers, loading: suggestedUsersLoading } = useUserSearchSuggestions(query, searchFocused)
  const [showFilters, setShowFilters] = useState(false)
  const [smartCategories, setSmartCategories] = useState(() =>
    String(searchParams?.get('categories') || '').split(',').map((value) => value.trim()).filter(Boolean).slice(0, 10)
  )
  const [smartLocation, setSmartLocation] = useState(searchParams?.get('location') || '')
  const [smartSort, setSmartSort] = useState(searchParams?.get('sort') || 'relevance')
  const [smartDate, setSmartDate] = useState(searchParams?.get('date') || 'all')
  const [smartFree, setSmartFree] = useState(searchParams?.get('free') === '1')
  const [smartFollowing, setSmartFollowing] = useState(searchParams?.get('following') === '1')
  const [smartSaved, setSmartSaved] = useState(searchParams?.get('saved') === '1')
  const [recentSearches, setRecentSearches] = useState(() => {
    if (typeof window === 'undefined') return []

    try {
      const storedSearches = JSON.parse(localStorage.getItem('daet_recent_searches') || '[]')
      return Array.isArray(storedSearches) ? storedSearches.slice(0, 5) : []
    } catch {
      return []
    }
  })
  const [activeTab, setActiveTab] = useState(() => (['spots', 'events', 'blogs', 'threads', 'people', 'community'].includes(initialType) ? initialType : 'all'))
  const shouldPaginateBlogs = searchPath === '/info/visitor/search' && activeTab === 'blogs'
  const initialBlogPage = Math.max(1, Number.parseInt(searchParams?.get('page') || '1', 10) || 1)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [refreshKey, setRefreshKey] = useState(0)
  const [blogTotal, setBlogTotal] = useState(0)
  const [isAuthenticated, setIsAuthenticated] = useState(false)
  const [followingIds, setFollowingIds] = useState(new Set())
  const [authorProfiles, setAuthorProfiles] = useState({})
  const [followBusyId, setFollowBusyId] = useState(null)
  const [followNotice, setFollowNotice] = useState('')
  const [featuredSlide, setFeaturedSlide] = useState(0)
  const featuredTouchStart = useRef(null)
  const [results, setResults] = useState({
    spots: [],
    events: [],
    blogs: [],
    threads: [],
    users: [],
    userContent: [],
    userComments: [],
    forumComments: [],
    mentions: [],
  })

  const blogPaginationKey = JSON.stringify([
    query,
    activeTab,
    initialType,
    refreshKey,
    smartCategories,
    smartLocation,
    smartSort,
    smartDate,
    smartFree,
    smartFollowing,
    smartSaved,
  ])
  const [blogPage, setBlogPage] = useVisitorPage(blogPaginationKey, initialBlogPage)

  useEffect(() => {
    const syncQueryFromHistory = () => {
      const params = new URLSearchParams(window.location.search)
      const nextType = params.get('type') || ''
      const nextQuery = params.get('q') || ''
      const nextTab = ['spots', 'events', 'blogs', 'threads', 'people', 'community'].includes(nextType) ? nextType : 'all'
      const nextCategories = String(params.get('categories') || '').split(',').map((value) => value.trim()).filter(Boolean).slice(0, 10)
      const nextLocation = params.get('location') || ''
      const nextSort = params.get('sort') || 'relevance'
      const nextDate = params.get('date') || 'all'
      const nextFree = params.get('free') === '1'
      const nextFollowing = params.get('following') === '1' && isAuthenticated
      const nextSaved = params.get('saved') === '1' && isAuthenticated
      const nextPage = Math.max(1, Number.parseInt(params.get('page') || '1', 10) || 1)

      setQuery(nextQuery)
      setActiveTab(nextTab)
      setSmartCategories(nextCategories)
      setSmartLocation(nextLocation)
      setSmartSort(nextSort)
      setSmartDate(nextDate)
      setSmartFree(nextFree)
      setSmartFollowing(nextFollowing)
      setSmartSaved(nextSaved)
      setBlogPage(nextPage, JSON.stringify([
        nextQuery,
        nextTab,
        nextType,
        refreshKey,
        nextCategories,
        nextLocation,
        nextSort,
        nextDate,
        nextFree,
        nextFollowing,
        nextSaved,
      ]))
      setSearchFocused(false)
    }

    window.addEventListener('popstate', syncQueryFromHistory)
    return () => window.removeEventListener('popstate', syncQueryFromHistory)
  }, [isAuthenticated, refreshKey, setBlogPage])

  useEffect(() => {
    let active = true
    const syncSession = async () => {
      const { data, error: sessionError } = await supabase.auth.getSession()
      if (sessionError) {
        console.error('Search authentication lookup failed:', sessionError)
        return
      }
      if (active) setIsAuthenticated(Boolean(data.session?.user?.id))
    }

    void syncSession()
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      if (active) setIsAuthenticated(Boolean(session?.user?.id))
    })

    return () => {
      active = false
      subscription.unsubscribe()
    }
  }, [])

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const params = new URLSearchParams()
      const filterType = activeTab === 'community' ? 'all' : activeTab
      if (query.trim()) params.set('q', query.trim())
      if (activeTab !== 'all') params.set('type', activeTab)
      if (isDiscoveryFilterSupported(filterType, 'location') && smartLocation) params.set('location', smartLocation)
      const selectedSort = isDiscoverySortSupported(filterType, smartSort) ? smartSort : 'relevance'
      if (selectedSort !== 'relevance') params.set('sort', selectedSort)
      if (isDiscoveryFilterSupported(filterType, 'date') && smartDate !== 'all') params.set('date', smartDate)
      if (isDiscoveryFilterSupported(filterType, 'free') && smartFree) params.set('free', '1')
      if (isDiscoveryFilterSupported(filterType, 'following') && smartFollowing && isAuthenticated) params.set('following', '1')
      if (isDiscoveryFilterSupported(filterType, 'saved') && smartSaved && isAuthenticated) params.set('saved', '1')
      if (isDiscoveryFilterSupported(filterType, 'category') && smartCategories.length) params.set('categories', smartCategories.join(','))
      if (shouldPaginateBlogs && blogPage > 1) params.set('page', String(blogPage))
      const nextUrl = `${searchPath}${params.toString() ? `?${params}` : ''}`
      const currentParams = searchParams.toString()
      const currentUrl = `${pathname}${currentParams ? `?${currentParams}` : ''}`
      if (currentUrl !== nextUrl) window.history.replaceState(null, '', nextUrl)
    }, 300)
    return () => window.clearTimeout(timer)
  }, [query, activeTab, smartLocation, smartSort, smartDate, smartFree, smartFollowing, smartSaved, smartCategories, shouldPaginateBlogs, blogPage, isAuthenticated, pathname, router, searchParams, searchPath])

  useEffect(() => {
    const handleLiveSearch = (event) => {
      setQuery(String(event.detail?.query ?? ''))
      setLoading(true)
      setSearchFocused(false)
    }
    const handleRecentSearchesUpdate = (event) => {
      if (Array.isArray(event.detail?.searches)) setRecentSearches(event.detail.searches)
    }
    const handleStorage = (event) => {
      if (event.key !== 'daet_recent_searches' && event.key !== null) return
      try {
        const searches = JSON.parse(event.newValue || '[]')
        setRecentSearches(Array.isArray(searches) ? searches.filter((search) => typeof search === 'string').slice(0, 5) : [])
      } catch (error) {
        console.error('Unable to read recent searches:', error)
      }
    }

    window.addEventListener('daet-search-input', handleLiveSearch)
    window.addEventListener('daet-recent-searches-updated', handleRecentSearchesUpdate)
    window.addEventListener('storage', handleStorage)
    return () => {
      window.removeEventListener('daet-search-input', handleLiveSearch)
      window.removeEventListener('daet-recent-searches-updated', handleRecentSearchesUpdate)
      window.removeEventListener('storage', handleStorage)
    }
  }, [])

  const saveRecentSearch = (value) => {
    const normalizedValue = value.trim()
    if (!normalizedValue) return
    const nextSearches = [normalizedValue, ...recentSearches.filter((entry) => entry.toLowerCase() !== normalizedValue.toLowerCase())].slice(0, 5)
    setRecentSearches(nextSearches)
    try {
      localStorage.setItem('daet_recent_searches', JSON.stringify(nextSearches))
      window.dispatchEvent(new CustomEvent('daet-recent-searches-updated', { detail: { searches: nextSearches } }))
    } catch (error) {
      console.error('Unable to save recent search:', error)
    }
  }

  const clearRecentSearches = () => {
    try {
      localStorage.removeItem('daet_recent_searches')
      setRecentSearches([])
      window.dispatchEvent(new CustomEvent('daet-recent-searches-updated', { detail: { searches: [] } }))
    } catch (error) {
      console.error('Unable to clear recent searches:', error)
    }
  }

  useEffect(() => {
    let active = true

    const loadResults = async () => {
      setLoading(true)
      setError('')
      try {
        const q = query.trim().toLowerCase()
        const filterType = activeTab === 'community' ? 'all' : activeTab
        const hasSmartFilters = smartCategories.length > 0
          || Boolean(smartLocation)
          || smartSort !== 'relevance'
          || smartDate !== 'all'
          || smartFree
          || smartFollowing
          || smartSaved
        if (shouldPaginateBlogs) {
          const discoveryParams = new URLSearchParams({
            type: 'blogs',
            q: query.trim(),
            sort: isDiscoverySortSupported('blogs', smartSort) ? smartSort : 'relevance',
            page: String(blogPage),
            pageSize: String(BLOGS_PAGE_SIZE),
          })
          if (isDiscoveryFilterSupported('blogs', 'category') && smartCategories.length) {
            discoveryParams.set('categories', smartCategories.join(','))
          }
          if (isDiscoveryFilterSupported('blogs', 'location') && smartLocation) {
            discoveryParams.set('location', smartLocation)
          }
          if (smartFollowing && isAuthenticated) discoveryParams.set('following', '1')
          if (smartSaved && isAuthenticated) discoveryParams.set('saved', '1')

          const response = await fetch(`/info/api/user/discover?${discoveryParams}`, {
            credentials: 'same-origin',
            cache: 'no-store',
          })
          const result = await response.json().catch(() => ({}))
          if (!active) return
          if (!response.ok || !result.success) throw new Error(result.message || 'Unable to load blog results.')
          const blogs = result.blogs || []
          setResults({
            spots: [],
            events: [],
            blogs,
            threads: [],
            users: [],
            userContent: [],
            userComments: [],
            forumComments: [],
            mentions: [],
          })
          setBlogTotal(Number(result.count) || 0)
          setBlogPage(result.pagination?.page || 1)
          setLoading(false)
          return
        }

        if (hasSmartFilters) {
          const discoveryParams = new URLSearchParams({
            type: activeTab === 'spots' ? 'spots'
              : activeTab === 'events' ? 'events'
                : activeTab === 'blogs' ? 'blogs'
                  : activeTab === 'threads' ? 'threads'
                    : activeTab === 'people' ? 'people'
                      : 'all',
            q: query.trim(),
            sort: isDiscoverySortSupported(filterType, smartSort) ? smartSort : 'relevance',
          })
          if (isDiscoveryFilterSupported(filterType, 'date')) discoveryParams.set('date', smartDate)
          if (isDiscoveryFilterSupported(filterType, 'location') && smartLocation) discoveryParams.set('location', smartLocation)
          if (isDiscoveryFilterSupported(filterType, 'category') && smartCategories.length) discoveryParams.set('categories', smartCategories.join(','))
          if (isDiscoveryFilterSupported(filterType, 'free') && smartFree) discoveryParams.set('free', '1')
          if (isDiscoveryFilterSupported(filterType, 'following') && smartFollowing && isAuthenticated) discoveryParams.set('following', '1')
          if (isDiscoveryFilterSupported(filterType, 'saved') && smartSaved && isAuthenticated) discoveryParams.set('saved', '1')
          const response = await fetch(`/info/api/user/discover?${discoveryParams}`, {
            credentials: 'same-origin',
            cache: 'no-store',
          })
          const result = await response.json().catch(() => ({}))
          if (!active) return
          if (!response.ok || !result.success) throw new Error(result.message || 'Unable to apply smart filters.')
          setResults({
            spots: result.spots || [],
            events: result.events || [],
            blogs: result.blogs || [],
            threads: result.threads || [],
            users: result.people || [],
            userContent: [],
            userComments: [],
            forumComments: [],
            mentions: [],
          })
          setLoading(false)
          return
        }

        if (!q) {
          if (activeTab === 'blogs') {
            const { data: blogs, error: blogsError } = await supabase
              .from('info_blogs')
              .select('id, created_by, title, excerpt, featured_image, images, category, published_at, created_at')
              .eq('status', 'published')
              .eq('approval_status', 'approved')
              .or(`published_at.is.null,published_at.lte.${new Date().toISOString()}`)
              .order('published_at', { ascending: false, nullsFirst: false })
              .order('created_at', { ascending: false })

            if (blogsError) throw blogsError
            if (!active) return

            setResults({
              spots: [],
              events: [],
              blogs: blogs || [],
              threads: [],
              users: [],
              userContent: [],
              userComments: [],
              forumComments: [],
              mentions: [],
            })
            setLoading(false)
            return
          }

          setResults({ spots: [], events: [], blogs: [], threads: [], users: [], userContent: [], userComments: [], forumComments: [], mentions: [] })
          setLoading(false)
          return
        }

        const [spotsRes, eventsRes, blogsRes, threadsRes, usersResponse] = await Promise.all([
          supabase
            .from('info_tourist_spots')
            .select('*')
            .eq('status', 'active')
            .or(`name.ilike.%${q}%,location.ilike.%${q}%,category.ilike.%${q}%,description.ilike.%${q}%`),
          supabase
            .from('info_events')
            .select('*')
            .eq('status', 'published')
            .eq('approval_status', 'approved')
            .or(`title.ilike.%${q}%,description.ilike.%${q}%,location.ilike.%${q}%`),
          supabase
            .from('info_blogs')
            .select('*')
            .eq('status', 'published')
            .eq('approval_status', 'approved')
            .or(`published_at.is.null,published_at.lte.${new Date().toISOString()}`)
            .or(`title.ilike.%${q}%,excerpt.ilike.%${q}%,content.ilike.%${q}%,category.ilike.%${q}%`),
          supabase
            .from('forum_threads')
            .select('*')
            .in('status', ['published', 'closed'])
            .or(`title.ilike.%${q}%,content.ilike.%${q}%`),
          fetch(`/info/api/search/users?q=${encodeURIComponent(q)}&limit=20`, { credentials: 'same-origin' }).then((response) => response.json()),
        ])

        if (!active) return

        try {
          const followingResponse = await fetch('/info/api/users/following', {
            credentials: 'same-origin',
            cache: 'no-store',
          })
          const followingResult = await followingResponse.json().catch(() => ({}))
          if (!active) return

          if (followingResponse.status === 401) {
            setFollowingIds(new Set())
            setFollowNotice('')
          } else if (!followingResponse.ok || !followingResult.success) {
            throw new Error(followingResult.message || 'Unable to load follow status.')
          } else {
            setFollowingIds(new Set(followingResult.following_ids || []))
            setFollowNotice('')
          }
        } catch (followStatusError) {
          if (!active) return
          console.error('Search follow status lookup failed:', followStatusError)
          setFollowNotice('Follow status could not be loaded. Please try again.')
        }

        const authorIds = [...new Set([
          ...(blogsRes.data || []).map((item) => item.created_by),
          ...(eventsRes.data || []).map((item) => item.created_by),
          ...(threadsRes.data || []).map((item) => item.created_by),
        ].filter(Boolean))]
        if (authorIds.length) {
          const { data: authors } = await supabase.from('info_users').select('id, full_name, profile_image_url').in('id', authorIds)
          if (!active) return
          setAuthorProfiles(Object.fromEntries((authors || []).map((author) => [author.id, author])))
        } else {
          setAuthorProfiles({})
        }

        const users = usersResponse.success ? usersResponse.users || [] : []
        const forumIds = (threadsRes.data || []).map((thread) => thread.id).filter(Boolean)
        const { data: forumComments } = forumIds.length
          ? await supabase.from('content_comments').select('id, content_id, user_id, body, created_at, info_users(full_name, profile_image_url)').eq('content_type', 'forum_thread').eq('status', 'active').in('content_id', forumIds).ilike('body', `%${q}%`).order('created_at', { ascending: false })
          : { data: [] }
        if (!active) return
        const userIds = users.map((user) => user.id).filter(Boolean)
        let userContent = []
        let userComments = []
        let mentions = []

        if (userIds.length) {
          const [userPostsRes, blogsByUserRes, eventsByUserRes, threadsByUserRes, commentsRes, mentionsRes] = await Promise.all([
            supabase.from('info_user_posts').select('id, user_id, title, content, created_at').in('user_id', userIds).eq('status', 'published').order('created_at', { ascending: false }),
            supabase.from('info_blogs').select('id, created_by, title, excerpt, content, featured_image, created_at').in('created_by', userIds).eq('status', 'published').eq('approval_status', 'approved').or(`published_at.is.null,published_at.lte.${new Date().toISOString()}`).order('created_at', { ascending: false }),
            supabase.from('info_events').select('id, created_by, title, description, featured_image, start_date, location').in('created_by', userIds).eq('status', 'published').eq('approval_status', 'approved').order('start_date', { ascending: false }),
            supabase.from('forum_threads').select('id, created_by, title, content, created_at').in('created_by', userIds).in('status', ['published', 'closed']).order('created_at', { ascending: false }),
            supabase.from('content_comments').select('id, user_id, content_type, content_id, body, gif_url, sticker_url, created_at').in('user_id', userIds).eq('status', 'active').order('created_at', { ascending: false }),
            supabase.from('mentions').select('id, mentioned_user_id, content_type, content_id, mention_text, created_at').in('mentioned_user_id', userIds).order('created_at', { ascending: false }),
          ])
          if (!active) return
          userContent = [
            ...(userPostsRes.data || []).map((item) => ({ ...item, contentKind: 'post', authorId: item.user_id, href: `/info/user/profile/${item.user_id}` })),
            ...(blogsByUserRes.data || []).map((item) => ({ ...item, contentKind: 'blog', authorId: item.created_by, href: `/info/visitor/blog/${item.id}` })),
            ...(eventsByUserRes.data || []).map((item) => ({ ...item, contentKind: 'event', authorId: item.created_by, href: `/info/visitor/events/${item.id}` })),
            ...(threadsByUserRes.data || []).map((item) => ({ ...item, contentKind: 'forum', authorId: item.created_by, href: `/info/visitor/forum/${item.id}` })),
          ]
          userComments = commentsRes.data || []
          mentions = mentionsRes.data || []
        }

        setResults({
          spots: spotsRes.data || [],
          events: eventsRes.data || [],
          blogs: blogsRes.data || [],
          threads: threadsRes.data || [],
          users,
          userContent,
          userComments,
          forumComments: forumComments || [],
          mentions,
        })
      } catch (error) {
        if (!active) return
        console.error('Search failed:', error)
        setError('We could not complete your search right now. Please check your connection and try again.')
        setResults({ spots: [], events: [], blogs: [], threads: [], users: [], userContent: [], userComments: [], forumComments: [], mentions: [] })
      } finally {
        if (active) setLoading(false)
      }
    }

    const debounceTimer = setTimeout(loadResults, 150)
    return () => {
      active = false
      clearTimeout(debounceTimer)
    }
  }, [query, refreshKey, activeTab, smartCategories, smartLocation, smartSort, smartDate, smartFree, smartFollowing, smartSaved, shouldPaginateBlogs, blogPage, isAuthenticated, setBlogPage])

  const handleSubmit = (e) => {
    e.preventDefault()
    if (!query.trim()) return
    saveRecentSearch(query)
    setSearchFocused(false)
    router.push(`${searchPath}?q=${encodeURIComponent(query.trim())}`)
  }

  const toggleFollow = async (event, userId) => {
    event.preventDefault()
    event.stopPropagation()
    if (!isAuthenticated || !userId || followBusyId === userId) return

    const isFollowing = followingIds.has(userId)
    setFollowBusyId(userId)
    setFollowNotice('')
    try {
      const response = await fetch(`/info/api/users/${encodeURIComponent(userId)}/follow`, {
        method: isFollowing ? 'DELETE' : 'POST',
        credentials: 'same-origin',
      })
      const result = await response.json().catch(() => ({}))
      if (!response.ok || !result.success) throw new Error(result.message || 'Unable to update follow status.')
      setFollowingIds((previous) => {
        const next = new Set(previous)
        if (isFollowing) next.delete(userId)
        else next.add(userId)
        return next
      })
      invalidateCachePrefix('profile:user:')
    } catch (followError) {
      console.error('Search follow update failed:', followError)
      setFollowNotice(followError instanceof Error ? followError.message : 'Unable to update follow status. Please try again.')
    } finally {
      setFollowBusyId(null)
    }
  }

  const suggestions = [
    ...results.spots.map((item) => item.name),
    ...results.events.map((item) => item.title),
    ...results.blogs.map((item) => item.title),
    ...results.threads.map((item) => item.title),
  ].filter((value, index, values) => value && values.indexOf(value) === index).slice(0, 5)

  const normalizedSearchQuery = query.trim().toLowerCase()
  const matchingRecentSearches = normalizedSearchQuery
    ? recentSearches.filter((search) => search.toLowerCase().startsWith(normalizedSearchQuery)).slice(0, 4)
    : recentSearches.slice(0, 5)
  const searchSuggestionOptions = normalizedSearchQuery
    ? suggestions.filter((suggestion) => suggestion.toLowerCase().includes(normalizedSearchQuery))
      .filter((suggestion, index, matches) => matches.indexOf(suggestion) === index).slice(0, 5)
    : recentSearches.length ? recentSearches : popularSearches

  const communityCount = results.users.length + results.userContent.length + results.userComments.length + results.mentions.length
  const blogResultCount = shouldPaginateBlogs ? blogTotal : results.blogs.length
  const totalCount = results.spots.length + results.events.length + blogResultCount + results.threads.length + communityCount
  const isBrowsingBlogs = activeTab === 'blogs' && !query.trim()
  const isVisitorBlogDirectory = pathname.startsWith('/info/visitor/') && isBrowsingBlogs
  const blogPageCount = Math.max(1, Math.ceil(blogResultCount / BLOGS_PAGE_SIZE))
  const currentBlogPage = Math.min(blogPage, blogPageCount)
  const visibleBlogs = activeTab === 'all'
    ? results.blogs.slice(0, 4)
    : results.blogs

  const tabs = [
    { id: 'all', label: 'All', count: totalCount },
    { id: 'spots', label: 'Destinations', count: results.spots.length },
    { id: 'events', label: 'Events', count: results.events.length },
    { id: 'blogs', label: 'Blogs', count: blogResultCount },
    { id: 'threads', label: 'Forums', count: results.threads.length },
    { id: 'people', label: 'People', count: results.users.length },
    { id: 'community', label: 'Community', count: communityCount },
  ]
  const filterType = activeTab === 'community' ? 'all' : activeTab
  const availableSorts = DISCOVERY_SORTS_BY_TYPE[filterType] || DISCOVERY_SORTS_BY_TYPE.all
  const selectedSort = availableSorts.includes(smartSort) ? smartSort : 'relevance'

  const formatDate = (value) => {
    if (!value) return ''
    return new Date(value).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
  }

  const getImage = (item) => {
    const image = item.featured_image || item.image_url || (Array.isArray(item.images) && item.images[0])
    if (typeof image === 'string' && image.trim()) return image
    return defaultSpotImage
  }

  const getBlogImage = (blog) => {
    const images = [blog.featured_image, blog.image_url, ...(Array.isArray(blog.images) ? blog.images : [])]
    return images.find((image) => (
      typeof image === 'string'
      && image.trim()
      && !image.includes('photo-1500530855697-b586d89ba3ee')
    ))?.trim() || null
  }

  const getContentHref = (contentType, contentId) => {
    if (contentType === 'blog') return `/info/visitor/blog/${contentId}`
    if (contentType === 'forum_thread') return `/info/visitor/forum/${contentId}`
    if (contentType === 'event') return `/info/visitor/events/${contentId}`
    return `/info/visitor/search?q=${encodeURIComponent(query.trim())}`
  }

  const userNames = new Map(results.users.map((user) => [user.id, user.full_name || user.email || 'Community member']))
  const getAuthor = (authorId) => authorProfiles[authorId] || null

  const renderFollowButton = (authorId) => {
    if (!isAuthenticated || !authorId || !authorProfiles[authorId]) return null
    const isFollowing = followingIds.has(authorId)
    return (
      <button type="button" onClick={(event) => toggleFollow(event, authorId)} disabled={followBusyId === authorId} className={`${styles.followButton} usr-press inline-flex shrink-0 items-center gap-1 rounded-full font-bold transition ${isFollowing ? 'bg-slate-100 text-slate-600 hover:bg-red-50 hover:text-red-600' : 'bg-teal-700 text-white hover:bg-teal-800'}`}>
        {isFollowing ? <UserCheck className="h-3 w-3" /> : <UserPlus className="h-3 w-3" />}
        {isFollowing ? 'Following' : 'Follow'}
      </button>
    )
  }

  const popularityScore = (item) => (
    Number(item?.views || 0)
    + Number(item?.likes || item?.save_count || item?.current_attendees || 0) * 3
    + Number(item?.comments_count || item?.review_count || item?.reply_count || 0) * 2
  )
  const topSpot = [...results.spots].sort((a, b) => popularityScore(b) - popularityScore(a))[0]
  const topEvent = [...results.events].sort((a, b) => popularityScore(b) - popularityScore(a))[0]
  const topBlog = [...results.blogs].sort((a, b) => popularityScore(b) - popularityScore(a))[0]
  const featuredSlides = [
    topSpot && {
      type: 'Popular Tourist Spot',
      title: topSpot.name,
      description: topSpot.location || topSpot.barangay || 'A must-visit destination in Camarines Norte',
      image: topSpot.featured_image || topSpot.image_url || (Array.isArray(topSpot.images) ? topSpot.images[0] : '') || '/daet-rizal-monument-hero.png',
      href: `/info/visitor/tourist-spots/${topSpot.id}`,
    },
    topEvent && {
      type: 'Popular Event',
      title: topEvent.title,
      description: topEvent.location || topEvent.venue || topEvent.description || 'See what is happening around Daet',
      image: topEvent.featured_image || topEvent.image_url || '/daet-rizal-monument-hero.png',
      href: `/info/visitor/events/${topEvent.id}`,
    },
    topBlog && {
      type: 'Popular Blog',
      title: topBlog.title,
      description: topBlog.excerpt || 'Discover a local story from the community',
      image: getBlogImage(topBlog) || '/daet-rizal-monument-hero.png',
      href: `/info/visitor/blog/${topBlog.id}`,
    },
  ].filter(Boolean)

  useEffect(() => {
    if (!isVisitorBlogDirectory || featuredSlides.length < 2) return undefined
    const timer = window.setTimeout(() => {
      setFeaturedSlide((current) => (current + 1) % featuredSlides.length)
    }, 6500)
    return () => window.clearTimeout(timer)
  }, [featuredSlide, isVisitorBlogDirectory, featuredSlides.length])

  return (
    <main className={`tourism-shell usr-section-page usr-search min-h-screen text-slate-900 ${styles.searchPage} ${isVisitorBlogDirectory ? styles.blogDirectory : ''}`}>
      {pathname.startsWith('/info/user/') && <UserTopHeader />}
      <div className="usr-section-container mx-auto max-w-5xl px-3 pb-12 pt-2 sm:px-4 lg:px-6">
        {/* Header */}
        <header className="usr-card usr-glass usr-search-toolbar mb-4 px-3 py-3 md:px-5">
          <div className="flex items-center justify-between gap-3">
            {!pathname.startsWith('/info/user/') && (
              <VisitorBackButton className="shrink-0" />
            )}
            <div className="relative hidden flex-1 items-center justify-center lg:flex">
            <div className="flex w-full max-w-xl items-center gap-2">
            <form onSubmit={handleSubmit} autoComplete="off" className="min-w-0 flex-1">
              <div className="w-full max-w-xl rounded-full border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm text-slate-500 shadow-inner">
                <div className="flex items-center gap-2">
                  <button
                    type="submit"
                    aria-label="Search"
                    className="inline-flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full text-slate-400 transition hover:bg-teal-50 hover:text-teal-700"
                  >
                    <SearchIcon className="h-4 w-4" aria-hidden="true" />
                  </button>
                  <input
                    type="search"
                    autoComplete="off"
                    value={query}
                    onFocus={() => setSearchFocused(true)}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder={isVisitorBlogDirectory ? 'Search stories...' : 'Search destinations, events, blogs, forums...'}
                    className="min-w-0 flex-1 border-none bg-transparent p-0 text-sm text-slate-700 outline-none placeholder:text-slate-400"
                  />
                  <button
                    type="button"
                    onClick={() => { setQuery(''); router.push(searchPath) }}
                    className={`${styles.searchClearButton} text-slate-400 hover:text-slate-600 ${query ? '' : 'invisible pointer-events-none'}`}
                    aria-label="Clear search"
                    aria-hidden={!query}
                    tabIndex={query ? 0 : -1}
                    disabled={!query}
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </form>
            <button type="button" onClick={() => setShowFilters((value) => !value)} aria-label="Open search filters" aria-expanded={showFilters} className={`usr-press flex h-10 w-10 shrink-0 items-center justify-center rounded-full border transition ${showFilters ? 'border-teal-300 bg-teal-50 text-teal-700' : 'border-slate-200 bg-white text-slate-500 hover:border-teal-200 hover:text-teal-700'}`}>
              <SlidersHorizontal className="h-4 w-4" />
            </button>
            </div>
            {searchFocused && query.trim() && (
              <div className={`search-suggestions absolute left-1/2 top-[calc(100%+0.5rem)] z-40 w-full max-w-xl -translate-x-1/2 overflow-hidden rounded-2xl border border-slate-200 bg-white p-2 text-left shadow-xl ${styles.searchSuggestions}`}>
                <div className="flex items-center justify-between gap-3 px-3 py-2">
                  <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-slate-400">{query.trim() ? 'Suggestions' : recentSearches.length ? 'Recent searches' : 'Popular searches'}</p>
                  {recentSearches.length > 0 && <button type="button" onMouseDown={(event) => event.preventDefault()} onClick={clearRecentSearches} className={styles.resetSearches}>Reset history</button>}
                </div>
                {query.trim().length >= 2 && (
                  <div className="space-y-1">
                    <p className="px-3 py-1 text-[10px] font-bold uppercase tracking-[0.16em] text-slate-400">People</p>
                    {suggestedUsers.map((user) => (
                      <UserProfileLink key={user.id} user={user} onMouseDown={(event) => event.preventDefault()} onClick={() => setSearchFocused(false)} className={`flex items-center gap-3 rounded-xl px-3 py-2 ${styles.searchSuggestionOption}`}>
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-full bg-slate-100 text-slate-500">
                          {user.profile_image_url ? <img src={user.profile_image_url} alt="" className="h-full w-full object-cover" /> : <UserRound className="h-4 w-4" aria-hidden="true" />}
                        </span>
                        <span className="min-w-0 flex-1 truncate text-sm font-medium">{user.full_name}</span>
                        <span className="shrink-0 text-[10px] text-slate-400">Person</span>
                      </UserProfileLink>
                    ))}
                    {suggestedUsersLoading && (
                      <div role="status" className="flex items-center gap-3 px-3 py-2">
                        <span className="sr-only">Loading people suggestions</span>
                        <span aria-hidden="true" className="h-8 w-8 animate-pulse rounded-full bg-slate-200" />
                        <span aria-hidden="true" className="h-3 w-2/3 animate-pulse rounded-full bg-slate-200" />
                      </div>
                    )}
                    {!suggestedUsersLoading && !suggestedUsers.length && <p className="px-3 py-2 text-xs text-slate-500">No matching people found.</p>}
                  </div>
                )}
                {query.trim() && matchingRecentSearches.length > 0 && (
                  <div className="mt-1 space-y-1">
                    <p className="px-3 py-1 text-[10px] font-bold uppercase tracking-[0.16em] text-slate-400">Recent searches</p>
                    {matchingRecentSearches.map((suggestion) => <button key={`recent-${suggestion}`} type="button" onMouseDown={(event) => event.preventDefault()} onClick={() => { setQuery(suggestion); saveRecentSearch(suggestion); setSearchFocused(false); router.push(`${searchPath}?q=${encodeURIComponent(suggestion)}`) }} className={`search-suggestion-option flex w-full items-center gap-2 rounded-xl px-3 py-2.5 text-left text-sm font-medium text-slate-700 hover:bg-teal-50 ${styles.searchSuggestionOption}`}><SearchIcon className="h-4 w-4 text-slate-400" />{suggestion}</button>)}
                  </div>
                )}
                {searchSuggestionOptions.length > 0 && (
                  <div className="mt-1 space-y-1">
                    {query.trim() && <p className="px-3 py-1 text-[10px] font-bold uppercase tracking-[0.16em] text-slate-400">Matching results</p>}
                    {searchSuggestionOptions.map((suggestion) => <button key={suggestion} type="button" onMouseDown={(event) => event.preventDefault()} onClick={() => { setQuery(suggestion); saveRecentSearch(suggestion); setSearchFocused(false); router.push(`${searchPath}?q=${encodeURIComponent(suggestion)}`) }} className={`search-suggestion-option flex w-full items-center gap-2 rounded-xl px-3 py-2.5 text-left text-sm font-medium text-slate-700 hover:bg-teal-50 ${styles.searchSuggestionOption}`}><SearchIcon className="h-4 w-4 text-slate-400" />{suggestion}</button>)}
                  </div>
                )}
                {query.trim() && <button type="button" onMouseDown={(event) => event.preventDefault()} onClick={() => { saveRecentSearch(query); setSearchFocused(false); router.push(`${searchPath}?q=${encodeURIComponent(query.trim())}`) }} className={`mt-1 flex w-full items-center gap-2 rounded-xl px-3 py-2.5 text-left text-sm font-semibold ${styles.searchSuggestionOption}`}><SearchIcon className="h-4 w-4 opacity-60" />Search for “{query.trim()}”</button>}
              </div>
            )}
            </div>

          </div>

          <div className="mt-3 lg:hidden">
            <div className="relative flex items-center gap-2">
            <form onSubmit={handleSubmit} autoComplete="off" className="flex min-w-0 flex-1 items-center gap-2 rounded-full border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm text-slate-500">
              <button
                type="submit"
                aria-label="Search"
                className="inline-flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full text-slate-400 transition hover:bg-teal-50 hover:text-teal-700"
              >
                <SearchIcon className="h-4 w-4" aria-hidden="true" />
              </button>
              <input
                type="search"
                autoComplete="off"
                value={query}
                onFocus={() => setSearchFocused(true)}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={isVisitorBlogDirectory ? 'Search stories...' : 'Search...'}
                className="min-w-0 flex-1 border-none bg-transparent p-0 text-base text-slate-700 outline-none placeholder:text-slate-400"
              />
              <button
                type="button"
                onClick={() => setQuery('')}
                className={`${styles.searchClearButton} text-slate-400 hover:text-slate-600 ${query ? '' : 'invisible pointer-events-none'}`}
                aria-label="Clear search"
                aria-hidden={!query}
                tabIndex={query ? 0 : -1}
                disabled={!query}
              >
                <X className="h-4 w-4" />
              </button>
            </form>
            <button type="button" onClick={() => setShowFilters((value) => !value)} aria-label="Open search filters" aria-expanded={showFilters} className={`usr-press flex h-10 w-10 shrink-0 items-center justify-center rounded-full border transition ${showFilters ? 'border-teal-300 bg-teal-50 text-teal-700' : 'border-slate-200 bg-white text-slate-500 hover:border-teal-200 hover:text-teal-700'}`}>
              <SlidersHorizontal className="h-4 w-4" />
            </button>
            {searchFocused && query.trim() && (
              <div className={`search-suggestions absolute left-0 right-0 top-[calc(100%+0.5rem)] z-40 overflow-hidden rounded-2xl border border-slate-200 bg-white p-2 shadow-xl ${styles.searchSuggestions}`}>
                <div className="flex items-center justify-between gap-3 px-3 py-2">
                  <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-slate-400">
                    {query.trim() ? 'Suggestions' : recentSearches.length ? 'Recent searches' : 'Popular searches'}
                  </p>
                  {recentSearches.length > 0 && <button type="button" onMouseDown={(event) => event.preventDefault()} onClick={clearRecentSearches} className={styles.resetSearches}>Reset history</button>}
                </div>
                {query.trim().length >= 2 && (
                  <div className="space-y-1">
                    <p className="px-3 py-1 text-[10px] font-bold uppercase tracking-[0.16em] text-slate-400">People</p>
                    {suggestedUsers.map((user) => (
                      <UserProfileLink key={user.id} user={user} onMouseDown={(event) => event.preventDefault()} onClick={() => setSearchFocused(false)} className={`flex items-center gap-3 rounded-xl px-3 py-2 ${styles.searchSuggestionOption}`}>
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-full bg-slate-100 text-slate-500">
                          {user.profile_image_url ? <img src={user.profile_image_url} alt="" className="h-full w-full object-cover" /> : <UserRound className="h-4 w-4" aria-hidden="true" />}
                        </span>
                        <span className="min-w-0 flex-1 truncate text-sm font-medium">{user.full_name}</span>
                        <span className="shrink-0 text-[10px] text-slate-400">Person</span>
                      </UserProfileLink>
                    ))}
                    {suggestedUsersLoading && (
                      <div role="status" className="flex items-center gap-3 px-3 py-2">
                        <span className="sr-only">Loading people suggestions</span>
                        <span aria-hidden="true" className="h-8 w-8 animate-pulse rounded-full bg-slate-200" />
                        <span aria-hidden="true" className="h-3 w-2/3 animate-pulse rounded-full bg-slate-200" />
                      </div>
                    )}
                    {!suggestedUsersLoading && !suggestedUsers.length && <p className="px-3 py-2 text-xs text-slate-500">No matching people found.</p>}
                  </div>
                )}
                {query.trim() && matchingRecentSearches.length > 0 && (
                  <div className="mt-1 space-y-1">
                    <p className="px-3 py-1 text-[10px] font-bold uppercase tracking-[0.16em] text-slate-400">Recent searches</p>
                    {matchingRecentSearches.map((suggestion) => (
                      <button key={`recent-${suggestion}`} type="button" onMouseDown={(event) => event.preventDefault()} onClick={() => { setQuery(suggestion); saveRecentSearch(suggestion); setSearchFocused(false);                       router.push(`${searchPath}?q=${encodeURIComponent(suggestion)}`) }} className={`search-suggestion-option flex w-full items-center gap-2 rounded-xl px-3 py-2.5 text-left text-sm text-slate-700 hover:bg-teal-50 ${styles.searchSuggestionOption}`}>
                        <SearchIcon className="h-4 w-4 text-slate-400" />{suggestion}
                      </button>
                    ))}
                  </div>
                )}
                {searchSuggestionOptions.length > 0 && (
                  <div className="mt-1 space-y-1">
                    {query.trim() && <p className="px-3 py-1 text-[10px] font-bold uppercase tracking-[0.16em] text-slate-400">Matching results</p>}
                    {searchSuggestionOptions.slice(0, 5).map((suggestion) => (
                      <button key={`result-${suggestion}`} type="button" onMouseDown={(event) => event.preventDefault()} onClick={() => { setQuery(suggestion); saveRecentSearch(suggestion); setSearchFocused(false);                       router.push(`${searchPath}?q=${encodeURIComponent(suggestion)}`) }} className={`search-suggestion-option flex w-full items-center gap-2 rounded-xl px-3 py-2.5 text-left text-sm text-slate-700 hover:bg-teal-50 ${styles.searchSuggestionOption}`}>
                        <SearchIcon className="h-4 w-4 text-slate-400" />{suggestion}
                      </button>
                    ))}
                  </div>
                )}
                {query.trim() && (
                  <button type="button" onMouseDown={(event) => event.preventDefault()} onClick={() => { saveRecentSearch(query); setSearchFocused(false);                   router.push(`${searchPath}?q=${encodeURIComponent(query.trim())}`) }} className={`mt-1 flex w-full items-center gap-2 rounded-xl px-3 py-2.5 text-left text-sm font-semibold ${styles.searchSuggestionOption}`}>
                    <SearchIcon className="h-4 w-4 opacity-60" />Search for “{query.trim()}”
                  </button>
                )}
              </div>
            )}
            </div>
          </div>
        </header>

        {showFilters && (
          <div className="mb-4 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm lg:mx-auto lg:max-w-3xl">
              {isDiscoveryFilterSupported(filterType, 'category') && (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="mr-1 text-[10px] font-bold uppercase tracking-[0.16em] text-slate-400">Category</span>
                  {['Travel', 'Food', 'Culture', 'Adventure', 'Events', 'Beach', 'Nature', 'Historical', 'Restaurant', 'Hotel'].map((category) => (
                    <button
                      key={category}
                      type="button"
                      aria-pressed={smartCategories.includes(category)}
                      onClick={() => setSmartCategories((current) => current.includes(category) ? current.filter((value) => value !== category) : [...current, category])}
                      className={`rounded-full border px-3 py-1.5 text-xs font-bold ${smartCategories.includes(category) ? 'border-teal-700 bg-teal-700 text-white' : 'border-slate-200 bg-slate-50 text-slate-600 hover:border-teal-300'}`}
                    >
                      {category}
                    </button>
                  ))}
                </div>
              )}
              <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
                <label className="text-xs font-bold text-slate-600">Sort
                  <select value={selectedSort} onChange={(event) => setSmartSort(event.target.value)} className="mt-1 min-h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm font-medium text-slate-800">
                    {availableSorts.map((sort) => <option key={sort} value={sort}>{sortLabels[sort]}</option>)}
                  </select>
                </label>
                {isDiscoveryFilterSupported(filterType, 'location') && (
                  <label className="text-xs font-bold text-slate-600">{filterType === 'blogs' ? 'Author location' : 'Location'}
                    <input value={smartLocation} onChange={(event) => setSmartLocation(event.target.value)} placeholder="City or municipality" className="mt-1 min-h-10 w-full rounded-xl border border-slate-200 px-3 text-sm font-medium" />
                  </label>
                )}
                {isDiscoveryFilterSupported(filterType, 'date') && (
                  <label className="text-xs font-bold text-slate-600">Event date
                    <select value={smartDate} onChange={(event) => setSmartDate(event.target.value)} className="mt-1 min-h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm font-medium text-slate-800">
                      <option value="all">Any date</option>
                      <option value="today">Today</option>
                      <option value="week">This week</option>
                      <option value="month">This month</option>
                    </select>
                  </label>
                )}
                <div className="flex flex-wrap content-end gap-2">
                  {isDiscoveryFilterSupported(filterType, 'free') && (
                    <label className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-slate-200 px-3 text-xs font-bold text-slate-700">
                      <input type="checkbox" checked={smartFree} onChange={(event) => setSmartFree(event.target.checked)} />Free events
                    </label>
                  )}
                  {isDiscoveryFilterSupported(filterType, 'following') && (
                    <label className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-slate-200 px-3 text-xs font-bold text-slate-700">
                      <input type="checkbox" checked={smartFollowing && isAuthenticated} disabled={!isAuthenticated} title={!isAuthenticated ? 'Log in to filter by followed accounts' : undefined} onChange={(event) => setSmartFollowing(event.target.checked)} />Following
                    </label>
                  )}
                  {isDiscoveryFilterSupported(filterType, 'saved') && (
                    <label className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-slate-200 px-3 text-xs font-bold text-slate-700">
                      <input type="checkbox" checked={smartSaved && isAuthenticated} disabled={!isAuthenticated} title={!isAuthenticated ? 'Log in to filter saved stories' : undefined} onChange={(event) => setSmartSaved(event.target.checked)} />Saved
                    </label>
                  )}
                </div>
              </div>
              <div className="mt-3 flex items-center justify-between gap-2">
                <p className="text-xs font-semibold text-slate-500">{totalCount} matching result{totalCount === 1 ? '' : 's'}{smartCategories.length ? ` · ${smartCategories.join(', ')}` : ''}</p>
                <button
                  type="button"
                  onClick={() => {
                    setSmartCategories([])
                    setSmartLocation('')
                    setSmartSort('relevance')
                    setSmartDate('all')
                    setSmartFree(false)
                    setSmartFollowing(false)
                    setSmartSaved(false)
                  }}
                  className="rounded-full border border-slate-200 px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
                >
                  Clear all
                </button>
              </div>
          </div>
        )}
        {followNotice && <p role="status" aria-live="polite" className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800">{followNotice}</p>}

        {/* Search Results Header */}
        {isVisitorBlogDirectory ? (
          <div
            className={`usr-card usr-enter usr-search-results mb-6 ${styles.blogDirectoryHero} ${styles.featuredHero}`}
            onTouchStart={(event) => { featuredTouchStart.current = event.touches[0]?.clientX ?? null }}
            onTouchEnd={(event) => {
              if (featuredTouchStart.current === null || featuredSlides.length < 2) return
              const endX = event.changedTouches[0]?.clientX ?? featuredTouchStart.current
              const distance = endX - featuredTouchStart.current
              if (Math.abs(distance) < 45) return
              setFeaturedSlide((current) => distance < 0
                ? (current + 1) % featuredSlides.length
                : (current - 1 + featuredSlides.length) % featuredSlides.length)
              featuredTouchStart.current = null
            }}
            style={featuredSlides[featuredSlide]
              ? { backgroundImage: `linear-gradient(90deg, rgb(8 28 58 / 92%), rgb(8 28 58 / 45%) 58%, rgb(8 28 58 / 20%)), url("${featuredSlides[featuredSlide].image}")` }
              : undefined}
          >
            {featuredSlides[featuredSlide] ? (
              <Link href={featuredSlides[featuredSlide].href} className={styles.featuredHeroLink}>
                <p className="usr-section-eyebrow">{featuredSlides[featuredSlide].type}</p>
                <h2>{featuredSlides[featuredSlide].title}</h2>
                <p className={styles.blogDirectoryDescription}>{featuredSlides[featuredSlide].description}</p>
                <span className={styles.featuredHeroAction}>Explore <ArrowRight aria-hidden="true" /></span>
              </Link>
            ) : (
              <div className={styles.featuredHeroLink}>
                <p className="usr-section-eyebrow">Blogs</p>
                <h2>Stories from Daet</h2>
                <p className={styles.blogDirectoryDescription}>Travel guides, local food, history, and stories from the people of Daet.</p>
              </div>
            )}
            {featuredSlides.length > 1 && (
              <div className={styles.featuredHeroControls} aria-label="Featured content">
                {featuredSlides.map((slide, index) => (
                  <button
                    key={`${slide.type}-${slide.href}`}
                    type="button"
                    onClick={() => setFeaturedSlide(index)}
                    className={index === featuredSlide ? styles.featuredHeroDotActive : ''}
                    aria-label={`Show ${slide.type}: ${slide.title}`}
                    aria-pressed={index === featuredSlide}
                  />
                ))}
              </div>
            )}
          </div>
        ) : (
          <div className="usr-card usr-enter usr-search-results mb-6">
            <p className="usr-section-eyebrow">{query.trim() ? 'Search results' : 'Start exploring'}</p>
            <h2 className="mt-1 text-2xl font-black text-slate-900">
              {query.trim() ? (
                <>Results for <span className="text-teal-700">&quot;{query.trim()}&quot;</span></>
              ) : (
                'What are you looking for?'
              )}
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              {loading ? (
                <span role="status" className="inline-block h-3 w-24 animate-pulse rounded-full bg-slate-200 align-middle">
                  <span className="sr-only">Loading result count</span>
                </span>
              ) : `${totalCount} result${totalCount === 1 ? '' : 's'} found`}
            </p>
            {!query.trim() && (
              <div className="mt-4 flex flex-wrap gap-2">
                {popularSearches.map((suggestion) => (
                  <button key={suggestion} type="button" onClick={() => { setQuery(suggestion); saveRecentSearch(suggestion); router.push(`${searchPath}?q=${encodeURIComponent(suggestion)}`) }} className="usr-press inline-flex items-center gap-1.5 rounded-full border border-teal-100 bg-teal-50 px-3 py-2 text-xs font-bold text-teal-700 transition hover:border-teal-200 hover:bg-teal-100">
                    <Sparkles className="h-3.5 w-3.5" />{suggestion}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Loading State */}
        {loading ? (
          <div className={`usr-section-loading ${isVisitorBlogDirectory ? styles.blogCardGrid : ''}`}>
            {[1, 2, 3].map((i) => (
              <div key={i} className={`usr-card p-4 ${isVisitorBlogDirectory ? styles.blogCardSkeleton : ''}`}>
                {isVisitorBlogDirectory && <div className={`usr-section-skeleton ${styles.blogCardSkeletonImage}`} />}
                <div className={isVisitorBlogDirectory ? styles.blogCardSkeletonCopy : ''}>
                  <div className="usr-section-skeleton h-4 w-1/3 rounded-full" />
                  <div className="usr-section-skeleton mt-3 h-3 w-full rounded-full" />
                </div>
              </div>
            ))}
          </div>
        ) : totalCount === 0 && error ? (
          <div role="alert" className="usr-empty-state !border-red-200 !bg-red-50 sm:p-10">
            <SearchIcon className="mx-auto mb-3 h-10 w-10 text-red-400" />
            <p className="text-sm font-semibold text-red-700">{error}</p>
            <button
              type="button"
              onClick={() => setRefreshKey((value) => value + 1)}
              className="usr-section-primary mt-4"
            >
              Try again
            </button>
          </div>
        ) : totalCount === 0 ? (
          <div className="usr-empty-state sm:p-10">
            <SearchIcon className="mx-auto mb-3 h-10 w-10 text-slate-400" />
            <p className="text-sm text-slate-500">
              {isBrowsingBlogs
                ? 'No blogs have been published yet.'
                : query.trim()
                  ? 'No results found. Try different keywords.'
                  : 'Type something to search across Daet.'}
            </p>
            {!query.trim() && !isBrowsingBlogs && <div className="mt-5 flex flex-wrap justify-center gap-2">{searchSuggestionOptions.map((suggestion) => <button key={suggestion} type="button" onClick={() => { setQuery(suggestion); saveRecentSearch(suggestion); router.push(`${searchPath}?q=${encodeURIComponent(suggestion)}`) }} className="usr-press inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-700 transition hover:border-teal-300 hover:text-teal-700">{suggestion}<ArrowRight className="h-3 w-3" /></button>)}</div>}
            {query.trim() && (
              <button
                type="button"
                onClick={() => { setQuery(''); router.push(searchPath) }}
                className="mt-3 text-xs font-bold text-teal-700 hover:underline"
              >
                Clear search
              </button>
            )}
          </div>
        ) : (
          <div className="space-y-6">
            {(activeTab === 'all' || activeTab === 'people') && results.users.length > 0 && (
              <section>
                <h2 className="mb-3 flex items-center gap-2 text-xs font-black uppercase tracking-[0.16em] text-teal-700">
                  <UserRound className="h-4 w-4" />
                  People ({results.users.length})
                </h2>
                <div className="usr-card space-y-1.5 p-1.5">
                  {results.users.map((user) => (
                    <div key={user.id} className="usr-list-row">
                          <UserProfileLink user={user} className="flex min-w-0 flex-1 items-center gap-3">
                      <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-full bg-teal-50 text-sm font-black text-teal-700">
                        {user.profile_image_url ? <img src={user.profile_image_url} alt={user.full_name || 'Community member'} className="h-full w-full object-cover" /> : <UserRound className="h-5 w-5" />}
                      </div>
                      <div className="min-w-0">
                        <h3 className="truncate text-sm font-bold text-slate-900">{user.full_name || user.email || 'Community member'}</h3>
                        <p className="mt-1 line-clamp-2 text-xs text-slate-500">{user.bio || [user.city, user.country].filter(Boolean).join(', ') || 'Daet community member'}</p>
                        {user.mutual_friends?.length > 0 && <span className="mt-2 inline-flex items-center rounded-full bg-teal-50 px-2 py-1 text-[10px] font-bold text-teal-700">{user.mutual_friends.length} mutual {user.mutual_friends.length === 1 ? 'friend' : 'friends'}</span>}
                      </div>
                      </UserProfileLink>
                      {isAuthenticated && <button type="button" onClick={(event) => toggleFollow(event, user.id)} disabled={followBusyId === user.id} className={`${styles.followButton} usr-press inline-flex shrink-0 items-center gap-1 rounded-full font-bold transition ${followingIds.has(user.id) ? 'bg-slate-100 text-slate-600 hover:bg-red-50 hover:text-red-600' : 'bg-teal-700 text-white hover:bg-teal-800'}`}>
                        {followingIds.has(user.id) ? <UserCheck className="h-2.5 w-2.5" /> : <UserPlus className="h-2.5 w-2.5" />}
                        {followingIds.has(user.id) ? 'Following' : 'Follow'}
                      </button>}
                    </div>
                  ))}
                </div>
              </section>
            )}

            {(activeTab === 'all' || activeTab === 'community') && (results.userContent.length > 0 || results.userComments.length > 0 || results.mentions.length > 0) && (
              <section className="usr-card p-4 sm:p-5">
                <div className="mb-4 flex items-center gap-2">
                  <AtSign className="h-4 w-4 text-teal-700" />
                  <div><h2 className="text-base font-black text-slate-900">Community activity</h2><p className="text-xs text-slate-500">Public posts, comments, and mentions connected to these people.</p></div>
                </div>
                <div className="space-y-3">
                  {results.userContent.map((item) => (
                    <div key={`${item.contentKind}-${item.id}`} className="border border-slate-100 bg-slate-50 p-3 transition hover:border-sky-200 hover:bg-teal-50">
                      <div className="flex items-center justify-between gap-2">
                        <Link href={item.href} className="min-w-0 flex-1">
                          <span className="text-[10px] font-bold uppercase tracking-[0.16em] text-sky-700">{item.contentKind === 'post' ? 'Public post' : item.contentKind}</span>
                          <p className="mt-1 text-sm font-bold text-slate-900">{item.title || item.content || item.description}</p>
                        </Link>
                        {isAuthenticated && <button type="button" onClick={(event) => toggleFollow(event, item.authorId)} disabled={followBusyId === item.authorId} className={`${styles.followButton} usr-press inline-flex shrink-0 items-center gap-1 rounded-full font-bold transition ${followingIds.has(item.authorId) ? 'bg-white text-slate-600 hover:bg-red-50 hover:text-red-600' : 'bg-teal-700 text-white hover:bg-teal-800'}`}>
                          {followingIds.has(item.authorId) ? <UserCheck className="h-2.5 w-2.5" /> : <UserPlus className="h-2.5 w-2.5" />}
                          {followingIds.has(item.authorId) ? 'Following' : 'Follow'}
                        </button>}
                      </div>
                      <p className="mt-1 text-[11px] text-slate-500">By {userNames.get(item.authorId) || 'Community member'}</p>
                      {item.excerpt && <p className="mt-1 line-clamp-2 text-xs text-slate-600">{item.excerpt}</p>}
                    </div>
                  ))}

                  {results.userComments.map((comment) => (
                    <Link key={`comment-${comment.id}`} href={getContentHref(comment.content_type, comment.content_id)} className="block border border-slate-100 bg-amber-50/60 p-3 transition hover:border-amber-200 hover:bg-amber-50">
                      <div className="flex items-center justify-between gap-2"><span className="text-[10px] font-bold uppercase tracking-[0.16em] text-amber-700">Comment</span><ExternalLink className="h-3.5 w-3.5 shrink-0 text-amber-600" /></div>
                      <p className="mt-1 line-clamp-2 text-sm text-slate-700">{comment.body}</p>
                      <p className="mt-1 text-[11px] text-slate-500">On {comment.content_type.replace('_', ' ')}</p>
                    </Link>
                  ))}

                  {results.mentions.map((mention) => (
                    <Link key={`mention-${mention.id}`} href={getContentHref(mention.content_type, mention.content_id)} className="block border border-slate-100 bg-violet-50/60 p-3 transition hover:border-violet-200 hover:bg-violet-50">
                      <div className="flex items-center justify-between gap-2"><span className="text-[10px] font-bold uppercase tracking-[0.16em] text-violet-700">Mentioned or tagged</span><AtSign className="h-3.5 w-3.5 shrink-0 text-violet-600" /></div>
                      <p className="mt-1 text-sm font-bold text-slate-800">{mention.mention_text || `Mentioned in a ${mention.content_type.replace('_', ' ')}`}</p>
                    </Link>
                  ))}
                </div>
              </section>
            )}

            {/* Spots */}
            {(activeTab === 'all' || activeTab === 'spots') && results.spots.length > 0 && (
              <section>
                <h2 className="mb-3 flex items-center gap-2 text-xs font-black uppercase tracking-[0.16em] text-teal-700">
                  <MapPin className="h-4 w-4" />
                  Destinations ({results.spots.length})
                </h2>
                <div className="usr-card space-y-1.5 p-1.5">
                  {results.spots.slice(0, activeTab === 'all' ? 4 : undefined).map((spot) => (
                    <Link
                      key={spot.id}
                      href={`/info/visitor/tourist-spots/${spot.id}`}
                      className="usr-list-row group"
                    >
                      <img
                        src={getImage(spot)}
                        alt={spot.name}
                        className="h-20 w-24 flex-shrink-0 object-cover"
                      />
                      <div className="min-w-0">
                        <h3 className="text-sm font-bold text-slate-900 group-hover:text-teal-700">{spot.name}</h3>
                        {spot.location && (
                          <p className="mt-1 text-xs text-slate-500 flex items-center gap-1">
                            <MapPin className="h-3 w-3 flex-shrink-0" />
                            {spot.location}
                          </p>
                        )}
                        <p className="mt-1 text-xs text-slate-600">{spot.description}</p>
                      </div>
                    </Link>
                  ))}
                </div>
              </section>
            )}

            {/* Events */}
            {(activeTab === 'all' || activeTab === 'events') && results.events.length > 0 && (
              <section>
                <h2 className="mb-3 flex items-center gap-2 text-xs font-black uppercase tracking-[0.16em] text-teal-700">
                  <CalendarDays className="h-4 w-4" />
                  Events ({results.events.length})
                </h2>
                <div className="usr-card space-y-1.5 p-1.5">
                  {results.events.slice(0, activeTab === 'all' ? 4 : undefined).map((event) => (
                    <div key={event.id} className="usr-list-row group">
                      <Link href={`/info/visitor/events/${event.id}`} className="flex min-w-0 flex-1 items-center gap-3">
                        {event.featured_image ? (
                          <img
                            src={event.featured_image}
                            alt={event.title}
                            className="h-20 w-24 flex-shrink-0 rounded-xl object-cover"
                          />
                        ) : (
                          <div className="flex h-20 w-24 flex-shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-sky-100 to-emerald-100">
                            <CalendarDays className="h-8 w-8 text-sky-400" />
                          </div>
                        )}
                        <div className="min-w-0">
                          <h3 className="text-sm font-bold text-slate-900 group-hover:text-teal-700">{event.title}</h3>
                          {getAuthor(event.created_by) && <p className="mt-1 text-[11px] text-slate-500">By {getAuthor(event.created_by).full_name || 'Community member'}</p>}
                          <p className="mt-1 text-xs text-slate-500">{formatDate(event.start_date)}</p>
                          {event.location && (
                            <p className="mt-1 text-xs text-slate-500 flex items-center gap-1">
                              <MapPin className="h-3 w-3 flex-shrink-0" />
                              {event.location}
                            </p>
                          )}
                        </div>
                      </Link>
                      {renderFollowButton(event.created_by)}
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Blogs */}
            {(activeTab === 'all' || activeTab === 'blogs') && results.blogs.length > 0 && (
              <section>
                <h2 className={`mb-3 flex items-center gap-2 text-xs font-black uppercase tracking-[0.16em] text-teal-700 ${isVisitorBlogDirectory ? styles.blogResultsHeading : ''}`}>
                  <Newspaper className="h-4 w-4" />
                  {isVisitorBlogDirectory ? 'Stories' : 'Blogs'} ({blogResultCount})
                </h2>
                <div className={isVisitorBlogDirectory ? `${styles.blogCardGrid} ${styles.blogResultsGrid}` : 'usr-card space-y-1.5 p-1.5'}>
                  {visibleBlogs.map((blog, index) => {
                    const blogImage = getBlogImage(blog)
                    const author = getAuthor(blog.created_by)
                    return (
                      <div
                        key={blog.id}
                        style={isVisitorBlogDirectory ? { animationDelay: `${index * 70}ms` } : undefined}
                        className={`usr-list-row group ${isVisitorBlogDirectory ? styles.blogCard : ''}`}
                      >
                        <Link
                          href={`/info/visitor/blog/${blog.id}`}
                          className={`flex min-w-0 flex-1 items-center gap-3 ${isVisitorBlogDirectory ? styles.blogCardLink : ''}`}
                        >
                          {(blogImage || isVisitorBlogDirectory) && (
                            <div className={isVisitorBlogDirectory ? styles.blogCardImageWrap : ''}>
                              <img
                                src={blogImage || defaultSpotImage}
                                alt={blog.title}
                                className={isVisitorBlogDirectory ? styles.blogCardImage : 'h-20 w-24 flex-shrink-0 rounded-xl object-cover'}
                              />
                              {isVisitorBlogDirectory && (
                                <div className={styles.blogCardImageOverlay} />
                              )}
                            </div>
                          )}
                          <div className={`min-w-0 ${isVisitorBlogDirectory ? styles.blogCardCopy : ''}`}>
                            <h3 className={`text-sm font-bold text-slate-900 group-hover:text-teal-700 ${isVisitorBlogDirectory ? styles.blogCardTitle : ''}`}>{blog.title}</h3>
                            {isVisitorBlogDirectory ? (
                              <div className={styles.blogCardAuthorRow}>
                                <span className={styles.blogCardAvatar}>
                                  {author?.profile_image_url
                                    ? <img src={author.profile_image_url} alt="" />
                                    : <UserRound aria-hidden="true" />}
                                </span>
                                <span className={styles.blogCardAuthor}>
                                  <strong>{author?.full_name || 'Community member'}</strong>
                                  {blog.published_at || blog.created_at
                                    ? <small>{formatDate(blog.published_at || blog.created_at)}</small>
                                    : null}
                                </span>
                              </div>
                            ) : (
                              author && <p className="mt-1 text-[11px] text-slate-500">By {author.full_name || 'Community member'}</p>
                            )}
                            {blog.excerpt && <p className={`mt-1 text-xs text-slate-600 ${isVisitorBlogDirectory ? styles.blogCardExcerpt : ''}`}>{blog.excerpt}</p>}
                            <p className={`mt-1 text-[10px] font-semibold uppercase tracking-wide text-teal-700 ${isVisitorBlogDirectory ? styles.blogCardCategory : ''}`}>
                              {blog.category || 'Blog'}
                            </p>
                            {isVisitorBlogDirectory && (
                              <div className={styles.blogCardEngagement}>
                                <span><Heart aria-hidden="true" />{Number(blog.likes || 0).toLocaleString()}</span>
                                <span><MessageSquare aria-hidden="true" />{Number(blog.comments_count || 0).toLocaleString()}</span>
                                <span><Eye aria-hidden="true" />{Number(blog.views || 0).toLocaleString()}</span>
                              </div>
                            )}
                          </div>
                        </Link>
                        {renderFollowButton(blog.created_by)}
                      </div>
                    )
                  })}
                </div>
                {shouldPaginateBlogs && (
                  <VisitorPagination
                    page={currentBlogPage}
                    totalItems={blogResultCount}
                    pageSize={BLOGS_PAGE_SIZE}
                    onPageChange={setBlogPage}
                    itemLabel="blogs"
                  />
                )}
              </section>
            )}

            {/* Forum Threads */}
            {(activeTab === 'all' || activeTab === 'threads') && results.threads.length > 0 && (
              <section>
                <h2 className="mb-3 flex items-center gap-2 text-xs font-black uppercase tracking-[0.16em] text-teal-700">
                  <MessageSquare className="h-4 w-4" />
                  Forum Discussions ({results.threads.length})
                </h2>
                <div className="usr-card space-y-1.5 p-1.5">
                  {results.threads.slice(0, activeTab === 'all' ? 4 : undefined).map((thread) => (
                    <div
                      key={thread.id}
                      className="rounded-2xl border border-slate-200 bg-white p-4 transition hover:border-teal-300"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <Link href={`/info/visitor/forum/${thread.id}`} className="min-w-0 flex-1">
                          <h3 className="text-sm font-bold text-slate-900 hover:text-teal-700">{thread.title}</h3>
                          {getAuthor(thread.created_by) && <p className="mt-1 text-[11px] text-slate-500">By {getAuthor(thread.created_by).full_name || 'Community member'}</p>}
                        </Link>
                        {renderFollowButton(thread.created_by)}
                      </div>
                      <p className="mt-1 text-xs text-slate-600">{thread.content}</p>
                      <div className="mt-2 flex items-center gap-3 text-[10px] text-slate-500">
                        <span>{formatDate(thread.last_activity_at || thread.created_at)}</span>
                        <span className="flex items-center gap-1">
                          <MessageSquare className="h-3 w-3" />
                          {thread.reply_count || 0} replies
                        </span>
                      </div>
                      {results.forumComments.filter((comment) => comment.content_id === thread.id).map((comment) => (
                        <Link key={comment.id} href={`/info/visitor/forum/${thread.id}#comment-${comment.id}`} className="mt-3 block border-l-2 border-emerald-300 bg-emerald-50/60 px-3 py-2.5 hover:bg-emerald-50">
                          <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-emerald-700">Related comment</p>
                          <p className="mt-1 text-xs leading-5 text-slate-700">{comment.body}</p>
                          <p className="mt-1 text-[10px] text-slate-500">By {comment.info_users?.full_name || 'Community member'}</p>
                        </Link>
                      ))}
                    </div>
                  ))}
                </div>
              </section>
            )}
          </div>
        )}
      </div>
    </main>
  )
}

function SearchPageSkeleton() {
  return (
    <main className={`tourism-shell usr-section-page usr-search min-h-screen text-slate-900 ${styles.searchPage}`}>
      <UserTopHeader />
      <div className="usr-section-container mx-auto max-w-5xl space-y-5 px-3 pb-12 pt-6 sm:px-4 lg:px-6">
        <div role="status" aria-live="polite" className="space-y-5">
          <span className="sr-only">Loading search page</span>
          <section aria-hidden="true" className="usr-card space-y-4 p-5 sm:p-6">
            <div className="usr-section-skeleton h-3 w-28 rounded-full" />
            <div className="usr-section-skeleton h-8 w-40 rounded-lg" />
            <div className="usr-section-skeleton h-3 w-full max-w-xl rounded-full" />
            <div className="usr-section-skeleton h-3 w-4/5 max-w-lg rounded-full" />
          </section>

          <section aria-hidden="true" className="usr-card flex items-center gap-3 p-3 sm:p-4">
            <div className="usr-section-skeleton h-11 flex-1 rounded-full" />
            <div className="usr-section-skeleton h-11 w-11 shrink-0 rounded-full" />
          </section>

          <div aria-hidden="true" className="usr-section-tabs">
            {[0, 1, 2, 3].map((item) => (
              <div key={item} className="usr-section-skeleton h-9 w-20 shrink-0 rounded-full" />
            ))}
          </div>

          <div aria-hidden="true" className="space-y-4">
            {[0, 1, 2].map((item) => (
              <article key={item} className="usr-card flex gap-4 p-4 sm:p-5">
                <div className="usr-section-skeleton h-24 w-24 shrink-0 rounded-xl sm:h-32 sm:w-40" />
                <div className="min-w-0 flex-1 space-y-3 py-1">
                  <div className="usr-section-skeleton h-3 w-24 rounded-full" />
                  <div className="usr-section-skeleton h-5 w-3/4 rounded-full" />
                  <div className="usr-section-skeleton h-3 w-full rounded-full" />
                  <div className="usr-section-skeleton h-3 w-4/5 rounded-full" />
                </div>
              </article>
            ))}
          </div>
        </div>
      </div>
    </main>
  )
}

export default function SearchPage() {
  return (
    <Suspense fallback={<SearchPageSkeleton />}>
      <SearchContent />
    </Suspense>
  )
}