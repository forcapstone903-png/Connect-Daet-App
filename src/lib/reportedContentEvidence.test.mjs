import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import {
  buildReportedContentSnapshot,
  getReportedContentContextSource,
  getReportableContentSource,
} from './reportedContentEvidence.mjs'

test('reported comments preserve their content and a bounded parent-context snapshot', () => {
  const parentContent = 'context '.repeat(200)
  const comment = {
    id: 'comment-id',
    user_id: 'comment-author-id',
    body: 'Reported comment',
    content_type: 'forum_thread',
    content_id: 'thread-id',
    created_at: '2026-12-01T10:00:00.000Z',
    private_note: 'must not be captured',
  }
  const thread = {
    id: 'thread-id',
    created_by: 'thread-author-id',
    title: 'Discussion title',
    content: parentContent,
    status: 'published',
    created_at: '2026-11-30T10:00:00.000Z',
    private_note: 'must not be captured',
  }

  assert.deepEqual(getReportedContentContextSource('content_comments', comment), {
    tableName: 'forum_threads',
    itemId: 'thread-id',
  })

  const snapshot = buildReportedContentSnapshot(
    'content_comments',
    comment,
    '2026-12-02T10:00:00.000Z',
    thread,
  )

  assert.equal(snapshot.sourceId, 'comment-id')
  assert.equal(snapshot.authorId, 'comment-author-id')
  assert.equal(snapshot.content.body, 'Reported comment')
  assert.equal(snapshot.content.private_note, undefined)
  assert.equal(snapshot.context.authorId, 'thread-author-id')
  assert.equal(snapshot.context.content.title, 'Discussion title')
  assert.equal(snapshot.context.content.content.length, 1200)
  assert.equal(snapshot.context.content.private_note, undefined)
})

test('only allowlisted report content sources can be snapshotted', () => {
  assert.equal(getReportableContentSource('info_user_posts').authorColumn, 'user_id')
  assert.equal(getReportableContentSource('toString'), null)
  assert.equal(buildReportedContentSnapshot('unknown_table', { id: 'item-id' }, new Date().toISOString()), null)
  assert.equal(
    getReportedContentContextSource('content_comments', {
      content_type: 'toString',
      content_id: 'item-id',
    }),
    null,
  )
})

test('reported content snapshots retain attached image and video references', () => {
  const topic = buildReportedContentSnapshot(
    'forum_threads',
    {
      id: 'thread-id',
      created_by: 'author-id',
      title: 'Topic with media',
      content: 'Review the attached media',
      image_urls: ['/uploads/evidence.jpg'],
      created_at: '2026-12-01T10:00:00.000Z',
    },
    '2026-12-02T10:00:00.000Z',
  )
  const announcement = buildReportedContentSnapshot(
    'info_announcements',
    {
      id: 'announcement-id',
      created_by: 'author-id',
      title: 'Video announcement',
      content: 'Review the video',
      image_url: '/uploads/announcement.jpg',
      video_url: '/uploads/announcement.mp4',
      created_at: '2026-12-01T10:00:00.000Z',
    },
    '2026-12-02T10:00:00.000Z',
  )

  assert.deepEqual(topic.content.image_urls, ['/uploads/evidence.jpg'])
  assert.equal(announcement.content.image_url, '/uploads/announcement.jpg')
  assert.equal(announcement.content.video_url, '/uploads/announcement.mp4')
})

test('report snapshots are captured by the server and immutable in the database', async () => {
  const reportRoute = await readFile(new URL('../app/(subsystems)/info/api/reports/route.js', import.meta.url), 'utf8')
  const migration = await readFile(new URL('../../supabase/migrations/155_immutable_moderation_report_snapshots.sql', import.meta.url), 'utf8')

  assert.match(reportRoute, /buildReportedContentSnapshot\(tableName, item, snapshotCapturedAt, contextItem\)/)
  assert.match(reportRoute, /content_snapshot:\s*contentSnapshot/)
  assert.doesNotMatch(reportRoute, /body\?\.content_snapshot/)
  assert.match(migration, /auth\.role\(\) IS DISTINCT FROM 'service_role'/)
  assert.match(migration, /Report evidence snapshots are immutable/)
  assert.match(migration, /CREATE TRIGGER tr_guard_moderation_report_snapshot/)
})
