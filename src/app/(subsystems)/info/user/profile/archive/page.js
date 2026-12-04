'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { Archive } from 'lucide-react'
import { getStoredSession } from '@/lib/authCookies'
import { notifyToast } from '@/lib/toast.mjs'
import QuoteRepostCard from '@/app/(subsystems)/info/components/user/QuoteRepostCard'
import UserSectionHeader from '@/app/(subsystems)/info/components/user/UserSectionHeader'
import UserTopHeader from '@/app/(subsystems)/info/components/user/UserTopHeader'

export default function ProfileArchivePage() {
  const [session] = useState(() => {
    try {
      const raw = getStoredSession()
      return raw ? JSON.parse(raw) : null
    } catch {
      return null
    }
  })
  const [reposts, setReposts] = useState([])
  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(true)
  const [busyItem, setBusyItem] = useState('')

  const loadArchive = useCallback(async () => {
    if (!session?.user_id) return
    setLoading(true)
    try {
      const [profileResponse, contentResponse] = await Promise.all([
        fetch(`/info/api/users/${session.user_id}?archived=true`, { credentials: 'same-origin', cache: 'no-store' }),
        fetch('/info/api/user/content?archived=true', { credentials: 'same-origin', cache: 'no-store' }),
      ])
      const [profileResult, contentResult] = await Promise.all([
        profileResponse.json().catch(() => ({})),
        contentResponse.json().catch(() => ({})),
      ])
      if (!profileResponse.ok || !profileResult.success) throw new Error(profileResult.message || 'Unable to load your archived reposts.')
      if (!contentResponse.ok || !contentResult.success) throw new Error(contentResult.message || 'Unable to load your archived content.')
      setReposts(profileResult.content?.archived_reposts || [])
      setItems(contentResult.items || [])
    } catch (error) {
      notifyToast(error.message || 'Unable to load archive.', 'error')
    } finally {
      setLoading(false)
    }
  }, [session])

  useEffect(() => {
    const timer = window.setTimeout(() => { void loadArchive() }, 0)
    return () => window.clearTimeout(timer)
  }, [loadArchive])

  const restore = async (repost) => {
    const response = await fetch(`/info/api/reposts/${repost.repost_id}`, {
      method: 'PATCH',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'active' }),
    })
    const result = await response.json().catch(() => ({}))
    if (!response.ok || !result.success) {
      notifyToast(result.message || 'Unable to restore repost.', 'error')
      return
    }
    setReposts((previous) => previous.filter((item) => item.repost_id !== repost.repost_id))
    window.dispatchEvent(new CustomEvent('daet-repost-visibility-changed', { detail: { action: 'restored', repost } }))
    notifyToast('Repost restored.', 'success')
  }

  const remove = async (repost) => {
    if (!window.confirm('Delete repost?\n\nThis will permanently remove your repost.')) return
    const response = await fetch(`/info/api/reposts/${repost.repost_id}`, { method: 'DELETE', credentials: 'same-origin' })
    const result = await response.json().catch(() => ({}))
    if (!response.ok || !result.success) {
      notifyToast(result.message || 'Unable to delete repost.', 'error')
      return
    }
    setReposts((previous) => previous.filter((item) => item.repost_id !== repost.repost_id))
    notifyToast('Repost deleted.', 'success')
  }

  const restoreContent = async (item) => {
    setBusyItem(item.key)
    try {
      const response = await fetch('/info/api/user/content', {
        method: 'PATCH',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'restore', contentType: item.contentType, contentId: item.id }),
      })
      const result = await response.json().catch(() => ({}))
      if (!response.ok || !result.success) throw new Error(result.message || 'Unable to restore this content.')
      setItems((current) => current.filter((entry) => entry.key !== item.key))
      notifyToast('Content restored.', 'success')
    } catch (error) {
      notifyToast(error.message || 'Unable to restore this content.', 'error')
    } finally {
      setBusyItem('')
    }
  }

  const deleteContent = async (item) => {
    if (item.contentType !== 'post') return
    if (!window.confirm('Delete post?\n\nThis will permanently remove your post.')) return
    setBusyItem(item.key)
    try {
      const response = await fetch(`/info/api/posts/${item.id}`, { method: 'DELETE', credentials: 'same-origin' })
      const result = await response.json().catch(() => ({}))
      if (!response.ok || !result.success) throw new Error(result.message || 'Unable to delete post.')
      setItems((current) => current.filter((entry) => entry.key !== item.key))
      notifyToast('Post deleted.', 'success')
    } catch (error) {
      notifyToast(error.message || 'Unable to delete post.', 'error')
    } finally {
      setBusyItem('')
    }
  }

  if (!session?.user_id) return <main className="tourism-shell usr-section-page usr-profile flex min-h-screen items-center justify-center p-6 text-sm font-semibold text-slate-600">Please sign in to view your archive.</main>

  return (
    <main className="tourism-shell usr-section-page usr-profile min-h-screen text-slate-900">
      <UserTopHeader />
      <div className="usr-section-container mx-auto max-w-3xl px-3 pb-24 pt-2 sm:px-5 lg:px-6">
        <UserSectionHeader
          eyebrow="Content vault"
          title="Archive"
          description="Your archived posts, blogs, discussions, events, and tourist spots stay here until you restore them. Reposts can also be deleted."
          emoji="🗂️"
          hideMobileTitle
          backHref="/info/user/blog-submissions"
          backLabel="My contents"
        >
          <span className="usr-section-counter">{reposts.length + items.length} archived</span>
        </UserSectionHeader>

        {loading ? (
          <div className="usr-section-loading">
            {[0, 1].map((item) => (
              <div key={item} className="usr-card space-y-3 p-5">
                <div className="usr-section-skeleton h-3 w-1/3 rounded-full" />
                <div className="usr-section-skeleton h-3 w-4/5 rounded-full" />
              </div>
            ))}
          </div>
        ) : (reposts.length || items.length) ? (
          <div className="usr-stagger space-y-4">
            {items.map((item) => (
              <article key={item.key} className="usr-card p-4 sm:p-5">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0">
                    <p className="text-[10px] font-black uppercase tracking-[0.18em] text-slate-400">{item.type}</p>
                    <h2 className="mt-1 font-bold text-slate-900">{item.title}</h2>
                    <p className="mt-1 line-clamp-3 whitespace-pre-wrap text-sm text-slate-600">{item.summary}</p>
                  </div>
                  <div className="flex shrink-0 gap-2">
                    <button type="button" disabled={busyItem === item.key} onClick={() => void restoreContent(item)} className="usr-section-secondary !min-h-[36px] !px-3 !py-1.5 !text-[11px] disabled:opacity-50">
                      {busyItem === item.key ? 'Restoring…' : 'Restore'}
                    </button>
                    {item.contentType === 'post' && (
                      <button type="button" disabled={busyItem === item.key} onClick={() => void deleteContent(item)} className="usr-press inline-flex min-h-[36px] items-center rounded-xl border border-red-200 bg-red-50 px-3 py-1.5 text-[11px] font-bold text-red-700 transition hover:bg-red-100 disabled:opacity-50">
                        Delete
                      </button>
                    )}
                  </div>
                </div>
              </article>
            ))}
            {reposts.map((repost) => (
              <article key={repost.repost_id} className="usr-card p-4 sm:p-5">
                <QuoteRepostCard item={repost} reposter={resultProfile(repost, session)} reposterName={session.full_name || session.user_name || 'You'} userId={session.user_id} onRestore={() => void restore(repost)} onDelete={() => void remove(repost)} />
              </article>
            ))}
          </div>
        ) : (
          <div className="usr-empty-state usr-pop-in">
            <Archive className="mx-auto h-8 w-8 text-slate-300" />
            <p className="mt-3 text-sm font-semibold text-slate-600">Your archive is empty</p>
            <p className="mt-1 text-xs text-slate-500">Archived content and reposts will be listed here so you can restore them.</p>
            <Link href="/info/user/blog-submissions" className="usr-section-secondary mt-5 inline-flex">Back to My contents</Link>
          </div>
        )}
      </div>
    </main>
  )
}

function resultProfile(repost, session) {
  return { id: session.user_id, full_name: session.full_name || session.user_name || 'You', profile_image_url: session.profile_image_url || null }
}
