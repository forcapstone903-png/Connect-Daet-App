'use client'

import { useCallback, useEffect, useState } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { ArrowLeft, Star, UserPlus } from 'lucide-react'
import { getStoredSession } from '@/lib/authCookies'
import { getCacheKey, invalidateCache, invalidateCachePrefix } from '@/lib/cache'
import UserSectionHeader, { SectionLoading } from '@/app/(subsystems)/info/components/user/UserSectionHeader'
import UserTopHeader from '@/app/(subsystems)/info/components/user/UserTopHeader'

const PEOPLE_PAGE_SIZE = 20

function getInitials(name = '') {
  return String(name || 'U')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || '')
    .join('') || 'U'
}

function getCurrentUserId() {
  try {
    const session = getStoredSession()
    const parsed = session ? JSON.parse(session) : null
    return parsed?.user_id || parsed?.id || parsed?.userId || parsed?.sub || ''
  } catch {
    return ''
  }
}

export default function PeopleToFollowPage() {
  const [userId, setUserId] = useState('')
  const [people, setPeople] = useState([])
  const [followStates, setFollowStates] = useState({})
  const [offset, setOffset] = useState(0)
  const [hasMore, setHasMore] = useState(false)
  const [loading, setLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [busyId, setBusyId] = useState('')
  const [error, setError] = useState('')

  const loadPeople = useCallback(async (requestedOffset = 0, append = false) => {
    if (append) setLoadingMore(true)
    else setLoading(true)
    setError('')
    try {
      const params = new URLSearchParams({
        limit: String(PEOPLE_PAGE_SIZE),
        peopleOffset: String(requestedOffset),
      })
      const response = await fetch(`/info/api/user/recommendations?${params.toString()}`, {
        credentials: 'same-origin',
        cache: 'no-store',
      })
      const result = await response.json().catch(() => ({}))
      if (!response.ok || !result.success) {
        throw new Error(result.message || 'Unable to load people to follow.')
      }

      const nextPeople = Array.isArray(result.people) ? result.people : []
      setPeople((current) => append
        ? [...current, ...nextPeople.filter((person) => !current.some((item) => item.id === person.id))]
        : nextPeople)
      setOffset(requestedOffset + nextPeople.length)
      setHasMore(result.peoplePagination?.hasMore === true)
    } catch (loadError) {
      setError(loadError.message || 'Unable to load people to follow.')
    } finally {
      setLoading(false)
      setLoadingMore(false)
    }
  }, [])

  useEffect(() => {
    const id = getCurrentUserId()
    queueMicrotask(() => {
      setUserId(id)
      void loadPeople()
    })
  }, [loadPeople])

  const updateFollow = async (person) => {
    const current = followStates[person.id] || { following: false, pending: false }
    const cancelAction = current.following || current.pending
    setBusyId(person.id)
    try {
      const response = await fetch(`/info/api/users/${encodeURIComponent(person.id)}/follow`, {
        method: cancelAction ? 'DELETE' : 'POST',
        credentials: 'same-origin',
      })
      const result = await response.json().catch(() => ({}))
      if (!response.ok || !result.success) {
        throw new Error(result.message || 'Unable to update this follow right now.')
      }
      setFollowStates((state) => ({
        ...state,
        [person.id]: {
          following: result.is_following === true,
          pending: result.follow_request_pending === true,
        },
      }))
      if (Number.isFinite(Number(result.followers_count))) {
        setPeople((currentPeople) => currentPeople.map((item) => item.id === person.id
          ? { ...item, follower_count: Number(result.followers_count) }
          : item))
      }
      if (userId) invalidateCache(getCacheKey('feed', 'user', userId, 'dashboard'))
      invalidateCachePrefix('profile:user:')
      window.dispatchEvent(new Event('daet-feed-refresh'))
    } catch (followError) {
      setError(followError.message || 'Unable to update this follow right now.')
    } finally {
      setBusyId('')
    }
  }

  return (
    <main className="tourism-shell usr-section-page min-h-screen text-slate-900">
      <UserTopHeader />
      <div className="usr-section-container mx-auto max-w-5xl px-3 pb-24 pt-2 sm:px-5 lg:px-6">
        <UserSectionHeader
          eyebrow="Your community"
          title="People to follow"
          description="Discover community members and follow their stories and updates."
          icon={UserPlus}
          hideMobileTitle
          backHref="/info/user/dashboard"
          backLabel="Community feed"
        >
          <Link href="/info/user/dashboard" className="usr-section-secondary">
            <ArrowLeft className="h-4 w-4" />
            Back to feed
          </Link>
        </UserSectionHeader>

        {error && (
          <div className="usr-card mt-4 flex flex-wrap items-center justify-between gap-3 p-4" role="alert">
            <p className="text-sm font-medium text-rose-700">{error}</p>
            <button type="button" onClick={() => void loadPeople(0)} className="usr-section-secondary">
              Try again
            </button>
          </div>
        )}

        <section className="usr-card mt-4 p-4 sm:p-5" aria-label="People to follow">
          {loading ? (
            <SectionLoading label="Loading people to follow" />
          ) : people.length ? (
            <>
              <div className="overflow-hidden rounded-2xl border border-sky-100 bg-white divide-y divide-slate-100">
                {people.map((person) => {
                  const follow = followStates[person.id] || { following: false, pending: false }
                  const isBusy = busyId === person.id
                  const followerCount = Number(person.follower_count ?? person.followers_count ?? 0)
                  return (
                    <article key={person.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 p-3 sm:flex-nowrap sm:p-4">
                      <Link href={`/info/user/profile/${encodeURIComponent(person.id)}`} className="group flex min-w-0 flex-1 basis-[220px] items-center gap-3">
                        <span className="relative flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-full bg-sky-100 text-base font-bold text-sky-800">
                          {person.profile_image_url ? (
                            <Image src={person.profile_image_url} alt="" fill sizes="48px" unoptimized className="object-cover" />
                          ) : getInitials(person.full_name)}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-bold text-slate-900 group-hover:text-sky-700">
                            {person.full_name || 'Community member'}
                          </span>
                          {(person.city || person.bio) && (
                            <span className="mt-0.5 block truncate text-xs text-slate-500">{person.city || person.bio}</span>
                          )}
                        </span>
                      </Link>
                      <p className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-amber-600">
                        <Star className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                        {followerCount.toLocaleString()} followers
                      </p>
                      <button
                        type="button"
                        onClick={() => void updateFollow(person)}
                        disabled={isBusy}
                        className={`inline-flex min-h-10 w-full items-center justify-center rounded-full px-5 text-xs font-bold transition disabled:opacity-50 sm:w-auto ${
                          follow.following
                            ? 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                            : 'bg-sky-600 text-white hover:bg-sky-700'
                        }`}
                      >
                        {isBusy
                          ? 'Updating…'
                          : follow.following
                            ? 'Following'
                            : follow.pending
                              ? 'Cancel request'
                              : 'Follow'}
                      </button>
                    </article>
                  )
                })}
              </div>
              {hasMore && (
                <div className="mt-5 flex justify-center">
                  <button
                    type="button"
                    onClick={() => void loadPeople(offset, true)}
                    disabled={loadingMore}
                    className="usr-section-secondary disabled:opacity-50"
                  >
                    {loadingMore ? 'Loading…' : 'Load more people'}
                  </button>
                </div>
              )}
            </>
          ) : (
            <div className="px-4 py-10 text-center">
              <p className="text-sm font-semibold text-slate-700">No more people to suggest right now.</p>
              <p className="mt-1 text-xs text-slate-500">Check back later as more community members join.</p>
            </div>
          )}
        </section>
      </div>
    </main>
  )
}
