// Admin route wrapper: every /info/admin page renders inside `.admin-page-shell`,
// which carries the console design-system tokens (see the "ADMIN CONSOLE DESIGN
// SYSTEM" block in src/app/globals.css) and the per-route scroll restoration.
'use client'

import { useEffect, useMemo, useSyncExternalStore } from 'react'
import { usePathname } from 'next/navigation'
import StaffNotificationWidget from '@/app/(subsystems)/info/components/StaffNotificationWidget'
import RouteBreadcrumbs from '@/app/(subsystems)/info/components/RouteBreadcrumbs'
import { getStoredSession } from '@/lib/authCookies'

const ADMIN_SCROLL_KEY_PREFIX = 'admin-scroll-position:'

function subscribeToAdminSession(onChange) {
  window.addEventListener('storage', onChange)
  return () => window.removeEventListener('storage', onChange)
}

function getAdminSessionSnapshot() {
  return getStoredSession()
}

function getServerAdminSessionSnapshot() {
  return null
}

export default function AdminLayout({ children }) {
  const pathname = usePathname()
  const sessionValue = useSyncExternalStore(
    subscribeToAdminSession,
    getAdminSessionSnapshot,
    getServerAdminSessionSnapshot,
  )
  const session = useMemo(() => {
    if (!sessionValue) return null

    try {
      return JSON.parse(sessionValue)
    } catch (error) {
      console.error('Unable to read admin breadcrumb session:', error)
      return null
    }
  }, [sessionValue])

  useEffect(() => {
    if (typeof window === 'undefined') return undefined

    window.history.scrollRestoration = 'manual'

    const query = window.location.search.startsWith('?')
      ? window.location.search.slice(1)
      : window.location.search

    const routeKey = `${pathname}${query ? `?${query}` : ''}`
    const storageKey = `${ADMIN_SCROLL_KEY_PREFIX}${routeKey}`
    const savedY = Number(sessionStorage.getItem(storageKey) || '0')

    const savePosition = () => {
      try {
        sessionStorage.setItem(storageKey, String(Math.round(window.scrollY)))
      } catch {
        // Storage is optional in restricted browser contexts.
      }
    }

    const restorePosition = () => {
      if (savedY > 0) {
        window.scrollTo({ top: savedY, behavior: 'auto' })
      }
    }

    window.addEventListener('scroll', savePosition, { passive: true })
    const frame = requestAnimationFrame(restorePosition)

    return () => {
      savePosition()
      window.removeEventListener('scroll', savePosition)
      cancelAnimationFrame(frame)
    }
  }, [pathname])

  return (
    <div className="admin-page-shell">
      {session && (
        <div style={{ marginLeft: 'var(--admin-sidebar-width)' }}>
          <RouteBreadcrumbs
            role={session.role || session.user_type}
            permissionOverrides={session.perms}
          />
        </div>
      )}
      {children}
      <StaffNotificationWidget />
    </div>
  )
}
