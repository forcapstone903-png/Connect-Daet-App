'use client'

import { Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import Link from 'next/link'
import Form from 'next/form'
import { usePathname, useRouter } from 'next/navigation'
import { Archive, Bell, BellRing, CalendarDays, ChevronLeft, FilePenLine, Heart, LogOut, Mail, Menu, MessageCircle, MessageSquare, Megaphone, Moon, Newspaper, Search, Settings, ShieldAlert, Sparkles, Sun, Trophy, UserRound } from 'lucide-react'
import { getStoredSessionObject } from '@/lib/authCookies'
import { performLogout } from '@/lib/clientLogout'
import { getCacheKey, invalidateCache } from '@/lib/cache'
import ConfirmationModal from '@/app/(subsystems)/info/components/ConfirmationModal'
import AppearanceSection from '@/app/(subsystems)/info/user/settings/_components/AppearanceSection'
import MobileNav from '@/app/(subsystems)/info/components/user/MobileNav'
import UserProfileLink from '@/app/(subsystems)/info/components/user/UserProfileLink'
import { useUserSettings } from '@/components/UserSettingsProvider'
import { useUserSearchSuggestions } from '@/lib/useUserSearchSuggestions'

function getStoredIdentity() {
  const session = getStoredSessionObject()
  return {
    name: session?.user_name || session?.full_name || session?.user_email?.split('@')[0] || '',
    avatarUrl: session?.avatar_url || session?.profile_image_url || '',
  }
}

function getInitials(name = '') {
  return (name || 'U').split(' ').filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase() || '').join('') || 'U'
}

function formatNotificationTime(value) {
  const timestamp = new Date(value).getTime()
  if (!Number.isFinite(timestamp)) return ''

  const seconds = Math.max(0, Math.floor((Date.now() - timestamp) / 1000))
  if (seconds < 60) return 'Just now'
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`
  return `${Math.floor(seconds / 86400)}d ago`
}

function getNotificationTypeLabel(type) {
  return String(type || 'notification')
    .replace(/[_-]+/g, ' ')
    .replace(/\b\w/g, (letter) => letter.toUpperCase())
}

function getNotificationTypeIcon(type) {
  const normalizedType = String(type || '').toLowerCase()
  if (normalizedType.includes('alert') || normalizedType === 'warning' || normalizedType === 'error') return ShieldAlert
  if (normalizedType.includes('event')) return CalendarDays
  if (normalizedType.includes('announcement')) return Megaphone
  if (normalizedType.includes('comment') || normalizedType.includes('reply') || normalizedType.includes('forum')) return MessageSquare
  if (normalizedType.includes('like') || normalizedType.includes('reaction')) return Heart
  if (normalizedType.includes('message') || normalizedType.includes('inquiry')) return Mail
  if (normalizedType.includes('follow')) return UserRound
  if (normalizedType.includes('activity')) return BellRing
  return Bell
}

function getMobileNavigationTitle(pathname) {
  const path = pathname.replace(/\/+$/, '') || '/'
  const titles = {
    '/info/user/announcements': 'Announcements',
    '/info/user/blog-submissions': 'My contents',
    '/info/user/drafts': 'Drafts',
    '/info/user/events': 'Events',
    '/info/user/feedback': 'Feedback',
    '/info/user/forums': 'Forums',
    '/info/user/messaging': 'Messages',
    '/info/user/messaging/archived': 'Archived messages',
    '/info/user/notifications': 'Notifications',
    '/info/user/events/calendar': 'Event Calendar',
    '/info/user/profile': 'Profile',
    '/info/user/profile/archive': 'Archive',
    '/info/user/profile/connections': 'Connections',
    '/info/user/profile/edit': 'Edit profile',
    '/info/user/rewards': 'Rewards',
    '/info/user/saved': 'Saved items',
    '/info/user/search': 'Search',
    '/info/user/settings': 'Settings',
    '/info/user/tourist-spots': 'Places',
    '/info/visitor/events': 'Events',
    '/info/visitor/forum': 'Forums',
    '/info/visitor/search': 'Search',
    '/info/visitor/tourist-spots': 'Places',
    '/info/visitor/alerts': 'Alerts',
  }
  if (titles[path]) return titles[path]
  if (/^\/info\/user\/blogs\/new$/.test(path)) return 'Create post'
  if (/^\/info\/user\/blogs\/[^/]+\/edit$/.test(path)) return 'Edit post'
  if (/^\/info\/user\/blogs\/[^/]+$/.test(path) || /^\/info\/visitor\/blog\/[^/]+$/.test(path)) return 'Blog post'
  if (/^\/info\/user\/tourist-spots\/[^/]+$/.test(path)) return 'Place'
  if (/^\/info\/user\/forums\/[^/]+$/.test(path) || /^\/info\/visitor\/forum\/[^/]+$/.test(path)) return 'Forum'
  if (/^\/info\/user\/events\/[^/]+$/.test(path) || /^\/info\/visitor\/events\/[^/]+$/.test(path)) return 'Event'
  if (/^\/info\/visitor\/tourist-spots\/[^/]+$/.test(path)) return 'Place'
  if (/^\/info\/visitor\/alerts\/[^/]+$/.test(path)) return 'Alert'
  if (/^\/info\/user\/posts\/[^/]+$/.test(path)) return 'Post'
  if (/^\/info\/user\/profile\/[^/]+$/.test(path)) return 'Profile'
  if (/^\/info\/user\/messaging\/[^/]+\/pinned$/.test(path)) return 'Pinned messages'
  if (/^\/info\/user\/messaging\/[^/]+$/.test(path)) return 'Conversation'
  if (/^\/info\/user\/announcements\/[^/]+$/.test(path)) return 'Announcement'
  return 'Connect Daet'
}

function getMobileBackHref(pathname) {
  const path = pathname.replace(/\/+$/, '') || '/'
  if (path === '/info/visitor/search') return '/info/visitor'
  if (path.startsWith('/info/visitor/events/')) return '/info/visitor/events'
  if (path.startsWith('/info/visitor/tourist-spots/')) return '/info/visitor/tourist-spots'
  if (path.startsWith('/info/visitor/alerts/')) return '/info/visitor/alerts'
  if (path.startsWith('/info/visitor/forum/')) return '/info/visitor/forum'
  if (path.startsWith('/info/visitor/blog/')) return '/info/visitor'
  if (path.startsWith('/info/visitor/')) return '/info/visitor'
  if (/^\/info\/user\/messaging\/[^/]+\/pinned$/.test(path)) return path.replace(/\/pinned$/, '')
  if (path.startsWith('/info/user/messaging/')) return '/info/user/messaging'
  if (path.startsWith('/info/user/profile/')) return '/info/user/profile'
  if (path !== '/info/user/events/calendar' && /^\/info\/user\/events\/[^/]+$/.test(path)) return '/info/user/events'
  if (/^\/info\/user\/forums\/[^/]+$/.test(path)) return '/info/user/forums'
  if (/^\/info\/user\/tourist-spots\/[^/]+$/.test(path)) return '/info/user/tourist-spots'
  if (/^\/info\/user\/blogs\/[^/]+\/edit$/.test(path)) return path.replace(/\/edit$/, '')
  return '/info/user/dashboard'
}

export default function UserTopHeader({
  detailMode = false,
  showMobileHeader = true,
  spacer = true,
  homeHref = '/info/user/dashboard',
  standaloneNavigation = false,
  desktopOnly = false,
  mobileOnly = false,
  edgeToEdgeMobile = false,
  showDesktopNavigationToggle = true,
  showDesktopMessages = false,
  mobileHeaderAction = null,
}) {
  const { settings, resolvedTheme, t, updateSettings } = useUserSettings()
  const pathname = usePathname()
  const router = useRouter()
  const isMobileHome = pathname === '/info/user/dashboard' || pathname === '/info/user' || pathname === '/info/visitor'
  const isMobileInbox = pathname === '/info/user/messaging'
  const mobileNavigationTitle = getMobileNavigationTitle(pathname)
  const mobileBackHref = getMobileBackHref(pathname)
  const [unreadAlerts, setUnreadAlerts] = useState(0)
  const [unreadMessages, setUnreadMessages] = useState(0)
  const [userPoints, setUserPoints] = useState(() => Number(getStoredSessionObject()?.points) || 0)
  const [desktopNotifications, setDesktopNotifications] = useState([])
  const [desktopNotificationsOpen, setDesktopNotificationsOpen] = useState(false)
  const [desktopNotificationsLoading, setDesktopNotificationsLoading] = useState(false)
  const [desktopNotificationsError, setDesktopNotificationsError] = useState('')
  const [desktopNotificationsRefreshKey, setDesktopNotificationsRefreshKey] = useState(0)
  const [markingAllNotificationsRead, setMarkingAllNotificationsRead] = useState(false)
  const [desktopSearchQuery, setDesktopSearchQuery] = useState('')
  const [desktopSearchFocused, setDesktopSearchFocused] = useState(false)
  const { users: suggestedUsers, loading: suggestedUsersLoading } = useUserSearchSuggestions(desktopSearchQuery, desktopSearchFocused)
  const [recentSearches, setRecentSearches] = useState(() => {
    try {
      const searches = JSON.parse(window.localStorage.getItem('daet_recent_searches') || '[]')
      return Array.isArray(searches) ? searches.filter((search) => typeof search === 'string').slice(0, 5) : []
    } catch {
      return []
    }
  })
  const [identity, setIdentity] = useState({ name: '', avatarUrl: '' })
  const [profileMenuOpen, setProfileMenuOpen] = useState(false)
  const [appearanceOpen, setAppearanceOpen] = useState(false)
  const [appearanceDraft, setAppearanceDraft] = useState(null)
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false)
  const [loggingOut, setLoggingOut] = useState(false)
  const desktopProfileMenuRef = useRef(null)
  const desktopNotificationsRef = useRef(null)
  const notificationCountRevisionRef = useRef(0)
  const desktopSearchInputRef = useRef(null)
  const appearanceTriggerRef = useRef(null)
  const appearanceDialogRef = useRef(null)

  const openAppearance = useCallback((event) => {
    const menu = event.currentTarget.closest('[role="menu"]')
    appearanceTriggerRef.current = menu?.parentElement?.querySelector('button[aria-haspopup="menu"]') || event.currentTarget
    setAppearanceDraft({
      theme: settings.theme,
      reduceMotion: settings.reduceMotion,
    })
    setProfileMenuOpen(false)
    setAppearanceOpen(true)
  }, [settings.theme, settings.reduceMotion])

  const closeAppearance = useCallback(() => {
    setAppearanceOpen(false)
  }, [])

  const applyAppearance = useCallback(() => {
    if (appearanceDraft) updateSettings(appearanceDraft)
    setAppearanceOpen(false)
  }, [appearanceDraft, updateSettings])

  useEffect(() => {
    if (!appearanceOpen) return undefined

    const trigger = appearanceTriggerRef.current
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        closeAppearance()
        return
      }

      if (event.key !== 'Tab') return
      const focusable = appearanceDialogRef.current?.querySelectorAll(
        'button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])'
      )
      if (!focusable?.length) return

      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    appearanceDialogRef.current?.querySelector('button')?.focus()

    return () => {
      document.body.style.overflow = previousOverflow
      window.removeEventListener('keydown', handleKeyDown)
      trigger?.focus()
    }
  }, [appearanceOpen, closeAppearance])

  const saveRecentSearch = (value) => {
    const search = value.trim()
    if (!search) return

    const searches = [search, ...recentSearches.filter((recent) => recent.toLowerCase() !== search.toLowerCase())].slice(0, 5)
    setRecentSearches(searches)
    try {
      window.localStorage.setItem('daet_recent_searches', JSON.stringify(searches))
      window.dispatchEvent(new CustomEvent('daet-recent-searches-updated', { detail: { searches } }))
    } catch (error) {
      console.error('Unable to save recent search:', error)
    }
  }

  const clearRecentSearches = () => {
    try {
      window.localStorage.removeItem('daet_recent_searches')
      setRecentSearches([])
      window.dispatchEvent(new CustomEvent('daet-recent-searches-updated', { detail: { searches: [] } }))
    } catch (error) {
      console.error('Unable to clear recent searches:', error)
    }
  }

  const selectDesktopSearch = (value) => {
    const search = value.trim()
    if (!search) return

    saveRecentSearch(search)
    setDesktopSearchQuery(search)
    setDesktopSearchFocused(false)
    if (desktopSearchInputRef.current) desktopSearchInputRef.current.value = search
    const searchPath = pathname === '/info/visitor' || pathname.startsWith('/info/visitor/')
      ? '/info/visitor/search'
      : '/info/user/search'
    if (pathname === searchPath) {
      window.dispatchEvent(new CustomEvent('daet-search-input', { detail: { query: search } }))
    } else {
      router.push(`${searchPath}?q=${encodeURIComponent(search)}`)
    }
  }

  const matchingRecentSearches = recentSearches
    .filter((search) => !desktopSearchQuery.trim() || search.toLowerCase().includes(desktopSearchQuery.trim().toLowerCase()))
    .slice(0, 4)
  const hasExactRecentSearch = recentSearches.some((search) => search.toLowerCase() === desktopSearchQuery.trim().toLowerCase())

  useEffect(() => {
    const input = desktopSearchInputRef.current
    if (!input) return

    const query = pathname === '/info/visitor/search' || pathname === '/info/user/search'
      ? new URLSearchParams(window.location.search).get('q') || ''
      : ''
    if (input.value !== query) input.value = query
  }, [pathname])

  useEffect(() => {
    const handleRecentSearchesUpdate = (event) => {
      const searches = event.detail?.searches
      if (Array.isArray(searches)) setRecentSearches(searches)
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
    window.addEventListener('daet-recent-searches-updated', handleRecentSearchesUpdate)
    window.addEventListener('storage', handleStorage)
    return () => {
      window.removeEventListener('daet-recent-searches-updated', handleRecentSearchesUpdate)
      window.removeEventListener('storage', handleStorage)
    }
  }, [])

  useEffect(() => {
    const timer = window.setTimeout(() => setIdentity(getStoredIdentity()), 0)
    const handleIdentityUpdate = (event) => {
      setIdentity({
        name: event.detail?.name || '',
        avatarUrl: event.detail?.avatarUrl || '',
      })
    }
    window.addEventListener('daet-user-identity', handleIdentityUpdate)

    let active = true

    const loadUnreadAlerts = async () => {
      const requestRevision = notificationCountRevisionRef.current
      try {
        const response = await fetch('/info/api/notifications', { credentials: 'same-origin', cache: 'no-store' })
        const result = response.ok ? await response.json() : null
        if (active && requestRevision === notificationCountRevisionRef.current && result?.success) {
          const visibleUnreadCount = (result.notifications || []).filter((notification) => !notification.is_read).length
          const reportedUnreadCount = Number(result.unread_count)
          const unreadCount = result.unread_count != null && Number.isFinite(reportedUnreadCount)
            ? Math.max(reportedUnreadCount, visibleUnreadCount)
            : visibleUnreadCount
          setUnreadAlerts(unreadCount)
        }
      } catch {
        // Notifications are optional for the navigation shell.
      }
    }

    loadUnreadAlerts()
    const handleUpdate = (event) => {
      if (event?.detail?.refreshPreview) {
        if (desktopNotificationsOpen) setDesktopNotificationsRefreshKey((key) => key + 1)
        return
      }
      const count = Number(event?.detail?.unreadCount)
      if (Number.isFinite(count)) {
        notificationCountRevisionRef.current += 1
        setUnreadAlerts(count)
      }
      else void loadUnreadAlerts()
      if (desktopNotificationsOpen && !Number.isFinite(count)) {
        setDesktopNotificationsRefreshKey((key) => key + 1)
      }
    }
    window.addEventListener('daet-notifications-updated', handleUpdate)
    // MobileNav owns the polling loop for both counts on the user shell, so reuse
    // its values here instead of hitting /info/api/notifications twice.
    const handleSharedCounts = (event) => {
      const alerts = Number(event?.detail?.unreadAlerts)
      const messages = Number(event?.detail?.unreadMessages)
      if (Number.isFinite(alerts)) {
        notificationCountRevisionRef.current += 1
        setUnreadAlerts(alerts)
      }
      if (Number.isFinite(messages)) setUnreadMessages(messages)
    }
    const handlePointsUpdate = (event) => {
      const points = Number(event?.detail?.points)
      if (Number.isFinite(points)) setUserPoints(points)
    }
    window.addEventListener('daet-unread-counts', handleSharedCounts)
    window.addEventListener('daet-user-points-updated', handlePointsUpdate)
    return () => {
      active = false
      window.clearTimeout(timer)
      window.removeEventListener('daet-notifications-updated', handleUpdate)
      window.removeEventListener('daet-unread-counts', handleSharedCounts)
      window.removeEventListener('daet-user-points-updated', handlePointsUpdate)
      window.removeEventListener('daet-user-identity', handleIdentityUpdate)
    }
  }, [desktopNotificationsOpen])

  const markAllDesktopNotificationsRead = async ({ force = false, refreshAfter = false } = {}) => {
    if ((!force && !unreadAlerts) || markingAllNotificationsRead) return
    setMarkingAllNotificationsRead(true)
    setDesktopNotificationsError('')
    try {
      const response = await fetch('/info/api/notifications', {
        method: 'PATCH',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ markAllRead: true }),
      })
      const result = await response.json().catch(() => ({}))
      if (!response.ok || !result.success) {
        throw new Error(result.message || 'Unable to mark notifications as read.')
      }
      const session = getStoredSessionObject()
      const userId = session?.user_id || session?.id || session?.userId || session?.sub
      if (userId) invalidateCache(getCacheKey('notifications', 'user', userId))
      notificationCountRevisionRef.current += 1
      setDesktopNotifications((previous) => previous.map((item) => ({ ...item, is_read: true })))
      setUnreadAlerts(0)
      window.dispatchEvent(new CustomEvent('daet-notifications-updated', {
        detail: { unreadCount: 0, markAllRead: true },
      }))
      if (refreshAfter || desktopNotificationsOpen) {
        setDesktopNotificationsRefreshKey((key) => key + 1)
      }
    } catch (error) {
      console.error('Mark all notifications read failed:', error)
      setDesktopNotificationsError('Could not update notifications. Please try again.')
    } finally {
      setMarkingAllNotificationsRead(false)
    }
  }

  useEffect(() => {
    if (!desktopNotificationsOpen) return undefined

    const controller = new AbortController()
    let active = true
    const requestRevision = notificationCountRevisionRef.current
    const loadNotifications = async () => {
      setDesktopNotificationsLoading(true)
      setDesktopNotificationsError('')
      try {
        const response = await fetch('/info/api/notifications', {
          credentials: 'same-origin',
          cache: 'no-store',
          signal: controller.signal,
        })
        const result = await response.json().catch(() => ({}))
        if (!response.ok || !result.success) {
          throw new Error(result.message || 'Unable to load notifications.')
        }

        if (!active || requestRevision !== notificationCountRevisionRef.current) return
        const notifications = Array.isArray(result.notifications) ? result.notifications : []
        setDesktopNotifications(notifications.slice(0, 5))
        const visibleUnreadCount = notifications.filter((notification) => !notification.is_read).length
        const reportedUnreadCount = Number(result.unread_count)
        const unreadCount = result.unread_count != null && Number.isFinite(reportedUnreadCount)
          ? Math.max(reportedUnreadCount, visibleUnreadCount)
          : visibleUnreadCount
        setUnreadAlerts(unreadCount)
      } catch (error) {
        if (!active || requestRevision !== notificationCountRevisionRef.current || error.name === 'AbortError') return
        console.error('Desktop notifications fetch failed:', error)
        setDesktopNotificationsError('Notifications could not be loaded. Please try again.')
      } finally {
        if (active && requestRevision === notificationCountRevisionRef.current) {
          setDesktopNotificationsLoading(false)
        }
      }
    }

    void loadNotifications()
    return () => {
      active = false
      controller.abort()
    }
  }, [desktopNotificationsOpen, desktopNotificationsRefreshKey])

  useEffect(() => {
    if (!desktopNotificationsOpen && !profileMenuOpen) return undefined

    const closeOnOutsideClick = (event) => {
      if (
        desktopNotificationsOpen
        && !desktopNotificationsRef.current?.contains(event.target)
      ) setDesktopNotificationsOpen(false)
      if (
        profileMenuOpen
        && !desktopProfileMenuRef.current?.contains(event.target)
      ) setProfileMenuOpen(false)
    }
    const closeOnEscape = (event) => {
      if (event.key === 'Escape') {
        setDesktopNotificationsOpen(false)
        setProfileMenuOpen(false)
      }
    }
    document.addEventListener('mousedown', closeOnOutsideClick)
    document.addEventListener('keydown', closeOnEscape)
    return () => {
      document.removeEventListener('mousedown', closeOnOutsideClick)
      document.removeEventListener('keydown', closeOnEscape)
    }
  }, [desktopNotificationsOpen, profileMenuOpen])

  useEffect(() => {
    if (!profileMenuOpen) return undefined

    const closeOnOutsideClick = (event) => {
      if (!desktopProfileMenuRef.current?.contains(event.target)) setProfileMenuOpen(false)
    }
    const closeOnEscape = (event) => {
      if (event.key === 'Escape') setProfileMenuOpen(false)
    }
    document.addEventListener('mousedown', closeOnOutsideClick)
    document.addEventListener('keydown', closeOnEscape)
    return () => {
      document.removeEventListener('mousedown', closeOnOutsideClick)
      document.removeEventListener('keydown', closeOnEscape)
    }
  }, [profileMenuOpen])

  const handleLogout = async () => {
    setLoggingOut(true)
    try {
      await performLogout()
    } catch (error) {
      console.error('Logout failed:', error)
    } finally {
      window.location.assign('/info/login')
    }
  }

  return (
    <>
      {standaloneNavigation && !desktopOnly && (
        <Suspense fallback={null}>
          <MobileNav mobileOnly />
        </Suspense>
      )}
      {!mobileOnly && <header className="usr-desktop-header fixed inset-x-0 top-0 z-50 hidden h-16 items-center gap-5 border-b border-white/10 bg-[#171717] px-6 text-slate-100 shadow-sm lg:flex">
        {showDesktopNavigationToggle && (
          <button
            type="button"
            onClick={() => window.dispatchEvent(new CustomEvent('daet-toggle-desktop-navigation'))}
            aria-label="Toggle navigation"
            className="usr-press flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-slate-300 transition hover:bg-white/10 hover:text-white"
          >
            <Menu className="h-5 w-5" />
          </button>
        )}
        <Link href={homeHref} className="usr-desktop-header-brand usr-press flex shrink-0 items-center gap-2">
          <img src="/logo.png" alt="" className="h-10 w-8 shrink-0 object-contain" />
          <span className="min-w-0 text-left">
            <span className="usr-desktop-header-brand-title block text-[20px] font-extrabold leading-none tracking-tight">
              Connect <span className="text-sky-400">Daet</span>
            </span>
          </span>
        </Link>
        <Form
          action="/info/visitor/search"
          autoComplete="off"
          onSubmit={(event) => {
            event.preventDefault()
            selectDesktopSearch(desktopSearchInputRef.current?.value || '')
          }}
          className="absolute left-1/2 z-[60] flex h-11 w-[min(520px,calc(100vw-800px))] -translate-x-1/2 items-center gap-3 rounded-full bg-white/[0.07] px-4 text-slate-300 transition focus-within:bg-white/10"
        >
          <Search className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
          <input
            ref={desktopSearchInputRef}
            type="search"
            name="q"
            autoComplete="off"
            aria-label={t('common.search')}
            placeholder={t('common.search')}
            onFocus={(event) => {
              setDesktopSearchQuery(event.currentTarget.value)
              setDesktopSearchFocused(true)
            }}
            onBlur={() => setDesktopSearchFocused(false)}
            onChange={(event) => {
              setDesktopSearchQuery(event.target.value)
              setDesktopSearchFocused(true)
              window.dispatchEvent(new CustomEvent('daet-search-input', {
                detail: { query: event.target.value },
              }))
            }}
            className="min-w-0 flex-1 border-0 bg-transparent text-sm text-white outline-none placeholder:text-slate-400 focus:ring-0"
          />
          {desktopSearchFocused && (
            <div className="desktop-search-suggestions absolute left-0 right-0 top-[calc(100%+0.65rem)] overflow-hidden rounded-2xl border p-2 shadow-xl" aria-label="Search suggestions">
              {matchingRecentSearches.length > 0 && (
                <>
                  <div className="flex items-center justify-between gap-3 px-3 py-2">
                    <p className="text-[10px] font-bold uppercase tracking-[0.16em] opacity-60">Recent searches</p>
                    <button type="button" onMouseDown={(event) => event.preventDefault()} onClick={clearRecentSearches} className="desktop-search-reset text-[10px] font-bold transition">Reset</button>
                  </div>
                  {matchingRecentSearches.map((search) => (
                    <button
                      key={search}
                      type="button"
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => selectDesktopSearch(search)}
                      className="desktop-search-suggestion flex min-h-10 w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-sm font-medium transition"
                    >
                      <Search className="h-4 w-4 shrink-0 opacity-60" aria-hidden="true" />
                      <span className="truncate">{search}</span>
                    </button>
                  ))}
                </>
              )}
              {desktopSearchQuery.trim().length >= 2 && (
                <div className="desktop-people-suggestions">
                  <p className="px-3 py-2 text-[10px] font-bold uppercase tracking-[0.16em] opacity-60">People</p>
                  {suggestedUsers.map((user) => (
                    <UserProfileLink
                      key={user.id}
                      user={user}
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => setDesktopSearchFocused(false)}
                      className="desktop-search-suggestion flex min-h-11 items-center gap-3 rounded-xl px-3 py-2 text-sm transition"
                    >
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-full bg-slate-100 text-slate-500">
                        {user.profile_image_url
                          ? <img src={user.profile_image_url} alt="" className="h-full w-full object-cover" />
                          : <UserRound className="h-4 w-4" aria-hidden="true" />}
                      </span>
                      <span className="min-w-0 flex-1 truncate font-medium">{user.full_name}</span>
                      <span className="shrink-0 text-[10px] opacity-60">Person</span>
                    </UserProfileLink>
                  ))}
                  {suggestedUsersLoading && (
                    <div role="status" aria-label="Finding people" className="space-y-3 px-3 py-2">
                      {[0, 1, 2].map((item) => (
                        <div key={item} className="flex items-center gap-3" aria-hidden="true">
                          <div className="h-9 w-9 shrink-0 animate-pulse rounded-full bg-slate-200" />
                          <div className="flex-1 space-y-2">
                            <div className="h-3 w-3/4 animate-pulse rounded-full bg-slate-200" />
                            <div className="h-2.5 w-1/2 animate-pulse rounded-full bg-slate-100" />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                  {!suggestedUsersLoading && !suggestedUsers.length && <p className="px-3 py-2 text-xs opacity-60">No matching people found.</p>}
                </div>
              )}
              {desktopSearchQuery.trim() && !hasExactRecentSearch && (
                <button
                  type="button"
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => selectDesktopSearch(desktopSearchQuery)}
                  className="desktop-search-suggestion flex min-h-10 w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-sm font-semibold transition"
                >
                  <Search className="h-4 w-4 shrink-0 opacity-60" aria-hidden="true" />
                  <span className="truncate">Search for “{desktopSearchQuery.trim()}”</span>
                </button>
              )}
            </div>
          )}
        </Form>
        <div className="ml-auto flex shrink-0 items-center gap-5">
          {showDesktopMessages && (
            <Link
              href="/info/user/messaging"
              aria-label={unreadMessages > 0 ? `${t('common.messages')}, ${unreadMessages} unread` : t('common.messages')}
              title={t('common.messages')}
              className="usr-notification-trigger usr-press relative flex h-10 w-10 items-center justify-center rounded-full text-slate-300 transition hover:bg-white/10 hover:text-white"
            >
              <MessageCircle className={`h-5 w-5 ${unreadMessages > 0 ? 'text-sky-300' : ''}`} aria-hidden="true" />
              {unreadMessages > 0 && (
                <span className="usr-badge absolute right-0 top-0 z-10 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold leading-none text-white">
                  {unreadMessages > 99 ? '99+' : unreadMessages}
                </span>
              )}
            </Link>
          )}
          <div className="relative" ref={desktopNotificationsRef}>
            <button
              type="button"
              onClick={() => {
                const shouldOpen = !desktopNotificationsOpen
                setDesktopNotificationsOpen(shouldOpen)
                if (shouldOpen) {
                  void markAllDesktopNotificationsRead({ force: true, refreshAfter: true })
                }
              }}
              aria-haspopup="dialog"
              aria-expanded={desktopNotificationsOpen}
              aria-controls="desktop-notifications-popover"
              aria-label={unreadAlerts > 0
                ? `${t('common.notifications')}, ${unreadAlerts} unread`
                : t('common.notifications')}
              title={unreadAlerts > 0
                ? `${t('common.notifications')}, ${unreadAlerts} unread`
                : t('common.notifications')}
              className="usr-notification-trigger usr-press relative flex h-10 w-10 items-center justify-center rounded-full text-slate-300 transition hover:bg-white/10 hover:text-white"
            >
              <Bell className={`h-5 w-5 ${unreadAlerts > 0 ? 'text-sky-300' : ''}`} />
              {unreadAlerts > 0 && (
                <span className="usr-desktop-notification-count usr-badge absolute right-0 top-0 z-10 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold leading-none text-white ring-2 ring-[#171717]">
                  {unreadAlerts > 99 ? '99+' : unreadAlerts}
                </span>
              )}
            </button>
            {desktopNotificationsOpen && (
              <section
                id="desktop-notifications-popover"
                role="dialog"
                aria-label={t('common.notifications')}
                className="usr-pop-in absolute right-0 top-[calc(100%+1rem)] z-[70] w-[min(450px,calc(100vw-24px))] overflow-hidden rounded-2xl border border-white/10 bg-[#1d1d1d] text-slate-100 shadow-2xl"
              >
                <h2 className="flex items-center justify-between gap-3 border-b border-white/10 px-5 py-4 text-sm font-semibold text-slate-200">
                  <span>{t('common.notifications')}</span>
                  <span className="flex items-center gap-3">
                    {unreadAlerts > 0 && (
                      <span className="rounded-full bg-red-600 px-2.5 py-1 text-[11px] font-bold leading-none text-white">
                        {unreadAlerts > 99 ? '99+' : unreadAlerts} unread
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => void markAllDesktopNotificationsRead()}
                      disabled={!unreadAlerts || markingAllNotificationsRead}
                      className="text-[11px] font-semibold text-sky-300 underline underline-offset-2 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      {markingAllNotificationsRead ? 'Marking…' : 'Mark all as read'}
                    </button>
                  </span>
                </h2>
                <div aria-live="polite" className="max-h-[min(60vh,420px)] overflow-y-auto">
                  {desktopNotificationsLoading ? (
                    <div className="space-y-3 px-6 py-5" role="status">
                      <span className="sr-only">Loading notifications</span>
                      {[0, 1, 2].map((item) => (
                        <div key={item} className="flex items-center gap-3" aria-hidden="true">
                          <div className="h-10 w-10 shrink-0 animate-pulse rounded-full bg-white/10" />
                          <div className="flex-1 space-y-2">
                            <div className="h-3 w-3/4 animate-pulse rounded-full bg-white/10" />
                            <div className="h-3 w-1/2 animate-pulse rounded-full bg-white/10" />
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : desktopNotificationsError ? (
                    <div className="px-6 py-5 text-center text-sm text-red-300">
                      <p role="alert">{desktopNotificationsError}</p>
                      <button
                        type="button"
                        onClick={() => setDesktopNotificationsRefreshKey((key) => key + 1)}
                        className="mt-2 font-semibold underline underline-offset-2"
                      >
                        Try again
                      </button>
                    </div>
                  ) : desktopNotifications.length === 0 ? (
                    <p className="px-6 py-7 text-center text-sm text-slate-300">
                      You&apos;re all caught up.
                    </p>
                  ) : (
                    <ul>
                      {desktopNotifications.map((notification) => {
                        const actorName = notification.actor?.full_name || ''
                        const message = notification.message || notification.title || 'You have a new notification.'
                        const title = notification.title || 'New notification'
                        const TypeIcon = getNotificationTypeIcon(notification.type)
                        const messageWithoutActor = actorName && message.toLowerCase().startsWith(actorName.toLowerCase())
                          ? message.slice(actorName.length).trim()
                          : message
                        const linkValue = notification.link || notification.action_url || notification.href
                        const legacyPath = typeof linkValue === 'string'
                          ? linkValue.replace(/^\/(admin|user)(?=\/|[?#]|$)/, '/info/$1')
                          : ''
                        const href = legacyPath.startsWith('/') && !legacyPath.startsWith('//')
                          ? legacyPath
                          : notification.post_id || notification.metadata?.post_id
                            ? `/info/user/posts/${encodeURIComponent(notification.post_id || notification.metadata.post_id)}`
                            : '/info/user/notifications'

                        return (
                          <li key={notification.id}>
                            <button
                              type="button"
                              onClick={async () => {
                                if (!notification.is_read) {
                                  try {
                                    const response = await fetch('/info/api/notifications', {
                                      method: 'PATCH',
                                      credentials: 'same-origin',
                                      headers: { 'Content-Type': 'application/json' },
                                      body: JSON.stringify({ id: notification.id }),
                                    })
                                    const result = await response.json().catch(() => ({}))
                                    if (!response.ok || !result.success) {
                                      throw new Error(result.message || 'Unable to mark notification as read.')
                                    }
                                    setDesktopNotifications((previous) => previous.map((item) => (
                                      item.id === notification.id ? { ...item, is_read: true } : item
                                    )))
                                    setUnreadAlerts((count) => Math.max(0, count - 1))
                                    window.dispatchEvent(new CustomEvent('daet-notifications-updated', {
                                      detail: { unreadCount: Math.max(0, unreadAlerts - 1) },
                                    }))
                                  } catch (error) {
                                    console.error('Notification read update failed:', error)
                                    setDesktopNotificationsError('Could not update this notification. Please try again.')
                                    return
                                  }
                                }
                                setDesktopNotificationsOpen(false)
                                router.push(href)
                              }}
                              className={`desktop-notification-item flex w-full items-start gap-3 border-b border-white/10 px-5 py-4 text-left transition hover:bg-white/5 ${notification.is_read ? 'is-read text-slate-300' : 'is-unread bg-white/[0.04] text-white'}`}
                            >
                              <span className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full bg-slate-700 text-sm font-semibold text-slate-100">
                                {notification.actor?.profile_image_url
                                  ? <img src={notification.actor.profile_image_url} alt="" className="h-full w-full object-cover" />
                                  : (actorName ? getInitials(actorName) : <TypeIcon className="h-4 w-4" aria-hidden="true" />)}
                              </span>
                              <span className="min-w-0 flex-1">
                                <span className="block text-sm font-semibold leading-5 text-slate-900 dark:text-slate-100">
                                  {title}
                                </span>
                                <span className="mt-1 block text-sm leading-5">
                                  {actorName && <span className="desktop-notification-actor font-semibold text-slate-900 dark:text-white">{actorName} </span>}
                                  {messageWithoutActor}
                                </span>
                                <span className="mt-1 flex items-center gap-2 text-xs text-slate-400">
                                  <TypeIcon className="h-3.5 w-3.5" aria-hidden="true" />
                                  <span>{getNotificationTypeLabel(notification.type)}</span>
                                  {notification.created_at && (
                                    <time dateTime={notification.created_at}>
                                      {formatNotificationTime(notification.created_at)}
                                    </time>
                                  )}
                                </span>
                              </span>
                              {!notification.is_read && <span className="mt-2 h-2 w-2 shrink-0 rounded-full bg-sky-400" aria-label="Unread" />}
                            </button>
                          </li>
                        )
                      })}
                    </ul>
                  )}
                </div>
                <Link
                  href="/info/user/notifications"
                  onClick={() => setDesktopNotificationsOpen(false)}
                  className="block border-t border-white/10 px-6 py-3 text-sm font-semibold text-slate-200 underline underline-offset-2 transition hover:bg-white/5 hover:text-white"
                >
                  See all notifications
                </Link>
              </section>
            )}
          </div>
          <div className="relative" ref={desktopProfileMenuRef}>
            <button
              type="button"
              onClick={() => setProfileMenuOpen((open) => !open)}
              aria-label={t('common.profile')}
              aria-haspopup="menu"
              aria-expanded={profileMenuOpen}
              className="usr-header-profile-trigger usr-press relative flex h-10 w-10 items-center justify-center overflow-visible rounded-full border border-white/20 bg-slate-700 text-sm font-bold text-white transition hover:border-sky-300"
            >
              <span className="usr-header-profile-image absolute inset-0 flex items-center justify-center overflow-hidden rounded-full">
                {identity.avatarUrl ? <img src={identity.avatarUrl} alt="" className="h-full w-full rounded-full object-cover" /> : getInitials(identity.name)}
              </span>
            </button>
            {profileMenuOpen && (
              <div role="menu" className="usr-pop-in absolute right-0 top-[calc(100%+0.65rem)] z-[70] w-[min(280px,calc(100vw-1rem))] overflow-hidden rounded-xl border border-slate-200 bg-white text-slate-800 shadow-2xl">
                <Link role="menuitem" href="/info/user/profile" onClick={() => setProfileMenuOpen(false)} className="flex items-center gap-3 border-b border-slate-200 px-4 py-4 transition hover:bg-slate-100">
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-full bg-slate-100 text-sm font-bold text-slate-700">
                    {identity.avatarUrl ? <img src={identity.avatarUrl} alt="" className="h-full w-full object-cover" /> : getInitials(identity.name)}
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-semibold text-slate-900">{identity.name || t('common.profile')}</span>
                    <span className="mt-1 block text-xs text-slate-500">{t('navigation.profile.view')}</span>
                  </span>
                </Link>
                <div className="border-b border-slate-200 py-2">
                  <div className="flex min-h-11 items-center gap-2 px-4 text-sm transition hover:bg-slate-100">
                    <button
                      ref={appearanceTriggerRef}
                      role="menuitem"
                      type="button"
                      onClick={openAppearance}
                      aria-haspopup="dialog"
                      className="flex min-h-11 min-w-0 flex-1 items-center gap-3 text-left"
                    >
                      <Sparkles className="h-4 w-4 shrink-0 text-slate-500" />
                      <span className="truncate">{t('settings.nav.appearance')}</span>
                    </button>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={resolvedTheme === 'dark'}
                      aria-label={`${t('settings.appearance.theme')}: ${t(resolvedTheme === 'dark' ? 'settings.appearance.dark' : 'settings.appearance.light')}`}
                      onClick={() => updateSettings({ theme: resolvedTheme === 'dark' ? 'light' : 'dark' })}
                      className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3 text-xs font-semibold transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 ${resolvedTheme === 'dark' ? 'bg-blue-600 text-white hover:bg-blue-700' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}
                    >
                      {resolvedTheme === 'dark'
                        ? <Moon className="h-3.5 w-3.5" aria-hidden="true" />
                        : <Sun className="h-3.5 w-3.5" aria-hidden="true" />}
                      {t(resolvedTheme === 'dark' ? 'settings.appearance.dark' : 'settings.appearance.light')}
                    </button>
                  </div>
                  <Link role="menuitem" href="/info/user/settings" onClick={() => setProfileMenuOpen(false)} className="flex min-h-11 items-center gap-3 px-4 text-sm transition hover:bg-slate-100">
                    <Settings className="h-4 w-4 text-slate-500" />
                    <span>{t('common.settings')}</span>
                  </Link>
                </div>
                <div className="border-b border-slate-200 py-2">
                  <Link role="menuitem" href="/info/user/drafts" onClick={() => setProfileMenuOpen(false)} className="flex min-h-11 items-center gap-3 px-4 text-sm transition hover:bg-slate-100">
                    <FilePenLine className="h-4 w-4 text-slate-500" />
                    <span>{t('common.drafts')}</span>
                  </Link>
                  <Link role="menuitem" href="/info/user/events/calendar" onClick={() => setProfileMenuOpen(false)} className="flex min-h-11 items-center gap-3 px-4 text-sm transition hover:bg-slate-100">
                    <CalendarDays className="h-4 w-4 text-slate-500" />
                    <span>{t('common.eventCalendar')}</span>
                  </Link>
                  <Link role="menuitem" href="/info/user/blog-submissions" onClick={() => setProfileMenuOpen(false)} className="flex min-h-11 items-center gap-3 px-4 text-sm transition hover:bg-slate-100">
                    <Newspaper className="h-4 w-4 text-slate-500" />
                    <span>{t('common.myContents')}</span>
                  </Link>
                </div>
                <div className="p-2">
                  <button
                    role="menuitem"
                    type="button"
                    onClick={() => {
                      setProfileMenuOpen(false)
                      setShowLogoutConfirm(true)
                    }}
                    className="flex min-h-10 w-full items-center gap-3 rounded-lg px-2 text-left text-sm text-slate-700 transition hover:bg-slate-100 hover:text-slate-900"
                  >
                    <LogOut className="h-4 w-4 text-slate-500" />
                    {t('common.logOut')}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </header>}
      {!desktopOnly && showMobileHeader && (isMobileHome ? (
        <header className={`usr-fade-in fixed z-50 ${edgeToEdgeMobile ? 'inset-x-0 top-0 usr-mobile-header px-3 py-0' : 'inset-x-1 top-1 usr-mobile-header px-3 py-1'} lg:hidden`}>
          <div className="usr-mobile-home-header-content mx-auto flex h-[100px] w-full max-w-none items-center gap-10">
            <button
              type="button"
              onClick={() => window.dispatchEvent(new CustomEvent('daet-toggle-desktop-navigation'))}
              aria-label="Toggle navigation"
              className="usr-press usr-mobile-sidebar-toggle flex h-16 w-16 shrink-0 items-center justify-center rounded-full text-slate-200 transition hover:bg-white/10 hover:text-white"
            >
              <Menu className="h-6 w-6" aria-hidden="true" />
            </button>
            <Link href={homeHref} className="usr-press flex min-w-0 flex-1 items-center gap-2">
              <img src="/logo.png" alt="Daet tourism logo" className="h-10 w-10 shrink-0 object-contain" />
              <div className="min-w-0 flex-1 text-left">
                <strong className="usr-mobile-header-brand-title truncate text-2xl font-black tracking-tight">
                  Connect <span className="text-sky-400">Daet</span>
                </strong>
              </div>
            </Link>
          </div>
        </header>
      ) : (
        <header className={`usr-fade-in usr-mobile-page-header fixed inset-x-0 top-0 z-50 usr-mobile-header px-3 ${detailMode ? 'content-detail-mobile-header' : ''} lg:hidden`}>
          <div className="mx-auto flex h-16 w-full max-w-none items-center gap-2">
            <button
              type="button"
              onClick={() => {
                if (window.history.length > 1) router.back()
                else router.push(mobileBackHref)
              }}
              aria-label={`Back from ${mobileNavigationTitle}`}
              className="usr-mobile-back-button usr-press flex h-11 w-11 shrink-0 items-center justify-center rounded-full transition hover:bg-slate-100 dark:hover:bg-white/10"
            >
              <ChevronLeft className="h-6 w-6" aria-hidden="true" />
            </button>
            <h1 className="usr-mobile-page-title min-w-0 flex-1 truncate">{mobileNavigationTitle}</h1>
            <div className="flex shrink-0 items-center gap-1">
              {mobileHeaderAction}
              {isMobileInbox && (
                <Link
                  href="/info/user/messaging/archived"
                  aria-label="Archived messages"
                  className="usr-mobile-archive-link usr-press inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-200 px-2.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
                >
                  <Archive className="h-4 w-4" aria-hidden="true" />
                  <span>Archived</span>
                </Link>
              )}
            </div>
          </div>
        </header>
      ))}
      {!desktopOnly && showMobileHeader && spacer && <div aria-hidden="true" className={`user-top-header-spacer lg:h-16 ${isMobileHome ? 'h-[100px]' : 'h-16'}`} />}
      {appearanceOpen && typeof document !== 'undefined' ? createPortal(
        <div className="settings-appearance-overlay">
          <div
            ref={appearanceDialogRef}
            role="dialog"
            aria-modal="true"
            aria-label={t('settings.appearance.title')}
            className="usr-settings settings-appearance-dialog"
          >
            <AppearanceSection
              settings={appearanceDraft || settings}
              t={t}
              resolvedTheme={appearanceDraft?.theme === 'system' ? resolvedTheme : appearanceDraft?.theme || resolvedTheme}
              onThemeChange={(theme) => setAppearanceDraft((current) => ({ ...current, theme }))}
              onReduceMotionChange={(reduceMotion) => setAppearanceDraft((current) => ({ ...current, reduceMotion }))}
              onDone={applyAppearance}
              onClose={closeAppearance}
            />
          </div>
        </div>,
        document.body
      ) : null}
      <ConfirmationModal
        isOpen={showLogoutConfirm}
        title={t('common.confirmLogout')}
        message={t('common.confirmLogoutMessage')}
        confirmText={loggingOut ? t('common.loggingOut') : t('common.logOut')}
        cancelText={t('common.cancel')}
        isDangerous
        hideNavigation
        onConfirm={handleLogout}
        onCancel={() => setShowLogoutConfirm(false)}
      />
    </>
  )
}
