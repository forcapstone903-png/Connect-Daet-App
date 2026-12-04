'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { Heart, ThumbsDown, ThumbsUp } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { trackUserActivity } from '@/lib/trackActivity'
import { isValidUuid } from '@/lib/uuid'
import ReactionListButton from './ReactionListButton'

const REACTION_TYPES = [
  { type: 'like', label: 'Like', color: 'text-sky-600', bg: 'bg-sky-50', emoji: '👍' },
  { type: 'love', label: 'Love', color: 'text-rose-600', bg: 'bg-rose-50', emoji: '❤️' },
  { type: 'laugh', label: 'Laugh', color: 'text-amber-600', bg: 'bg-amber-50', emoji: '😂' },
  { type: 'wow', label: 'Wow', color: 'text-violet-600', bg: 'bg-violet-50', emoji: '😮' },
  { type: 'sad', label: 'Sad', color: 'text-blue-600', bg: 'bg-blue-50', emoji: '😢' },
  { type: 'angry', label: 'Angry', color: 'text-red-600', bg: 'bg-red-50', emoji: '😡' },
]

export default function Reactions({ contentType, contentId, userId, onReact, onCountClick, onRequireAuth, compact = false, label, contentTitle = '', fullWidth = false, breakdown = false, heartOnly = false, compactFeed = false, voteControls = false, eventComment = false, simpleHeart = false }) {
  const [reactionCounts, setReactionCounts] = useState({})
  const [userReaction, setUserReaction] = useState(null)
  const [showPicker, setShowPicker] = useState(false)
  const [loading, setLoading] = useState(false)
  const [burstEmoji, setBurstEmoji] = useState(null)
  const pickerRef = useRef(null)
  const mutationVersionRef = useRef(0)
  const burstTimerRef = useRef(null)

  // Decorative emoji feedback: a burst floats up from the reaction button so a
  // tap feels acknowledged even before the request resolves. Purely visual.
  const triggerEmojiBurst = useCallback((emoji) => {
    if (!emoji) return
    setBurstEmoji(emoji)
    window.clearTimeout(burstTimerRef.current)
    burstTimerRef.current = window.setTimeout(() => setBurstEmoji(null), 950)
  }, [])

  useEffect(() => () => window.clearTimeout(burstTimerRef.current), [])

  const loadReactions = useCallback(async () => {
    if (!contentId || !isValidUuid(String(contentId))) return
    const requestVersion = mutationVersionRef.current
    try {
      const [allResult, userResult] = await Promise.all([
        supabase
          .from('content_reactions')
          .select('reaction_type')
          .eq('content_type', contentType)
          .eq('content_id', contentId),
        userId
          ? supabase
              .from('content_reactions')
              .select('reaction_type')
              .eq('content_type', contentType)
              .eq('content_id', contentId)
              .eq('user_id', userId)
              .maybeSingle()
          : Promise.resolve({ data: null }),
      ])

      if (allResult.error) throw allResult.error
      if (userResult.error) throw userResult.error

      const counts = {}
      ;(allResult.data || []).forEach((row) => {
        counts[row.reaction_type] = (counts[row.reaction_type] || 0) + 1
      })
      if (requestVersion !== mutationVersionRef.current) return
      setReactionCounts(counts)
      setUserReaction(userResult.data?.reaction_type || null)
    } catch (err) {
      console.error('Failed to load reactions:', err)
    }
  }, [contentType, contentId, userId])

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadReactions()
    }, 0)
    return () => clearTimeout(timer)
  }, [loadReactions])

  useEffect(() => {
    if (!contentType || !contentId || !supabase) return undefined

    const channelSuffix = Math.random().toString(36).slice(2)
    const channel = supabase.channel(`content-reactions-${contentType}-${contentId}-${channelSuffix}`)
    let subscription
    try {
      subscription = channel
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'content_reactions',
            filter: `content_type=eq.${contentType},content_id=eq.${contentId}`,
          },
          (payload) => {
            const changed = payload?.new || payload?.old
            if (!changed || changed.content_id !== contentId || changed.content_type !== contentType) return
            void loadReactions()
          }
        )
        .subscribe()
    } catch (error) {
      console.warn('Failed to subscribe to reaction updates:', error?.message || error)
      return undefined
    }

    return () => {
      try {
        subscription?.unsubscribe?.()
      } catch {
        // ignore channel cleanup edge cases
      }
      try {
        supabase.removeChannel(channel)
      } catch {
        // ignore channel cleanup edge cases
      }
    }
  }, [contentType, contentId, loadReactions])

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (pickerRef.current && !pickerRef.current.contains(e.target)) {
        setShowPicker(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  const totalCount = Object.values(reactionCounts).reduce((sum, n) => sum + n, 0)
  const primaryReaction = Object.entries(reactionCounts)
    .filter(([, count]) => count > 0)
    .sort(([, leftCount], [, rightCount]) => rightCount - leftCount)[0]?.[0]
  const primaryReactionMeta = REACTION_TYPES.find((reaction) => reaction.type === primaryReaction)

  // Determine the most used reaction (displayed as primary)
  const handleReact = async (reactionType) => {
    if (!userId) {
      if (onRequireAuth) onRequireAuth()
      else alert('Sign in or create an account to react to this content.')
      return
    }
    if (!isValidUuid(String(contentId))) {
      alert('This content is unavailable for reactions right now.')
      return
    }
    if (loading) return

    const previousReaction = userReaction
    const nextReaction = previousReaction === reactionType ? null : reactionType
    const previousCounts = reactionCounts
    mutationVersionRef.current += 1

    setShowPicker(false)
    setUserReaction(nextReaction)
    if (nextReaction) triggerEmojiBurst(REACTION_TYPES.find((reaction) => reaction.type === nextReaction)?.emoji)
    setReactionCounts((prev) => {
      const next = { ...prev }
      if (previousReaction) next[previousReaction] = Math.max(0, (next[previousReaction] || 0) - 1)
      if (nextReaction) next[nextReaction] = (next[nextReaction] || 0) + 1
      return next
    })
    setLoading(true)
    try {
      const alreadyLiked = previousReaction === reactionType
      const method = alreadyLiked ? 'DELETE' : 'POST'
      const response = await fetch('/info/api/reactions', {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ contentType, contentId, reactionType }),
      })

      const payload = await response.json().catch(() => ({ success: false, message: 'Unable to react to this content.' }))
      if (!response.ok || !payload.success) {
        throw new Error(payload.message || 'Unable to react to this content.')
      }

      if (previousReaction === 'love' || reactionType === 'love') {
        window.dispatchEvent(new CustomEvent('daet-heart-reactions-updated', {
          detail: { contentType, contentId },
        }))
      }
      if (onReact) onReact(reactionType, nextReaction)
      window.dispatchEvent(new Event('daet-notifications-updated'))
      if (userId && nextReaction) {
        void trackUserActivity({
          userId,
          activityType: 'react_content',
          entityType: contentType,
          entityId: contentId,
          description: `Reacted to ${contentTitle || contentType}`,
          metadata: {
            contentTitle: contentTitle || contentType,
            recipientUserId: null,
          },
        })
      }
      window.dispatchEvent(new Event('daet-feed-refresh'))
    } catch (err) {
      setUserReaction(previousReaction)
      setReactionCounts(previousCounts)
      console.error('Reaction error:', err)
      alert(err?.message || 'Failed to react. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  const activeReactionMeta = REACTION_TYPES.find((r) => r.type === userReaction)
  const visibleReactionTypes = REACTION_TYPES.filter((reaction) => (reactionCounts[reaction.type] || 0) > 0)
  const loveCount = reactionCounts.love || 0
  const displayedHeartCount = eventComment ? totalCount : loveCount
  if (!userId) {
    if (voteControls) {
      return (
        <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-slate-500" aria-label="Reaction counts">
          <span className="inline-flex items-center gap-1"><ThumbsUp className="h-4 w-4" aria-hidden="true" />{reactionCounts.like || 0}</span>
          <span className="inline-flex items-center gap-1"><ThumbsDown className="h-4 w-4" aria-hidden="true" />{reactionCounts.dislike || 0}</span>
        </div>
      )
    }
    if (heartOnly || eventComment) {
      return (
        <ReactionListButton
          contentType={contentType}
          contentId={contentId}
          viewerId={userId}
          count={displayedHeartCount}
          heartOnly
          label={label}
          eventComment={eventComment}
          onCountClick={onCountClick}
        />
      )
    }
    if (breakdown) {
      return (
        <div className="flex items-center gap-1 text-xs text-slate-500" aria-label={`${totalCount} reactions`}>
          <div className="flex items-center gap-1">
            {visibleReactionTypes.slice(0, 4).map((reaction) => (
              <span key={reaction.type} className="inline-flex items-center gap-0.5">
                <span aria-hidden="true">{reaction.emoji}</span>
                {reactionCounts[reaction.type]}
              </span>
            ))}
            {totalCount === 0 && <span>0 reactions</span>}
          </div>
          <ReactionListButton
            contentType={contentType}
            contentId={contentId}
            viewerId={userId}
            count={totalCount}
            label={label}
            onCountClick={onCountClick}
          />
        </div>
      )
    }
    return (
      totalCount > 0 ? (
        <ReactionListButton
          contentType={contentType}
          contentId={contentId}
          viewerId={userId}
          count={totalCount}
          label={label}
          onCountClick={onCountClick}
        />
      ) : (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500" aria-label="0 reactions">
          <span aria-hidden="true">{primaryReactionMeta?.emoji || '👍'}</span>
          0 reactions
        </span>
      )
    )
  }

  if (voteControls) {
    return (
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => handleReact('like')}
          disabled={loading}
          aria-label={userReaction === 'like' ? 'Remove like' : 'Like reply'}
          aria-pressed={userReaction === 'like'}
          className={`inline-flex h-9 items-center gap-2 rounded-full border px-3 text-xs font-semibold transition disabled:opacity-50 ${
            userReaction === 'like'
              ? 'border-sky-200 bg-sky-50 text-sky-700'
              : 'border-slate-200 bg-white text-slate-600 hover:border-sky-200 hover:bg-sky-50 hover:text-sky-700'
          }`}
        >
          <ThumbsUp className="h-4 w-4" aria-hidden="true" />
          <span>Like</span>
          <span className="tabular-nums">{reactionCounts.like || 0}</span>
        </button>
        <button
          type="button"
          onClick={() => handleReact('dislike')}
          disabled={loading}
          aria-label={userReaction === 'dislike' ? 'Remove dislike' : 'Dislike reply'}
          aria-pressed={userReaction === 'dislike'}
          className={`inline-flex h-9 items-center gap-2 rounded-full border px-3 text-xs font-semibold transition disabled:opacity-50 ${
            userReaction === 'dislike'
              ? 'border-rose-200 bg-rose-50 text-rose-700'
              : 'border-slate-200 bg-white text-slate-600 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700'
          }`}
        >
          <ThumbsDown className="h-4 w-4" aria-hidden="true" />
          <span>Dislike</span>
          <span className="tabular-nums">{reactionCounts.dislike || 0}</span>
        </button>
      </div>
    )
  }

  if (simpleHeart) {
    const active = userReaction === 'love'
    return (
      <button
        type="button"
        onClick={() => handleReact('love')}
        disabled={loading}
        aria-label={active ? 'Unlike' : 'Like'}
        aria-pressed={active}
        className={`inline-flex h-full w-full min-w-0 items-center justify-center gap-2 rounded-xl text-sm font-semibold transition disabled:opacity-50 ${
          active ? 'text-rose-600' : 'text-slate-600 hover:bg-rose-50 hover:text-rose-600'
        }`}
      >
        <Heart className={`h-4 w-4 ${active ? 'fill-current' : ''}`} aria-hidden="true" />
        <span className="profile-action-label">Like</span>
      </button>
    )
  }

  const togglePicker = () => {
    if (!userId) {
      if (onRequireAuth) onRequireAuth()
      else alert('Sign in or create an account to react to this content.')
      return
    }
    setShowPicker((value) => !value)
  }

  return (
    heartOnly || eventComment ? (
      <div ref={pickerRef} className={`relative flex min-w-0 items-center gap-1 ${compactFeed ? '' : 'w-full justify-center'}`}>
        <button
          type="button"
          onClick={() => handleReact('love')}
          disabled={loading}
          aria-label={userReaction === 'love' ? `Unlike, ${displayedHeartCount} hearts` : `Like with heart, ${displayedHeartCount} hearts`}
          aria-pressed={userReaction === 'love'}
          className={`usr-press usr-lift event-comment-reaction-trigger inline-flex h-9 min-w-0 items-center justify-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-2 py-1.5 text-sm font-medium transition ${compactFeed ? 'medium-home-heart-button' : 'flex-1'} ${
            userReaction === 'love' ? 'text-rose-600' : 'text-slate-600 hover:text-rose-600'
          }`}
        >
          <Heart aria-hidden="true" className={`${compactFeed ? 'h-[20px] w-[20px]' : 'h-4 w-4'} ${userReaction === 'love' ? 'fill-current' : ''}`} />
        </button>
        <ReactionListButton
          contentType={contentType}
          contentId={contentId}
          viewerId={userId}
          count={displayedHeartCount}
          heartOnly
          label={label}
          eventComment={eventComment}
          onCountClick={onCountClick}
        />
        {burstEmoji && <span aria-hidden="true" className="usr-emoji-burst">{burstEmoji}</span>}
      </div>
    ) : breakdown ? (
      <div ref={pickerRef} className="relative flex w-full min-w-0 flex-col items-center gap-0.5">
        <div className="flex h-4 items-center justify-center gap-0.5 text-xs leading-4" aria-hidden="true">
          {visibleReactionTypes.slice(0, 4).map((reaction) => (
            <span
              key={`${reaction.type}-${reactionCounts[reaction.type]}`}
              className="usr-emoji-pop"
              aria-label={`${reaction.label}: ${reactionCounts[reaction.type]}`}
              title={`${reaction.label}: ${reactionCounts[reaction.type]}`}
            >
              {reaction.emoji}
            </span>
          ))}
        </div>
        <button
          type="button"
          onClick={togglePicker}
          disabled={loading}
          aria-expanded={showPicker}
          aria-label={userReaction ? `${activeReactionMeta?.label || 'Reaction'} reaction, ${totalCount} total` : `React to this post, ${totalCount} total`}
          title="React to this post"
          className={`usr-press usr-lift inline-flex h-9 ${fullWidth ? 'min-w-0 w-full px-1' : 'min-w-[114px] px-4'} items-center justify-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 py-1.5 text-sm font-medium transition ${activeReactionMeta ? activeReactionMeta.color : 'text-slate-600 hover:text-slate-900'}`}
        >
          {activeReactionMeta ? <span key={activeReactionMeta.type} className="usr-emoji-pop text-base leading-none">{activeReactionMeta.emoji}</span> : <ThumbsUp aria-hidden="true" className="h-4 w-4" />}
          <span key={totalCount} className="usr-count-pop">{totalCount}</span>
        </button>
        {burstEmoji && <span aria-hidden="true" className="usr-emoji-burst">{burstEmoji}</span>}
        {showPicker && (
          <div className="usr-pop-in absolute bottom-full left-0 z-20 mb-2 flex translate-x-0 origin-bottom-left items-center gap-1 rounded-full border border-slate-200 bg-white px-2 py-1.5 shadow-xl">
            {REACTION_TYPES.map(({ type, label: pickerLabel, emoji }, index) => (
              <button
                key={type}
                type="button"
                onClick={() => handleReact(type)}
                style={{ animationDelay: `${index * 22}ms` }}
                className={`usr-emoji-btn usr-pop-in flex h-9 w-9 items-center justify-center rounded-full text-xl hover:bg-slate-50 ${userReaction === type ? 'bg-slate-100' : ''}`}
                title={pickerLabel}
                aria-label={pickerLabel}
                aria-pressed={userReaction === type}
              >
                {emoji}
              </button>
            ))}
          </div>
        )}
      </div>
    ) : (
    <div className="flex w-full min-w-0 items-center gap-2">
      {/* Primary reaction button */}
      <div className="relative min-w-0 flex-1" ref={pickerRef}>
        <button
          type="button"
          onClick={togglePicker}
          disabled={loading}
          aria-label={userReaction ? `${activeReactionMeta?.label || 'Reaction'} reaction, ${totalCount} total` : `React to this post, ${totalCount} total`}
          title="React to this post"
          className={`inline-flex h-9 max-w-full items-center gap-1.5 whitespace-nowrap rounded-lg px-2 py-1.5 text-xs font-semibold transition ${eventComment ? 'event-comment-reaction-trigger' : ''} ${fullWidth ? 'w-full justify-center' : ''} ${
            activeReactionMeta
              ? `${activeReactionMeta.bg} ${activeReactionMeta.color}`
              : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
          }`}
        >
          {userReaction && activeReactionMeta ? (
            <>
              <span className="text-sm leading-none">{activeReactionMeta.emoji}</span>
              {!compact && <span className="capitalize">{activeReactionMeta.label}</span>}
            </>
          ) : (
            <>
              {eventComment
                ? <Heart aria-hidden="true" className="h-3.5 w-3.5" />
                : <ThumbsUp aria-hidden="true" className="h-3.5 w-3.5" />}
              {!compact && (label || 'React')}
            </>
          )}

        </button>

        {burstEmoji && <span aria-hidden="true" className="usr-emoji-burst">{burstEmoji}</span>}

        {/* Reaction picker popover */}
        {showPicker && (
          <div className="usr-pop-in absolute bottom-full left-0 z-20 mb-2 flex origin-bottom-left items-center gap-1 rounded-full border border-slate-200 bg-white px-2 py-1.5 shadow-xl">
            {REACTION_TYPES.map(({ type, label, emoji }, index) => (
              <button
                key={type}
                type="button"
                onClick={() => handleReact(type)}
                style={{ animationDelay: `${index * 22}ms` }}
                className={`usr-emoji-btn usr-pop-in flex h-9 w-9 items-center justify-center rounded-full text-xl hover:bg-slate-50 ${userReaction === type ? 'bg-slate-100' : ''}`}
                title={label}
                aria-label={label}
                aria-pressed={userReaction === type}
              >
                {emoji}
              </button>
            ))}
          </div>
        )}
      </div>

      <ReactionListButton
        contentType={contentType}
        contentId={contentId}
        viewerId={userId}
        count={totalCount}
        label={label}
        eventComment={eventComment}
        onCountClick={onCountClick}
      />

      {/* Compact count badges for each reaction type */}
      {!compact && Object.keys(reactionCounts).length > 0 && (
        <div className="flex items-center gap-1">
          {Object.entries(reactionCounts)
            .filter(([, count]) => count > 0)
            .sort((a, b) => b[1] - a[1])
            .slice(0, 4)
            .map(([type, count]) => {
              const meta = REACTION_TYPES.find((r) => r.type === type)
              if (!meta) return null
              return (
                <span key={type} className="inline-flex items-center gap-0.5 rounded-full bg-slate-50 px-2 py-0.5 text-[10px] font-semibold text-slate-500" title={meta.label}>
                  <span>{meta.emoji}</span>
                  {count}
                </span>
              )
            })}
        </div>
      )}
    </div>
    )
  )
}