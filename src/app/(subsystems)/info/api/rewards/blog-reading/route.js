import { createClient } from '@supabase/supabase-js'
import { createHash } from 'node:crypto'
import { NextResponse } from 'next/server'
import { getServerSession } from '@/lib/serverAuth'
import { DEFAULT_REWARD_SETTINGS, validateRewardSettings } from '@/lib/rewardSettings.mjs'
import { getBlogReadingSections } from '@/lib/blogReading.mjs'
import { sanitizeRichText } from '@/lib/sanitizeRichText'

export const dynamic = 'force-dynamic'

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

function response(body, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: { 'Cache-Control': 'private, no-store, max-age=0' },
  })
}

function getServiceClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim()
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()
  return url && key
    ? createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } })
    : null
}

async function loadReadingSettings(client) {
  const { data, error } = await client
    .from('admin_app_settings')
    .select('value')
    .eq('id', 'rewards')
    .maybeSingle()
  if (error) return { error }

  const { settings, error: validationError } = validateRewardSettings(data?.value || DEFAULT_REWARD_SETTINGS)
  return validationError ? { error: new Error(validationError) } : { settings }
}

async function getPublishedBlog(client, blogId) {
  const { data, error } = await client
    .from('info_blogs')
    .select('id, content')
    .eq('id', blogId)
    .eq('status', 'published')
    .eq('approval_status', 'approved')
    .or(`published_at.is.null,published_at.lte.${new Date().toISOString()}`)
    .maybeSingle()
  return { blog: data, error }
}

export async function GET(request) {
  const userId = getServerSession(request)?.user_id
  if (!userId) return response({ success: false, message: 'User session is required.' }, 401)

  const blogId = new URL(request.url).searchParams.get('blogId')
  if (!UUID_PATTERN.test(blogId || '')) return response({ success: false, message: 'A valid blog ID is required.' }, 400)

  const client = getServiceClient()
  if (!client) return response({ success: false, message: 'Rewards service is not configured.' }, 503)

  const [{ blog, error: blogError }, { settings, error: settingsError }] = await Promise.all([
    getPublishedBlog(client, blogId),
    loadReadingSettings(client),
  ])
  if (blogError || settingsError) {
    console.error('Blog-reading progress load failed:', {
      blogCode: blogError?.code || null,
      settingsCode: settingsError?.code || null,
    })
    return response({ success: false, message: 'Unable to load blog-reading progress.' }, 503)
  }
  if (!blog) return response({ success: false, message: 'This blog is not available for reading rewards.' }, 404)
  const sanitizedContent = sanitizeRichText(blog.content)
  const contentHash = createHash('sha256').update(sanitizedContent).digest('hex')
  const { sectionWords, totalWords } = getBlogReadingSections(sanitizedContent)
  if (totalWords < 1 || totalWords > 100000 || sectionWords.length > 5000) {
    return response({ success: false, message: 'This blog cannot be tracked for reading rewards.' }, 422)
  }

  const today = new Date().toISOString().slice(0, 10)
  const [
    { data: progress, error: progressError },
    { data: sections, error: sectionsError },
    { count, error: dailyError },
    { data: award, error: awardError },
  ] = await Promise.all([
    client.from('blog_reading_progress')
      .select('total_sections, content_hash, awarded_at, points_awarded')
      .eq('user_id', userId)
      .eq('blog_id', blogId)
      .eq('reward_day', today)
      .maybeSingle(),
    client.from('blog_reading_sections')
      .select('section_index')
      .eq('user_id', userId)
      .eq('blog_id', blogId)
      .eq('reward_day', today)
      .not('completed_at', 'is', null),
    client.from('blog_reading_progress')
      .select('blog_id', { count: 'exact', head: true })
      .eq('user_id', userId)
      .eq('reward_day', today)
      .not('awarded_at', 'is', null),
    client.from('blog_reading_awards')
      .select('awarded_at, points_awarded')
      .eq('user_id', userId)
      .eq('blog_id', blogId)
      .maybeSingle(),
  ])
  if (progressError || sectionsError || dailyError || awardError) {
    console.error('Blog-reading progress query failed:', {
      progressCode: progressError?.code || null,
      sectionsCode: sectionsError?.code || null,
      dailyCode: dailyError?.code || null,
      awardCode: awardError?.code || null,
    })
    return response({ success: false, message: 'Unable to load blog-reading progress.' }, 503)
  }

  return response({
    success: true,
    reading: settings.blog_reading,
    progress: {
      totalSections: sectionWords.length,
      sectionWords,
      contentHash,
      readSections: progress?.total_sections === sectionWords.length && progress.content_hash === contentHash
        ? (sections || []).map((section) => section.section_index)
        : [],
      awarded: Boolean(progress?.awarded_at),
      alreadyAwarded: Boolean(award?.awarded_at),
      pointsAwarded: Number(progress?.points_awarded || 0),
      dailyAwardsRemaining: Math.max(0, settings.blog_reading.daily_limit - (count || 0)),
    },
  })
}

export async function POST(request) {
  const userId = getServerSession(request)?.user_id
  if (!userId) return response({ success: false, message: 'User session is required.' }, 401)

  let payload
  try {
    payload = await request.json()
  } catch {
    return response({ success: false, message: 'Request body must be valid JSON.' }, 400)
  }

  const { blogId, action, sectionIndex, sectionWords, totalSections } = payload || {}
  if (!UUID_PATTERN.test(blogId || '')
      || !['start', 'cancel', 'complete'].includes(action)
      || !Number.isInteger(sectionIndex) || sectionIndex < 0 || sectionIndex > 5000
      || !Number.isInteger(sectionWords) || sectionWords < 1 || sectionWords > 100000
      || !Number.isInteger(totalSections) || totalSections < 1 || totalSections > 5000
      || sectionIndex >= totalSections) {
    return response({ success: false, message: 'Blog-reading progress is invalid.' }, 400)
  }

  const client = getServiceClient()
  if (!client) return response({ success: false, message: 'Rewards service is not configured.' }, 503)

  const { blog, error: blogError } = await getPublishedBlog(client, blogId)
  if (blogError) {
    console.error('Blog-reading eligibility check failed:', { code: blogError.code || null })
    return response({ success: false, message: 'Unable to verify this blog.' }, 503)
  }
  if (!blog) return response({ success: false, message: 'This blog is not available for reading rewards.' }, 404)
  const sanitizedContent = sanitizeRichText(blog.content)
  const contentHash = createHash('sha256').update(sanitizedContent).digest('hex')
  const verifiedSections = getBlogReadingSections(sanitizedContent)
  if (verifiedSections.totalWords < 1 || verifiedSections.totalWords > 100000
      || totalSections !== verifiedSections.sectionWords.length
      || sectionWords !== verifiedSections.sectionWords[sectionIndex]
      || sectionIndex >= verifiedSections.sectionWords.length) {
    return response({ success: false, message: 'Blog-reading section data does not match the published content.' }, 400)
  }

  const { data, error } = await client.rpc('record_blog_reading_section', {
    p_user_id: userId,
    p_blog_id: blogId,
    p_action: action,
    p_section_index: sectionIndex,
    p_total_sections: totalSections,
    p_content_hash: contentHash,
  })
  if (error) {
    console.error('Blog-reading reward update failed:', { code: error.code || null })
    return response({ success: false, message: 'Unable to update blog-reading progress.' }, 503)
  }
  if (!data?.success) {
    const status = data?.code === 'blog_unavailable' ? 404 : 409
    return response({ success: false, code: data?.code, message: 'Blog-reading progress could not be recorded.' }, status)
  }

  return response({ success: true, progress: data })
}
