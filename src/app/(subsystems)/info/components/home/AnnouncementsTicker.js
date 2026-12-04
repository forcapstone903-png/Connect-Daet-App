'use client'

import { useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { getEffectiveAnnouncementStatus } from '@/lib/announcementLifecycle.mjs'

export default function AnnouncementsTicker() {
  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(true)
  const [currentTime, setCurrentTime] = useState(() => Date.now())

  useEffect(() => {
    const load = async () => {
      try {
        const { data } = await supabase
          .from('info_announcements')
          .select('*')
          .eq('status', 'published')
          .gt('expires_at', new Date().toISOString())
          .order('published_at', { ascending: false })
          .limit(5)
        setItems(data || [])
      } catch (e) {
        console.error('Error loading announcements', e)
      } finally {
        setLoading(false)
      }
    }
    load()
  }, [])

  useEffect(() => {
    const nextExpiry = items.reduce((nearest, item) => {
      const expiresAt = Date.parse(item.expires_at || '')
      return Number.isFinite(expiresAt) && expiresAt > currentTime
        ? Math.min(nearest, expiresAt)
        : nearest
    }, Number.POSITIVE_INFINITY)
    if (!Number.isFinite(nextExpiry)) return undefined

    const timer = window.setTimeout(
      () => setCurrentTime(Date.now()),
      Math.max(nextExpiry - Date.now() + 1, 0)
    )
    return () => window.clearTimeout(timer)
  }, [items, currentTime])

  const visibleItems = items.filter(
    (item) => getEffectiveAnnouncementStatus(item, currentTime) === 'published'
  )

  if (!visibleItems.length && !loading) return null

  return (
    <div className="rounded-2xl bg-white p-3 shadow-sm border border-gray-200">
      <div className="text-sm text-gray-600 font-semibold mb-2">Latest Announcements</div>
      <div className="space-y-1 text-sm text-gray-700">
        {loading ? (
          <div role="status" className="space-y-2">
            <span className="sr-only">Loading announcements</span>
            {[1, 2, 3].map((item) => <div key={item} aria-hidden="true" className="h-4 w-4/5 animate-pulse rounded-full bg-gray-200" />)}
          </div>
        ) : visibleItems.map(a => (<div key={a.id}>{a.title}</div>))}
      </div>
    </div>
  )
}
