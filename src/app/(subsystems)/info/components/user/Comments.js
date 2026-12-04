'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ChevronDown, ChevronUp, ClipboardCopy, CornerDownRight, EyeOff, Flag, LoaderCircle, MessageSquare, MoreHorizontal, Pin, Search, SendHorizontal, SortDesc, X } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { trackUserActivity } from '@/lib/trackActivity'
import { notifyToast } from '@/lib/toast.mjs'
import { buildCommentThreads, sortCommentNodes } from '@/lib/commentThreads'
import { filterValidUuidValues } from '@/lib/uuid'
import Reactions from './Reactions'
import UserProfileLink from './UserProfileLink'
import MentionText from './MentionText'
import MentionsAutoSuggest from './MentionsAutoSuggest'
import ReportFormDialog from './ReportFormDialog'
import { useUserSession } from '@/lib/useUserSession'
import { normalizeStaffRole } from '@/lib/staffRoles.mjs'

const STICKERS = ['😀', '😂', '😍', '😎', '🤔', '😢', '😡', '🥳', '🤝', '❤️']

function formatRelativeTime(value) {
  if (!value) return ''
  const date = new Date(value)
  const diffMs = Date.now() - date.getTime()
  const mins = Math.floor(diffMs / 60000)
  if (mins < 1) return 'Now'
  if (mins < 60) return `${mins}m ago`
  const hours = Math.floor(mins / 60)
  if (hours < 24) return `${hours}h ago`
  const days = Math.floor(hours / 24)
  if (days < 7) return `${days}d ago`
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}

function getInitials(name = '') {
  return (name || 'U').split(' ').filter(Boolean).slice(0, 2).map((p) => p[0]?.toUpperCase() || '').join('') || 'U'
}

function countNestedReplies(comment) {
  if (!comment || !Array.isArray(comment.children)) return 0
  return comment.children.reduce((total, child) => total + 1 + countNestedReplies(child), 0)
}

function countCommentLikes(comment) {
  return Number(comment?._like_count ?? comment?.relevance_score ?? 0)
}

const INITIAL_VISIBLE_COMMENTS = 3
const EVENT_COMMENT_SORT_LABELS = { relevant: 'Most Relevant', newest: 'Newest', oldest: 'Oldest' }

function Comment({ comment, depth = 0, focused = false, eventStyle = false, children }) {
  return (
    <div
      id={`comment-${comment.id}`}
      className={`event-comment scroll-mt-24 ${depth > 0 ? 'is-reply' : ''} ${!eventStyle && depth > 0 ? 'ml-4 border-l-2 border-slate-100 pl-3 sm:ml-6 sm:pl-4' : ''} ${focused ? 'is-focused rounded-2xl ring-2 ring-sky-400 ring-offset-2' : ''}`}
      data-depth={depth}
    >
      {children}
    </div>
  )
}

export default function Comments({
  contentType,
  contentId,
  userId,
  contentOwnerId,
  contentTitle,
  onPinChange,
  sortBy = 'relevant',
  compact = false,
  replyOnly = false,
  sheetMode = false,
  focusCommentId = null,
  articleStyle = false,
  eventStyle = false,
  onClose,
  onCommentCountChange,
  onHeaderPointerDown,
  onHeaderPointerMove,
  onHeaderPointerUp,
  closeButtonRef,
}) {
  const pathname = usePathname()
  const { session } = useUserSession()
  const suspendedLimitedAccess = session?.suspended_limited_access === true
  const [comments, setComments] = useState([])
  const [currentUser, setCurrentUser] = useState(null)
  const [replyTo, setReplyTo] = useState(null)
  const [body, setBody] = useState('')
  const [mentionRefs, setMentionRefs] = useState([])
  const [submitting, setSubmitting] = useState(false)
  const [sortMode, setSortMode] = useState(sortBy)
  const [showGifPicker, setShowGifPicker] = useState(false)
  const [showStickerPicker, setShowStickerPicker] = useState(false)
  const [selectedGif, setSelectedGif] = useState(null)
  const [selectedSticker, setSelectedSticker] = useState(null)
  const [gifQuery, setGifQuery] = useState('')
  const [gifResults, setGifResults] = useState([])
  const [gifLoading, setGifLoading] = useState(false)
  const [gifError, setGifError] = useState('')
  const [showAllComments, setShowAllComments] = useState(false)
  const [openMenuId, setOpenMenuId] = useState(null)
  const [hiddenCommentIds, setHiddenCommentIds] = useState(() => new Set())
  const [editingCommentId, setEditingCommentId] = useState(null)
  const [editedCommentText, setEditedCommentText] = useState('')
  const [expandedReplyIds, setExpandedReplyIds] = useState({})
  const [reportTarget, setReportTarget] = useState(null)
  const [focusedCommentId, setFocusedCommentId] = useState(null)
  const [reactionDetails, setReactionDetails] = useState(null)
  const [reactionDetailsLoading, setReactionDetailsLoading] = useState(false)
  const commentBodyRef = useRef(null)
  const commentInputRef = useRef(null)

  const loadComments = useCallback(async () => {
    if (!contentId) return
    try {
      const { data, error } = await supabase
        .from('content_comments')
        .select('*, info_users!content_comments_user_id_fkey(full_name, profile_image_url)')
        .eq('content_type', contentType)
        .eq('content_id', contentId)
        .order('is_pinned', { ascending: false })
        .order('created_at', { ascending: true })

      if (error) throw error

      const commentIds = filterValidUuidValues((data || []).map((comment) => comment.id).filter(Boolean))
      const { data: reactionRows, error: reactionError } = commentIds.length
        ? await supabase
            .from('content_reactions')
            .select('content_id, user_id, reaction_type')
            .eq('content_type', 'comment')
            .in('content_id', commentIds)
        : { data: [], error: null }

      if (reactionError) throw reactionError
      const likesByComment = new Map()
      const likedCommentIds = new Set()
      ;(reactionRows || []).forEach((reaction) => {
        if (reaction.reaction_type !== 'like') return
        likesByComment.set(reaction.content_id, (likesByComment.get(reaction.content_id) || 0) + 1)
        if (reaction.user_id === userId) likedCommentIds.add(reaction.content_id)
      })

      setComments((data || []).map((comment) => ({
        ...comment,
        _like_count: likesByComment.get(comment.id) || 0,
        _liked_by_user: likedCommentIds.has(comment.id),
      })))
      if (focusCommentId) setShowAllComments(true)
    } catch (err) {
      console.error('Failed to load comments:', err)
    }
  }, [contentType, contentId, userId, focusCommentId])

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadComments()
    }, 0)

    return () => window.clearTimeout(timer)
  }, [loadComments, sortMode])

  useEffect(() => {
    if (!contentType || !contentId || !supabase) return undefined

    const channel = supabase.channel(`content-comments-${contentType}-${contentId}`)
      .on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: 'content_comments',
        filter: `content_type=eq.${contentType},content_id=eq.${contentId}`,
      }, (payload) => {
        const changed = payload?.new || payload?.old
        if (!changed || changed.content_id !== contentId || changed.content_type !== contentType) return
        void loadComments()
      })
      .subscribe()

    return () => {
      supabase.removeChannel(channel)
    }
  }, [contentType, contentId, loadComments])

  useEffect(() => {
    const loadCurrentUser = async () => {
      if (!userId) {
        setCurrentUser(null)
        return
      }

      const { data } = await supabase
        .from('info_users')
        .select('full_name, profile_image_url')
        .eq('id', userId)
        .maybeSingle()

      setCurrentUser(data || null)
    }

    const timer = window.setTimeout(() => {
      void loadCurrentUser()
    }, 0)

    return () => window.clearTimeout(timer)
  }, [userId])

  useEffect(() => {
    if (!focusCommentId || !comments.length) return undefined

    const timer = window.setTimeout(() => {
      const target = document.getElementById(`comment-${focusCommentId}`)
      if (!target) return
      target.scrollIntoView({ behavior: 'smooth', block: 'center' })
      setFocusedCommentId(String(focusCommentId))
      window.setTimeout(() => setFocusedCommentId(null), 2200)
    }, 80)

    return () => window.clearTimeout(timer)
  }, [comments, focusCommentId, showAllComments])

  const threads = useMemo(() => buildCommentThreads(comments, sortMode, userId), [comments, sortMode, userId])
  const totalCommentCount = comments.length
  const totalReplyCount = comments.filter((comment) => comment.parent_id).length
  const totalLikeCount = comments.reduce((sum, comment) => sum + countCommentLikes(comment), 0)
  const visibleThreads = sheetMode || showAllComments ? threads : threads.slice(0, compact ? 2 : INITIAL_VISIBLE_COMMENTS)
  const replyingToName = comments.find((comment) => comment.id === replyTo)?.info_users?.full_name || 'comment'

  useEffect(() => {
    onCommentCountChange?.(totalCommentCount)
  }, [onCommentCountChange, totalCommentCount])

  useEffect(() => {
    if (!sheetMode || !replyTo) return undefined
    const frame = window.requestAnimationFrame(() => commentInputRef.current?.focus())
    return () => window.cancelAnimationFrame(frame)
  }, [replyTo, sheetMode])

  const loadGifs = useCallback(async (query = gifQuery) => {
    setGifLoading(true)
    setGifError('')

    try {
      const response = await fetch(`/info/api/gifs?q=${encodeURIComponent(query || 'happy')}`, { credentials: 'same-origin' })
      const payload = await response.json().catch(() => ({ success: false, message: 'Unable to load GIFs.' }))

      if (!response.ok || !payload.success) {
        throw new Error(payload.message || 'Unable to load GIFs.')
      }

      const items = Array.isArray(payload.gifs) ? payload.gifs : []
      const gifs = items.filter((gif) => gif?.url)
      setGifResults(gifs)
      if (gifs.length === 0) {
        setGifError('No GIFs matched your search.')
      }
    } catch (error) {
      console.error('Failed to load GIFs:', error)
      setGifError('Could not load GIFs.')
      setGifResults([])
    } finally {
      setGifLoading(false)
    }
  }, [gifQuery])

  useEffect(() => {
    if (!showGifPicker) return undefined

    const timer = window.setTimeout(() => {
      void loadGifs(gifQuery)
    }, 175)

    return () => window.clearTimeout(timer)
  }, [showGifPicker, gifQuery, loadGifs])

  const handleEditComment = async (commentId) => {
    const trimmed = editedCommentText.trim()
    if (!userId || !trimmed || !commentId) return

    try {
      const { error } = await supabase
        .from('content_comments')
        .update({ body: trimmed })
        .eq('id', commentId)
        .eq('user_id', userId)

      if (error) throw error
      setEditingCommentId(null)
      setEditedCommentText('')
      setOpenMenuId(null)
      await loadComments()
    } catch (err) {
      console.error('Failed to update comment:', err)
      alert('Unable to update your comment. Please try again.')
    }
  }

  const handleDeleteComment = async (commentId) => {
    if (!commentId || !userId) return

    const confirmed = window.confirm('Are you sure you want to permanently delete this comment?')
    if (!confirmed) return

    try {
      const response = await fetch(`/info/api/comments?commentId=${encodeURIComponent(commentId)}`, {
        method: 'DELETE',
        credentials: 'same-origin',
      })
      const result = await response.json().catch(() => ({}))
      if (!response.ok || !result.success) throw new Error(result.message || 'Unable to delete the comment.')
      setOpenMenuId(null)
      await loadComments()
      if (result.warning) alert(result.warning)
    } catch (err) {
      console.error('Failed to delete comment:', err)
      alert(err?.message || 'Unable to delete the comment. Please try again.')
    }
  }

  const handleCopyComment = async (comment) => {
    const text = [comment.body, comment.gif_url, comment.sticker_url].filter(Boolean).join('\n')
    if (!text) {
      alert('There is no comment content to copy.')
      return
    }

    try {
      if (!navigator.clipboard?.writeText) throw new Error('Clipboard access is unavailable.')
      await navigator.clipboard.writeText(text)
      setOpenMenuId(null)
      alert('Comment copied.')
    } catch (error) {
      console.error('Failed to copy comment:', error)
      alert('Unable to copy this comment. Check your browser clipboard permissions and try again.')
    }
  }

  const handleReportComment = (comment) => {
    if (!userId || !comment?.id || comment.user_id === userId) return
    setOpenMenuId(null)
    setReportTarget(comment)
  }

  const submitCommentReport = async ({ reason, description }) => {
    try {
      const response = await fetch('/info/api/reports', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          reportType: 'comment',
          reason,
          description,
          itemId: reportTarget.id,
          itemTable: 'content_comments',
        }),
      })
      const result = await response.json()
      if (!response.ok || !result.success) throw new Error(result.message || 'Unable to submit this report.')
      setReportTarget(null)
    } catch (error) {
      console.error('Comment report failed:', error)
      throw error
    }
  }

  const handleHideComment = (commentId) => {
    if (!userId) return
    setHiddenCommentIds((previous) => new Set(previous).add(commentId))
    setOpenMenuId(null)
  }

  const handleSubmit = async () => {
    if (!userId) {
      alert('Please sign in to post a comment.')
      return
    }

    if ((!body.trim() && !selectedGif && !selectedSticker)) return

    const commentBody = body.trim() || (selectedGif ? 'GIF' : selectedSticker ? 'Sticker' : '')
    if (!commentBody) return

    setSubmitting(true)

    try {
      const response = await fetch('/info/api/comments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contentType,
          contentId,
          body: commentBody,
          replyTo: replyTo || null,
          gifUrl: selectedGif || null,
          stickerUrl: selectedSticker || null,
          mentionRefs,
        }),
      })

      const payload = await response.json().catch(() => ({ success: false, message: 'Unable to post comment.' }))
      if (!response.ok || !payload.success) {
        throw new Error(payload.message || 'Unable to post comment.')
      }

      const heldForReview = ['deleted', 'hidden', 'rejected'].includes(payload.comment?.status)
      if (heldForReview) {
        notifyToast(payload.message || 'Your comment was hidden and sent to moderators for review.', 'warning')
      }

      setBody('')
      setMentionRefs([])
      setReplyTo(null)
      setSelectedGif(null)
      setSelectedSticker(null)
      setShowGifPicker(false)
      setShowStickerPicker(false)
      const createdComment = payload.comment
        ? {
            ...payload.comment,
            info_users: {
              full_name: currentUser?.full_name || 'You',
              profile_image_url: currentUser?.profile_image_url || null,
            },
          }
        : null
      if (createdComment && !heldForReview) {
        setComments((previous) => {
          if (previous.some((comment) => comment.id === createdComment.id)) return previous
          return sortCommentNodes([...previous, createdComment], 'relevant', userId)
        })
      }
      if (sheetMode) {
        window.requestAnimationFrame(() => commentBodyRef.current?.scrollTo({ top: 0, behavior: 'smooth' }))
      }
      void loadComments()

      if (!heldForReview) {
        void trackUserActivity({
          userId,
          activityType: 'comment',
          entityType: contentType,
          entityId: contentId,
          description: `Commented on ${contentTitle || contentType}`,
          metadata: {
            contentTitle: contentTitle || '',
            body: commentBody,
            recipientUserId: null,
          },
        }).finally(() => window.dispatchEvent(new Event('daet-feed-refresh')))
      }
    } catch (err) {
      console.error('Failed to post comment:', err)
      alert(err?.message || 'Failed to post comment. Please try again.')
    } finally {
      setSubmitting(false)
    }
  }

  const handlePin = async (commentId, shouldPin) => {
    if (!userId || !contentOwnerId || userId !== contentOwnerId) return

    const { error } = await supabase
      .from('content_comments')
      .update({ is_pinned: shouldPin })
      .eq('id', commentId)
    if (error) {
      console.error('Failed to pin comment:', error)
      alert('Only the content owner can pin comments.')
      return
    }
    if (onPinChange) onPinChange(commentId, shouldPin)
    await loadComments()
  }

  const handleShowReactions = async (comment) => {
    setReactionDetails({ commentId: comment.id, reactions: [] })
    setReactionDetailsLoading(true)

    try {
      const { data: reactionRows, error: reactionError } = await supabase
        .from('content_reactions')
        .select('user_id, reaction_type, created_at')
        .eq('content_type', 'comment')
        .eq('content_id', comment.id)
        .order('created_at', { ascending: true })

      if (reactionError) throw reactionError

      const userIds = [...new Set((reactionRows || []).map((reaction) => reaction.user_id).filter(Boolean))]
      const { data: users, error: usersError } = userIds.length
        ? await supabase.from('info_users').select('id, full_name, profile_image_url').in('id', userIds)
        : { data: [], error: null }

      if (usersError) throw usersError

      const usersById = new Map((users || []).map((user) => [user.id, user]))
      setReactionDetails({
        commentId: comment.id,
        reactions: (reactionRows || []).map((reaction) => ({
          ...reaction,
          user: usersById.get(reaction.user_id) || null,
        })),
      })
    } catch (error) {
      console.error('Failed to load comment reactions:', error)
      setReactionDetails({ commentId: comment.id, reactions: [] })
    } finally {
      setReactionDetailsLoading(false)
    }
  }

  const renderComment = (comment, depth = 0) => {
    if (hiddenCommentIds.has(comment.id)) return null

    const authorName = comment.info_users?.full_name || 'Community member'
    const authorProfileUser = { id: comment.user_id, full_name: authorName, profile_image_url: comment.info_users?.profile_image_url || null }
    const isOwner = userId === comment.user_id
    const isAdmin = normalizeStaffRole(session?.role) === 'admin'
    const canDelete = Boolean(userId && (isAdmin || isOwner || userId === contentOwnerId))
    const canPin = userId && contentOwnerId && userId === contentOwnerId
    const replyCount = countNestedReplies(comment)
    const isMenuOpen = openMenuId === comment.id
    const isEditing = editingCommentId === comment.id
    const isReplyExpanded = Boolean(expandedReplyIds[comment.id])

    return (
      <Comment key={comment.id} comment={comment} depth={depth} focused={focusedCommentId === String(comment.id)} eventStyle={eventStyle}>
        <div className={`event-comment-content ${eventStyle ? '' : `${articleStyle ? 'border-b border-slate-200 p-3 transition-colors hover:bg-slate-50' : 'rounded-[18px] border p-3 shadow-sm transition-all duration-200 hover:shadow-md'} ${comment.is_pinned ? 'border-amber-200 bg-amber-50/60' : articleStyle ? 'bg-white' : 'border-slate-200 bg-slate-50/80'}`}`}>
          {comment.is_pinned && (
            <div className="mb-2 inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-amber-700">
              <Pin className="h-3 w-3" /> Pinned
            </div>
          )}

          <div className="event-comment-main-row flex items-start gap-3">
            <UserProfileLink user={authorProfileUser} className={`event-comment-avatar flex shrink-0 items-center justify-center overflow-hidden rounded-full border border-white bg-linear-to-br from-sky-500 to-violet-600 font-bold text-white active:scale-[0.98] ${eventStyle ? 'h-9 w-9 text-[10px]' : 'h-10 w-10 text-[10px] shadow-sm'}`}>
              {comment.info_users?.profile_image_url ? (
                <img src={comment.info_users.profile_image_url} alt={authorName} className="h-full w-full object-cover" />
              ) : (
                getInitials(authorName)
              )}
            </UserProfileLink>

            <div className="event-comment-body min-w-0 flex-1">
              <div className="event-comment-header flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <UserProfileLink user={authorProfileUser} className={`event-comment-author inline-flex items-center text-sm font-bold text-slate-900 hover:text-sky-700 active:text-sky-700 ${eventStyle ? 'font-semibold' : ''}`}>
                    {authorName}
                  </UserProfileLink>
                  <span className={`event-comment-time ml-2 text-xs text-slate-500 ${eventStyle ? 'ml-2' : ''}`}>{formatRelativeTime(comment.created_at)}</span>
                </div>

                <div className="relative flex shrink-0 items-center gap-2">
                  {canPin && !suspendedLimitedAccess && (
                    <button
                      type="button"
                      onClick={() => handlePin(comment.id, !comment.is_pinned)}
                      className={`rounded-full px-2 py-0.5 text-[10px] font-semibold transition ${
                        comment.is_pinned ? 'bg-amber-100 text-amber-700' : 'bg-slate-200 text-slate-600 hover:bg-slate-300'
                      }`}
                    >
                      {comment.is_pinned ? 'Unpin' : 'Pin'}
                    </button>
                  )}

                  {userId && <div className="relative">
                      <button
                        type="button"
                        onClick={() => setOpenMenuId(isMenuOpen ? null : comment.id)}
                        className={`event-comment-menu-button inline-flex h-7 w-7 items-center justify-center rounded-full text-slate-600 transition ${eventStyle ? 'bg-transparent hover:bg-slate-100' : 'bg-slate-100 hover:bg-slate-200'}`}
                        aria-label="Comment options"
                        aria-expanded={isMenuOpen}
                      >
                        <MoreHorizontal className="h-4 w-4" />
                      </button>

                      {isMenuOpen && (
                        <div className="absolute right-0 z-10 mt-2 w-36 rounded-xl border border-slate-200 bg-white p-1.5 shadow-lg">
                          <button
                            type="button"
                            onClick={() => handleCopyComment(comment)}
                            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-slate-700 transition hover:bg-slate-100"
                          >
                            <ClipboardCopy className="h-3.5 w-3.5" />
                            Copy
                          </button>
                          {isOwner || canDelete ? (
                            <>
                              {isOwner && !suspendedLimitedAccess && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingCommentId(comment.id)
                                    setEditedCommentText(comment.body || '')
                                    setOpenMenuId(null)
                                  }}
                                  className="w-full rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-slate-700 transition hover:bg-slate-100"
                                >
                                  Edit
                                </button>
                              )}
                              {canDelete && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setOpenMenuId(null)
                                    handleDeleteComment(comment.id)
                                  }}
                                  className="w-full rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-red-600 transition hover:bg-red-50"
                                >
                                  Delete
                                </button>
                              )}
                            </>
                          ) : (
                            <>
                              {userId && !suspendedLimitedAccess && (
                                <button
                                  type="button"
                                  onClick={() => handleReportComment(comment)}
                                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-slate-700 transition hover:bg-slate-100"
                                >
                                  <Flag className="h-3.5 w-3.5" />
                                  Report
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => handleHideComment(comment.id)}
                                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-slate-700 transition hover:bg-slate-100"
                              >
                                <EyeOff className="h-3.5 w-3.5" />
                                Hide
                              </button>
                            </>
                          )}
                        </div>
                      )}
                  </div>}
                </div>
              </div>

              {comment.gif_url && <img src={comment.gif_url} alt="GIF" className="mt-2 max-h-40 rounded-xl object-cover" />}
              {comment.sticker_url && <span className="mt-1 block text-3xl">{comment.sticker_url}</span>}

              {isEditing ? (
                <div className="mt-2">
                  <MentionsAutoSuggest
                    value={editedCommentText}
                    onChange={setEditedCommentText}
                    userId={userId}
                    initialMention={comment.mention_data?.[0]?.mentioned_user_id ? {
                      id: comment.mention_data[0].mentioned_user_id,
                      full_name: comment.mention_data[0].display_name,
                    } : null}
                    rows={3}
                  />
                  <div className="mt-2 flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingCommentId(null)
                        setEditedCommentText('')
                      }}
                      className="rounded-full px-3 py-1.5 text-xs font-semibold text-slate-500 transition hover:bg-slate-100 hover:text-slate-700"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={() => handleEditComment(comment.id)}
                      disabled={!editedCommentText.trim()}
                      className="rounded-full bg-sky-600 px-3 py-1.5 text-[11px] font-semibold text-white transition hover:bg-sky-700 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      Save
                    </button>
                  </div>
                </div>
              ) : (
                <MentionText text={comment.body} mentions={comment.mention_data} className={`event-comment-text text-sm leading-relaxed text-slate-700 ${eventStyle ? 'mt-1' : 'mt-1.5'}`} />
              )}

              {!isEditing && (
                <div className={`event-comment-actions mt-3 flex flex-wrap items-center gap-2 ${eventStyle ? 'mt-2' : ''}`}>
                  {!replyOnly && (
                    <div className={`event-comment-reactions max-w-full ${eventStyle ? '' : 'min-w-42.5'}`}>
                      <Reactions
                        contentType="comment"
                        contentId={comment.id}
                        userId={userId}
                        onCountClick={() => handleShowReactions(comment)}
                        contentTitle={contentTitle || contentType}
                        compact
                        label="reactions"
                        eventComment={eventStyle}
                        heartOnly={eventStyle}
                      />
                    </div>
                  )}

                  {(userId || (!eventStyle && !replyOnly && replyCount > 0)) && (
                    <button
                      type="button"
                      onClick={() => {
                        if (replyCount > 0 && !eventStyle && !replyOnly) {
                          setExpandedReplyIds((prev) => ({
                            ...prev,
                            [comment.id]: !prev[comment.id],
                          }))
                          return
                        }

                        if (!userId) return
                        if (replyTo === comment.id) {
                          setReplyTo(null)
                          setBody('')
                          setMentionRefs([])
                          return
                        }

                        const name = authorName || 'there'
                        setReplyTo(comment.id)
                        setBody(`${name} `)
                        setMentionRefs([{ id: comment.user_id, displayName: name }])
                      }}
                      className={`event-comment-reply-button inline-flex items-center gap-1 font-semibold text-slate-600 transition ${eventStyle ? '' : 'rounded-full bg-slate-100 px-2.5 py-1.5 text-[10px] hover:bg-slate-200 active:scale-[0.98]'}`}
                    >
                      {!eventStyle && <CornerDownRight className="h-3.5 w-3.5" />}
                      {userId
                        ? eventStyle || replyOnly ? 'Reply' : replyCount > 0 ? (isReplyExpanded ? 'Hide replies' : `${replyCount} ${replyCount === 1 ? 'reply' : 'replies'}`) : 'Reply'
                        : (isReplyExpanded ? 'Hide replies' : `${replyCount} ${replyCount === 1 ? 'reply' : 'replies'}`)}
                    </button>
                  )}
                  {(eventStyle || replyOnly) && replyCount > 0 && (
                    <button
                      type="button"
                      onClick={() => setExpandedReplyIds((previous) => ({ ...previous, [comment.id]: !previous[comment.id] }))}
                      className={eventStyle ? 'event-comment-replies-toggle' : 'rounded-full bg-slate-100 px-2.5 py-1.5 text-[10px] font-semibold text-slate-600 hover:bg-slate-200'}
                    >
                      {isReplyExpanded ? `▾ Hide replies (${replyCount})` : `▸ View ${replyCount} ${replyCount === 1 ? 'reply' : 'replies'}`}
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>

        {userId && replyTo === comment.id && !sheetMode && (
          <div className={`event-comment-inline-reply mt-2 ${eventStyle ? '' : 'ml-4 sm:ml-8'}`}>
            <div className={eventStyle ? '' : 'rounded-2xl border border-slate-200 bg-white p-2.5 shadow-sm'}>
              <div className="flex items-start gap-3">
                <UserProfileLink user={currentUser ? { id: userId, full_name: currentUser.full_name || 'You', profile_image_url: currentUser.profile_image_url || null } : null} className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-full bg-linear-to-br from-sky-500 to-violet-600 text-[9px] font-bold text-white active:scale-[0.98]">
                  {currentUser?.profile_image_url ? (
                    <img src={currentUser.profile_image_url} alt={currentUser.full_name || 'User'} className="h-full w-full object-cover" />
                  ) : (
                    getInitials(currentUser?.full_name || 'You')
                  )}
                </UserProfileLink>
                <div className="min-w-0 flex-1">
                  <MentionsAutoSuggest
                    value={body}
                    onChange={setBody}
                    placeholder={`Reply to ${authorName}...`}
                    rows={2}
                    userId={userId}
                    initialMention={{ id: comment.user_id, full_name: authorName }}
                    onMentionAdded={(user) => setMentionRefs((previous) => previous.some((item) => item.id === user.id)
                      ? previous
                      : [...previous, { id: user.id, displayName: user.full_name || 'User' }])}
                  />
                </div>
              </div>
              <div className="event-comment-reply-composer-actions mt-2 flex items-center justify-end gap-2">
                <button type="button" onClick={() => setReplyTo(null)} className="rounded-full px-3 py-1.5 text-xs font-semibold text-slate-500 transition hover:bg-slate-100 hover:text-slate-700">Cancel</button>
                <button
                  type="button"
                  onClick={() => handleSubmit()}
                  disabled={submitting || !body.trim()}
                  className="inline-flex items-center gap-1.5 rounded-full bg-sky-600 px-3 py-1.5 text-[11px] font-semibold text-white transition hover:bg-sky-700 disabled:opacity-50"
                >
                  <SendHorizontal className="h-3.5 w-3.5" />
                  {submitting ? 'Posting...' : 'Reply'}
                </button>
              </div>
            </div>
          </div>
        )}

        {comment.children?.length > 0 && isReplyExpanded && (
          <div className="event-comment-replies mt-3">
            {comment.children.map((child) => renderComment(child, depth + 1))}
          </div>
        )}
      </Comment>
    )
  }

  return (
    <div className={sheetMode && eventStyle ? 'event-detail-comment-panel event-comment-sheet-content flex h-full min-h-0 flex-col overflow-hidden' : eventStyle ? 'event-detail-comment-panel flex flex-col' : sheetMode ? 'flex h-full min-h-0 flex-col overflow-hidden' : compact ? 'mt-3 border-t border-slate-100 pt-3' : articleStyle ? 'flex flex-col overflow-hidden rounded-[22px] border border-slate-200 bg-white p-3 shadow-sm sm:p-4' : 'flex max-h-[80vh] flex-col overflow-hidden rounded-[22px] border border-slate-200 bg-white p-4 shadow-sm sm:p-5'}>
      {sheetMode && eventStyle && (
        <header className="event-comment-sheet-header">
          <div
            className="event-comment-sheet-handle"
            aria-hidden="true"
            onPointerDown={onHeaderPointerDown}
            onPointerMove={onHeaderPointerMove}
            onPointerUp={onHeaderPointerUp}
            onPointerCancel={onHeaderPointerUp}
          />
          <div className="event-comment-sheet-title-row">
            <h2>Comments ({totalCommentCount})</h2>
            <div className="event-comment-sheet-header-actions">
              <label className="sr-only" htmlFor="event-comment-sort">Sort comments</label>
              <select id="event-comment-sort" value={sortMode} onChange={(event) => setSortMode(event.target.value)}>
                <option value="relevant">Most Relevant</option>
                <option value="newest">Newest</option>
                <option value="oldest">Oldest</option>
              </select>
              <button
                ref={closeButtonRef}
                type="button"
                className="event-comment-sheet-close"
                onClick={onClose}
                aria-label="Close comments"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
          </div>
        </header>
      )}

      {!sheetMode && (
        <div className={`${eventStyle ? 'order-1 mb-3 mt-0 border-0 p-0' : articleStyle ? 'order-2 mb-3 mt-3 border-t border-slate-200 pt-3' : compact ? 'mb-3' : 'mb-4'} flex flex-wrap items-center justify-between gap-3`}>
          <div>
            <h3 className={`flex items-center gap-2 font-bold text-slate-900 ${compact ? 'text-xs' : articleStyle ? 'text-lg' : 'text-base'}`}>
              {!eventStyle && <MessageSquare className="h-4 w-4 text-sky-600" />}
              {eventStyle ? `Comments (${totalCommentCount})` : compact ? `${totalCommentCount} ${totalCommentCount === 1 ? 'comment' : 'comments'}` : 'Comments'}
            </h3>
            {!compact && !eventStyle && <p className="mt-1 text-xs text-slate-500">{totalCommentCount} comments · {totalLikeCount} likes · {totalReplyCount} replies</p>}
          </div>

          {!compact && (
            <div className="flex w-full items-center gap-1 overflow-x-auto whitespace-nowrap pb-0.5 sm:w-auto sm:justify-end">
              {eventStyle ? (
                <select
                  aria-label="Sort comments"
                  value={sortMode}
                  onChange={(event) => setSortMode(event.target.value)}
                  className="event-comment-sort-select"
                >
                  <option value="relevant">Most Relevant</option>
                  <option value="newest">Newest</option>
                  <option value="oldest">Oldest</option>
                </select>
              ) : (
                <>
                  <SortDesc className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                  {['relevant', 'newest', 'oldest', 'most_liked'].map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => setSortMode(mode)}
                      className={`shrink-0 rounded-full px-2.5 py-2 text-[10px] font-semibold capitalize transition sm:py-1 ${
                        sortMode === mode ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                      }`}
                    >
                      {mode.replace('_', ' ')}
                    </button>
                  ))}
                </>
              )}
            </div>
          )}
        </div>
      )}

      {threads.length > 0 ? (
        <div
          ref={sheetMode ? commentBodyRef : null}
          className={`${sheetMode && eventStyle ? 'event-comment-sheet-body' : ''} ${eventStyle ? 'order-2' : articleStyle ? 'order-3' : ''} min-h-0 flex-1 overflow-y-auto overscroll-contain pr-1`}
        >
          <div className={articleStyle ? 'space-y-0' : 'space-y-3'}>
            {visibleThreads.map((comment) => renderComment(comment))}
          </div>
        </div>
      ) : !compact ? (
        <div
          ref={sheetMode ? commentBodyRef : null}
          className={`${sheetMode && eventStyle ? 'event-comment-sheet-body event-comment-sheet-empty' : ''} ${eventStyle ? 'order-3 p-0 text-left' : `${articleStyle ? 'order-3' : ''} min-h-0 flex-1 rounded-2xl border border-dashed border-slate-200 bg-slate-50 p-6 text-center`}`}
        >
          {!eventStyle && <MessageSquare className="mx-auto mb-2 h-7 w-7 text-slate-400" />}
          <p className="text-sm text-slate-500">{eventStyle && sheetMode ? 'No comments yet. Be the first to comment.' : eventStyle ? 'No comments yet.' : 'No comments yet. Be the first to share your thoughts!'}</p>
        </div>
      ) : null}

      {!sheetMode && !compact && threads.length > INITIAL_VISIBLE_COMMENTS && (
        <div className={`${eventStyle || articleStyle ? 'order-4' : ''} mt-4 flex justify-center`}>
          <button
            type="button"
            onClick={() => setShowAllComments((value) => !value)}
            className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-slate-50 px-4 py-2 text-sm font-semibold text-slate-700 transition hover:border-slate-300 hover:bg-slate-100 active:scale-[0.99]"
          >
            {showAllComments ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
            {showAllComments ? 'Hide Comments' : 'See More Comments'}
          </button>
        </div>
      )}

      {!replyOnly && (!eventStyle || sheetMode || !replyTo) && <div className={`${eventStyle ? `event-comment-composer ${sheetMode ? 'order-1 rounded-[18px] border border-slate-200 bg-white p-3 shadow-sm' : 'order-0'}` : articleStyle ? 'order-1 rounded-none border-b border-slate-200 bg-white pb-3 shadow-none' : sheetMode ? 'shrink-0 border-t border-slate-200 bg-white p-2 pb-[calc(env(safe-area-inset-bottom)+0.5rem)] sm:p-3' : compact ? 'mb-3 rounded-xl border border-slate-200 bg-slate-50 p-2' : 'mt-4 rounded-[18px] border border-slate-200 bg-slate-50 p-3 shadow-sm'}`}>
        {userId ? (
          <>
            {articleStyle && !eventStyle && <p className="mb-2 text-sm font-bold text-slate-900">Share Your Thoughts</p>}
            {sheetMode && eventStyle && replyTo && (
              <div className="event-comment-replying-to">
                <span>Replying to <strong>{replyingToName}</strong></span>
                <button
                  type="button"
                  onClick={() => { setReplyTo(null); setBody(''); setMentionRefs([]) }}
                  aria-label="Cancel reply"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            )}
        <div className={`event-comment-composer-main flex items-start gap-3 ${eventStyle ? 'gap-2' : ''}`}>
          <UserProfileLink user={currentUser ? { id: userId, full_name: currentUser.full_name || 'You', profile_image_url: currentUser.profile_image_url || null } : null} className={`event-comment-composer-avatar flex shrink-0 items-center justify-center overflow-hidden rounded-full border border-white bg-linear-to-br from-sky-500 to-violet-600 text-[10px] font-bold text-white shadow-sm active:scale-[0.98] ${eventStyle ? 'h-9 w-9' : 'h-10 w-10'}`}>
            {currentUser?.profile_image_url ? (
              <img src={currentUser.profile_image_url} alt={currentUser.full_name || 'You'} className="h-full w-full object-cover" />
            ) : (
              getInitials(currentUser?.full_name || 'You')
            )}
          </UserProfileLink>

          <div className="min-w-0 flex-1">
            <MentionsAutoSuggest
              value={body}
              onChange={setBody}
              placeholder={eventStyle ? 'Write a comment...' : 'Write a comment…'}
              rows={compact ? 1 : 2}
              userId={userId}
              inputRef={sheetMode ? commentInputRef : null}
              onMentionAdded={(user) => setMentionRefs((previous) => previous.some((item) => item.id === user.id)
                ? previous
                : [...previous, { id: user.id, displayName: user.full_name || 'User' }])}
            />

            {(selectedGif || selectedSticker) && (
              <div className="mt-2 flex items-start gap-2 rounded-xl border border-sky-200 bg-sky-50 p-2">
                {selectedGif ? <img src={selectedGif} alt="Selected GIF preview" className="h-20 max-w-36 rounded-lg object-cover" /> : null}
                {selectedSticker ? <span className="flex h-20 w-20 items-center justify-center rounded-lg bg-white text-4xl">{selectedSticker}</span> : null}
                <button
                  type="button"
                  onClick={() => { setSelectedGif(null); setSelectedSticker(null) }}
                  className="ml-auto inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-white text-slate-500 hover:bg-slate-100 hover:text-red-600"
                  aria-label="Remove selected GIF or sticker"
                  title="Remove preview"
                >
                  <X className="h-4 w-4" />
                </button>
            </div>
            )}

            <div className="event-comment-composer-actions mt-2 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => { setShowGifPicker(!showGifPicker); setShowStickerPicker(false) }}
                  className="event-comment-media-button rounded-full bg-slate-100 px-2.5 py-1.5 text-[10px] font-semibold text-slate-600 transition hover:bg-slate-200 active:scale-[0.98]"
                >
                  GIF
                </button>
                <button
                  type="button"
                  onClick={() => { setShowStickerPicker(!showStickerPicker); setShowGifPicker(false) }}
                  className="event-comment-media-button rounded-full bg-slate-100 px-2.5 py-1.5 text-[10px] font-semibold text-slate-600 transition hover:bg-slate-200 active:scale-[0.98]"
                >
                  Sticker
                </button>
                {selectedGif && <span className="text-[10px] font-semibold text-emerald-600">✓ GIF</span>}
                {selectedSticker && <span className="text-[10px] font-semibold text-emerald-600">✓ Sticker</span>}
              </div>

              <button
                type="button"
                onClick={handleSubmit}
                disabled={submitting || (!body.trim() && !selectedGif && !selectedSticker)}
                data-empty={!body.trim() && !selectedGif && !selectedSticker}
                className={`event-comment-submit inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] font-semibold text-white transition disabled:cursor-not-allowed ${body.trim() || selectedGif || selectedSticker ? 'bg-sky-600 hover:bg-sky-700 disabled:opacity-100' : 'bg-sky-600 opacity-45 disabled:opacity-45'}`}
              >
                <SendHorizontal className="h-3.5 w-3.5" />
                {submitting ? 'Posting...' : 'Comment'}
              </button>
            </div>

            {showGifPicker && (
              <div className="mt-2 overflow-hidden rounded-xl border border-slate-200 bg-white">
                <div className="flex items-center gap-2 border-b border-slate-100 px-3 py-2">
                  <Search className="h-4 w-4 shrink-0 text-slate-400" />
                  <input
                    value={gifQuery}
                    onChange={(event) => setGifQuery(event.target.value)}
                    placeholder="Search Giphy GIFs..."
                    className="min-w-0 flex-1 bg-transparent text-sm outline-none"
                  />
                </div>

                {gifLoading ? (
                  <div className="grid grid-cols-3 gap-2 p-2" role="status" aria-label="Loading GIFs">
                    {[0, 1, 2, 3, 4, 5].map((item) => <div key={item} className="h-20 animate-pulse rounded-lg bg-slate-100" aria-hidden="true" />)}
                  </div>
                ) : gifError ? (
                  <div className="px-3 py-4 text-center text-xs font-semibold text-slate-500">
                    {gifError}
                  </div>
                ) : (
                  <div className="max-h-56 overflow-y-auto p-2">
                    <div className="grid grid-cols-3 gap-2">
                      {gifResults.map((gif) => (
                        <button
                          key={gif.id || gif.url}
                          type="button"
                          onClick={() => { setSelectedGif(gif.url); setSelectedSticker(null); setShowGifPicker(false); setGifQuery('') }}
                          className="overflow-hidden rounded-lg border border-slate-100 bg-slate-50 transition hover:ring-2 hover:ring-sky-500"
                        >
                          <img src={gif.url} alt={gif.title || 'Giphy GIF'} className="h-20 w-full object-cover" />
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {showStickerPicker && (
              <div className="mt-2 flex flex-wrap gap-1 rounded-xl border border-slate-200 bg-white p-2">
                {STICKERS.map((sticker) => (
                  <button
                    key={sticker}
                    type="button"
                    onClick={() => { setSelectedSticker(sticker); setSelectedGif(null); setShowStickerPicker(false) }}
                    className="flex h-10 w-10 items-center justify-center rounded-lg text-xl transition hover:bg-slate-100"
                  >
                    {sticker}
                  </button>
                ))}
              </div>
            )}
          </div>
          </div>
          </>
        ) : (
          <div className="flex items-center justify-between gap-3">
            <p className="text-sm font-medium text-slate-600">Sign in to comment and join the conversation.</p>
            <Link
              href={`/info/login?redirect=${encodeURIComponent(pathname || '/info/visitor')}`}
              className="shrink-0 rounded-full bg-sky-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-sky-700"
            >
              Sign in
            </Link>
          </div>
        )}
      </div>}

      {reactionDetails && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/30 p-3 sm:items-center sm:p-4"
          role="presentation"
          onClick={() => setReactionDetails(null)}
        >
          <div
            className="flex max-h-[min(70vh,28rem)] w-full max-w-sm flex-col overflow-hidden rounded-2xl bg-white shadow-2xl"
            role="dialog"
            aria-modal="true"
            aria-labelledby="comment-reactions-title"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
              <h2 id="comment-reactions-title" className="text-sm font-bold text-slate-900">Reactions</h2>
              <button
                type="button"
                onClick={() => setReactionDetails(null)}
                className="rounded-full px-2 py-1 text-xs font-semibold text-slate-500 hover:bg-slate-100 hover:text-slate-700"
              >
                Close
              </button>
            </div>

            <div className="min-h-20 overflow-y-auto p-2">
              {reactionDetailsLoading ? (
                <div className="space-y-2 p-2" role="status" aria-label="Loading reactions">
                  {[0, 1, 2].map((item) => (
                    <div key={item} className="flex items-center gap-3 rounded-xl px-2 py-2" aria-hidden="true">
                      <div className="h-9 w-9 animate-pulse rounded-full bg-slate-200" />
                      <div className="h-3 w-2/3 animate-pulse rounded-full bg-slate-100" />
                    </div>
                  ))}
                </div>
              ) : reactionDetails.reactions.length > 0 ? (
                <div className="space-y-1">
                  {reactionDetails.reactions.map((reaction) => {
                    const name = reaction.user?.full_name || 'Community member'
                    const emoji = { like: '👍', love: '❤️', laugh: '😂', wow: '😮', sad: '😢', angry: '😡' }[reaction.reaction_type] || '👍'
                    const reactionName = { like: 'Like', love: 'Love', laugh: 'Laugh', wow: 'Wow', sad: 'Sad', angry: 'Angry' }[reaction.reaction_type] || 'Reaction'
                    const reactionUser = { id: reaction.user_id, full_name: name, profile_image_url: reaction.user?.profile_image_url || null }

                    return (
                      <div key={`${reaction.user_id}-${reaction.created_at}`} className="flex items-center gap-3 rounded-xl px-2 py-2">
                        <UserProfileLink href={`/info/user/profile/${encodeURIComponent(reaction.user_id)}?from=reactions`} user={reactionUser} className="relative flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full bg-linear-to-br from-sky-500 to-violet-600 text-xs font-bold text-white transition hover:ring-2 hover:ring-sky-300">
                          {reaction.user?.profile_image_url ? (
                            <img src={reaction.user.profile_image_url} alt={name} className="h-full w-full object-cover" />
                          ) : (
                            getInitials(name)
                          )}
                        </UserProfileLink>
                        <div className="min-w-0 flex-1">
                          <UserProfileLink href={`/info/user/profile/${encodeURIComponent(reaction.user_id)}?from=reactions`} user={reactionUser} className="block truncate text-sm font-semibold text-slate-900 hover:text-sky-700">
                            {name}
                          </UserProfileLink>
                          <p className="text-xs text-slate-500">{reactionName}</p>
                        </div>
                        <span className="text-xl leading-none" title={reactionName}>{emoji}</span>
                      </div>
                    )
                  })}
                </div>
              ) : (
                <div className="px-3 py-6 text-center text-xs font-semibold text-slate-500">No reactions yet.</div>
              )}
            </div>
          </div>
        </div>
      )}
      {reportTarget && (
        <ReportFormDialog
          subject="comment"
          onClose={() => setReportTarget(null)}
          onSubmit={submitCommentReport}
        />
      )}
    </div>
  )
}