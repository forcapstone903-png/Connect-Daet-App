import { NextResponse } from 'next/server'
import { getServerSession } from '@/lib/serverAuth'
import { createSupabaseServiceRoleClient } from '@/lib/supabaseAdmin'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const NO_STORE = { 'Cache-Control': 'private, no-store, no-cache, must-revalidate' }
const PHOTO_PATH = /^users\/[^/]+\/albums\/[0-9a-f-]{36}\/[^/]+\.(?:jpe?g|png|webp|gif)$/i
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const response = (body, status = 200) => NextResponse.json(body, { status, headers: NO_STORE })

function isMissingAlbumsTable(error) {
  return error?.code === 'PGRST205'
    || error?.code === '42P01'
    || /user_photo_albums.*(?:not find|does not exist)/i.test(error?.message || '')
}

function missingAlbumsTableResponse() {
  return response({
    success: false,
    message: 'Photo albums are not set up in the database yet. Apply supabase/migrations/151_profile_photo_albums.sql, then reload the profile.',
  }, 503)
}

async function canReadAlbums(client, request, profileId) {
  const viewerId = getServerSession(request)?.user_id || null
  const [{ data: user, error: userError }, { data: profile, error: profileError }] = await Promise.all([
    client.from('info_users').select('id, status').eq('id', profileId).maybeSingle(),
    client.from('profiles').select('user_id, privacy_level, is_public').eq('user_id', profileId).maybeSingle(),
  ])
  if (userError) throw userError
  if (profileError) throw profileError
  if (!user || user.status !== 'active') return { allowed: false, status: 404 }
  if (viewerId === profileId) return { allowed: true, viewerId }

  if (viewerId) {
    const [{ data: blockedByViewer, error: blockedByViewerError }, { data: blockedViewer, error: blockedViewerError }] = await Promise.all([
      client.from('user_blocks').select('id').eq('blocker_id', viewerId).eq('blocked_id', profileId).maybeSingle(),
      client.from('user_blocks').select('id').eq('blocker_id', profileId).eq('blocked_id', viewerId).maybeSingle(),
    ])
    if (blockedByViewerError && blockedByViewerError.code !== '42P01') throw blockedByViewerError
    if (blockedViewerError && blockedViewerError.code !== '42P01') throw blockedViewerError
    if (blockedByViewer || blockedViewer) return { allowed: false, status: 404 }
  }

  const privacy = profile?.is_public === false
    ? (['followers', 'private'].includes(profile.privacy_level) ? profile.privacy_level : 'followers')
    : profile?.privacy_level || 'public'
  if (privacy === 'public') return { allowed: true, viewerId }
  if (!viewerId) return { allowed: false, status: 403 }

  const { data: follow, error: followError } = await client
    .from('user_follows')
    .select('id')
    .eq('follower_id', viewerId)
    .eq('following_id', profileId)
    .maybeSingle()
  if (followError) throw followError
  return follow ? { allowed: true, viewerId } : { allowed: false, status: 403 }
}

export async function GET(request, { params }) {
  const client = createSupabaseServiceRoleClient()
  if (!client) return response({ success: false, message: 'Album service is not configured.' }, 503)

  try {
    const { id: profileId } = await params
    if (!UUID.test(profileId || '')) return response({ success: false, message: 'Profile id is invalid.' }, 400)
    const access = await canReadAlbums(client, request, profileId)
    if (!access.allowed) return response({ success: false, message: 'This profile’s albums are unavailable.' }, access.status)

    const { data: albums, error } = await client
      .from('user_photo_albums')
      .select('id, name, photos, created_at')
      .eq('user_id', profileId)
      .order('created_at', { ascending: false })
    if (error) throw error

    const result = (albums || []).map((album) => ({
      ...album,
      photos: (Array.isArray(album.photos) ? album.photos : []).map((path) => ({
        path,
        url: client.storage.from('profile-media').getPublicUrl(path).data.publicUrl,
      })),
    }))
    return response({ success: true, albums: result })
  } catch (error) {
    console.error('Profile albums read failed:', error)
    if (isMissingAlbumsTable(error)) return missingAlbumsTableResponse()
    return response({ success: false, message: 'Unable to load this profile’s albums right now.' }, 500)
  }
}

export async function POST(request, { params }) {
  const client = createSupabaseServiceRoleClient()
  if (!client) return response({ success: false, message: 'Album service is not configured.' }, 503)

  const { id: profileId } = await params
  const viewerId = getServerSession(request)?.user_id
  if (!viewerId) return response({ success: false, message: 'Sign in to create an album.' }, 401)
  if (viewerId !== profileId) return response({ success: false, message: 'You can only create albums on your own profile.' }, 403)

  try {
    const body = await request.json()
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return response({ success: false, message: 'Album details are invalid.' }, 400)
    }
    const name = typeof body.name === 'string' ? body.name.trim() : ''
    const folderId = typeof body.folderId === 'string' ? body.folderId : ''
    const photos = Array.isArray(body.photos) ? [...new Set(body.photos)] : []
    if (!name || name.length > 80) {
      return response({ success: false, message: 'Album names must be between 1 and 80 characters.' }, 400)
    }
    if (!UUID.test(folderId) || photos.length < 1 || photos.length > 10) {
      return response({ success: false, message: 'Choose between 1 and 10 photos for your album.' }, 400)
    }
    const requiredPrefix = `users/${viewerId}/albums/${folderId}/`
    if (photos.some((path) => typeof path !== 'string' || !path.startsWith(requiredPrefix) || !PHOTO_PATH.test(path))) {
      return response({ success: false, message: 'One or more album photos are invalid.' }, 400)
    }

    const { data: ownedObjects, error: ownershipError } = await client
      .from('user_storage_objects')
      .select('object_path')
      .eq('user_id', viewerId)
      .eq('bucket_id', 'profile-media')
      .in('object_path', photos)
    if (ownershipError) throw ownershipError
    const ownedPaths = new Set((ownedObjects || []).map((item) => item.object_path))
    if (photos.some((path) => !ownedPaths.has(path))) {
      return response({ success: false, message: 'One or more album photos are not owned by your account.' }, 403)
    }

    const { data: album, error } = await client
      .from('user_photo_albums')
      .insert({ user_id: viewerId, name, photos })
      .select('id, name, photos, created_at')
      .single()
    if (error) throw error

    return response({
      success: true,
      album: {
        ...album,
        photos: album.photos.map((path) => ({
          path,
          url: client.storage.from('profile-media').getPublicUrl(path).data.publicUrl,
        })),
      },
    }, 201)
  } catch (error) {
    console.error('Profile album creation failed:', error)
    if (isMissingAlbumsTable(error)) return missingAlbumsTableResponse()
    return response({ success: false, message: 'Unable to create this album right now.' }, 500)
  }
}
