import test from 'node:test'
import assert from 'node:assert/strict'
import { normalizeDashboardSpotlightInput } from './dashboardSpotlight.mjs'

test('spotlight settings allow automatic content selection and visibility toggles', () => {
  assert.deepEqual(normalizeDashboardSpotlightInput({
    place_id: '',
    event_id: null,
    blog_id: '',
    show_place: true,
    show_event: false,
    show_blog: true,
  }), {
    value: {
      place_id: null,
      show_place: true,
      event_id: null,
      show_event: false,
      blog_id: null,
      show_blog: true,
    },
  })
})

test('spotlight settings preserve valid selected content IDs', () => {
  assert.deepEqual(normalizeDashboardSpotlightInput({
    place_id: 'a5a55a55-a5a5-4a55-8a55-a5a55a55a555',
    event_id: 'b6b66b66-b6b6-4b66-8b66-b6b66b66b666',
    blog_id: 'c7c77c77-c7c7-4c77-8c77-c7c77c77c777',
    show_place: true,
    show_event: true,
    show_blog: false,
  }).value, {
    place_id: 'a5a55a55-a5a5-4a55-8a55-a5a55a55a555',
    show_place: true,
    event_id: 'b6b66b66-b6b6-4b66-8b66-b6b66b66b666',
    show_event: true,
    blog_id: 'c7c77c77-c7c7-4c77-8c77-c7c77c77c777',
    show_blog: false,
  })
})

test('spotlight settings reject malformed data and content IDs', () => {
  assert.match(normalizeDashboardSpotlightInput(null).error, /object/)
  assert.match(normalizeDashboardSpotlightInput({
    place_id: 'not-a-uuid',
    event_id: '',
    blog_id: '',
    show_place: true,
    show_event: true,
    show_blog: true,
  }).error, /place/)
  assert.match(normalizeDashboardSpotlightInput({
    place_id: '',
    event_id: '',
    blog_id: '',
    show_place: 'yes',
    show_event: true,
    show_blog: true,
  }).error, /visibility/)
})
