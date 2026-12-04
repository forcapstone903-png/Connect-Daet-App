let pendingPostMedia = null

export function setPendingPostMediaFiles(files, userId) {
  pendingPostMedia = {
    files: Array.from(files || []),
    userId: String(userId || ''),
  }
}

export function takePendingPostMediaFiles(userId) {
  const pending = pendingPostMedia
  pendingPostMedia = null
  return pending?.userId && pending.userId === String(userId || '')
    ? pending.files
    : []
}
