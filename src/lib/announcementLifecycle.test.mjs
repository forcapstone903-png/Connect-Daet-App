import assert from 'node:assert/strict'
import test from 'node:test'
import { getAnnouncementExpiresAt, getEffectiveAnnouncementStatus } from './announcementLifecycle.mjs'

test('announcements expire exactly 24 hours after publication', () => {
  assert.equal(
    getAnnouncementExpiresAt('2026-12-03T20:00:00.000Z'),
    '2026-12-04T20:00:00.000Z'
  )
  assert.equal(getAnnouncementExpiresAt('invalid'), null)
})

test('published announcements are archived at their expiry time', () => {
  const announcement = {
    status: 'published',
    expires_at: '2026-12-04T12:00:00.000Z',
  }

  assert.equal(getEffectiveAnnouncementStatus(announcement, Date.parse('2026-12-04T11:59:59.999Z')), 'published')
  assert.equal(getEffectiveAnnouncementStatus(announcement, Date.parse('2026-12-04T12:00:00.000Z')), 'archived')
})

test('published announcements without a valid expiry fail closed', () => {
  assert.equal(getEffectiveAnnouncementStatus({ status: 'published' }), 'archived')
  assert.equal(getEffectiveAnnouncementStatus({ status: 'published', expires_at: 'invalid' }), 'archived')
})

test('draft and archived announcements keep their stored status', () => {
  assert.equal(getEffectiveAnnouncementStatus({ status: 'draft' }), 'draft')
  assert.equal(getEffectiveAnnouncementStatus({ status: 'archived' }), 'archived')
})
