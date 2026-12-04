# Moderator Console Inventory

## Source folder organization

Role-specific Next.js pages use route groups so URLs do not change:

- `src/app/(subsystems)/info/admin/(admin)/` — System Administrator pages
- `src/app/(subsystems)/info/admin/(moderator)/` — Moderator pages
- `src/app/(subsystems)/info/admin/(tourism-officer)/` — Tourism Officer pages
- `src/app/(subsystems)/info/admin/(shared)/` — Pages usable by more than one staff role

Route groups are folder-only Next.js organization. For example, `(moderator)/moderation/page.js` remains `/info/admin/moderation`.

Scope: all moderator-visible navigation and moderator-accessible routes in the current implementation.

For annotated screenshots and a map of how the moderator features connect, see the [Moderator Console Visual Guide](moderator/visual-guide.md).
For the screen-by-screen order of outputs, tabs, filters, forms, and buttons, see the [Moderator UI Controls and Outputs](moderator/ui-controls-inventory.md).

## 1. Access model

- Moderator role: `moderator`
- Role label: **Moderator**
- Default landing page: `/info/admin/moderator-dashboard`
- Shared navigation: `src/app/(subsystems)/info/components/AdminSidebar.js`
- RBAC source of truth: `src/lib/staffRoles.mjs`
- The desktop sidebar can collapse to icons. On mobile it becomes a drawer with an backdrop and hamburger button.
- The sidebar preserves its scroll position in session storage.
- Sidebar links are filtered by role permissions and optional per-person permission overrides.

Moderator permissions:

| Permission | Moderator access |
|---|---|
| `console.access` | Allowed |
| `account.self` | Allowed |
| `media.use` | Allowed |
| `content.notify` | Allowed |
| `moderation.manage` | Allowed |
| `moderation.suspension_appeal_review` | Allowed |
| `forum.manage` | Allowed |
| `users.view` | Allowed |
| `announcements.manage` | Allowed |
| `tourism.manage` | Not allowed |
| `alerts.broadcast` | Not allowed |
| `feedback.manage` | Not allowed |
| `analytics.view` | Not allowed |
| `moderation.suspension_review` | Not allowed |
| `users.manage` | Not allowed |
| `system.manage` | Not allowed |

## 2. Moderator sidebar

The moderator now uses a dedicated, queue-first navigation instead of the broad mixed staff navigation. The shared sidebar still applies role permissions and per-person overrides.

### Overview

| Sidebar item | Route | Purpose |
|---|---|---|
| Moderator Dashboard | `/info/admin/moderator-dashboard` | Moderator workload summary and action queues |

### Moderation

| Sidebar item | Route | Details |
|---|---|---|
| Pending Blogs | `/info/admin/blogs?status=pending` | Blog submissions waiting for approval; shows a pending badge |
| Reports & Restrictions | `/info/admin/moderation` | Reports, restrictions, trust/verification, appeals, policies, and history |
| Inquiries | `/info/admin/inquiry-forum` | Open, in-progress, and answered inquiries |

### Community

| Sidebar item | Route | Purpose |
|---|---|---|
| Forum | `/info/admin/forum` | Manage community threads, categories, and forum reports |
| Announcements | `/info/admin/announcement` | Create, schedule, edit, preview, archive, and manage announcements |
| Community Guidelines | `/info/admin/community-guidelines` | Edit the public guidelines text |
| Dashboard Spotlight | `/info/admin/dashboard-spotlight` | Select popular places, upcoming events, and approved blogs for the user dashboard carousel |

Forum submissions are reviewed in Forum > Threads by setting the status filter to Pending review. Suspension appeal cases are embedded in Reports & Restrictions > Appeals; neither has a separate moderator sidebar destination.

### Accounts

| Sidebar item | Route | Purpose |
|---|---|---|
| Users | `/info/admin/users` | Account directory, search, status filtering, and permitted account activity review |
| Account Oversight | `/info/admin/account-oversight` | Central account review, suspension, ban, public-profile, and moderation-history workflow |

### Communication

| Sidebar item | Route | Purpose |
|---|---|---|
| Staff Chat | `/info/admin/staff-chat` | Shared staff communication |
| Notifications | `/info/admin/moderation/notifications` | Unified staff notifications with All, Unread, Moderation, and System filters |

### Personal

| Sidebar item | Route | Purpose |
|---|---|---|
| My Account | `/info/admin/account` | Personal profile, password, sessions and account overview |

The account page also has direct subroutes:

- `/info/admin/account/profile`
- `/info/admin/account/password`
- `/info/admin/account/sessions`

The profile, password, and sessions routes redirect to the corresponding account tabs. `/info/admin/account/2fa` redirects to `/info/admin/settings/security`; that destination requires system-management access and is not a Moderator account tab.

## 3. Dashboard

Route: `/info/admin/moderator-dashboard`

The dashboard loads blog and moderation summaries, recent audit activity, and refreshes manually or by the page refresh action.

### Header actions

- Notifications link with unread badge
- Refresh

### Queue counts

Shown beside the corresponding workload bars, not as separate statistic cards:

- Pending blog approvals
- Pending forum submissions
- Open reports
- Pending appeals
- Open and in-progress inquiries

### Dashboard panels

- **Moderation workload:** blog approvals, forum topics, open reports, restriction appeals, and inquiries
- **Needs attention:** only non-zero queues, with direct links to the relevant page
- **Recent moderation activity:** recent audited actions with actor and timestamp
- Footer totals: reports received, reports resolved and active restrictions

The former duplicate summary cards are removed. The notification unread count polls every 30 seconds.

## 4. Removed Community Posts page

The Community Posts moderation screen and its sidebar/dashboard links have been removed. The legacy route `/info/admin/post-moderation` redirects to Reports & Restrictions. The post API and its records are unchanged.

## 5. Inquiry Forum

Route: `/info/admin/inquiry-forum`

This route reuses `/info/admin/moderation/page.js` and is the **Inquiries** route tab.

### Sections

- Open inquiries
- In-progress inquiries
- Answered inquiries

Header badges show open inquiry count and average response time.

### Controls and required data

- Filter by status/type
- Urgency is identified from the created date; records older than two days are marked urgent
- Reply to an inquiry
- Save an internal staff note
- View an inquiry and its existing staff response

### Hidden/modal forms

- **Public reply modal:** inquiry details and response text
- **Internal note modal:** private staff note

## 6. Reports and Restrictions

Route: `/info/admin/moderation`

This route reuses the moderation page and contains six visible tabs, in this order:

1. Open reports
2. Restricted accounts
3. Trust & verification
4. Appeals
5. Safety policies
6. History

### Open reports tab

Shows open `info_moderation` report cards with:

- Reason
- Reporter or automatic profanity source
- Report type
- Submitted time
- Description
- Reported item table and ID
- Reported account
- Reported content title/excerpt/photo
- Open-reported-content link

Available actions:

- Posting history
- Warn user/author
- Restrict user/author
- Edit content, when editable
- Unpublish blog or hide content
- Delete content
- Review Account, for account reports
- Resolve
- Dismiss

### Restricted accounts tab

Shows:

- Account name/email
- Posting ban or suspension
- Restriction reason
- Restricted date
- Expiry date or permanent status
- Lift Ban/Lift Suspension

### Trust & verification tab

- Verification applications show the applicant, account status, join date, submitted date, and application reason.
- Moderators can approve or decline an application and choose whether approval grants trusted auto-publishing, which still follows the other safety checks.
- Individual account trust can be searched by name/email and paginated. Each account exposes Verified badge and Trusted auto-publishing settings with a Save trust settings action.

### Appeals tab

Shows account and posting restriction appeals with:

- User identity
- Appeal type
- Appeal status
- Suspension/posting restriction details
- User reason and explanation
- Submitted date
- Evidence file links
- Review history

Appeal actions:

- Start Review
- Approve Appeal
- Reject Appeal
- For account suspension appeals: request more information or modify the suspension

### Safety policies tab

#### Low-risk auto-publishing

Fields:

- Enable auto-publishing
- Minimum account age in days
- Minimum previously approved posts
- Maximum previous rejections
- Maximum moderation violations
- Maximum posts in the last 10 minutes

#### Profanity filter

- One word or phrase per line
- Maximum 250 terms
- Maximum 10,000 characters
- Save filter

### History tab

Shows moderation audit entries:

- Actor
- Action
- Table name
- Timestamp
- Details

### Hidden/modal forms

- Restrict user form:
  - Posting ban
  - Temporary account suspension
  - Permanent account ban
  - Required reason shown to the user
  - Suspension months/days
  - Posting-ban duration of 1-365 days or no expiry
  - Permanent-ban confirmation checkbox
- Lift restriction form:
  - Lift reason
- Account investigation modal:
  - Account information
  - Violations and evidence
  - Reported posts/comments/replies
  - Previous moderation history
  - Reporting user
  - Moderator assessment
  - Recommendation:
    - No Violation
    - Issue Warning
    - Recommend Temporary Suspension
    - Recommend Permanent Ban
  - Temporary-suspension months/days
  - Reason
  - Supporting explanation
- Reported-content edit modal:
  - Dynamic editable fields from the reported content
  - Required edit reason
- Report preview modal:
  - Full reported blog, post or review content
- Posting-history modal:
  - Posting activity
  - Warnings
  - Active restriction
- Deep links:
  - `?tab=posts` redirects to Reports & Restrictions
  - `?tab=inquiries` redirects to `/info/admin/inquiry-forum`

## 7. Appeals in Reports & Restrictions

Suspension-review cases are integrated into `/info/admin/moderation?tab=appeals`; there is no separate moderator sidebar destination. The tab combines suspension-review cases with the existing moderation appeals workflow.

The embedded suspension cases retain the account, suspension, related report/content, appeal text, evidence, prior warnings/reviews, and decision history. Available decisions are Uphold suspension, Lift suspension, Modify suspension, and Request information. Modifying a suspension requires a new duration; every decision requires a 1-2,000 character review note. Decisions update the existing suspension-review record and its audit history.

## 8. Forum

Route: `/info/admin/forum`

Forum submissions are reviewed in the Threads tab by setting Status to Pending review. The previous separate navigation entry has been removed.

### Tabs

1. **Threads**
   - Search
   - Status filter
   - Category filter
   - Create, edit, view, pin/unpin, lock/unlock, archive and delete
   - Hidden thread form fields:
     - Title
     - Content
     - Status: published or other available status
     - Category
2. **Categories**
   - Add category
   - Rename category
   - Delete category
   - Paginated custom categories
   - Hidden category forms require a category name
3. **Report queue**
   - Recent thread/reply/comment reports
   - Direct links to the thread or reply
   - Report details

Deep links:

- `?view=threads`
- `?view=categories`
- `?view=reports`

## 9. Blogs

Route: `/info/admin/blogs?status=all`

The dashboard and sidebar open pending blogs at `/info/admin/blogs?status=pending`.

### Status tabs

- All submissions
- Pending review
- Approved
- Rejected
- Reported

### Summary cards and other views

Summary cards show Total posts, High-risk queue, Medium-risk posts, Pending review, Auto-published, Approved posts, Rejected posts, Changes requested, and Reported posts. High-risk, auto-published, and changes-requested entries are card links rather than status tabs.

### Views

- Posts view
- Board/List display layout
- Moderation history view

### Filters

- Search
- Category
- Submitted-from date
- Submitted-to date
- Sort direction
- Page and page size

### Actions/forms

- Approve
- Reject
- Request changes
- Edit submission
- Delete submission
- Preview
- View history
- Bulk selection
- Moderation feedback required for reject/change decisions
- Edit fields:
  - Title
  - Excerpt
  - Content
  - Category
  - Featured image

## 10. Announcements

Route: `/info/admin/announcement`

### Views

- All
- Scheduled
- Archive (includes announcements that expired after 24 hours)

Views can be initialized with `?tab=scheduled`, `?tab=history`, or `?tab=send`.

### Filters

- Announcement type
- Severity
- Status
- Search

### Announcement form

Required:

- Title, maximum 100 characters
- Content

Optional/configuration fields:

- Type: Info, Important, Urgent, Event, Weather
- Priority: Normal, High, Critical
- Severity: Info, Warning, Critical
- Audience: All Users, Tourists, Businesses, Admins
- Status: Published or Draft (archived items can be republished)
- Image upload
- Video URL
- Scheduled date/time

Published announcements are visible to users for 24 hours, then automatically
archived. The Archive view and archived-status filter are available to
administrators, moderators, and tourism officers.

Other actions:

- Preview
- Edit
- Delete confirmation
- Engagement/reactions/comments

## 11. Community Guidelines

Route: `/info/admin/community-guidelines`

### Form

- Guidelines text
- Maximum 20,000 characters
- Save guidelines
- Reload/retry action

Saved content is immediately shown on the public Community Guidelines page.

## 12. Users

Route: `/info/admin/users`

The moderator has `users.view` but not `users.manage`. The page hides Add new user, export, account-status management, points adjustment, edit/delete, and permission-editing controls unless the current user has `users.manage`. Activity review remains available. Post decisions from activity use the moderation API and require a reason; these permissions are separate from user management.

### Available information

- Account name
- Email
- User type/role
- Account status
- Points
- Statistics
- Posting/comments/hearts activity

### Filters

- Search
- Account type
- Account status
- Sort
- Pagination

### Activity modal tabs

- Posts
- Comments
- Hearts
- Posts show title, status, type, content, likes, comment count, date, optional location, and moderation notes; Moderate/Delete actions may appear.
- Comments show content type, target, status, body, reply status, and date; Delete may appear.
- Hearts show content type, target, and date.

## 13. Media Library (access currently blocked for moderators)

Route: `/info/admin/file-management`

The route is not included in the Moderator navigation and direct moderator access is denied. The controls below describe the page implementation, not a feature currently reachable from the Moderator console.

### Controls

- Search by name/type/path
- Filter:
  - All
  - Images
  - Videos
- Multi-file upload
- Delete file
- View file metadata

Files are stored in shared Supabase Storage.

## 14. Notifications

Route: `/info/admin/moderation/notifications`

### Information

- Notification title
- Message
- Actor name
- Created date/time
- Read/unread status

### Actions

- Refresh
- Mark all read
- Open a notification
- Mark one notification read
- Follow notification link or default to `/info/admin/moderation`
- Filters: All, Unread, Moderation, System
- Notification categories are inferred from the notification type and destination.

Notifications poll every 30 seconds.

## 15. Staff Chat

Route: `/info/admin/staff-chat`

Provides moderator access to shared staff communication. Its exact room/member behavior is handled by the staff chat page and API.

## 16. My Account

Route: `/info/admin/account`

### Tabs

- Overview
- Profile
- Change Password
- Sessions

### Profile fields

- Full name
- Username
- Email
- Phone number
- Bio
- Address
- City
- Profile image
- Account points
- Last login

The profile page loads public fields and private signed-session profile fields separately.

### Password form

- Current password
- New password
- Confirm new password

### Sessions tab

- Activity/signed-in session history

## 17. Additional and restricted routes

These routes are linked from other workflows, have special routing, or are not available to moderators:

| Route | Moderator access | Why it is hidden or special |
|---|---|---|
| `/info/admin/moderator-dashboard` | Allowed | The real Dashboard destination |
| `/info/admin/account-oversight` | Allowed with `moderation.manage` | Also available from the moderator sidebar |
| `/info/admin/post-moderation` | Redirects | Legacy route redirects to `/info/admin/moderation` |
| `/info/admin/inquiry-forum` | Allowed | Linked by Inquiry Forum |
| `/info/admin/forum-submissions` | Legacy entry point | Use Forum > Threads with Status set to Pending review |
| `/info/admin/moderation/notifications` | Allowed | Linked from Dashboard and sidebar |
| `/info/admin/community-guidelines` | Allowed | Linked from sidebar |
| `/info/admin/suspension-reviews` | Legacy entry point | Suspension appeal cases are available in Reports & Restrictions > Appeals |
| `/info/admin/notifications/inbox` | Not linked in moderator navigation | Staff notices are consolidated into Notifications |
| `/info/admin/file-management` | Denied in the current moderator route check | Not included in the moderator navigation |
| `/info/admin/report-management/[role]` | Denied by default | Not mapped to moderator RBAC |
| `/info/admin/report-management/[role]/[id]` | Denied by default | Not mapped to moderator RBAC |
| `/info/admin/suspension-cases` | Denied | Tourism Officer-only |
| `/info/admin/moderation/receipts` | Denied in normal routing | Page is intentionally `notFound()` |
| `/info/admin/activity-logs` | Denied | Requires `system.manage` |
| `/info/admin/data` or `/info/admin/data/backups` | Denied | Requires `system.manage` |
| `/info/admin/analytics` | Denied | Requires `analytics.view` |
| `/info/admin/alerts` | Denied | Requires `alerts.broadcast` |
| `/info/admin/tourist-spots` | Denied | Requires `tourism.manage` |
| `/info/admin/events` | Denied | Requires `tourism.manage` |
| `/info/admin/faqs` | Denied | Requires `feedback.manage` |
| `/info/admin/reviews` | Denied | Requires `feedback.manage` |

## 18. API surfaces used by moderator pages

Main endpoints:

- `/info/api/admin/moderation`
- `/info/api/admin/moderation/suspension-review`
- `/info/api/admin/suspension-reviews`
- `/info/api/admin/blogs`
- `/info/api/admin/forum`
- `/info/api/admin/users`
- `/info/api/admin/community-guidelines`
- `/info/api/admin/account-oversight`
- `/info/api/admin/media`
- `/info/api/admin/staff-chat`
- `/info/api/notifications`
- `/info/api/profile`
- `/info/api/activity/track`

All admin page and API access is also rechecked server-side through proxy/API authorization; hiding a sidebar item does not by itself grant access.
