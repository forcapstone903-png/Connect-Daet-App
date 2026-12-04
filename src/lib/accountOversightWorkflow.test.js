import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { canAccessAdminApi, canAccessAdminPage } from './staffRoles.mjs'
import { formatSuspensionDuration, getTotalSuspensionDays } from './suspensionDuration.mjs'

const root = process.cwd()
const read = (...parts) => readFileSync(path.join(root, ...parts), 'utf8')

test('Account Oversight is available to staff roles with role-specific action limits', () => {
  for (const role of ['moderator', 'tourism_officer']) {
    assert.equal(canAccessAdminPage(role, '/info/admin/account-oversight'), true)
    assert.equal(canAccessAdminApi(role, '/info/api/admin/account-oversight', 'GET'), true)
    assert.equal(canAccessAdminApi(role, '/info/api/admin/account-oversight', 'PATCH'), true)
  }
  assert.equal(canAccessAdminPage('tourist', '/info/admin/account-oversight'), false)
  assert.equal(canAccessAdminApi('tourist', '/info/api/admin/account-oversight', 'GET'), false)
  assert.equal(canAccessAdminApi('tourist', '/info/api/admin/account-oversight', 'PATCH'), false)
  assert.equal(canAccessAdminPage('admin', '/info/admin/account-oversight'), true)
  assert.equal(canAccessAdminApi('admin', '/info/api/admin/account-oversight', 'PATCH'), true)

  const route = read('src', 'app', '(subsystems)', 'info', 'api', 'admin', 'account-oversight', 'route.js')
  const page = read('src', 'app', '(subsystems)', 'info', 'admin', '(shared)', 'account-oversight', 'page.js')
  assert.match(route, /authorizeAdminApi\(request\)/)
  assert.match(route, /role === 'tourism_officer'/)
  assert.match(route, /role === 'moderator' && action !== 'set_status'/)
  assert.match(route, /role === 'moderator' && requestedStatus !== 'active'/)
  assert.match(route, /role !== 'admin'/)
  assert.match(route, /Only System Administrators can access escalated case details/)
  assert.match(route, /admin_account_oversight_action/)
  assert.match(route, /profile_image_url:\s*row\.profile_image_url/)
  assert.match(page, /<AdminAvatar[\s\S]{0,250}profile_image_url: account\.profile_image_url/)
  assert.match(page, /role === 'moderator' && account\.status !== 'suspended'/)
  assert.match(page, /statusOptions=\{role === 'moderator'[\s\S]*?\['active', 'suspended'\]/)
  assert.match(page, /targetStatus === 'active'[\s\S]*?account\.status === 'suspended'/)
  assert.match(page, /Review suspension case/)
})

test('Moderator navigation removes Community Posts and preserves Account Oversight', () => {
  const sidebar = read('src', 'app', '(subsystems)', 'info', 'components', 'AdminSidebar.js')
  const moderatorNavigationIndex = sidebar.indexOf('const moderatorNavigationSections')
  const adminNavigation = sidebar.slice(0, moderatorNavigationIndex)
  const moderatorNavigation = sidebar.slice(moderatorNavigationIndex)

  assert.match(sidebar, /const moderatorNavigationSections/)
  assert.doesNotMatch(adminNavigation, /label: 'Post Moderation'/)
  for (const section of ['Overview', 'Moderation', 'Community', 'Accounts', 'Communication', 'Personal']) {
    assert.match(moderatorNavigation, new RegExp(`label: '${section}'`))
  }
  for (const destination of ['Pending Blogs', 'Reports & Restrictions', 'Inquiries', 'Forum', 'Announcements', 'Community Guidelines', 'Dashboard Spotlight', 'Users', 'Account Oversight', 'Staff Chat', 'Notifications', 'My Account']) {
    assert.match(moderatorNavigation, new RegExp(`label: '${destination}'`))
  }
  assert.doesNotMatch(moderatorNavigation, /label: 'Community Posts'/)
  assert.doesNotMatch(moderatorNavigation, /label: 'Forum Submissions'/)
  assert.doesNotMatch(moderatorNavigation, /label: 'Account Suspension Reviews'/)
  assert.doesNotMatch(moderatorNavigation, /label: 'Notification Inbox'/)
  assert.doesNotMatch(moderatorNavigation, /label: 'Post Notifications'/)

  const legacyRoute = read('src', 'app', '(subsystems)', 'info', 'admin', '(moderator)', 'post-moderation', 'page.js')
  assert.match(legacyRoute, /redirect\('\/info\/admin\/moderation'\)/)

  const dashboard = read('src', 'app', '(subsystems)', 'info', 'admin', '(moderator)', 'moderator-dashboard', 'page.js')
  assert.doesNotMatch(dashboard, /Community posts|Flagged posts|\/info\/admin\/post-moderation/)
})

test('Permanent bans, exceptional suspensions, lifting, and reversal are audited admin transactions', () => {
  const migration = read('supabase', 'migrations', '142_system_administrator_account_oversight.sql')
  assert.match(migration, /Only an active System Administrator/)
  assert.match(migration, /v_new_status := 'banned'/)
  assert.match(migration, /v_investigation_status := 'pending_tourism_officer_review'/)
  assert.match(migration, /'approve_exceptional_suspension'/)
  assert.match(migration, /p_duration_days < 1 OR p_duration_days > 365/)
  assert.match(migration, /'lift_suspension'/)
  assert.match(migration, /'reverse_decision'/)
  assert.match(migration, /original_decision_id/)
  assert.match(migration, /INSERT INTO public\.moderation_decisions/)
  assert.match(migration, /INSERT INTO public\.info_audit_log/)
  assert.match(migration, /'previousStatus', v_previous_status/)
  assert.match(migration, /'newStatus', v_new_status/)
})

test('Account status and audit history cannot be directly changed by authenticated clients', () => {
  const migration = read('supabase', 'migrations', '142_system_administrator_account_oversight.sql')
  const usersApi = read('src', 'app', '(subsystems)', 'info', 'api', 'admin', 'users', 'route.js')
  const usersPage = read('src', 'app', '(subsystems)', 'info', 'admin', '(shared)', 'users', 'page.js')
  const moderationApi = read('src', 'app', '(subsystems)', 'info', 'api', 'admin', 'moderation', 'route.js')

  assert.match(migration, /Account status changes must use the authorized review workflow/)
  assert.match(migration, /REVOKE UPDATE, DELETE, TRUNCATE ON public\.info_audit_log FROM PUBLIC, anon, authenticated/)
  assert.match(usersApi, /hasOwnProperty\.call\(body \|\| \{\}, 'status'\)/)
  assert.doesNotMatch(usersPage, /onChange=\{e => updateStatus\(u\.id/)
  assert.doesNotMatch(moderationApi, /\.from\('info_audit_log'\)\s*\.update\(/)
})

test('Tourism Officer permanent-ban decisions are routed through administrator authorization', () => {
  const reviewApi = read('src', 'app', '(subsystems)', 'info', 'api', 'admin', 'moderation', 'suspension-review', 'route.js')
  const migration = read('supabase', 'migrations', '142_system_administrator_account_oversight.sql')
  assert.match(reviewApi, /role === 'admin'[\s\S]*?admin_account_oversight_action/)
  assert.match(reviewApi, /administratorDecisions = new Set\(\['approve_permanent_ban', 'reject_permanent_ban'\]\)/)
  assert.match(migration, /Administrator decisions must use the Account Oversight workflow/)
})

test('Account status dropdown routes supported changes through audited actions instead of direct writes', () => {
  const page = read('src', 'app', '(subsystems)', 'info', 'admin', '(shared)', 'account-oversight', 'page.js')
  const usersPage = read('src', 'app', '(subsystems)', 'info', 'admin', '(shared)', 'users', 'page.js')
  const api = read('src', 'app', '(subsystems)', 'info', 'api', 'admin', 'account-oversight', 'route.js')
  const statusControl = read('src', 'app', '(subsystems)', 'info', 'components', 'admin', 'AccountStatusSelect.js')

  assert.match(statusControl, /id=\{`account-status-\$\{account\.id\}`\}/)
  assert.match(statusControl, /Full access to permitted user features/)
  assert.match(statusControl, /Limited access while the account is awaiting verification or approval/)
  assert.match(statusControl, /View-only until the suspension expires or is lifted/)
  assert.match(statusControl, /Permanently prohibited from using the account/)
  assert.match(statusControl, /handleStatusChange/)
  assert.match(statusControl, /onContinue\(account, nextStatus\)/)
  assert.match(statusControl, /router\.push\(href\)/)
  assert.match(page, /openAction\('lift_suspension', account\)/)
  assert.match(page, /openAction\('reverse_decision', account\)/)
  assert.match(page, /Related open report/)
  assert.match(page, /Suspension duration/)
  assert.match(page, /Confirm Permanent Ban/)
  assert.match(page, /Moderation history/)
  assert.doesNotMatch(page, /status:\s*targetStatus/)
  assert.match(usersPage, /<AccountStatusSelect/)
  assert.match(usersPage, /requestedStatus=/)
  assert.match(api, /admin_account_oversight_action/)
  assert.match(api, /role === 'moderator' && requestedStatus !== 'active'/)
  assert.match(api, /moderators must submit an account investigation for tourism officer review/i)
  assert.match(page, /role === 'moderator' && account\.status !== 'suspended'/)
  assert.doesNotMatch(api, /status:\s*body\.status/)
})

test('Owner-deactivated and deletion-requested accounts cannot enter moderation status actions', () => {
  const page = read('src', 'app', '(subsystems)', 'info', 'admin', '(shared)', 'account-oversight', 'page.js')
  const api = read('src', 'app', '(subsystems)', 'info', 'api', 'admin', 'account-oversight', 'route.js')

  assert.match(api, /account_deactivated_at, deletion_requested_at/)
  assert.match(api, /owner_deactivated: Boolean\(row\.account_deactivated_at\)/)
  assert.match(api, /deletion_requested: Boolean\(row\.deletion_requested_at\)/)
  assert.match(api, /has_active_suspension: restrictions\.some/)
  assert.match(page, /account\.owner_deactivated \|\| account\.deletion_requested/)
  assert.match(page, /account\.has_active_suspension && !account\.owner_deactivated/)
  assert.match(page, /Deactivated by owner; account status actions are unavailable/)
})

test('individual trust account search uses private server-side pagination', () => {
  const page = read('src', 'app', '(subsystems)', 'info', 'admin', '(moderator)', 'moderation', 'page.js')
  const api = read('src', 'app', '(subsystems)', 'info', 'api', 'admin', 'verification', 'route.js')

  assert.match(api, /select\('id, full_name, email, email_verified, bio, city, country, user_type, status, profile_image_url, created_at', \{ count: 'exact' \}\)/)
  assert.match(api, /\.or\(`full_name\.ilike\.\$\{pattern\},email\.ilike\.\$\{pattern\}`\)/)
  assert.match(api, /if \(search\) query = query\.or/)
  assert.match(api, /\.range\(\(pageNumber - 1\) \* pageSize, pageNumber \* pageSize - 1\)/)
  assert.match(api, /pagination: \{ page: currentPage, pageSize, total, pageCount \}/)
  assert.match(page, /cache: 'no-store'/)
  assert.match(page, /Browse accounts or search by name or email/)
  assert.match(page, /<AdminAvatar user=\{account\} size=\{44\} \/>/)
  assert.match(page, /if \(section\.id === 'verification'\) \{[\s\S]*?searchTrustAccounts\('', 1\)/)
  assert.match(page, /aria-label="Trust account search results pagination"/)
  assert.match(page, /Showing \{\(trustPagination\.page - 1\) \* trustPagination\.pageSize \+ 1\}/)
  assert.match(page, /searchTrustAccounts\(trustSearch, trustPage \+ 1\)/)
})

test('direct status changes use one audited transaction and unique user notifications', () => {
  const migration = read('supabase', 'migrations', '145_admin_account_status_workflow.sql')
  const moderatorRestoreMigration = read('supabase', 'migrations', '157_moderator_restore_suspended_accounts.sql')
  const api = read('src', 'app', '(subsystems)', 'info', 'api', 'admin', 'account-oversight', 'route.js')
  const emailHelper = read('src', 'lib', 'moderatorReviewEmail.js')
  const lifecycle = read('src', 'app', '(subsystems)', 'info', 'api', 'cron', 'moderation-lifecycle', 'route.js')

  assert.match(api, /admin_set_account_status/)
  assert.match(migration, /Only an active System Administrator or Moderator/)
  assert.match(migration, /p_new_status NOT IN \('active', 'pending', 'suspended', 'banned'\)/)
  assert.match(migration, /Suspension duration must be between 1 and 365 days/)
  assert.match(migration, /v_actor_role = 'moderator' AND p_new_status NOT IN \('suspended', 'banned'\)/)
  assert.match(migration, /Your account has been reported and is currently under review/)
  assert.match(migration, /Your account has been temporarily suspended/)
  assert.match(migration, /Your account has been permanently banned/)
  assert.match(migration, /Your account is now active again/)
  assert.match(migration, /moderation_decision_id/)
  assert.match(migration, /CREATE UNIQUE INDEX IF NOT EXISTS info_notifications_moderation_decision_id_idx/)
  assert.match(migration, /INSERT INTO public\.moderation_decisions/)
  assert.match(migration, /INSERT INTO public\.info_audit_log/)
  assert.match(migration, /process_expired_admin_suspensions/)
  assert.match(migration, /'actorId', p_admin_id/)
  assert.match(migration, /'actorRole', v_actor_role/)
  assert.match(migration, /'ACCOUNT_REVIEW_PENDING'/)
  assert.match(migration, /'account_review_pending'/)
  assert.match(migration, /'SUSPENSION_EXPIRED'/)
  assert.match(migration, /'ACCOUNT_RESTORED'/)
  assert.match(moderatorRestoreMigration, /CREATE OR REPLACE FUNCTION public\.moderator_restore_suspended_account/)
  assert.doesNotMatch(moderatorRestoreMigration, /pg_get_functiondef/)
  assert.match(api, /role === 'moderator' && requestedStatus === 'active'\s*\?\s*'moderator_restore_suspended_account'/)
  assert.match(moderatorRestoreMigration, /p_new_status IS DISTINCT FROM 'active'/)
  assert.match(moderatorRestoreMigration, /v_target\.status <> 'suspended'/)
  assert.match(moderatorRestoreMigration, /ban_type = 'permanent'/)
  assert.match(moderatorRestoreMigration, /AND lifted_at IS NULL/)
  assert.match(moderatorRestoreMigration, /Moderators can only restore suspended accounts without an unreversed permanent ban/)
  assert.match(emailHelper, /sendAccountReviewPendingEmail/)
  assert.match(lifecycle, /case 'account_review_pending'/)
})

test('permanent bans clear legacy active posting restrictions before the unique restriction insert', () => {
  const migration = read('supabase', 'migrations', '156_clear_legacy_restrictions_for_permanent_bans.sql')
  const approvalMigration = read('supabase', 'migrations', '160_admin_permanent_ban_legacy_cleanup_order.sql')
  const api = read('src', 'app', '(subsystems)', 'info', 'api', 'admin', 'account-oversight', 'route.js')

  assert.match(migration, /BEFORE INSERT ON public\.admin_user_bans/)
  assert.match(migration, /IF NEW\.ban_type <> 'permanent' THEN/)
  assert.match(migration, /ban_type IN \('posting', 'suspension'\)/)
  assert.match(migration, /AND lifted_at IS NULL/)
  assert.match(migration, /lift_reason = 'Superseded by an administrator permanent ban'/)
  assert.match(api, /action === 'approve_permanent_ban'\s*\?\s*'admin_approve_permanent_ban_with_legacy_cleanup'/)
  assert.match(approvalMigration, /WHERE id = p_investigation_id\s+FOR UPDATE/)
  assert.match(approvalMigration, /ban_type IN \('posting', 'suspension'\)\s+AND lifted_at IS NULL/)
  assert.ok(
    approvalMigration.indexOf('UPDATE public.admin_user_bans')
      < approvalMigration.indexOf('public.admin_account_oversight_action('),
    'legacy restrictions must be cleared before the existing approval RPC checks them'
  )
})

test('suspension months use fixed 30-day units and reject invalid totals', () => {
  assert.equal(getTotalSuspensionDays('1', '5'), 35)
  assert.equal(getTotalSuspensionDays('12', '5'), 365)
  assert.equal(getTotalSuspensionDays('12', '6'), null)
  assert.equal(getTotalSuspensionDays('0', '0'), null)
  assert.equal(getTotalSuspensionDays('1', '30'), null)
  assert.equal(formatSuspensionDuration(35), '1 month and 5 days')
})

test('restricted sign-in and routes deny banned users without reactivating expired accounts at login', () => {
  const login = read('src', 'app', '(subsystems)', 'info', 'api', 'login', 'route.js')
  const callback = read('src', 'app', '(subsystems)', 'info', '(auth)', 'callback', 'route.js')
  const proxy = read('src', 'proxy.js')
  const migration = read('supabase', 'migrations', '145_admin_account_status_workflow.sql')

  assert.match(login, /getActivePermanentBan/)
  assert.match(login, /userProfile\?\.status === 'banned'/)
  assert.match(login, /includes\(userProfile\.status\)/)
  assert.doesNotMatch(login, /\.update\(\{ status: 'active'/)
  assert.match(callback, /profile\?\.status === 'banned'/)
  assert.doesNotMatch(callback, /\.update\(\{ status: 'active'/)
  assert.match(proxy, /getCurrentAccountStatus/)
  assert.match(proxy, /'pending', 'suspended'/)
  assert.match(proxy, /ACCOUNT_RESTRICTED/)
  assert.match(migration, /current_user_account_is_active\(\)/)
  assert.match(migration, /account_status_active_insert/)
})

test('proxy account-status verification uses one uncached query and fails closed on timeout', () => {
  const proxy = read('src', 'proxy.js')
  const statusLookup = proxy.match(/async function getCurrentAccountStatus\(userId\) \{[\s\S]*?\n\}/)?.[0]

  assert.ok(statusLookup)
  assert.equal((statusLookup.match(/fetch\(/g) || []).length, 1)
  assert.match(statusLookup, /admin_user_bans!admin_user_bans_user_id_fkey/)
  assert.match(statusLookup, /admin_user_bans\.lifted_at/)
  assert.match(statusLookup, /admin_user_bans\.or/)
  assert.match(statusLookup, /AbortSignal\.timeout\(5000\)/)
  assert.match(statusLookup, /return null/)
})
