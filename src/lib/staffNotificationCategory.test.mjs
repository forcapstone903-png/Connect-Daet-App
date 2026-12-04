import test from 'node:test'
import assert from 'node:assert/strict'
import { getStaffNotificationCategory } from './staffNotificationCategory.mjs'

test('categorizes moderation notices by type or moderator destination', () => {
  assert.equal(getStaffNotificationCategory({ type: 'moderation' }), 'moderation')
  assert.equal(getStaffNotificationCategory({ type: 'warning' }), 'system')
  assert.equal(getStaffNotificationCategory({ link: '/info/admin/forum?status=pending' }), 'moderation')
})

test('categorizes staff utility notices as system notifications', () => {
  assert.equal(getStaffNotificationCategory({ type: 'announcement', link: '/info/admin/notifications/inbox' }), 'system')
  assert.equal(getStaffNotificationCategory(), 'system')
})
