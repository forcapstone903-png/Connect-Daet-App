'use client'

import { useEffect, useMemo, useState } from 'react'
import { ImagePlus, Images, LoaderCircle, Plus, Upload, X } from 'lucide-react'
import MediaLightbox from '@/app/(subsystems)/info/components/user/MediaLightbox'

const MAX_ALBUM_PHOTOS = 10
const MAX_PHOTO_SIZE = 20 * 1024 * 1024

function normalizeImages(images) {
  const seen = new Set()
  return (Array.isArray(images) ? images : [])
    .map((image) => (typeof image === 'string' ? { url: image } : image))
    .filter((image) => {
      if (!image?.url || typeof image.url !== 'string' || seen.has(image.url)) return false
      seen.add(image.url)
      return true
    })
}

function PhotoGrid({ images, onOpen }) {
  if (!images.length) return null

  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
      {images.map((image, index) => (
        <button
          key={`${image.url}-${index}`}
          type="button"
          onClick={() => onOpen(index)}
          aria-label={`Open photo ${index + 1} of ${images.length}`}
          className="group aspect-square min-w-0 overflow-hidden rounded-xl border border-slate-200 bg-slate-100"
        >
          <img
            src={image.url}
            alt={image.alt || `Photo ${index + 1}`}
            loading="lazy"
            className="h-full w-full object-cover transition duration-200 group-hover:scale-[1.03]"
          />
        </button>
      ))}
    </div>
  )
}

export default function ProfilePhotos({
  profileId,
  profileImage,
  coverImage,
  postImages = [],
  isOwner = false,
}) {
  const [activeTab, setActiveTab] = useState('Your photos')
  const [albums, setAlbums] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [retry, setRetry] = useState(0)
  const [createOpen, setCreateOpen] = useState(false)
  const [albumName, setAlbumName] = useState('')
  const [selectedFiles, setSelectedFiles] = useState([])
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState('')
  const [selectedAlbum, setSelectedAlbum] = useState(null)
  const [viewer, setViewer] = useState(null)

  useEffect(() => {
    let active = true

    fetch(`/info/api/users/${encodeURIComponent(profileId)}/albums`, {
      credentials: 'same-origin',
      cache: 'no-store',
    })
      .then(async (response) => {
        const result = await response.json().catch(() => ({}))
        if (!response.ok || !result.success) {
          throw new Error(result.message || 'Unable to load photos and albums.')
        }
        return result.albums
      })
      .then((result) => {
        if (active) setAlbums(Array.isArray(result) ? result : [])
      })
      .catch((error) => {
        if (active) setLoadError(error.message || 'Unable to load photos and albums.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => { active = false }
  }, [profileId, retry])

  const profileAlbumPhotos = useMemo(() => normalizeImages([
    profileImage ? { url: profileImage, alt: 'Profile photo' } : null,
    coverImage ? { url: coverImage, alt: 'Cover photo' } : null,
  ]), [profileImage, coverImage])

  const profileAlbum = useMemo(() => profileAlbumPhotos.length
    ? { id: 'profile-cover', name: 'Profile and Cover Photos', photos: profileAlbumPhotos }
    : null, [profileAlbumPhotos])

  const allPhotos = useMemo(() => normalizeImages([
    ...profileAlbumPhotos,
    ...normalizeImages(postImages),
    ...albums.flatMap((album) => album.photos || []),
  ]), [profileAlbumPhotos, postImages, albums])

  const visibleAlbums = useMemo(() => [
    ...(profileAlbum ? [profileAlbum] : []),
    ...albums,
  ], [profileAlbum, albums])

  const openViewer = (images, index) => setViewer({ images, index })

  const handleFilesChange = (event) => {
    const files = Array.from(event.target.files || [])
    setSaveError('')
    if (files.length > MAX_ALBUM_PHOTOS) {
      setSelectedFiles([])
      setSaveError(`Choose up to ${MAX_ALBUM_PHOTOS} photos per album.`)
      event.target.value = ''
      return
    }
    const supportedTypes = ['image/jpeg', 'image/png', 'image/webp', 'image/gif']
    const invalidFile = files.find((file) => !supportedTypes.includes(file.type) || file.size > MAX_PHOTO_SIZE)
    if (invalidFile) {
      setSelectedFiles([])
      setSaveError('Choose image files no larger than 20 MB each.')
      event.target.value = ''
      return
    }
    setSelectedFiles(files)
  }

  const createAlbum = async (event) => {
    event.preventDefault()
    const name = albumName.trim()
    if (!name || !selectedFiles.length) {
      setSaveError('Enter an album name and choose at least one photo.')
      return
    }

    setSaving(true)
    setSaveError('')
    const folderId = crypto.randomUUID()
    const uploaded = []

    try {
      for (const file of selectedFiles) {
        const formData = new FormData()
        formData.append('file', file)
        formData.append('bucket', 'profile-media')
        formData.append('folder', `users/${profileId}/albums/${folderId}`)
        const response = await fetch('/info/api/upload', {
          method: 'POST',
          credentials: 'same-origin',
          body: formData,
        })
        const result = await response.json().catch(() => ({}))
        if (!response.ok || !result.success || !result.path) {
          throw new Error(result.error || 'A photo could not be uploaded.')
        }
        uploaded.push(result)
      }

      const response = await fetch(`/info/api/users/${encodeURIComponent(profileId)}/albums`, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name,
          folderId,
          photos: uploaded.map((image) => image.path),
        }),
      })
      const result = await response.json().catch(() => ({}))
      if (!response.ok || !result.success) {
        throw new Error(result.message || 'Unable to create the album.')
      }

      setAlbumName('')
      setSelectedFiles([])
      setCreateOpen(false)
      setLoading(true)
      setLoadError('')
      setRetry((current) => current + 1)
    } catch (error) {
      const cleanupResults = await Promise.all(uploaded.map(async (image) => {
        try {
          const response = await fetch('/info/api/upload', {
            method: 'DELETE',
            credentials: 'same-origin',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ bucket: 'profile-media', url: image.url }),
          })
          return response.ok
        } catch {
          return false
        }
      }))
      const cleanupFailed = cleanupResults.some((success) => !success)
      setSaveError(cleanupFailed
        ? `${error.message || 'Unable to create the album.'} Some uploaded photos could not be cleaned up.`
        : error.message || 'Unable to create the album.')
    } finally {
      setSaving(false)
    }
  }

  const openAlbum = (album) => {
    setSelectedAlbum(album)
    setActiveTab('Albums')
  }

  return (
    <section className="profile-photos-panel min-w-0 space-y-4">
      <div className="usr-card rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-[10px] font-black uppercase tracking-[0.18em] text-sky-700">Photos</p>
            <h2 className="mt-1 text-xl font-black text-slate-900">Photos and albums</h2>
          </div>
          {isOwner && activeTab === 'Albums' && !selectedAlbum && (
            <button type="button" onClick={() => setCreateOpen((open) => !open)} className="usr-section-primary">
              {createOpen ? <X className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
              {createOpen ? 'Cancel' : 'Create album'}
            </button>
          )}
        </div>

        <div className="mt-4 flex gap-2 border-b border-slate-200" role="tablist" aria-label="Photo sections">
          {['Your photos', 'Albums'].map((tab) => (
            <button
              key={tab}
              type="button"
              role="tab"
              aria-selected={activeTab === tab}
              onClick={() => { setActiveTab(tab); setSelectedAlbum(null); setCreateOpen(false) }}
              className={`border-b-2 px-3 py-2 text-sm font-bold transition ${activeTab === tab ? 'border-sky-600 text-sky-700' : 'border-transparent text-slate-500 hover:text-slate-800'}`}
            >
              {tab}
            </button>
          ))}
        </div>

        {loading ? (
          <div className="flex items-center justify-center gap-2 py-12 text-sm font-semibold text-slate-500" role="status">
            <LoaderCircle className="h-5 w-5 animate-spin" /> Loading photos…
          </div>
        ) : loadError ? (
          <div className="mt-4 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
            <p role="alert">{loadError}</p>
            <button
              type="button"
              onClick={() => {
                setLoading(true)
                setLoadError('')
                setRetry((current) => current + 1)
              }}
              className="mt-2 font-bold underline underline-offset-2"
            >
              Try again
            </button>
          </div>
        ) : (
          <div className="pt-4">
            {activeTab === 'Your photos' ? (
              allPhotos.length ? (
                <PhotoGrid images={allPhotos} onOpen={(index) => openViewer(allPhotos, index)} />
              ) : (
                <div className="rounded-xl border border-dashed border-slate-200 px-4 py-10 text-center">
                  <Images className="mx-auto h-8 w-8 text-slate-300" />
                  <p className="mt-2 text-sm font-semibold text-slate-700">No photos yet</p>
                  <p className="mt-1 text-xs text-slate-500">Photos you share on your profile will appear here.</p>
                </div>
              )
            ) : selectedAlbum ? (
              <div>
                <button type="button" onClick={() => setSelectedAlbum(null)} className="mb-4 text-sm font-bold text-sky-700 hover:text-sky-900">
                  ← All albums
                </button>
                <div className="mb-4">
                  <h3 className="text-lg font-black text-slate-900">{selectedAlbum.name}</h3>
                  <p className="text-sm text-slate-500">{selectedAlbum.photos.length} photos</p>
                </div>
                <PhotoGrid images={selectedAlbum.photos} onOpen={(index) => openViewer(selectedAlbum.photos, index)} />
              </div>
            ) : (
              <>
                {createOpen && isOwner && (
                  <form onSubmit={createAlbum} className="mb-5 rounded-xl border border-sky-100 bg-sky-50/60 p-4">
                    <label className="block text-sm font-bold text-slate-800" htmlFor="profile-album-name">Album name</label>
                    <input
                      id="profile-album-name"
                      value={albumName}
                      onChange={(event) => setAlbumName(event.target.value)}
                      maxLength={80}
                      required
                      className="mt-2 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-sky-400"
                      placeholder="Name your album"
                    />
                    <label className="mt-4 flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-sky-300 bg-white px-4 py-5 text-sm font-semibold text-sky-800 hover:bg-sky-50">
                      <Upload className="h-4 w-4" />
                      {selectedFiles.length ? `${selectedFiles.length} photo${selectedFiles.length === 1 ? '' : 's'} selected` : 'Choose photos to upload'}
                      <input type="file" accept="image/jpeg,image/png,image/webp,image/gif" multiple onChange={handleFilesChange} className="sr-only" />
                    </label>
                    <p className="mt-2 text-xs text-slate-500">Up to {MAX_ALBUM_PHOTOS} photos, 20 MB each.</p>
                    {saveError && <p role="alert" className="mt-2 text-sm text-red-700">{saveError}</p>}
                    <button type="submit" disabled={saving} className="usr-section-primary mt-4 disabled:cursor-not-allowed disabled:opacity-60">
                      {saving ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <ImagePlus className="h-4 w-4" />}
                      {saving ? 'Uploading photos…' : 'Create album'}
                    </button>
                  </form>
                )}

                {visibleAlbums.length ? (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {visibleAlbums.map((album) => (
                      <button
                        key={album.id}
                        type="button"
                        onClick={() => openAlbum(album)}
                        className="overflow-hidden rounded-2xl border border-slate-200 bg-white text-left shadow-sm transition hover:-translate-y-0.5 hover:shadow-md"
                      >
                        <div className="aspect-[4/3] overflow-hidden bg-slate-100">
                          <img src={album.photos[0]?.url} alt="" className="h-full w-full object-cover" loading="lazy" />
                        </div>
                        <span className="block p-3">
                          <strong className="block truncate text-sm font-bold text-slate-900">{album.name}</strong>
                          <span className="mt-1 block text-xs text-slate-500">{album.photos.length} photos</span>
                        </span>
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className="rounded-xl border border-dashed border-slate-200 px-4 py-10 text-center">
                    <Images className="mx-auto h-8 w-8 text-slate-300" />
                    <p className="mt-2 text-sm font-semibold text-slate-700">No albums yet</p>
                    {isOwner && <p className="mt-1 text-xs text-slate-500">Create an album to organize and share your photos.</p>}
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </div>

      {viewer && <MediaLightbox items={viewer.images} startIndex={viewer.index} onClose={() => setViewer(null)} />}
    </section>
  )
}
