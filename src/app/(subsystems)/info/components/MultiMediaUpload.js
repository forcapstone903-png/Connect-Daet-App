'use client'

import { forwardRef, useImperativeHandle, useRef, useState } from 'react'
import { ImagePlus } from 'lucide-react'
import { compressImage } from '@/lib/compressImage'

const MultiMediaUpload = forwardRef(function MultiMediaUpload({
  value = [],
  onChange,
  bucket = 'post-media',
  folder = 'posts',
  maxFiles = 10,
  maxSizeMB = 20,
  imageOnly = false,
  hideTrigger = false,
  onUploadStateChange,
  onUploadProgress,
  onInsert,
}, ref) {
  const inputRef = useRef(null)
  const replaceInputRef = useRef(null)
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState('')
  const [progress, setProgress] = useState(0)
  const [replaceIndex, setReplaceIndex] = useState(null)

  const uploadFile = (formData, fileProgress) => new Promise((resolve, reject) => {
    const request = new XMLHttpRequest()
    request.open('POST', '/info/api/upload')
    request.upload.onprogress = (event) => {
      if (event.lengthComputable) fileProgress(event.loaded / event.total)
    }
    request.onload = () => {
      let result
      try {
        result = JSON.parse(request.responseText)
      } catch {
        reject(new Error(request.responseText || `Unable to upload file (${request.status}).`))
        return
      }
      if (request.status < 200 || request.status >= 300 || !result.success) {
        reject(new Error(result.error || `Unable to upload file (${request.status}).`))
        return
      }
      resolve(result)
    }
    request.onerror = () => reject(new Error('Network error while uploading file.'))
    request.onabort = () => reject(new Error('File upload was cancelled.'))
    request.send(formData)
  })

  const uploadFiles = async (files, replacingIndex = null) => {
    const isReplacing = Number.isInteger(replacingIndex) && replacingIndex >= 0 && replacingIndex < value.length
    const availableSlots = isReplacing ? 1 : Math.max(0, maxFiles - value.length)
    const fileList = Array.from(files)
    const selectedFiles = fileList.slice(0, availableSlots)
    const limitWarning = fileList.length > selectedFiles.length
      ? `Only the first ${selectedFiles.length} of ${fileList.length} selected files can be uploaded.`
      : ''
    if (!selectedFiles.length) {
      if (fileList.length) setError(`You can add up to ${maxFiles} media items.`)
      return
    }

    setUploading(true)
    onUploadStateChange?.(true)
    setError(limitWarning)
    const uploaded = []
    let completed = 0

    try {
      for (const file of selectedFiles) {
        const supportedTypes = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'video/mp4', 'video/quicktime', 'video/webm']
        if (!supportedTypes.includes(file.type) || (imageOnly && !file.type.startsWith('image/'))) {
          throw new Error(imageOnly ? 'Please select only images.' : 'Please select only images or videos.')
        }
        const uploadFileToSend = file.type.startsWith('image/') && window.matchMedia('(pointer: coarse), (max-width: 767px)').matches
          ? await compressImage(file)
          : file
        if (uploadFileToSend.size > maxSizeMB * 1024 * 1024) throw new Error(`${file.name} is too large. Choose a file under ${maxSizeMB}MB.`)

        const formData = new FormData()
        formData.append('file', uploadFileToSend, uploadFileToSend.name)
        formData.append('bucket', bucket)
        formData.append('folder', folder)
        const result = await uploadFile(formData, (fileProgress) => {
          const nextProgress = Math.min(99, Math.round(((completed + fileProgress) / selectedFiles.length) * 100))
          setProgress(nextProgress)
          onUploadProgress?.(nextProgress)
        })
        uploaded.push({ url: result.url, type: file.type.startsWith('video/') ? 'video' : 'image', name: file.name })
        completed += 1
        const nextProgress = Math.round((completed / selectedFiles.length) * 100)
        setProgress(nextProgress)
        onUploadProgress?.(nextProgress)
      }
      onChange(isReplacing
        ? value.map((media, index) => index === replacingIndex ? uploaded[0] : media)
        : [...value, ...uploaded])
      return uploaded
    } catch (uploadError) {
      setError(uploaded.length
        ? `${uploadError.message} ${uploaded.length} file${uploaded.length === 1 ? ' was' : 's were'} uploaded; you can review or remove them below.`
        : uploadError.message)
      if (uploaded.length) {
        onChange(isReplacing
          ? value.map((media, index) => index === replacingIndex ? uploaded[0] : media)
          : [...value, ...uploaded])
      }
      return uploaded
    } finally {
      setUploading(false)
      onUploadStateChange?.(false)
      window.setTimeout(() => {
        setProgress(0)
        onUploadProgress?.(0)
      }, 700)
      if (inputRef.current) inputRef.current.value = ''
      if (replaceInputRef.current) replaceInputRef.current.value = ''
      setReplaceIndex(null)
    }
  }

  const removeFile = (index) => onChange(value.filter((_, fileIndex) => fileIndex !== index))

  useImperativeHandle(ref, () => ({
    uploadFiles,
    openPicker: () => inputRef.current?.click(),
  }))

  return (
    <div className="w-full min-w-0 max-w-full space-y-3">
      {!hideTrigger && (
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => inputRef.current?.click()} disabled={uploading || value.length >= maxFiles} className="rounded-lg bg-sky-50 px-3 py-2 text-sm font-bold text-sky-700 hover:bg-sky-100 disabled:opacity-50">
            {uploading ? `Uploading ${progress}%` : 'Add photos or videos'}
          </button>
          <span className="text-xs text-slate-500">{value.length}/{maxFiles} selected</span>
        </div>
      )}
      {uploading && (
        <div className="h-1.5 overflow-hidden rounded-full bg-slate-100" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress}>
          <div className="h-full rounded-full bg-blue-600 transition-[width]" style={{ width: `${progress}%` }} />
        </div>
      )}
      <input ref={inputRef} type="file" multiple accept={imageOnly ? 'image/jpeg,image/png,image/webp,image/gif' : 'image/jpeg,image/png,image/webp,image/gif,video/mp4,video/quicktime,video/webm'} onChange={(event) => uploadFiles(event.target.files)} className="hidden" />
      <input
        ref={replaceInputRef}
        type="file"
        accept={imageOnly ? 'image/jpeg,image/png,image/webp,image/gif' : 'image/jpeg,image/png,image/webp,image/gif,video/mp4,video/quicktime,video/webm'}
        onChange={(event) => {
          if (replaceIndex !== null) void uploadFiles(event.target.files, replaceIndex)
        }}
        className="hidden"
      />
      {error && <p className="text-xs font-semibold text-red-600">{error}</p>}
      {value.length > 0 && (
        <div className={`grid min-w-0 w-full max-w-full grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3 ${onInsert ? 'content-studio-media-grid' : ''}`}>
          {value.map((media, index) => (
            <div key={`${media.url}-${index}`} className="content-studio-media-item relative min-w-0 max-w-full overflow-hidden rounded-xl border border-slate-200 bg-slate-50">
              {media.type === 'video'
                ? <video src={media.url} controls className="h-28 w-full object-cover" />
                : <img src={media.url} alt={media.name || 'Selected media'} className="h-28 w-full object-cover" />}
              {onInsert && media.type === 'image' && (
                <button type="button" onPointerDown={(event) => event.preventDefault()} onMouseDown={(event) => event.preventDefault()} onClick={() => onInsert(media)} className="content-studio-media-insert">
                  <ImagePlus className="h-3.5 w-3.5" aria-hidden="true" />Insert into story
                </button>
              )}
              <div className="absolute inset-x-1 bottom-1 flex justify-end gap-1">
                <button
                  type="button"
                  disabled={uploading}
                  onClick={() => {
                    setReplaceIndex(index)
                    replaceInputRef.current?.click()
                  }}
                  aria-label={`Replace ${media.name || 'media'}`}
                  className="rounded-md bg-white/95 px-2 py-1 text-[10px] font-bold text-slate-700 shadow disabled:opacity-50"
                >
                  Replace
                </button>
                <button
                  type="button"
                  disabled={uploading}
                  onClick={() => removeFile(index)}
                  aria-label={`Remove ${media.name || 'media'}`}
                  className="rounded-md bg-rose-600 px-2 py-1 text-[10px] font-bold text-white disabled:opacity-50"
                >
                  Remove
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
  })

export default MultiMediaUpload
