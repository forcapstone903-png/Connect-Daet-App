import { createClient } from '@supabase/supabase-js'
import { NextResponse } from 'next/server'
import { getServerSession } from '@/lib/serverAuth'
import { normalizeStaffRole } from '@/lib/staffRoles.mjs'
import { parseMentionCandidates } from '@/lib/mentions'
import { getActiveCommentRestriction } from '@/lib/contentRestrictions'
import { publicErrorMessage } from '@/lib/publicError'
import {
  checkCommentRateLimit,
  hasConfiguredCriticalCommentSafetySignal,
  MAX_COMMENT_LENGTH,
  sanitizeCommentContent,
} from '@/lib/commentSafety.mjs'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

export async function GET(request) {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim()
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()
  if (!supabaseUrl || !serviceRoleKey) {
    return NextResponse.json({ success: false, message: 'Comment service is not configured.' }, { status: 500 })
  }

  const blogId = new URL(request.url).searchParams.get('blogId')?.trim()
  if (!blogId) return NextResponse.json({ success: false, message: 'Blog id is required.' }, { status: 400 })

  try {
    const session = getServerSession(request)
    const viewerId = session?.user_id || null
    const adminSupabase = createClient(supabaseUrl, serviceRoleKey)
    const { data: blog, error: blogError } = await adminSupabase
      .from('info_blogs')
      .select('id, created_by')
      .eq('id', blogId)
      .eq('status', 'published')
      .eq('approval_status', 'approved')
      .or(`published_at.is.null,published_at.lte.${new Date().toISOString()}`)
      .maybeSingle()
    if (blogError) throw blogError
    if (!blog) return NextResponse.json({ success: false, message: 'This blog is no longer available.' }, { status: 404 })

    let query = adminSupabase
      .from('info_comments')
      .select('*, info_users(full_name, email, profile_image_url)')
      .eq('blog_id', blogId)
      .order('created_at', { ascending: false })

    const canSeeAllComments = viewerId && (
      viewerId === blog.created_by || normalizeStaffRole(session?.role) === 'admin'
    )
    if (!canSeeAllComments) {
      if (viewerId) query = query.or(`status.neq.rejected,user_id.eq.${viewerId}`)
      else query = query.neq('status', 'rejected')
    }

    const { data, error } = await query
    if (error) throw error
    return NextResponse.json({ success: true, comments: data || [] })
  } catch (error) {
    console.error('Blog comments load failed:', error.message || error)
    return NextResponse.json({ success: false, message: publicErrorMessage(error, 'Unable to load comments.') }, { status: 500 })
  }
}

export async function DELETE(request) {
  const session = getServerSession(request)
  if (!session?.user_id) {
    return NextResponse.json({ success: false, message: 'Please sign in to delete a comment.' }, { status: 401 })
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim()
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()
  if (!supabaseUrl || !serviceRoleKey) {
    return NextResponse.json({ success: false, message: 'Comment service is not configured.' }, { status: 500 })
  }

  const params = new URL(request.url).searchParams
  const commentId = params.get('commentId')?.trim()
  if (!commentId) {
    return NextResponse.json({ success: false, message: 'Comment id is required.' }, { status: 400 })
  }

  try {
    const adminSupabase = createClient(supabaseUrl, serviceRoleKey)
    const { data: comment, error: commentError } = await adminSupabase
      .from('info_comments')
      .select('id, blog_id, user_id')
      .eq('id', commentId)
      .maybeSingle()
    if (commentError) throw commentError
    if (!comment) return NextResponse.json({ success: false, message: 'Comment not found.' }, { status: 404 })

    const requestedBlogId = params.get('blogId')?.trim()
    if (requestedBlogId && requestedBlogId !== comment.blog_id) {
      return NextResponse.json({ success: false, message: 'Comment not found for this blog.' }, { status: 404 })
    }

    const { data: blog, error: blogError } = await adminSupabase
      .from('info_blogs')
      .select('id, created_by, comments_count')
      .eq('id', comment.blog_id)
      .maybeSingle()
    if (blogError) throw blogError
    if (!blog) return NextResponse.json({ success: false, message: 'Blog not found.' }, { status: 404 })

    const isAdmin = normalizeStaffRole(session.role) === 'admin'
    const isCommentAuthor = comment.user_id === session.user_id
    if (!isAdmin && !isCommentAuthor && blog.created_by !== session.user_id) {
      return NextResponse.json({ success: false, message: 'You can only delete your own comments.' }, { status: 403 })
    }

    const { data: deleted, error: deleteError } = await adminSupabase
      .from('info_comments')
      .delete()
      .eq('id', commentId)
      .eq('blog_id', comment.blog_id)
      .select('id')
      .maybeSingle()
    if (deleteError) throw deleteError
    if (!deleted) return NextResponse.json({ success: false, message: 'Comment was already removed.' }, { status: 404 })

    const warnings = []
    const { error: countError } = await adminSupabase
      .from('info_blogs')
      .update({ comments_count: Math.max(0, (Number(blog.comments_count) || 0) - 1) })
      .eq('id', blog.id)
    if (countError) {
      console.error('Blog comment count update failed:', countError)
      warnings.push('The comment was removed, but the comment count could not be updated.')
    }

    if (isAdmin) {
      const { error: auditError } = await adminSupabase.from('info_audit_log').insert({
        user_id: session.user_id,
        action: 'admin_deleted_blog_comment',
        table_name: 'info_comments',
        record_id: comment.id,
        changes: { blogId: comment.blog_id, commentAuthorId: comment.user_id },
      })
      if (auditError) {
        console.error('Blog comment deletion audit failed:', auditError)
        warnings.push('The comment was removed, but the activity log could not be saved.')
      }
    }

    return NextResponse.json({ success: true, commentId, warning: warnings.join(' ') || undefined })
  } catch (error) {
    console.error('Blog comment deletion failed:', error.message || error)
    return NextResponse.json({ success: false, message: publicErrorMessage(error, 'Unable to delete the comment.') }, { status: 500 })
  }
}

function isMissingNotificationColumn(error) {
  return error && (error.code === '42703' || error.code === 'PGRST204' || /column .* does not exist/i.test(error.message || ''))
}

async function createBlogCommentNotification(adminSupabase, { recipientId, actorId, blogId, blogOwnerId, actorName, content, commentId, isReply, isMention = false }) {
  if (!recipientId || recipientId === actorId) return

  const actionText = isMention ? `mentioned you in ${isReply ? 'a reply' : 'a comment'}` : isReply ? 'replied to your comment' : 'commented on your post'
  const notificationMessage = isMention ? `${actorName} ${actionText}.` : `${actorName} ${actionText}: ${content.slice(0, 120)}`
  const link = `/info/user/blogs/${blogId}#comment-${commentId || ''}`
  const { data: existing } = await adminSupabase
    .from('info_notifications')
    .select('id')
    .eq('user_id', recipientId)
    .eq('link', link)
    .eq('type', isMention ? 'mention' : 'comment')
    .eq('actor_id', actorId)
    .limit(1)

  if (existing?.length) return

  const notification = {
    user_id: recipientId,
    title: isMention ? 'You were mentioned' : isReply ? 'New reply to your comment' : 'New comment on your post',
    message: notificationMessage,
    type: isMention ? 'mention' : 'comment',
    is_read: false,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    link,
    post_id: blogId,
    comment_id: commentId || null,
    reply_id: isReply ? commentId || null : null,
    post_owner_id: blogOwnerId,
    actor_id: actorId,
  }

  let { error: notificationError } = await adminSupabase.from('info_notifications').insert(notification)
  if (isMissingNotificationColumn(notificationError)) {
    const { post_id, post_owner_id, ...baseNotification } = notification
    const fallbackResult = await adminSupabase.from('info_notifications').insert(baseNotification)
    notificationError = fallbackResult.error
    if (isMissingNotificationColumn(notificationError)) {
      const { actor_id, ...legacyNotification } = baseNotification
      const legacyResult = await adminSupabase.from('info_notifications').insert(legacyNotification)
      notificationError = legacyResult.error
    }
  }

  if (notificationError && notificationError.code !== '23505') {
    console.error('Blog comment notification failed:', notificationError.message || notificationError)
  }
}

async function persistBlogCommentMentions(adminSupabase, text, actorId, commentId, blogId, mentionRefs = [], isReply = false) {
  const mentions = []
  const audienceMentions = []
  const refs = Array.isArray(mentionRefs) ? mentionRefs : []

  for (const ref of refs) {
    if (!ref?.id || !ref?.displayName || !text.toLocaleLowerCase().includes(String(ref.displayName).trim().toLocaleLowerCase())) continue

    const { data: user } = await adminSupabase
      .from('info_users')
      .select('id, full_name')
      .eq('id', ref.id)
      .maybeSingle()

    if (!user?.id || user.id === actorId || mentions.some((mention) => mention.mentioned_user_id === user.id)) continue
    mentions.push({
      mentioned_user_id: user.id,
      display_name: user.full_name || ref.displayName,
      mentioned_by_user_id: actorId,
      content_type: 'comment',
      content_id: commentId,
      mention_text: ref.displayName,
    })
  }

  const audienceTokens = [...String(text || '').matchAll(/@(?:followers|highlights)\b/gi)].map((match) => match[0].slice(1).toLowerCase())
  if (audienceTokens.length) {
    const { data: followers } = await adminSupabase
      .from('user_follows')
      .select('follower_id')
      .eq('following_id', actorId)
      .neq('follower_id', actorId)
    const followerIds = [...new Set((followers || []).map((row) => row.follower_id).filter(Boolean))]
    audienceTokens.forEach((token) => {
      audienceMentions.push({
        mentioned_user_id: `mention-${token}`,
        display_name: token,
        mentioned_by_user_id: actorId,
        content_type: 'comment',
        content_id: commentId,
        mention_text: `@${token}`,
        isAudienceMention: true,
      })
    })
    for (const followerId of followerIds) {
      await createBlogCommentNotification(adminSupabase, {
        recipientId: followerId,
        actorId,
        blogId,
        blogOwnerId: null,
        actorName: 'Someone you follow',
        content: text,
        commentId,
        isReply,
        isMention: true,
      })
    }
  }

  for (const candidate of parseMentionCandidates(text)) {
    const exactResult = await adminSupabase
      .from('info_users')
      .select('id, full_name')
      .ilike('full_name', candidate.displayName)
      .limit(2)
    let user = (exactResult.data || []).length === 1 ? exactResult.data[0] : null
    if (!user) {
      const prefixResult = await adminSupabase
        .from('info_users')
        .select('id, full_name')
        .ilike('full_name', `${candidate.displayName}%`)
        .limit(2)
      const prefixMatches = prefixResult.data || []
      user = prefixMatches.length === 1 ? prefixMatches[0] : null
    }

    if (!user?.id || user.id === actorId || mentions.some((mention) => mention.mentioned_user_id === user.id)) continue
    mentions.push({
      mentioned_user_id: user.id,
      display_name: candidate.displayName,
      mentioned_by_user_id: actorId,
      content_type: 'comment',
      content_id: commentId,
      mention_text: candidate.displayName,
    })
  }

  if (mentions.length) {
    await adminSupabase.from('mentions').upsert(mentions, {
      onConflict: 'mentioned_user_id,content_type,content_id,mentioned_by_user_id',
      ignoreDuplicates: true,
    })
  }

  return [...mentions, ...audienceMentions]
}

export async function POST(request) {
  const session = getServerSession(request)
  const userId = session?.user_id || null
  if (!userId) {
    return NextResponse.json({ success: false, message: 'Please log in to comment.' }, { status: 401 })
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim()
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()
  if (!supabaseUrl || !serviceRoleKey) {
    return NextResponse.json({ success: false, message: 'Comment service is not configured.' }, { status: 500 })
  }

  try {
    const body = await request.json().catch(() => ({}))
    const blogId = String(body.blogId || '').trim()
    const rawContent = String(body.content || '').trim()
    const parentId = body.parentId ? String(body.parentId).trim() : null

    if (!blogId || !rawContent) {
      return NextResponse.json({ success: false, message: 'Comment content is required.' }, { status: 400 })
    }
    if (rawContent.length > MAX_COMMENT_LENGTH) {
      return NextResponse.json({ success: false, message: 'Your comment is too long.' }, { status: 400 })
    }
    const content = sanitizeCommentContent(rawContent)
    if (!content) {
      return NextResponse.json({ success: false, message: 'Comment content is required.' }, { status: 400 })
    }

    const adminSupabase = createClient(supabaseUrl, serviceRoleKey)
    const rateLimit = await checkCommentRateLimit(adminSupabase, request, userId)
    if (!rateLimit.allowed) {
      return NextResponse.json({ success: false, message: rateLimit.message }, { status: rateLimit.status })
    }
    const restriction = await getActiveCommentRestriction(adminSupabase, userId)
    if (restriction) {
      return NextResponse.json({ success: false, message: 'Your account is currently restricted from posting comments.' }, { status: 403 })
    }
    if (await hasConfiguredCriticalCommentSafetySignal(adminSupabase, content)) {
      return NextResponse.json({ success: false, message: 'This comment cannot be published because it violates a critical safety rule.' }, { status: 422 })
    }
    const { data: blog, error: blogError } = await adminSupabase
      .from('info_blogs')
      .select('id, title, status, created_by')
      .eq('id', blogId)
      .eq('status', 'published')
      .eq('approval_status', 'approved')
      .or(`published_at.is.null,published_at.lte.${new Date().toISOString()}`)
      .maybeSingle()

    if (blogError) throw blogError
    if (!blog) return NextResponse.json({ success: false, message: 'This blog is no longer available.' }, { status: 404 })

    const { data, error } = await adminSupabase
      .from('info_comments')
      .insert({
        blog_id: blogId,
        parent_id: parentId,
        user_id: userId,
        content,
        status: 'approved',
      })
      .select('*, info_users(full_name, email, profile_image_url)')
      .single()

    if (error) throw error
    if (data.status === 'rejected') {
      return NextResponse.json({
        success: true,
        comment: data,
        pendingApproval: true,
        message: 'Your comment was automatically hidden and sent to moderators for review because it matched a configured profanity filter.',
      })
    }

    const { data: actor } = await adminSupabase
      .from('info_users')
      .select('full_name, email')
      .eq('id', userId)
      .maybeSingle()
    const actorName = actor?.full_name || actor?.email || 'Someone'

    if (blog.created_by) {
      const { data: parentComment } = parentId
        ? await adminSupabase.from('info_comments').select('user_id').eq('id', parentId).maybeSingle()
        : { data: null }

      const recipients = new Set([blog.created_by, parentComment?.user_id].filter(Boolean))
      for (const recipientId of recipients) {
        await createBlogCommentNotification(adminSupabase, {
          recipientId,
          actorId: userId,
          blogId,
          blogOwnerId: blog.created_by,
          actorName,
          content,
          commentId: data.id,
          isReply: Boolean(parentId && recipientId === parentComment?.user_id),
        })
      }
    }

    const mentionRows = await persistBlogCommentMentions(adminSupabase, content, userId, data.id, blogId, body.mentionRefs, Boolean(parentId))
    const mentionData = mentionRows.map((mention) => ({ mentioned_user_id: mention.mentioned_user_id, display_name: mention.display_name || mention.mention_text }))
    if (mentionData.length) {
      await adminSupabase.from('info_comments').update({ mention_data: mentionData }).eq('id', data.id)
      data.mention_data = mentionData
    }
    for (const mention of mentionRows.filter((item) => !item.isAudienceMention)) {
      await adminSupabase
        .from('info_notifications')
        .delete()
        .eq('user_id', mention.mentioned_user_id)
        .eq('type', 'comment')
        .eq('actor_id', userId)
        .eq('link', `/info/user/blogs/${blogId}#comment-${data.id}`)

      await createBlogCommentNotification(adminSupabase, {
        recipientId: mention.mentioned_user_id,
        actorId: userId,
        blogId,
        blogOwnerId: blog.created_by,
        actorName,
        content,
        commentId: data.id,
        isReply: Boolean(parentId),
        isMention: true,
      })
    }

    return NextResponse.json({ success: true, comment: data })
  } catch (error) {
    console.error('Blog comment creation failed:', error.message || error)
    return NextResponse.json({ success: false, message: publicErrorMessage(error, 'Unable to submit your comment.') }, { status: 500 })
  }
}
