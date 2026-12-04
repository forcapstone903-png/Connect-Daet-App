function normalizeText(value, fallback = '') {
  return typeof value === 'string' ? value.trim() || fallback : fallback
}

function createItem(type, record, {
  contentType,
  title,
  summary,
  date,
  status,
  category,
  reviewFeedback,
  canArchive,
  href,
  actionLabel,
}) {
  return {
    id: record.id,
    key: `${type}:${record.id}`,
    type,
    contentType,
    title: normalizeText(title, 'Untitled content'),
    summary: normalizeText(summary),
    date: date || null,
    status: normalizeText(status, 'unknown').toLowerCase(),
    category: normalizeText(category),
    reviewFeedback: normalizeText(reviewFeedback),
    canArchive: canArchive === true,
    href,
    actionLabel,
  }
}

const MY_CONTENT_CATEGORY_TYPES = Object.freeze({
  forum: ['Forum discussion'],
  'tourist-spots': ['Tourist spot'],
  blogs: ['Blog', 'Community post'],
  events: ['Event'],
})

export function filterMyContentItems(items, category) {
  if (!category) return items
  const types = MY_CONTENT_CATEGORY_TYPES[category]
  return types ? items.filter((item) => types.includes(item.type)) : []
}

export function buildMyContentItems({
  blogs = [],
  posts = [],
  forums = [],
  events = [],
  touristSpots = [],
} = {}) {
  const items = [
    ...blogs.map((blog) => {
      const archived = blog.status === 'archived'
      const approved = blog.approval_status === 'approved' && !archived
      return createItem('Blog', blog, {
        contentType: 'blog',
        title: blog.title,
        summary: blog.excerpt || blog.content,
        date: blog.created_at || blog.submitted_at,
        status: archived ? 'archived' : blog.approval_status || blog.status,
        category: blog.category,
        reviewFeedback: blog.rejection_reason,
        canArchive: blog.status === 'published' && blog.approval_status === 'approved',
        href: approved
          ? `/info/user/blogs/${encodeURIComponent(blog.id)}`
          : `/info/user/blogs/${encodeURIComponent(blog.id)}/edit`,
        actionLabel: approved ? 'View' : 'Edit',
      })
    }),
    ...posts.map((post) => createItem('Community post', post, {
      contentType: 'post',
      title: post.title,
      summary: post.content,
      date: post.created_at,
      status: post.status,
      canArchive: ['active', 'published'].includes(post.status),
      href: `/info/user/posts/${encodeURIComponent(post.id)}`,
      actionLabel: 'View',
    })),
    ...forums.map((forum) => createItem('Forum discussion', forum, {
      contentType: 'forum',
      title: forum.title,
      summary: forum.content,
      date: forum.created_at,
      status: forum.status,
      canArchive: ['active', 'published'].includes(forum.status),
      category: forum.tags?.[0],
      href: `/info/user/forums/${encodeURIComponent(forum.id)}`,
      actionLabel: 'View',
    })),
    ...events.map((event) => {
      const archived = event.status === 'archived'
      const status = archived ? 'archived' : event.approval_status || event.status
      const approved = status === 'approved'
      return createItem('Event', event, {
        contentType: 'event',
        title: event.title,
        summary: event.description,
        date: event.created_at || event.submitted_at || event.start_date,
        status,
        category: event.category,
        reviewFeedback: event.rejection_reason,
        canArchive: event.status === 'published' && event.approval_status === 'approved',
        href: approved
          ? `/info/user/events/${encodeURIComponent(event.id)}`
          : '/info/user/event-submissions',
        actionLabel: approved ? 'View' : 'Manage',
      })
    }),
    ...touristSpots.map((spot) => createItem('Tourist spot', spot, {
      contentType: 'tourist_spot',
      title: spot.name,
      summary: spot.description,
      date: spot.created_at,
      status: spot.status,
      category: spot.category,
      canArchive: spot.status === 'active',
      href: spot.status === 'active'
        ? `/info/visitor/tourist-spots/${encodeURIComponent(spot.id)}`
        : '',
      actionLabel: spot.status === 'active' ? 'View' : '',
    })),
  ]

  return items.sort((left, right) => {
    const leftTime = new Date(left.date || 0).getTime() || 0
    const rightTime = new Date(right.date || 0).getTime() || 0
    return rightTime - leftTime
  })
}
