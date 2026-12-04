'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { Archive, BookOpenText, CalendarDays, CheckCircle2, Clock3, FilePenLine, MapPin, MessageSquare, MessageSquareText, Plus, Newspaper, XCircle } from 'lucide-react'
import UserSectionHeader from '@/app/(subsystems)/info/components/user/UserSectionHeader'
import UserTopHeader from '@/app/(subsystems)/info/components/user/UserTopHeader'
import { filterMyContentItems } from '@/lib/myContent.mjs'
import { notifyToast } from '@/lib/toast.mjs'

const STATUS_DETAILS = {
  pending: { label: 'Pending approval', Icon: Clock3, classes: 'bg-amber-50 text-amber-800 border-amber-200' },
  approved: { label: 'Approved', Icon: CheckCircle2, classes: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  rejected: { label: 'Rejected', Icon: XCircle, classes: 'bg-rose-50 text-rose-700 border-rose-200' },
  changes_requested: { label: 'Changes requested', Icon: MessageSquareText, classes: 'bg-blue-50 text-blue-700 border-blue-200' },
  draft: { label: 'Draft', Icon: FilePenLine, classes: 'bg-slate-50 text-slate-600 border-slate-200' },
  active: { label: 'Published', Icon: CheckCircle2, classes: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  published: { label: 'Published', Icon: CheckCircle2, classes: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  flagged: { label: 'Under review', Icon: Clock3, classes: 'bg-amber-50 text-amber-800 border-amber-200' },
  archived: { label: 'Archived', Icon: FilePenLine, classes: 'bg-slate-50 text-slate-600 border-slate-200' },
}

const TYPE_ICONS = {
  Blog: BookOpenText,
  'Community post': Newspaper,
  'Forum discussion': MessageSquare,
  Event: CalendarDays,
  'Tourist spot': MapPin,
}

const CONTENT_CATEGORIES = {
  forum: {
    title: 'Forum',
    description: 'Your forum discussions, summaries, and moderation status.',
    emoji: '💬',
  },
  'tourist-spots': {
    title: 'Tourist Spots',
    description: 'Your submitted tourist spots, summaries, and review status.',
    emoji: '📍',
  },
  blogs: {
    title: 'Blogs',
    description: 'Your blogs and community posts with their summaries and status.',
    emoji: '📝',
  },
  events: {
    title: 'Events',
    description: 'Your submitted events, summaries, and review status.',
    emoji: '📅',
  },
}

export default function UserContentPage({ category = '' }) {
  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [archivingId, setArchivingId] = useState('')
  const categoryDetails = CONTENT_CATEGORIES[category]
  const visibleItems = filterMyContentItems(items, category)

  useEffect(() => {
    let active = true
    const loadContent = async () => {
      try {
        const response = await fetch('/info/api/user/content', {
          credentials: 'same-origin',
          cache: 'no-store',
        })
        const result = await response.json().catch(() => ({}))
        if (!response.ok || !result.success) {
          throw new Error(result.message || 'Unable to load your content.')
        }
        if (active) setItems(result.items || [])
      } catch (loadError) {
        console.error('My content load failed:', loadError)
        if (active) setError(loadError.message || 'Unable to load your content.')
      } finally {
        if (active) setLoading(false)
      }
    }
    void loadContent()
    return () => { active = false }
  }, [])

  const archiveItem = async (item) => {
    setArchivingId(item.key)
    setError('')
    try {
      const response = await fetch('/info/api/user/content', {
        method: 'PATCH',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'archive', contentType: item.contentType, contentId: item.id }),
      })
      const result = await response.json().catch(() => ({}))
      if (!response.ok || !result.success) throw new Error(result.message || 'Unable to archive this content.')
      setItems((current) => current.filter((entry) => entry.key !== item.key))
      notifyToast('Content archived.', 'success')
    } catch (archiveError) {
      setError(archiveError.message || 'Unable to archive this content.')
    } finally {
      setArchivingId('')
    }
  }

  return (
    <main className="tourism-shell usr-section-page min-h-screen text-slate-900">
      <UserTopHeader />
      <div className="usr-section-container mx-auto max-w-3xl px-3 pb-24 pt-2 sm:px-5 lg:px-6">
        <UserSectionHeader
          eyebrow={categoryDetails ? 'My content' : 'Writing studio'}
          title={categoryDetails?.title || 'My contents'}
          description={categoryDetails?.description || 'See your community posts, blogs, discussions, events, and destination submissions in one place.'}
          emoji={categoryDetails?.emoji || '📝'}
          hideMobileTitle
          backHref="/info/user/dashboard"
          backLabel="Community stories"
        >
          <Link href="/info/user/blogs/new" className="usr-section-primary"><Plus className="h-4 w-4" />Create content</Link>
          <Link href="/info/user/profile/archive" className="usr-section-secondary"><Archive className="h-4 w-4" />Archive</Link>
        </UserSectionHeader>

        {error ? <p role="alert" className="usr-inline-note usr-inline-note-error">{error}</p> : null}

        {loading ? (
          <div className="space-y-3" aria-label="Loading your posts">
            {[0, 1, 2].map((item) => <div key={item} className="usr-section-skeleton h-24 rounded-2xl" />)}
          </div>
        ) : visibleItems.length ? (
          <div className="usr-stagger space-y-3">
            {visibleItems.map((item) => {
              const status = STATUS_DETAILS[item.status] || {
                label: item.status.replace(/[_-]/g, ' '),
                Icon: Clock3,
                classes: 'bg-slate-50 text-slate-600 border-slate-200',
              }
              const StatusIcon = status.Icon
              const TypeIcon = TYPE_ICONS[item.type] || BookOpenText
              return (
                <article key={item.key} className="usr-card flex flex-col gap-4 p-4 sm:flex-row sm:items-start sm:p-5">
                  <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
                    <TypeIcon className="h-6 w-6" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-bold ${status.classes}`}>
                        <StatusIcon className="h-3.5 w-3.5" />{status.label}
                      </span>
                      <span className="text-xs font-semibold text-slate-500">{item.type}</span>
                      {item.category ? <span className="text-xs font-semibold capitalize text-slate-500">{item.category.replace(/[_-]/g, ' ')}</span> : null}
                    </div>
                    <h2 className="mt-2 break-words text-base font-bold text-slate-900">{item.title}</h2>
                    <p className="mt-1 line-clamp-2 text-sm text-slate-600">{item.summary || 'No description provided.'}</p>
                    <p className="mt-2 text-xs text-slate-500">
                      {item.date ? new Date(item.date).toLocaleDateString() : 'Date unavailable'}
                    </p>
                    {item.reviewFeedback ? (
                      <p className={`mt-3 rounded-xl border p-3 text-sm leading-6 ${item.status === 'changes_requested' ? 'border-blue-200 bg-blue-50 text-blue-800' : 'border-rose-200 bg-rose-50 text-rose-800'}`}>
                        <strong>Review feedback:</strong> {item.reviewFeedback}
                      </p>
                    ) : null}
                  </div>
                  <div className="flex shrink-0 gap-2 sm:flex-col">
                    {item.href && (
                      <Link href={item.href} className="usr-section-secondary">
                        {item.actionLabel === 'Edit' && <FilePenLine className="h-4 w-4" />}
                        {item.actionLabel}
                      </Link>
                    )}
                    {item.canArchive && (
                      <button
                        type="button"
                        onClick={() => void archiveItem(item)}
                        disabled={archivingId === item.key}
                        className="usr-section-secondary disabled:opacity-50"
                      >
                        <Archive className="h-4 w-4" />
                        {archivingId === item.key ? 'Archiving…' : 'Archive'}
                      </button>
                    )}
                  </div>
                </article>
              )
            })}
          </div>
        ) : (
          <div className="usr-empty-state usr-pop-in">
            <BookOpenText className="mx-auto h-9 w-9 text-slate-300" />
            <h2 className="mt-3 text-base font-bold text-slate-800">
              {categoryDetails ? `No ${categoryDetails.title.toLowerCase()} yet` : 'No content yet'}
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              {categoryDetails
                ? `Your ${categoryDetails.title.toLowerCase()} and their summaries will appear here.`
                : 'Your community posts, blogs, discussions, events, and destination submissions will appear here.'}
            </p>
            <Link href="/info/user/blogs/new" className="usr-section-primary mt-5 inline-flex">Create your first content</Link>
          </div>
        )}
      </div>
    </main>
  )
}
