import { createClient } from '@supabase/supabase-js'
import { NextResponse } from 'next/server'
import { getServerSession } from '@/lib/serverAuth'
import { clientIp, consumeRateLimit } from '@/lib/rateLimit'
import { notifyAdministrators, notifyModerators } from '@/lib/adminNotifications'
import { isValidReportDetails, normalizeReportDetails } from '@/lib/reportDetails.mjs'
import {
  buildReportedContentSnapshot,
  getReportedContentContextSource,
  getReportableContentSource,
} from '@/lib/reportedContentEvidence.mjs'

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

function isMissingOptionalColumn(error) {
  return ['42703', 'PGRST204'].includes(error?.code)
    || /column .* does not exist|could not find the .* column/i.test(error?.message || '')
}

export async function POST(request) {
  const reporterId = getServerSession(request)?.user_id || null
  if (!reporterId) return respond({ success: false, message: 'Please sign in to submit a report.' }, 401)
  const client = getAdminClient()
  if (!client) return respond({ success: false, message: 'Report submission is not configured.' }, 500)

  const limit = await consumeRateLimit(client, { scope: 'report', key: reporterId, max: 20, windowSeconds: 3600 })
  if (!limit.allowed) {
    return respond({ success: false, message: limit.unavailable ? 'Reporting is temporarily unavailable.' : 'You have sent many reports recently. Please try again later.' }, limit.unavailable ? 503 : 429)
  }

  let body
  try {
    body = await request.json()
  } catch {
    return respond({ success: false, message: 'A report reason and explanation are required.' }, 400)
  }
  const tableName = String(body?.itemTable || '')
  const source = getReportableContentSource(tableName)
  const itemId = String(body?.itemId || '').trim()
  const { reason, description } = normalizeReportDetails(body?.reason, body?.description)
  if (!source || !itemId || !isValidReportDetails({ reason, description })) {
    return respond({ success: false, message: 'Choose a report reason and explain the issue in at least 20 characters.' }, 400)
  }

  let itemResult = await client
    .from(tableName)
    .select(source.select)
    .eq('id', itemId)
    .maybeSingle()
  if (itemResult.error && source.fallbackSelect && isMissingOptionalColumn(itemResult.error)) {
    itemResult = await client
      .from(tableName)
      .select(source.fallbackSelect)
      .eq('id', itemId)
      .maybeSingle()
  }
  const { data: item, error: itemError } = itemResult
  if (itemError) {
    console.error('Report target lookup failed:', itemError.message)
    return respond({ success: false, message: 'Unable to verify the reported content.' }, 500)
  }
  if (!item) return respond({ success: false, message: 'The reported content could not be found.' }, 404)
  const reportedUserId = item[source.authorColumn] || null
  if (reportedUserId === reporterId) return respond({ success: false, message: 'You cannot report your own content.' }, 400)

  const contextSource = getReportedContentContextSource(tableName, item)
  let contextItem = null
  if (contextSource) {
    const contextConfig = getReportableContentSource(contextSource.tableName)
    const { data, error } = await client
      .from(contextSource.tableName)
      .select(contextConfig.select)
      .eq('id', contextSource.itemId)
      .maybeSingle()
    if (error) {
      console.error('Reported content context lookup failed:', error.message)
      return respond({ success: false, message: 'Unable to preserve the reported content context.' }, 500)
    }
    contextItem = data
  }

  const snapshotCapturedAt = new Date().toISOString()
  const contentSnapshot = buildReportedContentSnapshot(tableName, item, snapshotCapturedAt, contextItem)
  if (!contentSnapshot) {
    return respond({ success: false, message: 'Unable to preserve the reported content.' }, 500)
  }
  const reportType = tableName === 'info_users'
    ? 'account'
    : String(body?.reportType || 'content').trim().slice(0, 60)

  const { data, error } = await client.from('info_moderation').insert({
    report_type: reportType,
    reason,
    description,
    severity: 'medium',
    reported_by: reporterId,
    reported_user_id: reportedUserId,
    reported_item_id: itemId,
    reported_item_table: tableName,
    content_snapshot: contentSnapshot,
    snapshot_captured_at: snapshotCapturedAt,
    status: 'pending',
  }).select('id').single()
  if (error) {
    console.error('Report submission failed:', error.message)
    return respond({ success: false, message: 'Unable to submit your report.' }, 500)
  }
  const reportNotification = {
    actorId: reporterId,
    title: tableName === 'info_users' ? 'User account reported' : 'Content reported',
    message: `New ${reportType} report requires review.`,
    type: 'warning',
    link: '/info/admin/moderation',
  }
  await Promise.all([
    notifyAdministrators(client, reportNotification),
    notifyModerators(client, reportNotification),
  ])
  return respond({ success: true, reportId: data.id }, 201)
}
