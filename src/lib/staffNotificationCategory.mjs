export function getStaffNotificationCategory(notification = {}) {
  const type = String(notification.type || '').toLowerCase()
  const link = String(notification.link || '').toLowerCase()
  const isModeration = type === 'moderation'
    || /moderation|report|appeal|submission|restriction|ban/.test(type)
    || /\/info\/admin\/(moderation|post-moderation|blogs|forum)/.test(link)

  return isModeration ? 'moderation' : 'system'
}
