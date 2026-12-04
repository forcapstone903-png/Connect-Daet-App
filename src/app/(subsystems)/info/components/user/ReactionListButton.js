'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import Image from 'next/image'
import { supabase } from '@/lib/supabase'
import { filterReactionRows } from '@/lib/reactionList.mjs'
import UserProfileLink from './UserProfileLink'

const REACTION_LABELS = {
  like: 'Like',
  love: 'Love',
  laugh: 'Laugh',
  wow: 'Wow',
  sad: 'Sad',
  angry: 'Angry',
}

const REACTION_EMOJIS = {
  like: '👍',
  love: '❤️',
  laugh: '😂',
  wow: '😮',
  sad: '😢',
  angry: '😡',
}

function getInitials(name = '') {
  return String(name || 'U').split(' ').filter(Boolean).slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || '').join('') || 'U'
}

function chunk(values, size) {
  const groups = []
  for (let index = 0; index < values.length; index += size) {
    groups.push(values.slice(index, index + size))
  }
  return groups
}

export default function ReactionListButton({
  contentType,
  contentId,
  viewerId,
  count,
  heartOnly = false,
  label = 'reactions',
  eventComment = false,
  onCountClick,
}) {
  const [isOpen, setIsOpen] = useState(false)
  const [reactionRows, setReactionRows] = useState([])
  const [visibleReactionTotal, setVisibleReactionTotal] = useState(0)
  const [isLoading, setIsLoading] = useState(false)
  const [loadError, setLoadError] = useState('')
  const [reactionType, setReactionType] = useState('all')
  const [sort, setSort] = useState('newest')
  const [search, setSearch] = useState('')
  const requestIdRef = useRef(0)
  const loveOnly = heartOnly && !eventComment

  const closeDialog = useCallback(() => {
    requestIdRef.current += 1
    setIsOpen(false)
    setReactionRows([])
    setVisibleReactionTotal(0)
    setIsLoading(false)
    setLoadError('')
    setReactionType('all')
    setSearch('')
  }, [])

  const loadReactions = useCallback(async () => {
    const requestId = ++requestIdRef.current
    setIsLoading(true)
    setLoadError('')

    try {
      const rows = []
      let page = 0
      let hasMore = true
      while (hasMore) {
        let query = supabase
          .from('content_reactions')
          .select('user_id, reaction_type, created_at')
          .eq('content_type', contentType)
          .eq('content_id', contentId)
          .order('created_at', { ascending: false })
        if (loveOnly) query = query.eq('reaction_type', 'love')
        const { data, error } = await query.range(page * 500, (page + 1) * 500 - 1)

        if (error) throw error
        const pageRows = data || []
        rows.push(...pageRows)
        hasMore = pageRows.length === 500
        page += 1
      }

      const userIds = [...new Set(rows.map((reaction) => reaction.user_id).filter(Boolean))]
      const profileGroups = await Promise.all(chunk(userIds, 500).map(async (userIdGroup) => {
        const { data, error } = await supabase
          .from('profiles')
          .select('user_id, full_name, profile_image_url, privacy_level, is_public')
          .in('user_id', userIdGroup)
        if (error) throw error
        return data || []
      }))
      const profiles = profileGroups.flat()

      const [followGroups, blockedByViewer, blockedViewer] = viewerId
        ? await Promise.all([
          Promise.all(chunk(userIds, 500).map(async (userIdGroup) => {
            const { data, error } = await supabase
              .from('user_follows')
              .select('following_id')
              .eq('follower_id', viewerId)
              .in('following_id', userIdGroup)
            if (error) throw error
            return data || []
          })),
          supabase.from('user_blocks').select('blocked_id').eq('blocker_id', viewerId),
          supabase.from('user_blocks').select('blocker_id').eq('blocked_id', viewerId),
        ])
        : [[], { data: [], error: null }, { data: [], error: null }]

      if (blockedByViewer.error) throw blockedByViewer.error
      if (blockedViewer.error) throw blockedViewer.error

      const followedIds = new Set(followGroups.flat().map((row) => row.following_id))
      const blockedIds = new Set([
        ...(blockedByViewer.data || []).map((row) => row.blocked_id),
        ...(blockedViewer.data || []).map((row) => row.blocker_id),
      ])
      const visibleProfiles = new Map(
        profiles
          .filter((profile) => {
            const privacyLevel = profile.is_public === false
              ? (['followers', 'private'].includes(profile.privacy_level) ? profile.privacy_level : 'followers')
              : profile.privacy_level || 'public'
            const canViewProfile = profile.user_id === viewerId
              || privacyLevel === 'public'
              || followedIds.has(profile.user_id)
            return canViewProfile && !blockedIds.has(profile.user_id)
          })
          .map((profile) => [profile.user_id, profile])
      )

      const visibleRows = rows
        .filter((reaction) => visibleProfiles.has(reaction.user_id))
        .map((reaction) => ({ ...reaction, user: visibleProfiles.get(reaction.user_id) }))

      if (requestId === requestIdRef.current) {
        setVisibleReactionTotal(rows.length)
        setReactionRows(visibleRows)
      }
    } catch (error) {
      console.error('Failed to load reaction users:', error)
      if (requestId === requestIdRef.current) {
        setLoadError(error?.message || 'Could not load reaction users. Try again.')
      }
    } finally {
      if (requestId === requestIdRef.current) setIsLoading(false)
    }
  }, [contentId, contentType, loveOnly, viewerId])

  useEffect(() => {
    if (!isOpen) return undefined

    const initialLoadTimer = window.setTimeout(() => {
      void loadReactions()
    }, 0)
    const channel = supabase
      .channel(`reaction-list-${contentType}-${contentId}-${Math.random().toString(36).slice(2)}`)
      .on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: 'content_reactions',
        filter: `content_id=eq.${contentId}`,
      }, (payload) => {
        const changed = payload?.new || payload?.old
        if (changed?.content_type === contentType && changed?.content_id === contentId) {
          void loadReactions()
        }
      })
      .subscribe()
    const handleLocalUpdate = (event) => {
      if (event.detail?.contentType === contentType && event.detail?.contentId === contentId) {
        void loadReactions()
      }
    }
    window.addEventListener('daet-heart-reactions-updated', handleLocalUpdate)

    return () => {
      window.clearTimeout(initialLoadTimer)
      requestIdRef.current += 1
      window.removeEventListener('daet-heart-reactions-updated', handleLocalUpdate)
      void supabase.removeChannel(channel)
    }
  }, [contentId, contentType, isOpen, loadReactions])

  useEffect(() => {
    if (!isOpen) return undefined
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') closeDialog()
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [closeDialog, isOpen])

  const filteredRows = useMemo(() => filterReactionRows(reactionRows, {
    reactionType: loveOnly ? 'love' : reactionType,
    sort,
    search,
  }), [loveOnly, reactionRows, reactionType, search, sort])

  const countText = eventComment
    ? `${count} ${count === 1 ? 'reaction' : 'reactions'}`
    : heartOnly
    ? `${count} ${count === 1 ? 'heart' : 'hearts'}`
    : `${count} ${count === 1 ? 'reaction' : label}`

  if (!count && !(onCountClick && eventComment)) {
    return heartOnly ? (
      <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-slate-500" aria-label={`${countText} total`}>
        <span>{countText}</span>
      </span>
    ) : null
  }

  return (
    <>
      <button
        type="button"
        onClick={() => onCountClick ? onCountClick() : setIsOpen(true)}
        className={`inline-flex min-w-0 shrink items-center gap-1 rounded-full px-2.5 py-1.5 text-[10px] font-semibold text-slate-600 transition active:scale-[0.98] ${heartOnly ? 'bg-transparent hover:bg-transparent' : 'bg-slate-100 hover:bg-slate-200'} ${eventComment ? 'event-comment-reaction-count' : ''}`}
        aria-label={`Show ${countText}`}
      >
        {!heartOnly && !eventComment && <span className="text-sm leading-none" aria-hidden="true">👍</span>}
        <span>{eventComment ? count : countText}</span>
      </button>

      {!onCountClick && isOpen && typeof document !== 'undefined' && createPortal(
        <div
          className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/30 p-3 sm:p-4"
          role="presentation"
          onClick={closeDialog}
        >
          <section
            className="flex max-h-[calc(100dvh-2rem)] w-full max-w-md flex-col overflow-hidden rounded-2xl bg-white shadow-2xl"
            role="dialog"
            aria-modal="true"
            aria-labelledby="reaction-list-title"
            onClick={(event) => event.stopPropagation()}
          >
            <header className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
              <div>
                <h2 id="reaction-list-title" className="text-sm font-bold text-slate-900">
                  {loveOnly ? 'People who liked this' : 'Reactions'}
                </h2>
                <p className="text-xs text-slate-500">{countText}</p>
              </div>
              <button
                type="button"
                onClick={closeDialog}
                className="rounded-full px-3 py-1.5 text-xs font-semibold text-slate-500 hover:bg-slate-100 hover:text-slate-700"
              >
                Close
              </button>
            </header>

            <div className="border-b border-slate-100 p-3">
              <label className="mb-2 block">
                <span className="sr-only">Search people who reacted</span>
                <input
                  type="search"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Search people"
                  className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-700 placeholder:text-slate-400"
                />
              </label>
              <div className="flex gap-2">
                {!loveOnly && (
                  <label className="min-w-0 flex-1">
                    <span className="sr-only">Filter by reaction</span>
                    <select
                      value={reactionType}
                      onChange={(event) => setReactionType(event.target.value)}
                      className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2 text-xs font-semibold text-slate-700"
                    >
                      <option value="all">All reactions</option>
                      {Object.entries(REACTION_LABELS).map(([type, reactionLabel]) => (
                        <option key={type} value={type}>{REACTION_EMOJIS[type]} {reactionLabel}</option>
                      ))}
                    </select>
                  </label>
                )}
                <label className="min-w-0 flex-1">
                  <span className="sr-only">Sort reactions</span>
                  <select
                    value={sort}
                    onChange={(event) => setSort(event.target.value)}
                    className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2 text-xs font-semibold text-slate-700"
                  >
                    <option value="newest">Newest first</option>
                    <option value="oldest">Oldest first</option>
                  </select>
                </label>
              </div>
            </div>

            <div className="min-h-24 overflow-y-auto p-2" aria-live="polite">
              {isLoading ? (
                <div className="p-4 text-center text-xs font-medium text-slate-500" role="status">
                  Updating reaction list…
                </div>
              ) : loadError ? (
                <div className="space-y-3 p-4 text-center">
                  <p className="text-xs font-medium text-red-600" role="alert">{loadError}</p>
                  <button
                    type="button"
                    onClick={() => void loadReactions()}
                    className="rounded-full bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-200"
                  >
                    Try again
                  </button>
                </div>
              ) : filteredRows.length ? (
                <div className="space-y-1">
                  {filteredRows.map((reaction) => {
                    const name = reaction.user.full_name || 'Community member'
                    const emoji = REACTION_EMOJIS[reaction.reaction_type] || '👍'
                    const reactionLabel = REACTION_LABELS[reaction.reaction_type] || 'Reaction'
                    const user = {
                      id: reaction.user_id,
                      full_name: name,
                      profile_image_url: reaction.user.profile_image_url || null,
                    }

                    return (
                      <div key={`${reaction.user_id}-${reaction.created_at}`} className="flex items-center gap-3 rounded-xl px-2 py-2">
                        <UserProfileLink
                          user={user}
                          className="relative flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full bg-linear-to-br from-sky-500 to-violet-600 text-xs font-bold text-white transition hover:ring-2 hover:ring-sky-300"
                        >
                          {user.profile_image_url
                            ? <Image src={user.profile_image_url} alt={name} width={36} height={36} unoptimized className="h-full w-full object-cover" />
                            : getInitials(name)}
                        </UserProfileLink>
                        <div className="min-w-0 flex-1">
                          <UserProfileLink
                            user={user}
                            className="block truncate text-sm font-semibold text-slate-900 hover:text-sky-700"
                          >
                            {name}
                          </UserProfileLink>
                          {!loveOnly && <p className="text-xs text-slate-500">{reactionLabel}</p>}
                        </div>
                        <span className="text-xl leading-none" title={reactionLabel} aria-label={reactionLabel}>{emoji}</span>
                      </div>
                    )
                  })}
                </div>
              ) : (
                <p className="px-3 py-6 text-center text-xs font-semibold text-slate-500">
                  {search.trim()
                    ? 'No people match your search.'
                    : visibleReactionTotal > 0
                    ? 'No visible people match this filter.'
                    : 'No visible profiles have reacted yet.'}
                </p>
              )}
            </div>
          </section>
        </div>,
        document.body,
      )}
    </>
  )
}
