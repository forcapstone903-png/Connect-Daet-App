import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import test from 'node:test'

const root = process.cwd()
const read = (...parts) => readFileSync(path.join(root, ...parts), 'utf8')

test('suspension review API identifies an unavailable database schema', () => {
  const route = read('src', 'app', '(subsystems)', 'info', 'api', 'admin', 'suspension-reviews', 'route.js')

  assert.match(route, /42P01.*42703.*PGRST204.*PGRST205/)
  assert.match(route, /Apply migration 146_account_suspension_reviews\.sql/)
})

test('suspension review migrations refresh the PostgREST schema cache', () => {
  const setupMigration = read('supabase', 'migrations', '146_account_suspension_reviews.sql')
  const refreshMigration = read('supabase', 'migrations', '161_refresh_suspension_review_schema.sql')

  assert.match(setupMigration, /NOTIFY pgrst, 'reload schema'/)
  assert.match(refreshMigration, /NOTIFY pgrst, 'reload schema'/)
})
