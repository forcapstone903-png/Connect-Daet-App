import { NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { getServerSession } from '@/lib/serverAuth'
import { getActivePublishingRestriction } from '@/lib/contentRestrictions'
import {
  areAccountVerificationChecksComplete,
  getAccountVerificationChecks,
  isVerificationBlockedByStaff,
} from '@/lib/accountVerification.mjs'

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

async function getApplicationContext(client, userId) {
  const [userResult, profileResult, applicationResult, warningsResult, restriction] = await Promise.all([
    client.from('info_users')
      .select('id, full_name, email, bio, city, country, email_verified, profile_image_url, status, created_at')
      .eq('id', userId)
      .maybeSingle(),
    client.from('profiles')
      .select('full_name, bio, city, country, profile_image_url, cover_photo_url')
      .eq('user_id', userId)
      .maybeSingle(),
    client.from('verification_applications')
      .select('id, reason, status, review_notes, submitted_at, reviewed_at')
      .eq('user_id', userId)
      .order('submitted_at', { ascending: false })
      .limit(1)
      .maybeSingle(),
    client.from('user_warnings')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userId),
    getActivePublishingRestriction(client, userId),
  ])
  const failed = [userResult, profileResult, applicationResult, warningsResult].find((result) => result.error)
  if (failed) throw failed.error
  if (!userResult.data) throw new Error('Your account could not be found.')

  const user = userResult.data
  const profile = profileResult.data || {}
  const createdAt = Date.parse(user.created_at)
  const accountAgeDays = Number.isFinite(createdAt)
    ? Math.max(0, Math.floor((Date.now() - createdAt) / 86400000))
    : 0
  const trustResult = await client.from('user_trust_profiles')
    .select('is_verified, auto_publish_override, updated_by')
    .eq('user_id', userId)
    .maybeSingle()
  if (trustResult.error && !['42P01', 'PGRST205'].includes(trustResult.error.code)) throw trustResult.error

  const trust = trustResult.data || null
  const application = applicationResult.data || null
  const checks = getAccountVerificationChecks({
    user,
    profile,
    accountAgeDays,
    hasActiveRestriction: Boolean(restriction),
    warningCount: warningsResult.count || 0,
  })
  const isVerified = trust?.is_verified === true
  const staffManaged = isVerificationBlockedByStaff(trust, userId)
  const canApply = !isVerified
    && application?.status !== 'pending'
    && areAccountVerificationChecksComplete(checks)

  return {
    email: user.email,
    application,
    isVerified,
    autoPublishOverride: trust?.auto_publish_override === true,
    staffManaged,
    canApply,
    accountAgeDays,
    checks,
  }
}

export async function GET(request) {
  const session = getServerSession(request)
  if (!session?.user_id) return respond({ success: false, message: 'Please sign in to view verification status.' }, 401)
  const client = getAdminClient()
  if (!client) return respond({ success: false, message: 'Account verification is not configured.' }, 500)

  try {
    const context = await getApplicationContext(client, session.user_id)
    return respond({ success: true, ...context })
  } catch (error) {
    console.error('Account verification status lookup failed:', error)
    return respond({ success: false, message: 'Unable to load verification status.' }, 500)
  }
}

export async function POST(request) {
  const session = getServerSession(request)
  if (!session?.user_id) return respond({ success: false, message: 'Please sign in to apply for account verification.' }, 401)
  const client = getAdminClient()
  if (!client) return respond({ success: false, message: 'Account verification is not configured.' }, 500)

  let body
  try {
    body = await request.json()
  } catch {
    return respond({ success: false, message: 'A verification application is required.' }, 400)
  }
  if (body?.action !== 'apply') {
    return respond({ success: false, message: 'Choose a valid verification application action.' }, 400)
  }
  const reason = typeof body.reason === 'string' ? body.reason.trim() : ''
  if (reason.length < 20 || reason.length > 1000) {
    return respond({ success: false, message: 'Explain why you are applying in 20 to 1000 characters.' }, 400)
  }

  try {
    const context = await getApplicationContext(client, session.user_id)
    if (context.isVerified) {
      return respond({ success: false, message: 'Your account already has a verified badge.' }, 409)
    }
    if (context.application?.status === 'pending') {
      return respond({ success: false, message: 'Your verification application is already awaiting moderator review.' }, 409)
    }
    if (!context.canApply) {
      return respond({
        success: false,
        message: 'Complete every account check before applying for a verified badge.',
        checks: context.checks,
      }, 403)
    }

    const { data, error } = await client.from('verification_applications')
      .insert({ user_id: session.user_id, reason })
      .select('id, reason, status, submitted_at')
      .single()
    if (error?.code === '23505') {
      return respond({ success: false, message: 'Your verification application is already awaiting moderator review.' }, 409)
    }
    if (error) throw error

    return respond({
      success: true,
      application: data,
      message: 'Your verified badge application has been submitted for moderator review.',
    })
  } catch (error) {
    console.error('Verification application submission failed:', error)
    return respond({ success: false, message: 'Unable to submit your verification application.' }, 500)
  }
}
