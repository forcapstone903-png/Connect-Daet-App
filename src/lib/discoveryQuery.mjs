export async function fetchAllDiscoveryRows(buildQuery, batchSize = 300) {
  const rows = []
  for (let start = 0; ; start += batchSize) {
    const { data, error } = await buildQuery().range(start, start + batchSize - 1)
    if (error) throw error
    const batch = data || []
    rows.push(...batch)
    if (batch.length < batchSize) return rows
  }
}

export function splitIntoBatches(values, batchSize = 100) {
  const batches = []
  for (let index = 0; index < values.length; index += batchSize) {
    batches.push(values.slice(index, index + batchSize))
  }
  return batches
}

export async function fetchDiscoveryRowsForIds(ids, buildQuery) {
  const batches = await Promise.all(
    splitIntoBatches(ids).map((batch) => fetchAllDiscoveryRows(() => buildQuery(batch)))
  )
  return batches.flat()
}
