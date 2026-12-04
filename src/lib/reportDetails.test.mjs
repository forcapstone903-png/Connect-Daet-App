import test from 'node:test'
import assert from 'node:assert/strict'
import { isValidReportDetails, normalizeReportDetails } from './reportDetails.mjs'

test('report details are normalized before validation', () => {
  const details = normalizeReportDetails('  Harassment  ', '  Specific context for moderator review.  ')

  assert.deepEqual(details, {
    reason: 'Harassment',
    description: 'Specific context for moderator review.',
  })
  assert.equal(isValidReportDetails(details), true)
})

test('report submissions require a reason and a non-empty explanation', () => {
  assert.equal(isValidReportDetails(normalizeReportDetails('', 'This explanation is long enough.')), false)
  assert.equal(isValidReportDetails(normalizeReportDetails('Spam', 'Short')), true)
  assert.equal(isValidReportDetails(normalizeReportDetails('Spam', ' ')), false)
})

test('report reason and explanation lengths are capped', () => {
  assert.equal(isValidReportDetails(normalizeReportDetails('r'.repeat(121), 'e')), false)
  assert.equal(isValidReportDetails(normalizeReportDetails('Spam', 'e'.repeat(2001))), false)
})
