import { createClient } from '@supabase/supabase-js'
import { NextResponse } from 'next/server'
import { authorizeAdminApi } from '@/lib/adminApiAuth'
import { normalizeDashboardSpotlightInput } from '@/lib/dashboardSpotlight.mjs'

export const dynamic = 'force-dynamic'

const EMPTY_SPOTLIGHT = {
  show_place: true,
  place_id: null,
  show_event: true,
  event_id: null,
  show_blog: true,
  blog_id: null,
}

function respond(body, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: { 'Cache-Control': 'private, no-store, max-age=0' },
  })
}

function getAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim()
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()
  return url && key
    ? createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } })
    : null
}

function daetDateString() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Manila',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date())
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]))
  return `${values.year}-${values.month}-${values.day}`
}

async function loadOptions(client, today) {
  const [placesResult, eventsResult, blogsResult] = await Promise.all([
    client.from('info_tourist_spots')
      .select('id, name, location, visit_count, rating')
      .eq('status', 'active')
      .order('visit_count', { ascending: false })
      .order('rating', { ascending: false })
      .limit(500),
    client.from('info_events')
      .select('id, title, location, start_date, current_attendees')
      .eq('status', 'published')
      .eq('approval_status', 'approved')
      .or(`start_date.gte.${today},and(start_date.lt.${today},end_date.gte.${today})`)
      .order('current_attendees', { ascending: false })
      .order('start_date', { ascending: true })
      .limit(500),
    client.from('info_blogs')
      .select('id, title, category, views, likes, comments_count')
      .eq('status', 'published')
      .eq('approval_status', 'approved')
      .order('views', { ascending: false })
      .order('likes', { ascending: false })
      .order('published_at', { ascending: false })
      .limit(500),
  ])
  const failure = placesResult.error || eventsResult.error || blogsResult.error
  if (failure) throw failure

  return {
    places: placesResult.data || [],
    events: eventsResult.data || [],
    blogs: blogsResult.data || [],
  }
}

export async function GET(request) {
  const authorization = authorizeAdminApi(request)
  if (authorization.response) return authorization.response

  const client = getAdminClient()
  if (!client) return respond({ success: false, message: 'Dashboard spotlight storage is not configured.' }, 503)

  try {
    const [{ data: settings, error: settingsError }, options] = await Promise.all([
      client.from('admin_dashboard_spotlight')
        .select('show_place, place_id, show_event, event_id, show_blog, blog_id, updated_at')
        .eq('id', 1)
        .maybeSingle(),
      loadOptions(client, daetDateString()),
    ])
    if (settingsError) throw settingsError

    return respond({
      success: true,
      settings: { ...EMPTY_SPOTLIGHT, ...(settings || {}) },
      options,
    })
  } catch (error) {
    console.error('Dashboard spotlight settings load failed:', { code: error.code || null })
    return respond({ success: false, message: 'Unable to load dashboard spotlight settings.' }, 503)
  }
}

export async function PUT(request) {
  const authorization = authorizeAdminApi(request)
  if (authorization.response) return authorization.response

  const client = getAdminClient()
  if (!client) return respond({ success: false, message: 'Dashboard spotlight storage is not configured.' }, 503)

  let payload
  try {
    payload = await request.json()
  } catch {
    return respond({ success: false, message: 'Request body must be valid JSON.' }, 400)
  }

  const normalized = normalizeDashboardSpotlightInput(payload)
  if (normalized.error) return respond({ success: false, message: normalized.error }, 400)

  const spotlight = normalized.value
  const today = daetDateString()
  const [placeCheck, eventCheck, blogCheck] = await Promise.all([
    spotlight.place_id
      ? client.from('info_tourist_spots').select('id').eq('id', spotlight.place_id).eq('status', 'active').maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    spotlight.event_id
      ? client.from('info_events').select('id').eq('id', spotlight.event_id).eq('status', 'published')
        .eq('approval_status', 'approved')
        .or(`start_date.gte.${today},and(start_date.lt.${today},end_date.gte.${today})`)
        .maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    spotlight.blog_id
      ? client.from('info_blogs').select('id').eq('id', spotlight.blog_id).eq('status', 'published')
        .eq('approval_status', 'approved')
        .maybeSingle()
      : Promise.resolve({ data: null, error: null }),
  ])
  const checkFailure = placeCheck.error || eventCheck.error || blogCheck.error
  if (checkFailure) {
    console.error('Dashboard spotlight content validation failed:', { code: checkFailure.code || null })
    return respond({ success: false, message: 'Unable to validate the selected public content.' }, 503)
  }
  if (spotlight.place_id && !placeCheck.data) {
    return respond({ success: false, message: 'Choose an active place for the dashboard spotlight.' }, 400)
  }
  if (spotlight.event_id && !eventCheck.data) {
    return respond({ success: false, message: 'Choose an approved upcoming event for the dashboard spotlight.' }, 400)
  }
  if (spotlight.blog_id && !blogCheck.data) {
    return respond({ success: false, message: 'Choose an approved published blog for the dashboard spotlight.' }, 400)
  }

  const updatedAt = new Date().toISOString()
  const { data, error } = await client.from('admin_dashboard_spotlight')
    .upsert({
      id: 1,
      ...spotlight,
      updated_by: authorization.session.user_id,
      updated_at: updatedAt,
    }, { onConflict: 'id' })
    .select('show_place, place_id, show_event, event_id, show_blog, blog_id, updated_at')
    .single()
  if (error) {
    console.error('Dashboard spotlight settings save failed:', { code: error.code || null })
    return respond({ success: false, message: 'Unable to save dashboard spotlight settings.' }, 503)
  }

  const { error: auditError } = await client.from('info_audit_log').insert({
    user_id: authorization.session.user_id,
    action: 'dashboard_spotlight_updated',
    table_name: 'admin_dashboard_spotlight',
    changes: {
      show_place: spotlight.show_place,
      place_id: spotlight.place_id,
      show_event: spotlight.show_event,
      event_id: spotlight.event_id,
      show_blog: spotlight.show_blog,
      blog_id: spotlight.blog_id,
    },
  })
  if (auditError) {
    console.error('Dashboard spotlight audit record failed:', { code: auditError.code || null })
    return respond({ success: false, message: 'Spotlight settings were saved, but the audit record could not be written.' }, 503)
  }

  return respond({ success: true, settings: data })
}
