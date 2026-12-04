import { NextResponse } from 'next/server'
import { getServerSession } from '@/lib/serverAuth'
import { createSupabaseServiceRoleClient } from '@/lib/supabaseAdmin'
import { buildMyContentItems } from '@/lib/myContent.mjs'
import { isValidUuid } from '@/lib/uuid'
import { notifyModerators } from '@/lib/adminNotifications'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

function respond(body, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: { 'Cache-Control': 'private, no-store, no-cache, must-revalidate' },
  })
}

export async function GET(request) {
  const userId = getServerSession(request)?.user_id
  if (!userId) return respond({ success: false, message: 'Please sign in to view your content.' }, 401)

  const client = createSupabaseServiceRoleClient()
  if (!client) return respond({ success: false, message: 'Your content service is not configured.' }, 500)

  try {
    const archived = new URL(request.url).searchParams.get('archived') === 'true'
    const filterArchiveStatus = (query) => archived
      ? query.eq('status', 'archived')
      : query.neq('status', 'archived')
    const results = await Promise.all([
      filterArchiveStatus(client.from('info_blogs')
        .select('id, title, excerpt, content, category, status, approval_status, submitted_at, created_at, rejection_reason')
        .eq('created_by', userId))
        .order('created_at', { ascending: false }),
      filterArchiveStatus(client.from('info_user_posts')
        .select('id, title, content, status, created_at')
        .eq('user_id', userId))
        .order('created_at', { ascending: false }),
      filterArchiveStatus(client.from('forum_threads')
        .select('id, title, content, status, tags, created_at')
        .eq('created_by', userId))
        .order('created_at', { ascending: false }),
      filterArchiveStatus(client.from('info_events')
        .select('id, title, description, category, status, approval_status, submitted_at, created_at, start_date, rejection_reason')
        .eq('created_by', userId))
        .order('created_at', { ascending: false }),
      filterArchiveStatus(client.from('info_tourist_spots')
        .select('id, name, description, category, status, created_at')
        .eq('created_by', userId))
        .order('created_at', { ascending: false }),
    ])
    const failedResult = results.find((result) => result.error)
    if (failedResult) throw failedResult.error

    return respond({
      success: true,
      items: buildMyContentItems({
        blogs: results[0].data || [],
        posts: results[1].data || [],
        forums: results[2].data || [],
        events: results[3].data || [],
        touristSpots: results[4].data || [],
      }),
    })
  } catch (error) {
    console.error('User content list failed:', error)
    return respond({ success: false, message: 'Unable to load your content right now.' }, 500)
  }
}

const CONTENT_TABLES = Object.freeze({
  blog: { table: 'info_blogs', ownerColumn: 'created_by', select: 'id, status, approval_status' },
  post: { table: 'info_user_posts', ownerColumn: 'user_id', select: 'id, status' },
  forum: { table: 'forum_threads', ownerColumn: 'created_by', select: 'id, status' },
  event: { table: 'info_events', ownerColumn: 'created_by', select: 'id, status, approval_status' },
  tourist_spot: { table: 'info_tourist_spots', ownerColumn: 'created_by', select: 'id, status' },
})

export async function PATCH(request) {
  const userId = getServerSession(request)?.user_id
  if (!userId) return respond({ success: false, message: 'Please sign in to manage your content.' }, 401)

  const client = createSupabaseServiceRoleClient()
  if (!client) return respond({ success: false, message: 'Your content service is not configured.' }, 500)

  let body
  try {
    body = await request.json()
  } catch {
    return respond({ success: false, message: 'A valid content action is required.' }, 400)
  }

  const { action, contentType, contentId } = body || {}
  const definition = Object.prototype.hasOwnProperty.call(CONTENT_TABLES, contentType)
    ? CONTENT_TABLES[contentType]
    : null
  if (!definition || !['archive', 'restore'].includes(action) || !isValidUuid(contentId)) {
    return respond({ success: false, message: 'Choose a valid content item and archive action.' }, 400)
  }

  try {
    const { data: current, error: lookupError } = await client
      .from(definition.table)
      .select(definition.select)
      .eq('id', contentId)
      .eq(definition.ownerColumn, userId)
      .maybeSingle()
    if (lookupError) throw lookupError
    if (!current) return respond({ success: false, message: 'Content not found or not owned by you.' }, 404)

    let update
    if (action === 'archive') {
      const canArchive = contentType === 'blog'
        ? current.status === 'published' && current.approval_status === 'approved'
        : contentType === 'event'
          ? current.status === 'published' && current.approval_status === 'approved'
          : contentType === 'tourist_spot'
            ? current.status === 'active'
            : ['active', 'published'].includes(current.status)
      if (!canArchive) {
        return respond({ success: false, message: 'Only published content can be archived.' }, 409)
      }
      update = { status: 'archived', updated_at: new Date().toISOString() }
      if (contentType === 'blog' || contentType === 'event') update.published_at = null
    } else {
      if (current.status !== 'archived') {
        return respond({ success: false, message: 'This content is not archived.' }, 409)
      }
      const now = new Date().toISOString()
      update = {
        status: contentType === 'tourist_spot'
          ? 'active'
          : ['post', 'forum'].includes(contentType)
            ? 'pending'
            : 'published',
        updated_at: now,
      }
      if (contentType === 'blog' || contentType === 'event') update.published_at = now
    }

    const { data, error } = await client
      .from(definition.table)
      .update(update)
      .eq('id', contentId)
      .eq(definition.ownerColumn, userId)
      .select('id, status')
      .maybeSingle()
    if (error) throw error
    if (!data) return respond({ success: false, message: 'Content not found or not owned by you.' }, 404)

    if (action === 'restore' && ['post', 'forum'].includes(contentType)) {
      await notifyModerators(client, {
        actorId: userId,
        title: 'Archived content restored for review',
        message: `Restored ${contentType === 'forum' ? 'a forum discussion' : 'a community post'} and submitted it for moderator review.`,
        type: 'warning',
        link: contentType === 'forum' ? '/info/admin/forum' : '/info/admin/post-moderation',
      })
    }

    return respond({ success: true, item: data })
  } catch (error) {
    console.error('User content archive action failed:', error)
    return respond({ success: false, message: 'Unable to update this content right now.' }, 500)
  }
}
