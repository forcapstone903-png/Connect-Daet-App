import { createClient } from '@supabase/supabase-js'
import { NextResponse } from 'next/server'
import { authorizeAdminApi } from '@/lib/adminApiAuth'
import { isValidUuid } from '@/lib/uuid'
import { notifyUserRecipients } from '@/lib/userNotificationDelivery.mjs'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

function getAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim()
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()
  return url && key
    ? createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } })
    : null
}

function respond(body, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: { 'Cache-Control': 'private, no-store, no-cache, must-revalidate' },
  })
}

function normalizeRole(role) {
  const normalized = String(role || '').trim().toLowerCase()
  return ['administrator', 'super_admin'].includes(normalized) ? 'admin' : normalized
}

function isVerificationModerator(role) {
  return ['admin', 'moderator'].includes(normalizeRole(role))
}

async function loadUsers(client, userIds) {
  const ids = [...new Set(userIds.filter(Boolean))]
  if (!ids.length) return new Map()
  const { data, error } = await client
    .from('info_users')
    .select('id, full_name, email, user_type, status, created_at')
    .in('id', ids)
  if (error) throw error
  return new Map((data || []).map((user) => [user.id, user]))
}

export async function GET(request) {
  const authorization = authorizeAdminApi(request)
  if (authorization.response) return authorization.response
  if (!isVerificationModerator(authorization.session.role)) {
    return respond({ success: false, message: 'Only moderators and administrators can manage verification.' }, 403)
  }
  const client = getAdminClient()
  if (!client) return respond({ success: false, message: 'Verification management is not configured.' }, 500)

  const params = new URL(request.url).searchParams
  const view = params.get('view') || 'applications'
  try {
    if (view === 'applications') {
      const { data: applications, error } = await client
        .from('verification_applications')
        .select('id, user_id, reason, status, submitted_at')
        .eq('status', 'pending')
        .order('submitted_at', { ascending: true })
        .limit(100)
      if (error) throw error

      const users = await loadUsers(client, (applications || []).map((application) => application.user_id))
      const applicationUserIds = [...users.keys()]
      const { data: trustProfiles, error: trustError } = applicationUserIds.length
        ? await client.from('user_trust_profiles')
            .select('user_id, is_verified, auto_publish_override')
            .in('user_id', applicationUserIds)
        : { data: [], error: null }
      if (trustError) throw trustError
      const trustByUser = new Map((trustProfiles || []).map((profile) => [profile.user_id, profile]))

      return respond({
        success: true,
        applications: (applications || []).map((application) => ({
          ...application,
          user: users.get(application.user_id) || null,
          trust: trustByUser.get(application.user_id) || { is_verified: false, auto_publish_override: false },
        })),
      })
    }

    if (view === 'accounts') {
      const search = String(params.get('search') || '')
        .trim()
        .replace(/[\u0000-\u001f\u007f,()"%*\\]/g, '')
        .slice(0, 100)
      const requestedPage = Number.parseInt(params.get('page') || '1', 10)
      const requestedPageSize = Number.parseInt(params.get('pageSize') || '10', 10)
      const pageSize = Number.isInteger(requestedPageSize) ? Math.min(50, Math.max(1, requestedPageSize)) : 10
      const page = Number.isInteger(requestedPage) ? Math.max(1, requestedPage) : 1
      const pattern = `%${search}%`
      const queryAccounts = (pageNumber) => {
        let query = client.from('info_users')
          .select('id, full_name, email, user_type, status, created_at', { count: 'exact' })
        if (search) query = query.or(`full_name.ilike.${pattern},email.ilike.${pattern}`)
        return query
          .order('created_at', { ascending: false })
          .range((pageNumber - 1) * pageSize, pageNumber * pageSize - 1)
      }
      let { data: accounts, error, count } = await queryAccounts(page)
      if (error) throw error
      const total = count || 0
      const pageCount = Math.ceil(total / pageSize)
      const currentPage = pageCount ? Math.min(page, pageCount) : 1
      if (currentPage !== page) {
        const pageResult = await queryAccounts(currentPage)
        if (pageResult.error) throw pageResult.error
        accounts = pageResult.data
      }
      accounts = accounts || []
      const { data: trustProfiles, error: trustError } = accounts.length
        ? await client.from('user_trust_profiles')
            .select('user_id, is_verified, auto_publish_override, updated_at')
            .in('user_id', accounts.map((user) => user.id))
        : { data: [], error: null }
      if (trustError) throw trustError
      const trustByUser = new Map((trustProfiles || []).map((profile) => [profile.user_id, profile]))

      return respond({
        success: true,
        accounts: accounts.map((user) => ({
          ...user,
          trust: trustByUser.get(user.id) || { is_verified: false, auto_publish_override: false },
        })),
        pagination: { page: currentPage, pageSize, total, pageCount },
      })
    }

    return respond({ success: false, message: 'Choose a valid verification view.' }, 400)
  } catch (error) {
    console.error('Verification management lookup failed:', error)
    return respond({ success: false, message: 'Unable to load verification information.' }, 500)
  }
}

export async function PATCH(request) {
  const authorization = authorizeAdminApi(request)
  if (authorization.response) return authorization.response
  if (!isVerificationModerator(authorization.session.role)) {
    return respond({ success: false, message: 'Only moderators and administrators can manage verification.' }, 403)
  }
  const client = getAdminClient()
  if (!client) return respond({ success: false, message: 'Verification management is not configured.' }, 500)

  let body
  try {
    body = await request.json()
  } catch {
    return respond({ success: false, message: 'A verification action is required.' }, 400)
  }

  const actorId = authorization.session.user_id
  try {
    if (body?.action === 'review-application') {
      const applicationId = String(body.applicationId || '')
      const decision = String(body.decision || '')
      const reviewNotes = typeof body.reviewNotes === 'string' ? body.reviewNotes.trim() : ''
      if (!isValidUuid(applicationId) || !['approved', 'rejected'].includes(decision)
        || reviewNotes.length > 1000 || decision === 'rejected' && !reviewNotes) {
        return respond({ success: false, message: 'Provide a valid application decision and review note.' }, 400)
      }

      const { data, error } = await client.rpc('review_verification_application', {
        p_application_id: applicationId,
        p_reviewer_id: actorId,
        p_decision: decision,
        p_review_notes: reviewNotes,
        p_auto_publish_override: body.autoPublishOverride !== false,
      })
      if (error) throw error
      if (!data?.completed) return respond({ success: false, message: 'This application has already been reviewed.' }, 409)

      const message = decision === 'approved'
        ? 'Your account verification application was approved.'
        : `Your account verification application was not approved.${reviewNotes ? ` Note: ${reviewNotes}` : ''}`
      try {
        await notifyUserRecipients(client, [{
          user_id: data.userId,
          title: decision === 'approved' ? 'Account verified' : 'Verification application update',
          message,
          type: decision === 'approved' ? 'success' : 'warning',
          link: '/info/user/settings',
          actor_id: actorId,
        }], 'verification-review')
      } catch (notificationError) {
        console.error('Verification decision notification failed:', notificationError)
      }
      return respond({ success: true, review: data })
    }

    if (body?.action === 'update-trust') {
      const userId = String(body.userId || '')
      const isVerified = body.isVerified === true
      const autoPublishOverride = body.autoPublishOverride === true
      if (!isValidUuid(userId) || (autoPublishOverride && !isVerified)) {
        return respond({ success: false, message: 'Choose a valid account trust configuration.' }, 400)
      }
      const { data, error } = await client.rpc('update_user_trust_profile', {
        p_user_id: userId,
        p_actor_id: actorId,
        p_is_verified: isVerified,
        p_auto_publish_override: autoPublishOverride,
      })
      if (error) throw error
      return respond({ success: true, trust: data })
    }

    return respond({ success: false, message: 'Choose a valid verification action.' }, 400)
  } catch (error) {
    console.error('Verification management action failed:', error)
    return respond({ success: false, message: 'Unable to save the verification change.' }, 500)
  }
}
