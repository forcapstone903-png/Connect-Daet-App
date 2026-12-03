import { createClient } from '@supabase/supabase-js'
import { NextResponse } from 'next/server'
import { getServerSession } from '@/lib/serverAuth'

export const dynamic = 'force-dynamic'

const DEFAULT_SPOTLIGHT = {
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

function imageUrl(item) {
  const candidates = [
    item?.featured_image,
    ...(Array.isArray(item?.images) ? item.images : [item?.images]),
  ]

  for (const candidate of candidates) {
    const raw = typeof candidate === 'string'
      ? candidate.trim()
      : typeof candidate?.url === 'string'
        ? candidate.url.trim()
        : ''
    if (raw.startsWith('/') && !raw.startsWith('//')) return raw
    try {
      const parsed = new URL(raw)
      if (parsed.protocol === 'https:') return parsed.toString()
    } catch {}
  }

  return '/daet-rizal-monument-hero.png'
}

function addSlide(slides, item, type) {
  if (!item) return

  const common = {
    id: `${type}-${item.id}`,
    type,
    image: imageUrl(item),
  }

  if (type === 'place') {
    slides.push({
      ...common,
      eyebrow: 'Popular place',
      title: item.name,
      description: item.description || item.location || 'Discover a local destination in Daet.',
      href: `/info/visitor/tourist-spots/${item.id}`,
      action: 'Explore place',
    })
    return
  }

  if (type === 'event') {
    slides.push({
      ...common,
      eyebrow: 'Upcoming event',
      title: item.title,
      description: item.description || item.location || 'See what is happening in the Daet community.',
      href: `/info/visitor/events/${item.id}`,
      action: 'View event',
    })
    return
  }

  slides.push({
    ...common,
    eyebrow: 'Popular blog',
    title: item.title,
    description: item.excerpt || item.category || 'Read stories and updates from Daet.',
    href: `/info/visitor/blog/${item.id}`,
    action: 'Read more',
  })
}

export async function GET(request) {
  if (!getServerSession(request)?.user_id) {
    return respond({ success: false, message: 'Please log in to view dashboard highlights.' }, 401)
  }

  const client = getAdminClient()
  if (!client) return respond({ success: false, message: 'Dashboard highlights are not configured.' }, 503)

  try {
    const { data: storedSettings, error: settingsError } = await client.from('admin_dashboard_spotlight')
      .select('show_place, place_id, show_event, event_id, show_blog, blog_id')
      .eq('id', 1)
      .maybeSingle()
    if (settingsError) throw settingsError

    const settings = { ...DEFAULT_SPOTLIGHT, ...(storedSettings || {}) }
    const today = daetDateString()
    const [placeResult, eventResult, blogResult] = await Promise.all([
      settings.show_place
        ? (() => {
          let query = client.from('info_tourist_spots')
            .select('id, name, description, location, featured_image, images, visit_count, rating')
            .eq('status', 'active')
          if (settings.place_id) query = query.eq('id', settings.place_id)
          else query = query.order('visit_count', { ascending: false }).order('rating', { ascending: false }).limit(1)
          return query.maybeSingle()
        })()
        : Promise.resolve({ data: null, error: null }),
      settings.show_event
        ? (() => {
          let query = client.from('info_events')
            .select('id, title, description, location, start_date, end_date, featured_image, images, current_attendees')
            .eq('status', 'published')
            .eq('approval_status', 'approved')
            .or(`start_date.gte.${today},and(start_date.lt.${today},end_date.gte.${today})`)
          if (settings.event_id) query = query.eq('id', settings.event_id)
          else query = query.order('current_attendees', { ascending: false }).order('start_date', { ascending: true }).limit(1)
          return query.maybeSingle()
        })()
        : Promise.resolve({ data: null, error: null }),
      settings.show_blog
        ? (() => {
          let query = client.from('info_blogs')
            .select('id, title, excerpt, category, featured_image, images, views, likes, published_at')
            .eq('status', 'published')
            .eq('approval_status', 'approved')
          if (settings.blog_id) query = query.eq('id', settings.blog_id)
          else query = query.order('views', { ascending: false }).order('likes', { ascending: false }).order('published_at', { ascending: false }).limit(1)
          return query.maybeSingle()
        })()
        : Promise.resolve({ data: null, error: null }),
    ])

    const failure = placeResult.error || eventResult.error || blogResult.error
    if (failure) throw failure

    const slides = []
    addSlide(slides, placeResult.data, 'place')
    addSlide(slides, eventResult.data, 'event')
    addSlide(slides, blogResult.data, 'blog')
    return respond({ success: true, slides })
  } catch (error) {
    console.error('Dashboard highlights load failed:', { code: error.code || null })
    return respond({ success: false, message: 'Unable to load dashboard highlights right now.' }, 503)
  }
}
