import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import {
  areAccountVerificationChecksComplete,
  getAccountVerificationChecks,
  isVerificationBlockedByStaff,
} from './accountVerification.mjs'

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const migration = fs.readFileSync(
  path.join(repoRoot, 'supabase', 'migrations', '165_automatic_account_verification.sql'),
  'utf8',
)
const verificationRoute = fs.readFileSync(
  path.join(repoRoot, 'src', 'app', '(subsystems)', 'info', 'api', 'user', 'verification', 'route.js'),
  'utf8',
)

const eligibleAccount = {
  user: { status: 'active', email_verified: true, full_name: 'Traveler', bio: 'A travel writer', city: 'Daet' },
  profile: {},
  accountAgeDays: 7,
  hasActiveRestriction: false,
  warningCount: 0,
}

test('automatic verification requires every account check to pass', () => {
  const checks = getAccountVerificationChecks(eligibleAccount)
  assert.equal(areAccountVerificationChecksComplete(checks), true)

  for (const failedRequirement of [
    { user: { ...eligibleAccount.user, status: 'suspended' } },
    { user: { ...eligibleAccount.user, email_verified: false } },
    { user: { ...eligibleAccount.user, bio: '' } },
    { accountAgeDays: 6 },
    { hasActiveRestriction: true },
    { warningCount: 1 },
  ]) {
    assert.equal(
      areAccountVerificationChecksComplete(getAccountVerificationChecks({
        ...eligibleAccount,
        ...failedRequirement,
      })),
      false,
    )
  }
})

test('moderator trust revocation blocks automatic re-verification', () => {
  assert.equal(isVerificationBlockedByStaff({
    is_verified: false,
    updated_by: 'moderator-id',
  }, 'user-id'), true)
  assert.equal(isVerificationBlockedByStaff({
    is_verified: false,
    updated_by: 'user-id',
  }, 'user-id'), false)
  assert.equal(isVerificationBlockedByStaff({
    is_verified: true,
    updated_by: 'moderator-id',
  }, 'user-id'), false)
})

test('profile checks fall back to account details when profile fields are blank', () => {
  const checks = getAccountVerificationChecks({
    ...eligibleAccount,
    user: { ...eligibleAccount.user, full_name: 'Traveler', bio: 'A travel writer', country: 'Philippines' },
    profile: { full_name: '  ', bio: '', city: '' },
  })
  assert.equal(areAccountVerificationChecksComplete(checks), true)
})

test('automatic verification RPC is service-role-only and checks restrictions and warnings', () => {
  assert.match(migration, /auth\.role\(\) IS DISTINCT FROM 'service_role'/)
  assert.match(migration, /account_row\.status IS DISTINCT FROM 'active'/)
  assert.match(migration, /account_row\.email_verified IS DISTINCT FROM TRUE/)
  assert.match(migration, /account_row\.created_at > NOW\(\) - INTERVAL '7 days'/)
  assert.match(migration, /FROM public\.admin_user_bans[\s\S]*?lifted_at IS NULL/)
  assert.match(migration, /FROM public\.user_warnings[\s\S]*?WHERE user_id = p_user_id/)
  assert.match(migration, /REVOKE ALL ON FUNCTION public\.complete_user_verification\(UUID\)/)
  assert.match(migration, /GRANT EXECUTE ON FUNCTION public\.complete_user_verification\(UUID\)[\s\S]*?TO service_role/)
})

test('verification requests use the authenticated user and the server eligibility gate', () => {
  assert.match(verificationRoute, /const session = getServerSession\(request\)/)
  assert.match(verificationRoute, /if \(!context\.canVerify\)/)
  assert.match(verificationRoute, /p_user_id:\s*session\.user_id/)
  assert.doesNotMatch(verificationRoute, /p_user_id:\s*body\./)
})
