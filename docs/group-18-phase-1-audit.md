# Connect Daet Group 18 — Phase 1 Audit

**Audit date:** 2026-12-02  
**Phase status:** Complete — read-only audit and implementation plan  
**Implementation status:** Rating-only submissions are implemented locally; migration 153 is not applied. Other findings remain open.

## Executive summary

The application already has substantial implementations for authentication,
role-based moderation, blog and event approvals, interests, recommendations,
ratings, notifications, and suspension review. Rebuilding these systems would
duplicate existing behavior. The main work is to close specific policy,
privacy, workflow, and test-coverage gaps.

Highest-priority findings:

1. The public discovery endpoint returns profile/activity fields without
   applying the profile privacy rules used by user search and personalized
   recommendations.
2. The owner-scoped post update API accepts `status: published` and content
   edits without requiring moderator approval. It uses a service-role client,
   so the ordinary-user database trigger does not protect this route.
3. The requested post/comment approval policy conflicts with the current
   intentional immediate-publication policy for comments and replies.
4. The moderation queue can review `info_user_posts`, but no submission writer
   for that table was found. The dashboard's “Share something” action opens the
   blog/forum/event composer instead.
5. Search filtering has correctness and pagination gaps; in particular,
   `following=1` cannot return people because followed users are excluded
   before the following-only filter is applied.

The worktree already contains extensive unrelated changes, including in-progress
role-based admin route moves. They were left untouched. No remote Supabase
database was queried and no production data was changed.

## Architecture and project inventory

- **Framework:** Next.js 16 App Router, React 19, JavaScript.
- **Data/backend:** Supabase Auth and Postgres/PostgREST. Server APIs frequently
  use the service-role key and must therefore enforce authorization themselves.
- **Sessions and access:** HTTP-only `daet_secure_session`, checked by
  `src/proxy.js` and `src/lib/serverAuth.js`; admin APIs use
  `src/lib/adminApiAuth.js` and shared staff-role rules.
- **Database:** Local migration files now extend through ID 153, but the
  [migration reconciliation runbook](./migration-reconciliation.md) describes
  a different local/remote baseline involving IDs 147–152. Treat migration
  deployment as blocked until the database owner reconciles authoritative
  history; this audit did not contact the remote database.
- **Automated tests:** 57 Node test files under `src/lib` and one Playwright
  spec, [`tests/connect-daet.smoke.spec.js`](../tests/connect-daet.smoke.spec.js).
  Existing unit tests cover several of the requested domain workflows, but
  there are no authenticated, database-backed Playwright suites for the 14
  requirements. `playwright.config.js` targets port 3000 and reuses an existing
  server, which can run tests against a stale process.
- **Existing responsive baseline:** The smoke spec checks public and
  authentication routes at the nine requested widths, guest redirects from
  protected routes, and visitor navigation/login interactions. An optional
  authenticated role matrix is available when local test-account storage states
  are supplied; it has not run in this workspace.
- **Documentation drift:** The modified
  [feature/file map](./feature-file-map.md) refers to a starter Playwright
  filename that is not present and lists a `NotificationBell` component that is
  an empty, unused file. Its moderation description also needs to be reconciled
  with migration 117 and the live routes.

## Requirement-by-requirement assessment

| # | Requirement | Status | Existing implementation and confirmed gaps |
|---|---|---|---|
| 1 | Flexible 1–5 star rating | **IMPLEMENTED LOCALLY; MIGRATION PENDING** | `RatingsReviews` and `StarRating` support 1–5 selection, rating updates, review summaries, and upsert. A submission may now contain a rating, written review, or both; empty submissions are rejected. Migration 153 updates the database check to permit rating-only entries. Apply only after database migration history is reconciled. |
| 2 | Guest interaction restrictions | **IMPLEMENTED; hardening needed** | Reactions, comments, blog comments, and forum replies require a signed-in server session; comment/reply routes also check account restrictions and validate inputs. The reaction API uses a service-role client but does not verify that its target exists and is visible before writing. Retain the server checks and add unauthorized and target-integrity tests. |
| 3 | Active menu highlighting | **PARTIAL** | Shared `getActiveNavigationHref` supports query-aware matches and is unit-tested. `VisitorNavbar` uses a separate `pathname.startsWith(matchPrefix)` check, so the Blogs item can appear active on other `/info/visitor/search` categories. |
| 4 | Navigation and breadcrumbs | **PARTIAL** | Route matching and breadcrumb helpers/tests exist. The visitor navbar bypasses the query-aware helper; route-level browser-history, nested-route, and role-based breadcrumb coverage is limited. |
| 5 | Suggested people | **PARTIAL; privacy issue** | Personalized recommendations score interests, mutual connections, activity, and popularity, and exclude blocked/followed/staff accounts. The public discovery endpoint returns fields including `last_login` without consulting profile visibility/searchability settings. Its `following=1` people filter is contradictory. |
| 6 | Unified recommendations | **PARTIAL** | `GET /info/api/user/recommendations` returns people, stories, places, and events using shared scoring helpers and user-specific signals. The separate discovery endpoint reimplements parts of the scoring and filtering; it has different privacy behavior and inconsistent filter semantics. Both endpoints use private/no-store responses, which is appropriate for personalized data. |
| 7 | Smart filtering | **PARTIAL** | Search supports text, category, location, sort, saved/followed, event date, and free-event filters. Discovery caps source queries at 300 rows, ignores query errors in several reads, and returns unpaged type arrays; the UI does not send its page parameter and does not render the paged `combined` result. Some sort/filter options are not meaningful for every content type. |
| 8 | Editable user interests | **IMPLEMENTED** | Registration and profile editing expose multiple interests. The session-scoped interests API validates, normalizes, and upserts only the signed-in user's preferences; focused unit tests exist. Re-fetch recommendations after a successful save; no shared cache should be introduced for this personalized data. |
| 9 | UI design improvements | **PARTIAL / COVERAGE EXPANDED** | The smoke suite now checks guest redirects from protected user/staff routes, visitor mobile navigation and login controls, and supports a nine-width authenticated user/moderator/Tourism Officer/administrator matrix using locally supplied Playwright storage-state files. No authenticated states are configured in this workspace, so protected-page layout checks remain unrun; dark-mode interactions are still uncovered. Preserve the existing design system and expand targeted coverage rather than duplicate pages. |
| 10 | Post and comment approval | **PARTIAL; policy change required** | Blogs, forum topics, events, and queued community posts have approval workflows. Comments and replies currently publish immediately: migration 117 explicitly changed that policy, and the APIs set `active`/`approved`. `docs/rbac.md` still claims comments/replies are held for moderation. The user's requested approval workflow is a deliberate change from current behavior; new submissions should be held without silently changing existing published records. |
| 11 | Likes filtering | **PARTIAL / NOT IMPLEMENTED for general content** | Reactions are upserted with a unique user/content key and counts are available. A reaction-details dialog lists users who reacted to comments, but has no search/filter controls and does not cover likes on posts, blogs, events, or places. The reactions API has write methods only, not a paginated, privacy-aware liker-list endpoint. |
| 12 | Post publication workflow | **PARTIAL; high priority** | Blog and event submissions, forum-topic review, and moderator approve/reject actions exist. The moderation API can process pending `info_user_posts`, but a creation route for standalone community posts was not found; the dashboard composer navigates to the blog/forum/event composer. Separately, `PATCH /info/api/posts/[id]` permits an owner to publish or edit a post without an approval transition. |
| 13 | Notification bell | **PARTIAL** | `UserTopHeader` has a desktop bell/popover and unread count; the API is session-scoped and no-store. On mobile, Notifications is available from the drawer, but not the mobile header or fixed bottom bar, so no persistent bell/unread badge is visible. `components/NotificationBell.js` is empty and unused; the actual bell logic is elsewhere. |
| 14 | Account suspension review | **IMPLEMENTED core; E2E gap** | Moderator investigations, Tourism Officer review, administrator decisions, restrictions/restoration, notifications, and audit records already span dedicated APIs, pages, and migrations. Role-specific checks and workflow unit tests exist. Validate the complete decision/restoration paths in authenticated Playwright tests; do not replace the existing multi-stage design with another workflow. |

## Key findings and affected files

### Privacy, authorization, and integrity

- **Public discovery privacy:** [`discover/route.js`](<../src/app/(subsystems)/info/api/user/discover/route.js>) selects profile data and `last_login` without querying `profiles` privacy settings. Compare it with the privacy-aware
  [`search/users/route.js`](<../src/app/(subsystems)/info/api/search/users/route.js>)
  and
  [`recommendations/route.js`](<../src/app/(subsystems)/info/api/user/recommendations/route.js>).
  Apply the same searchable/privacy and block rules before returning candidates;
  omit private activity fields from public response objects.
- **Post status bypass:** [`posts/[id]/route.js`](<../src/app/(subsystems)/info/api/posts/[id]/route.js>)
  accepts owner updates to `published` status and content using a service-role
  client. Restrict allowed transitions to the documented workflow; edits that
  require review must return to pending. Preserve archive/restore behavior
  through an explicit state check.
- **Reaction target checks:** [`reactions/route.js`](<../src/app/(subsystems)/info/api/reactions/route.js>)
  authenticates the actor but does not validate target visibility/existence
  before service-role writes. Add a content-type-specific target check and
  verify the reaction remains unique.
- **Shared authorization foundations:** `src/proxy.js`,
  `src/lib/serverAuth.js`, `src/lib/adminApiAuth.js`,
  `src/lib/staffRoles.mjs`, and `docs/rbac.md` define current session and staff
  controls. Preserve these shared guards instead of creating parallel role
  logic.

### Moderation and submission workflows

- The comment/reply policy is established by
  [`117_comments_publish_without_approval.sql`](<../supabase/migrations/117_comments_publish_without_approval.sql>),
  [`comments/route.js`](<../src/app/(subsystems)/info/api/comments/route.js>),
  [`blog-comments/route.js`](<../src/app/(subsystems)/info/api/blog-comments/route.js>),
  and [`forum-replies/route.js`](<../src/app/(subsystems)/info/api/forum-replies/route.js>).
  The moderator comment API lists and deletes/mutes comments; it has no
  approve/reject transition. `criticalWorkflowSecurity.test.js` currently
  asserts immediate publication, so that test and the database trigger must
  change with the requested policy.
- Blog and event submissions already have pending/approved/rejected states and
  author notifications. Forum topics and community posts have moderator
  review actions in
  [`admin/moderation/route.js`](<../src/app/(subsystems)/info/api/admin/moderation/route.js>).
  The dashboard composer and
  [`api/posts/route.js`](<../src/app/(subsystems)/info/api/posts/route.js>)
  do not expose a standalone `info_user_posts` creation path in the current
  source tree.
- Before writing migrations, reconcile
  [`migration-reconciliation.md`](./migration-reconciliation.md) with the
  database owner. Do not repair migration history or change existing records
  based on inference.

### Discovery and filters

- [`visitor/search/page.js`](<../src/app/(subsystems)/info/visitor/search/page.js>)
  and `discover/route.js` currently split filtering and pagination behavior.
  Centralize filter validation and result paging, return explicit errors for
  Supabase query failures, and make each filter/sort option supported or
  unavailable for the selected content type.
- `discover/route.js` excludes already-followed people before applying
  `followingOnly`, which makes the people-only following filter return no
  followed candidates.
- `api/user/recommendations` already uses
  `scorePeople`, `scoreStory`, `scorePlace`, and `scoreEvent` from
  `src/lib/personalizedRecommendationScoring.mjs`. Reuse these helpers rather
  than adding a second scoring model. Keep personalized results uncached
  (`private, no-store`) unless a user-scoped cache is designed and documented
  under [the caching standard](./caching.md).

### Navigation, ratings, likes, and notifications

- Fix visitor search active state in
  [`VisitorNavbar.js`](<../src/app/(subsystems)/info/components/visitor/VisitorNavbar.js>)
  using the existing query-aware route helper and current search parameters.
- Rating code and schema are in
  [`RatingsReviews.js`](<../src/app/(subsystems)/info/components/user/RatingsReviews.js>),
  `src/lib/ratings.mjs`, and migrations 068/119–121/153. The UI and validation
  now allow either a rating or written review; apply migration 153 after
  reconciling database migration history.
- Existing comment reactor display is in
  [`Comments.js`](<../src/app/(subsystems)/info/components/user/Comments.js>).
  General content likes need a paginated list API and user search/reaction
  filters, with profile visibility enforced server-side.
- Desktop notification controls are in
  [`UserTopHeader.js`](<../src/app/(subsystems)/info/components/user/UserTopHeader.js>);
  mobile drawer/bottom navigation is in
  [`MobileNav.js`](<../src/app/(subsystems)/info/components/user/MobileNav.js>);
  data is served by
  [`notifications/route.js`](<../src/app/(subsystems)/info/api/notifications/route.js>).
  Add a mobile-header action or another explicitly chosen persistent entry
  point; retain the drawer link and notification preferences.

## Prioritized implementation plan

### 0. Preflight — staging and migration readiness

1. Ask the database owner to reconcile local IDs through 149 with remote
   history, including the runbook's remote-only 147–152 and local/remote
   baseline discrepancies.
2. Use an isolated staging/local Supabase project and test accounts only.
   Do not run migration or data-changing commands against production.
3. Confirm that existing published comments/replies remain visible while only
   new submissions enter the requested review queue.

### 1. Authorization and privacy — requirements 2, 5, 6, 12, 14

1. Apply profile privacy, searchability, and blocking consistently in public
   discovery; avoid returning `last_login` to public callers.
2. Constrain owner post updates to safe state transitions and route content
   edits through the configured review policy.
3. Validate reaction targets and preserve the signed-in actor identity.
4. Add focused API tests for guest denial, privacy choices, blocks, role
   decisions, invalid targets, and forbidden publication transitions.

### 2. Submission and moderation — requirements 10 and 12

1. Confirm and implement the standalone community-post submission path, or
   formally scope the requirement to blogs/forum topics if that is the intended
   product behavior.
2. Add pending review, approve/reject with reason, audit, and author/moderator
   notifications for new comments/replies as requested.
3. Preserve existing published records; avoid bulk status changes.
4. Update moderation screens/APIs and replace tests that currently assert
   immediate comment/reply publication.

### 3. Recommendations and search — requirements 5–8

1. Share scoring and privacy rules between personalized recommendations and
   discovery.
2. Correct following-only semantics, query error propagation, filter support,
   and server/UI pagination; remove the misleading 300-row “total” behavior.
3. Verify interest changes persist and affect the next uncached recommendation
   request.
4. Keep recommendation responses private/no-store; document a user-scoped
   cache only if a measured need justifies one.

### 4. Ratings and likes — requirements 1 and 11

1. Allow rating-only and review-only submissions, reject empty submissions,
   and apply migration 153 after reconciling database migration history.
2. Add a server-authorized, privacy-aware, paginated liker/reaction list with
   filter/search controls for supported content types.
3. Test rating update/duplicate behavior and reaction list visibility without
   exposing private profile data.

### 5. Navigation, notifications, and responsive UI — requirements 3, 4, 9, 13

1. Use query-aware active matching for visitor navigation and cover nested
   routes/breadcrumbs.
2. Make notification unread state discoverable on mobile without removing the
   drawer link.
3. Use the existing responsive smoke test's optional local role storage states
   to validate authenticated user and staff routes at the nine requested
   widths; continue adding focused form, modal, mobile navigation, and dark-mode
   interaction checks as authenticated test sessions become available.

### 6. Suspension workflow regression — requirement 14

1. Add role-specific browser coverage for moderator investigation,
   Tourism Officer decisions, administrator escalation, suspension expiry or
   restoration, notifications, and audit history.
2. Reuse the current workflow and RPCs; change them only for a failing,
   demonstrated acceptance case.

## Verification plan

- Run the focused Node tests alongside each implementation group, including
  `ratings.test.mjs`, `routeMatching.test.mjs`,
  `navigationBreadcrumbs.test.mjs`, `userInterests.test.mjs`,
  recommendation tests, moderation workflow/security tests, and suspension
  workflow tests.
- Build real Playwright specs around seeded staging users with distinct roles;
  do not use placeholder assertions or production data. Supply storage-state
  files only from local staging/test accounts, keep them outside the repository,
  and configure `PLAYWRIGHT_USER_STORAGE_STATE`,
  `PLAYWRIGHT_MODERATOR_STORAGE_STATE`,
  `PLAYWRIGHT_TOURISM_OFFICER_STORAGE_STATE`, or
  `PLAYWRIGHT_ADMIN_STORAGE_STATE` to run the corresponding responsive routes.
- Cover guest write denial, successful and rejected moderation, notification
  unread counts, search/filter reset and pagination, rating updates, interest
  persistence, suspension decisions/restoration, and role-based page/API
  restrictions.
- Run the 320, 375, 390, 430, 768, 1024, 1280, 1440, and 1920px matrix on
  public, authenticated-user, and staff routes. Check horizontal overflow,
  active navigation, forms/modals, touch targets, unread badges, and browser
  console errors.
- The previous responsive phase passed its build and 99 route/viewport
  assertions. No tests were rerun as part of this read-only audit.
