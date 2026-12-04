import { createClient } from '@supabase/supabase-js'
import { NextResponse } from 'next/server'
import { getServerSession } from '@/lib/serverAuth'

export const dynamic = 'force-dynamic'

function response(body, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: { 'Cache-Control': 'private, no-store, max-age=0' },
  })
}

export async function GET(request) {
  const userId = getServerSession(request)?.user_id
  if (!userId) return response({ success: false, message: 'User session is required.' }, 401)

  const params = new URL(request.url).searchParams
  const type = params.get('type')
  const page = Number(params.get('page') || 1)
  const pageSize = Number(params.get('pageSize') || 10)
  if (!['points', 'redemptions'].includes(type)
      || !Number.isInteger(page) || page < 1
      || !Number.isInteger(pageSize) || pageSize < 1 || pageSize > 50) {
    return response({ success: false, message: 'History request is invalid.' }, 400)
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim()
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()
  if (!url || !key) return response({ success: false, message: 'Rewards service is not configured.' }, 503)

  const client = createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } })
  const table = type === 'points' ? 'user_points' : 'reward_redemptions'
  const fields = type === 'points'
    ? 'id, points, reason, source, created_at'
    : 'id, reward_id, reward_title, points_spent, created_at'
  const start = (page - 1) * pageSize
  let query = client.from(table)
    .select(fields, { count: 'exact' })
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .range(start, start + pageSize - 1)

  if (type === 'points') {
    query = query.gt('points', 0).or('source.neq.reward_redemption,source.is.null')
  }

  const { data, count, error } = await query
  if (error) {
    console.error('Reward history load failed:', { type, code: error.code || null })
    return response({ success: false, message: 'Unable to load reward history.' }, 503)
  }

  return response({
    success: true,
    type,
    rows: data || [],
    page,
    pageSize,
    total: count || 0,
  })
}
