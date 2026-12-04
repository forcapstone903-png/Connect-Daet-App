const REPORTABLE_CONTENT_SOURCES = Object.freeze({
  content_comments: {
    authorColumn: 'user_id',
    select: 'id, user_id, body, gif_url, sticker_url, content_type, content_id, created_at',
    fields: ['id', 'body', 'gif_url', 'sticker_url', 'content_type', 'content_id', 'created_at'],
  },
  info_comments: {
    authorColumn: 'user_id',
    select: 'id, user_id, content, blog_id, created_at',
    fields: ['id', 'content', 'blog_id', 'created_at'],
  },
  forum_replies: {
    authorColumn: 'user_id',
    select: 'id, user_id, content, image_url, video_url, gif_url, sticker_url, thread_id, created_at',
    fallbackSelect: 'id, user_id, content, thread_id, created_at',
    fields: ['id', 'content', 'image_url', 'video_url', 'gif_url', 'sticker_url', 'thread_id', 'created_at'],
  },
  forum_threads: {
    authorColumn: 'created_by',
    select: 'id, created_by, title, content, image_urls, status, created_at',
    fields: ['id', 'title', 'content', 'image_urls', 'status', 'created_at'],
  },
  info_blogs: {
    authorColumn: 'created_by',
    select: 'id, created_by, title, excerpt, content, featured_image, images, videos, category, tags, location, created_at, published_at, status, approval_status',
    fields: ['id', 'title', 'excerpt', 'content', 'featured_image', 'images', 'videos', 'category', 'tags', 'location', 'created_at', 'published_at', 'status', 'approval_status'],
  },
  info_events: {
    authorColumn: 'created_by',
    select: 'id, created_by, title, description, featured_image, images, videos, created_at, published_at, status',
    fields: ['id', 'title', 'description', 'featured_image', 'images', 'videos', 'created_at', 'published_at', 'status'],
  },
  info_user_posts: {
    authorColumn: 'user_id',
    select: 'id, user_id, title, content, status, created_at',
    fields: ['id', 'title', 'content', 'status', 'created_at'],
  },
  info_announcements: {
    authorColumn: 'created_by',
    select: 'id, created_by, title, content, image_url, video_url, created_at, published_at, status',
    fields: ['id', 'title', 'content', 'image_url', 'video_url', 'created_at', 'published_at', 'status'],
  },
  info_tourist_spots: {
    authorColumn: 'created_by',
    select: 'id, created_by, name, description, image_url, featured_image, gallery_images, images, videos, created_at, status',
    fields: ['id', 'name', 'description', 'image_url', 'featured_image', 'gallery_images', 'images', 'videos', 'created_at', 'status'],
  },
  attraction_ratings: {
    authorColumn: 'user_id',
    select: 'id, user_id, attraction_type, attraction_id, rating, review_text, pros, cons, photo_url, created_at',
    fields: ['id', 'attraction_type', 'attraction_id', 'rating', 'review_text', 'pros', 'cons', 'photo_url', 'created_at'],
  },
  reposts: {
    authorColumn: 'user_id',
    select: 'id, user_id, original_content_type, original_content_id, quote_text, created_at',
    fields: ['id', 'original_content_type', 'original_content_id', 'quote_text', 'created_at'],
  },
  info_users: {
    authorColumn: 'id',
    select: 'id, full_name, user_name, user_type, status, created_at',
    fields: ['id', 'full_name', 'user_name', 'user_type', 'status', 'created_at'],
  },
})

const COMMENT_CONTEXT_TYPES = Object.freeze({
  blog: 'info_blogs',
  article: 'info_blogs',
  event: 'info_events',
  forum: 'forum_threads',
  forum_thread: 'forum_threads',
  post: 'info_user_posts',
  user_post: 'info_user_posts',
  announcement: 'info_announcements',
  tourist_spot: 'info_tourist_spots',
})

const REPOST_CONTEXT_TYPES = Object.freeze({
  blog: 'info_blogs',
  event: 'info_events',
  forum_thread: 'forum_threads',
  announcement: 'info_announcements',
  user_post: 'info_user_posts',
})

function pickFields(item, fields, isContext = false) {
  const content = {}
  for (const field of fields) {
    if (item[field] === undefined) continue
    const value = item[field]
    content[field] = isContext
      ? typeof value === 'string'
        ? value.slice(0, 1200)
        : Array.isArray(value)
          ? value.slice(0, 5)
          : value
      : value
  }
  return content
}

function snapshotRecord(tableName, item, isContext = false) {
  const source = getReportableContentSource(tableName)
  if (!source || !item || typeof item !== 'object' || !item.id) return null

  return {
    sourceTable: tableName,
    sourceId: item.id,
    authorId: item[source.authorColumn] || null,
    contentCreatedAt: item.created_at || null,
    content: pickFields(item, source.fields, isContext),
  }
}

export function getReportableContentSource(tableName) {
  return Object.prototype.hasOwnProperty.call(REPORTABLE_CONTENT_SOURCES, tableName)
    ? REPORTABLE_CONTENT_SOURCES[tableName]
    : null
}

export function getReportedContentContextSource(tableName, item) {
  if (!item || typeof item !== 'object') return null

  if (tableName === 'forum_replies' && item.thread_id) {
    return { tableName: 'forum_threads', itemId: item.thread_id }
  }
  if (tableName === 'info_comments' && item.blog_id) {
    return { tableName: 'info_blogs', itemId: item.blog_id }
  }
  if (tableName === 'content_comments' && item.content_id) {
    const contentType = String(item.content_type || '').toLowerCase()
    const contextTable = Object.prototype.hasOwnProperty.call(COMMENT_CONTEXT_TYPES, contentType)
      ? COMMENT_CONTEXT_TYPES[contentType]
      : null
    return contextTable ? { tableName: contextTable, itemId: item.content_id } : null
  }
  if (tableName === 'reposts' && item.original_content_id) {
    const contentType = String(item.original_content_type || '').toLowerCase()
    const contextTable = Object.prototype.hasOwnProperty.call(REPOST_CONTEXT_TYPES, contentType)
      ? REPOST_CONTEXT_TYPES[contentType]
      : null
    return contextTable ? { tableName: contextTable, itemId: item.original_content_id } : null
  }
  return null
}

export function buildReportedContentSnapshot(tableName, item, capturedAt, contextItem = null) {
  const record = snapshotRecord(tableName, item)
  if (!record) return null

  const contextSource = getReportedContentContextSource(tableName, item)
  const context = contextSource && contextItem
    ? snapshotRecord(contextSource.tableName, contextItem, true)
    : null

  return {
    version: 1,
    capturedAt,
    ...record,
    context,
  }
}
