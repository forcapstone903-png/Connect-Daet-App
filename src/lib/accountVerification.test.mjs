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
const moderatorReviewMigration = fs.readFileSync(
  path.join(repoRoot, 'supabase', 'migrations', '167_moderator_reviewed_account_verification.sql'),
  'utf8',
)
const verificationRoute = fs.readFileSync(
  path.join(repoRoot, 'src', 'app', '(subsystems)', 'info', 'api', 'user', 'verification', 'route.js'),
  'utf8',
)
const adminVerificationRoute = fs.readFileSync(
  path.join(repoRoot, 'src', 'app', '(subsystems)', 'info', 'api', 'admin', 'verification', 'route.js'),
  'utf8',
)
const contentStudioPage = fs.readFileSync(
  path.join(repoRoot, 'src', 'app', '(subsystems)', 'info', 'user', 'blogs', 'new', 'page.js'),
  'utf8',
)
const verificationSection = fs.readFileSync(
  path.join(repoRoot, 'src', 'app', '(subsystems)', 'info', 'user', 'settings', '_components', 'VerificationApplicationSection.jsx'),
  'utf8',
)
const moderatorPage = fs.readFileSync(
  path.join(repoRoot, 'src', 'app', '(subsystems)', 'info', 'admin', '(moderator)', 'moderation', 'page.js'),
  'utf8',
)

const eligibleAccount = {
  user: {
    status: 'active',
    email_verified: true,
    full_name: 'Traveler',
    bio: 'A travel writer',
    city: 'Daet',
    profile_image_url: 'https://example.com/profile.jpg',
  },
  profile: { cover_photo_url: 'https://example.com/cover.jpg' },
  accountAgeDays: 7,
  hasActiveRestriction: false,
  warningCount: 0,
}

test('verification applications require every account check to pass', () => {
  const checks = getAccountVerificationChecks(eligibleAccount)
  assert.equal(checks.length, 8)
  assert.equal(areAccountVerificationChecksComplete(checks), true)

  for (const failedRequirement of [
    { user: { ...eligibleAccount.user, status: 'suspended' } },
    { user: { ...eligibleAccount.user, email_verified: false } },
    { user: { ...eligibleAccount.user, profile_image_url: '' } },
    { profile: { ...eligibleAccount.profile, cover_photo_url: '' } },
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
    profile: { ...eligibleAccount.profile, full_name: '  ', bio: '', city: '' },
  })
  assert.equal(areAccountVerificationChecksComplete(checks), true)
})

test('legacy automatic verification RPC is disabled in favor of moderator review', () => {
  assert.match(migration, /auth\.role\(\) IS DISTINCT FROM 'service_role'/)
  assert.match(migration, /account_row\.status IS DISTINCT FROM 'active'/)
  assert.match(migration, /account_row\.email_verified IS DISTINCT FROM TRUE/)
  assert.match(migration, /account_row\.created_at > NOW\(\) - INTERVAL '7 days'/)
  assert.match(migration, /FROM public\.admin_user_bans[\s\S]*?lifted_at IS NULL/)
  assert.match(migration, /FROM public\.user_warnings[\s\S]*?WHERE user_id = p_user_id/)
  assert.match(migration, /REVOKE ALL ON FUNCTION public\.complete_user_verification\(UUID\)/)
  assert.match(moderatorReviewMigration, /REVOKE ALL ON FUNCTION public\.complete_user_verification\(UUID\)[\s\S]*?FROM PUBLIC, anon, authenticated, service_role/)
})

test('verification applications use the authenticated user and wait for moderator review', () => {
  assert.match(verificationRoute, /const session = getServerSession\(request\)/)
  assert.match(verificationRoute, /if \(!context\.canApply\)/)
  assert.match(verificationRoute, /action !== 'apply'/)
  assert.match(verificationRoute, /from\('verification_applications'\)[\s\S]*?\.insert\(\{ user_id: session\.user_id, reason \}\)/)
  assert.doesNotMatch(verificationRoute, /rpc\('complete_user_verification'/)
})

test('trusted auto-publishing status and requirements are explained to authors and moderators', () => {
  assert.match(contentStudioPage, /fetch\('\/info\/api\/user\/verification', \{ cache: 'no-store' \}\)/)
  assert.match(contentStudioPage, /Trusted auto-publishing enabled/)
  assert.match(contentStudioPage, /Your account verification checklist/)
  assert.match(contentStudioPage, /all content and media checks to pass, no valid reports/)
  assert.match(verificationRoute, /profile_image_url, status, created_at/)
  assert.match(verificationRoute, /profile_image_url, cover_photo_url/)
  assert.match(verificationSection, /action: 'apply'/)
  assert.match(verificationSection, /Resend verification email/)
  assert.match(verificationSection, /Update your profile picture, cover, and profile details/)
  assert.match(adminVerificationRoute, /getAccountVerificationChecks/)
  assert.match(adminVerificationRoute, /select\('user_id, profile_image_url, cover_photo_url'\)/)
  assert.match(adminVerificationRoute, /verificationChecks: verificationChecksByUser\.get\(user\.id\) \|\| \[\]/)
  assert.match(moderatorPage, /This account’s self-service verification checks/)
  assert.match(moderatorPage, /account\.verificationChecks\.map/)
  assert.match(moderatorPage, /src=\{applicant\.cover_photo_url\}/)
  assert.match(verificationSection, /Apply for verified badge/)
  assert.match(moderatorPage, /Auto-publishing eligibility requirements/)
  assert.match(moderatorPage, /Verified \+ Trusted auto-publishing bypasses only minimum account-age and previously-approved-post thresholds/)
})
