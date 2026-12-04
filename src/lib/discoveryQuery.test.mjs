import test from 'node:test'
import assert from 'node:assert/strict'
import { fetchAllDiscoveryRows, fetchDiscoveryRowsForIds, splitIntoBatches } from './discoveryQuery.mjs'

test('discovery query pagination reads every batch past the first 300 rows', async () => {
  const rows = Array.from({ length: 701 }, (_, id) => ({ id }))
  const requestedRanges = []
  const result = await fetchAllDiscoveryRows(() => ({
    range(start, end) {
      requestedRanges.push([start, end])
      return Promise.resolve({ data: rows.slice(start, end + 1), error: null })
    },
  }))

  assert.equal(result.length, rows.length)
  assert.deepEqual(result, rows)
  assert.deepEqual(requestedRanges, [[0, 299], [300, 599], [600, 899]])
})

test('discovery query pagination propagates database errors', async () => {
  await assert.rejects(
    fetchAllDiscoveryRows(() => ({
      range() {
        return Promise.resolve({ data: null, error: new Error('query failed') })
      },
    })),
    /query failed/
  )
})

test('discovery ID batches stay within the configured maximum', () => {
  assert.deepEqual(splitIntoBatches([1, 2, 3, 4, 5], 2), [[1, 2], [3, 4], [5]])
})

test('discovery ID queries return every requested row across batches', async () => {
  const ids = Array.from({ length: 251 }, (_, id) => id)
  const requestedBatches = []
  const result = await fetchDiscoveryRowsForIds(ids, (batch) => {
    requestedBatches.push(batch)
    return {
      range(start, end) {
        return Promise.resolve({ data: batch.slice(start, end + 1), error: null })
      },
    }
  })

  assert.deepEqual(result, ids)
  assert.equal(requestedBatches.length, 3)
  assert.ok(requestedBatches.every((batch) => batch.length <= 100))
})
