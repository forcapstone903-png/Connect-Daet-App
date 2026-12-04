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
      .select('id, full_name, bio, city, country, email_verified, status, created_at')
      .eq('id', userId)
      .maybeSingle(),
    client.from('profiles')
      .select('full_name, bio, city, country')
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
  const canVerify = !isVerified && !staffManaged && areAccountVerificationChecksComplete(checks)

  return {
    application,
    isVerified,
    autoPublishOverride: trust?.auto_publish_override === true,
    staffManaged,
    canVerify,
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
  if (!session?.user_id) return respond({ success: false, message: 'Please sign in to verify your account.' }, 401)
  const client = getAdminClient()
  if (!client) return respond({ success: false, message: 'Account verification is not configured.' }, 500)

  let body
  try {
    body = await request.json()
  } catch {
    return respond({ success: false, message: 'An account verification action is required.' }, 400)
  }
  if (body?.action !== 'complete') {
    return respond({ success: false, message: 'Choose a valid account verification action.' }, 400)
  }

  try {
    let context = await getApplicationContext(client, session.user_id)
    if (context.isVerified) {
      return respond({
        success: true,
        isVerified: true,
        autoPublishOverride: context.autoPublishOverride,
        message: context.autoPublishOverride
          ? 'Your account is verified and trusted auto-publishing is enabled for eligible posts.'
          : 'Your account is verified, but trusted auto-publishing is not enabled.',
      })
    }
    if (!context.canVerify) {
      return respond({
        success: false,
        message: context.staffManaged
          ? 'A moderator has disabled automatic account verification for this account.'
          : 'Complete every account check before verifying your account.',
        checks: context.checks,
      }, 403)
    }

    const { data, error } = await client.rpc('complete_user_verification', {
      p_user_id: session.user_id,
    })
    if (error) throw error
    if (!data?.completed) {
      context = await getApplicationContext(client, session.user_id)
      return respond({
        success: false,
        message: context.staffManaged
          ? 'A moderator has disabled automatic account verification for this account.'
          : 'Your account no longer meets every verification check. Refresh the page to review the latest status.',
        checks: context.checks,
      }, context.canVerify ? 409 : 403)
    }
    return respond({
      success: true,
      isVerified: data.isVerified === true,
      autoPublishOverride: data.autoPublishOverride === true,
      message: data.autoPublishOverride
        ? 'Your account is verified and trusted auto-publishing is enabled for eligible posts.'
        : 'Your account is verified. Trusted auto-publishing is not enabled for this account.',
    })
  } catch (error) {
    console.error('Automatic account verification failed:', error)
    return respond({ success: false, message: 'Unable to verify your account.' }, 500)
  }
}
