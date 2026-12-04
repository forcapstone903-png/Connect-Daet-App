'use client'

import { Bookmark, MessageCircle, Repeat2 } from 'lucide-react'
import Reactions from './Reactions'
import ShareRepost from './ShareRepost'
import PostActionMenu from './PostActionMenu'
import { useUserSession } from '@/lib/useUserSession'

export default function SocialActionBar({ contentType, contentId, userId, commentCount = 0, onToggleComments, isSaved = false, onToggleSave, onRepost, originalPost = null, repostContentType, repostContentId, heartOnly = false, compactFeed = false, profileStyle = false, postOptions = null, postActionMenuProps = {}, shareUrl, showOverflowMenu = true }) {
  const { session } = useUserSession()
  const suspendedLimitedAccess = session?.suspended_limited_access === true
  const reportTableByType = {
    announcement: 'info_announcements',
    blog: 'info_blogs',
    event: 'info_events',
    forum: 'forum_threads',
    forum_thread: 'forum_threads',
    post: 'info_user_posts',
    user_post: 'info_user_posts',
    tourist_spot: 'info_tourist_spots',
  }
  const authorId = originalPost?.author?.id || originalPost?.created_by || originalPost?.user_id
  const canReportOriginal = Boolean(userId && contentId && authorId && String(authorId) !== String(userId))
  const hasExplicitReportTable = Object.prototype.hasOwnProperty.call(postActionMenuProps, 'reportItemTable')
  const reportItemTable = hasExplicitReportTable
    ? postActionMenuProps.reportItemTable
    : canReportOriginal ? reportTableByType[contentType] : undefined
  const reportItemId = postActionMenuProps.reportItemId || contentId
  const resolvedMenuProps = {
    ...postActionMenuProps,
    reportItemTable,
    reportItemId: reportItemTable ? reportItemId : undefined,
  }
  const gridColumns = suspendedLimitedAccess ? 'grid-cols-2' : showOverflowMenu ? 'grid-cols-5' : 'grid-cols-4'

  const copyContentLink = async () => {
    try {
      const url = new URL(shareUrl || window.location.href, window.location.origin).toString()
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(url)
      } else {
        const input = document.createElement('textarea')
        input.value = url
        input.style.position = 'fixed'
        input.style.opacity = '0'
        document.body.appendChild(input)
        input.select()
        const copied = document.execCommand('copy')
        input.remove()
        if (!copied) throw new Error('Clipboard access is unavailable.')
      }
      window.alert('Link copied to clipboard.')
    } catch (error) {
      console.error('Content link copy failed:', error)
      window.alert('Unable to copy the content link.')
    }
  }

  if (profileStyle) {
    return (
      <div className="profile-action-bar flex min-w-0 items-center gap-2">
        <div className="profile-action-buttons grid min-w-0 flex-1 grid-cols-4 divide-x divide-slate-200 rounded-xl border border-slate-200 bg-white p-1">
          <div className="min-w-0">
            <Reactions contentType={contentType} contentId={contentId} userId={userId} simpleHeart />
          </div>
          <button
            type="button"
            onClick={onToggleComments}
            className="inline-flex h-full min-h-10 min-w-0 items-center justify-center gap-2 rounded-xl text-sm font-semibold text-slate-600 transition hover:bg-sky-50 hover:text-sky-700"
            aria-label={`Comment, ${commentCount} comments`}
          >
            <MessageCircle className="h-4 w-4" aria-hidden="true" />
            <span className="profile-action-label">Comment</span>
          </button>
          {!suspendedLimitedAccess ? (
            <ShareRepost
              contentType={repostContentType ?? contentType}
              contentId={repostContentId ?? contentId}
              userId={userId}
              onRepost={onRepost}
              originalPost={originalPost}
              fullWidth
              buttonClassName="profile-repost-action h-full min-h-10 rounded-xl text-sm hover:bg-sky-50 hover:text-sky-700"
            />
          ) : (
            <button
              type="button"
              disabled
              aria-label="Reposting is unavailable for this account"
              className="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl text-sm font-semibold text-slate-400"
            >
              <Repeat2 className="h-4 w-4" aria-hidden="true" />
              <span className="profile-action-label">Repost</span>
            </button>
          )}
          {!suspendedLimitedAccess ? (
            <button
              type="button"
              onClick={onToggleSave}
              title={isSaved ? 'Remove from saved items' : 'Save post'}
              aria-label={isSaved ? 'Remove from saved items' : 'Save post'}
              aria-pressed={isSaved}
              className={`inline-flex h-full min-h-10 min-w-0 items-center justify-center gap-2 rounded-xl text-sm font-semibold transition hover:bg-sky-50 ${
                isSaved ? 'text-emerald-600' : 'text-slate-600 hover:text-sky-700'
              }`}
            >
              <Bookmark className={`h-4 w-4 ${isSaved ? 'fill-current' : ''}`} aria-hidden="true" />
              <span className="profile-action-label">{isSaved ? 'Saved' : 'Save'}</span>
            </button>
          ) : (
            <button
              type="button"
              disabled
              aria-label="Saving is unavailable for this account"
              className="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl text-sm font-semibold text-slate-400"
            >
              <Bookmark className="h-4 w-4" aria-hidden="true" />
              <span className="profile-action-label">Save</span>
            </button>
          )}
        </div>
        {showOverflowMenu && (postOptions || (
          <PostActionMenu
            {...resolvedMenuProps}
            contentType={contentType}
            contentId={contentId}
            userId={userId}
            contentTitle={originalPost?.title}
            shareUrl={shareUrl}
            onCopyLink={resolvedMenuProps.onCopyLink || copyContentLink}
          />
        ))}
      </div>
    )
  }

  return (
    <div className={compactFeed
      ? 'tourism-action-row medium-home-action-row mt-0 flex min-w-0 items-center gap-4 pt-0'
      : `tourism-action-row mt-3 grid min-w-0 items-end gap-1.5 pt-3 sm:gap-2 ${gridColumns}`}>
      <div className={`flex min-w-0 items-center ${compactFeed ? '' : 'order-3 justify-center'}`}>
        <Reactions contentType={contentType} contentId={contentId} userId={userId} compact fullWidth={!compactFeed} breakdown heartOnly={heartOnly} compactFeed={compactFeed} />
      </div>

      <button
        type="button"
        onClick={onToggleComments}
        className={`tourism-action usr-press usr-lift inline-flex h-9 min-w-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-full border border-slate-200 bg-slate-50 px-2 py-1.5 text-xs font-semibold ${compactFeed ? 'medium-home-action' : 'order-2 w-full'}`}
        title="Comments"
        aria-label={`Comments, ${commentCount}`}
      >
        <MessageCircle className={compactFeed ? 'h-4 w-4' : 'h-3.5 w-3.5'} aria-hidden="true" />
        <span key={commentCount} className="usr-count-pop font-bold">{commentCount}</span>
      </button>

      {!suspendedLimitedAccess && <div className={`flex h-9 min-w-0 items-center justify-center ${compactFeed ? 'medium-home-action' : 'order-1 w-full'}`}>
        {/* Reactions/comments may key on the repost instance, so the repost
            action takes its own explicit target when one is supplied. */}
        <ShareRepost contentType={repostContentType ?? contentType} contentId={repostContentId ?? contentId} userId={userId} onRepost={onRepost} originalPost={originalPost} fullWidth compactFeed={compactFeed} />
      </div>}

      {!suspendedLimitedAccess ? (compactFeed ? (
        <>
          <button
            type="button"
            onClick={onToggleSave}
            className={`tourism-action medium-home-save usr-press inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs ${isSaved ? 'text-emerald-500' : 'text-slate-500'}`}
            title={isSaved ? 'Remove from saved items' : 'Save post'}
            aria-label={isSaved ? 'Remove from saved items' : 'Save post'}
            aria-pressed={isSaved}
          >
            <Bookmark className={`h-[18px] w-[18px] ${isSaved ? 'fill-current' : ''}`} aria-hidden="true" />
          </button>
          {showOverflowMenu && (postOptions || (
            <PostActionMenu
              {...resolvedMenuProps}
              contentType={contentType}
              contentId={contentId}
              userId={userId}
              contentTitle={originalPost?.title}
              shareUrl={shareUrl}
              onCopyLink={resolvedMenuProps.onCopyLink || copyContentLink}
            />
          ))}
        </>
      ) : (
        <>
          <button
            type="button"
            onClick={onToggleSave}
            className={`tourism-action usr-press usr-lift inline-flex h-9 min-w-0 w-full items-center justify-center gap-1.5 whitespace-nowrap rounded-full border px-2 py-1.5 text-xs font-semibold ${
              isSaved ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-slate-200 bg-slate-50'
            }`}
            title={isSaved ? 'Remove from saved items' : 'Save post'}
            aria-label={isSaved ? 'Remove from saved items' : 'Save post'}
            aria-pressed={isSaved}
          >
            <Bookmark key={isSaved ? 'saved' : 'unsaved'} className={`usr-emoji-pop h-3.5 w-3.5 ${isSaved ? 'fill-current' : ''}`} aria-hidden="true" />
            <span className="hidden sm:inline">{isSaved ? 'Saved' : 'Save'}</span>
          </button>
          {showOverflowMenu && <div className="flex items-center justify-center">
            {postOptions || (
              <PostActionMenu
                {...resolvedMenuProps}
                contentType={contentType}
                contentId={contentId}
                userId={userId}
                contentTitle={originalPost?.title}
                shareUrl={shareUrl}
                onCopyLink={resolvedMenuProps.onCopyLink || copyContentLink}
              />
            )}
          </div>}
        </>
      )) : null}
    </div>
  )
}