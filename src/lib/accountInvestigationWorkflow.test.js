import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const srcRoot = new URL('../', import.meta.url)

test('account investigation API requires the exact moderator role', async () => {
  const route = await readFile(new URL('app/(subsystems)/info/api/admin/moderation/route.js', srcRoot), 'utf8')
  assert.match(route, /normalizeStaffRole\(authorization\.session\.role\) !== 'moderator'/)
  assert.match(route, /submit-moderator-account-investigation/)
})

test('reported account details open in a modal while recommendations stay account-report-only', async () => {
  const route = await readFile(new URL('app/(subsystems)/info/api/admin/moderation/route.js', srcRoot), 'utf8')
  const page = await readFile(new URL('app/(subsystems)/info/admin/(moderator)/moderation/page.js', srcRoot), 'utf8')

  assert.match(route, /if \(!report\.reported_user_id\)/)
  assert.match(page, /onClick=\{\(\) => void openAccountReview\(report\)\}[\s\S]{0,300}View Account/)
  assert.match(page, /const isAccountInvestigationReview = activeReviewReport\?\.reported_item_table === 'info_users'/)
  assert.match(page, /\{isAccountInvestigationReview && \([\s\S]*?<h3 className="text-sm font-bold text-slate-900">Submit Recommendation<\/h3>/)
})

test('account investigation submission does not update account status or bans', async () => {
  const migration = await readFile(new URL('../../supabase/migrations/140_moderator_account_investigations.sql', import.meta.url), 'utf8')
  assert.match(migration, /pending_tourism_officer_review/)
  assert.doesNotMatch(migration, /UPDATE public\.info_users[\s\S]*status\s*=\s*'suspended'/)
  assert.doesNotMatch(migration, /INSERT INTO public\.admin_user_bans/)
})

test('moderators cannot directly suspend or ban from reports or Account Oversight', async () => {
  const moderationRoute = await readFile(new URL('app/(subsystems)/info/api/admin/moderation/route.js', srcRoot), 'utf8')
  const oversightRoute = await readFile(new URL('app/(subsystems)/info/api/admin/account-oversight/route.js', srcRoot), 'utf8')
  const moderationPage = await readFile(new URL('app/(subsystems)/info/admin/(moderator)/moderation/page.js', srcRoot), 'utf8')
  const oversightPage = await readFile(new URL('app/(subsystems)/info/admin/(shared)/account-oversight/page.js', srcRoot), 'utf8')

  assert.match(moderationRoute, /actorRole === 'moderator' && banType !== 'posting'/)
  assert.match(moderationRoute, /submit an account investigation for Tourism Officer review/)
  assert.ok(moderationRoute.indexOf("actorRole === 'moderator' && banType !== 'posting'")
    < moderationRoute.indexOf("client.rpc('admin_set_account_status'"))
  assert.match(oversightRoute, /role === 'moderator' && requestedStatus !== 'active'/)
  assert.match(oversightRoute, /may only restore an existing suspension here/)
  assert.match(moderationPage, /!isModerator \? \([\s\S]*?Temporary account suspension[\s\S]*?Permanent account ban/)
  assert.match(moderationPage, /Account suspension or ban requires an account investigation/)
  assert.match(oversightPage, /statusOptions=\{role === 'moderator'[\s\S]*?\['active', 'suspended'\]/)
  assert.match(oversightPage, /Only an existing suspension can be restored here/)
})
