# Moderator Console Inventory

## Source folder organization

Role-specific Next.js pages use route groups so URLs do not change:

- `src/app/(subsystems)/info/admin/(admin)/` — System Administrator pages
- `src/app/(subsystems)/info/admin/(moderator)/` — Moderator pages
- `src/app/(subsystems)/info/admin/(tourism-officer)/` — Tourism Officer pages
- `src/app/(subsystems)/info/admin/(shared)/` — Pages usable by more than one staff role

Route groups are folder-only Next.js organization. For example, `(moderator)/moderation/page.js` remains `/info/admin/moderation`.

Scope: all moderator-visible navigation and moderator-accessible routes in the current implementation.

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

### Work Queue

| Sidebar item | Route | Details |
|---|---|---|
| Pending Blogs | `/info/admin/blogs?status=pending` | Blog submissions waiting for approval; shows a pending badge |
| Community Posts | `/info/admin/post-moderation` | Pending and flagged community posts |
| Forum Submissions | `/info/admin/forum-submissions` | Forum topics awaiting approval |
| Open Reports | `/info/admin/moderation` | Reports, restrictions, and report actions |
| Suspension Appeals | `/info/admin/suspension-reviews` | Temporary-suspension appeal decisions |
| Inquiries | `/info/admin/inquiry-forum` | Open, in-progress, and answered inquiries |

### Accounts

| Sidebar item | Route | Purpose |
|---|---|---|
| Users | `/info/admin/users` | Account directory, search, status filtering, and account activity |
| Account Oversight | `/info/admin/account-oversight` | Central account review, suspension, ban, public-profile, and moderation-history workflow |

### Community

| Sidebar item | Route | Purpose |
|---|---|---|
| Forum | `/info/admin/forum` | Manage community threads, categories, and forum reports |
| Announcements | `/info/admin/announcement` | Create, schedule, edit, preview, archive, and manage announcements |
| Community Guidelines | `/info/admin/community-guidelines` | Edit the public guidelines text |
| Media Library | `/info/admin/file-management` | Search, upload, and remove shared media |

### Communication

| Sidebar item | Route | Purpose |
|---|---|---|
| Staff Chat | `/info/admin/staff-chat` | Shared staff communication |
| Notification Inbox | `/info/admin/notifications/inbox` | General staff inbox |
| Post Notifications | `/info/admin/moderation/notifications` | Staff notifications for newly submitted/reviewable posts; shows unread count |

### Account

| Sidebar item | Route | Purpose |
|---|---|---|
| My Account | `/info/admin/account` | Personal profile, password, sessions and account overview |

The account page also has direct subroutes:

- `/info/admin/account/profile`
- `/info/admin/account/password`
- `/info/admin/account/sessions`
- `/info/admin/account/2fa`

These routes are gated by `account.self`.

## 3. Dashboard

Route: `/info/admin/moderator-dashboard`

The dashboard loads blog and moderation summaries and refreshes manually or by the page refresh action.

### Header actions

- Post Notifications link with unread badge
- Refresh

### Statistics

- Pending blog approvals
- Pending community posts
- Pending forum submissions
- Open reports
- Pending appeals
- Open inquiries
- Flagged posts

### Dashboard panels

- **Moderation workload:** blog approvals, community posts, forum topics, open reports, restriction appeals, inquiries and flagged posts
- **Needs attention:** only non-zero queues, with direct links to the relevant page
- **Moderation totals:** reports received, reports resolved and active restrictions

The notification unread count polls every 30 seconds.

## 4. Post Moderation

Route: `/info/admin/post-moderation`

This route reuses `/info/admin/moderation/page.js` and is the **Posts** route tab.

### Queue controls

- Filter by post type:
  - All Types
  - General Posts
  - Reviews
  - Questions
  - Tips
  - Photo Shares
- Bulk approve mode
- Refresh and automatic state loading

### Sections

1. **Pending Approval**
   - Author name/email
   - Submission date
   - Post type/category
   - Title
   - Content preview
   - Up to three image previews and overflow count
   - Approve
   - Reject
   - View Details
2. **Flagged for Review**
   - Automatically matched/reported posts
   - Approve and remove flag
   - Delete post
   - View details
   - Existing moderation note
3. **Recently Approved**
   - Approved posts from the last 30 days
   - Limited to ten entries in the page preview

### Hidden/modal forms

- **Bulk selection:** checkbox selection and Approve Selected
- **Reject modal:** rejection reason text
- **Post details modal:** full post data and approve/reject actions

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

This route reuses the moderation page and contains five visible tabs.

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
  - `?tab=posts` redirects to `/info/admin/post-moderation`
  - `?tab=inquiries` redirects to `/info/admin/inquiry-forum`

## 7. Account Suspension Reviews

Route: `/info/admin/suspension-reviews`

This is the moderator’s separate final review queue for temporary suspensions.

### Summary cards

- Total cases
- Pending
- Approved/lifted
- Rejected/upheld
- Modified
- Needs information

### Status filter

- All statuses
- Pending
- Needs information
- Approved
- Modified
- Rejected
- Cancelled

### Case information

Each card includes:

- Case ID and status
- Account name, email, profile image, type and status
- Registered date
- Suspension record ID
- Suspension reason
- Original duration and original end date
- Suspended date
- Original suspending user or party
- Linked report reason, item table/ID and description
- Original moderation rationale
- Reported content title/body/link
- User appeal text and submitted date
- Previous warnings
- Previous suspension reviews
- Review history
- Last reviewing staff member

### Moderator decision form

Required before a pending or needs-information case can be decided:

- Uphold suspension
- Lift suspension
- Modify suspension
- Request information
- New duration for modified suspension
- Review note, 1-2,000 characters

Database fields used for this workflow include:

- `user_id`
- `ban_id`
- `report_id`
- Suspension reason
- Original duration
- Original expiry
- Suspended date
- Status
- Moderation notes
- Reviewer
- Reviewed date
- User appeal
- Updated expiry/duration

Valid statuses: `pending`, `approved`, `rejected`, `modified`, `needs_information`, `cancelled`.

Valid decision types: `uphold`, `lift`, `modify`, `request_info`.

## 8. Forum

Route: `/info/admin/forum`

Forum submissions also open this page with pending status at `/info/admin/forum-submissions`.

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
- Priority review
- Pending review
- Auto-published
- Approved
- Changes requested
- Rejected
- Reported
- My drafts

### Views

- Posts view
- Board/list layout
- History view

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
- History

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
- Status: Published, Draft, Archived
- Image upload
- Video URL
- Scheduled date/time
- Expiry date/time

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

Moderator access is user viewing only.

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

### Hidden/modals present in the page

Some implementation controls are administrator-only and should not be considered moderator controls:

- Create/edit user form
- Delete user
- Adjust points
- Change staff permissions
- Moderate an individual post

## 13. Media Library

Route: `/info/admin/file-management`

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

## 14. Post Notifications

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

Notifications poll every 30 seconds.

## 15. Staff Chat

Route: `/info/admin/staff-chat`

Provides moderator access to shared staff communication. Its exact room/member behavior is handled by the staff chat page and API.

## 16. Notification Inbox

Route: `/info/admin/notifications/inbox`

Available as the general staff inbox. Moderator-specific post notifications use `/info/admin/moderation/notifications`.

## 17. My Account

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

## 18. Direct-route-only pages

These routes are not separate sidebar modules for moderators, but some are permission-accessible:

| Route | Moderator access | Why it is hidden or special |
|---|---|---|
| `/info/admin/moderator-dashboard` | Allowed | The real Dashboard destination |
| `/info/admin/account-oversight` | Allowed with `moderation.manage` | No moderator sidebar link |
| `/info/admin/post-moderation` | Allowed | Linked by Post Moderation |
| `/info/admin/inquiry-forum` | Allowed | Linked by Inquiry Forum |
| `/info/admin/forum-submissions` | Allowed | Linked by Forum Submissions |
| `/info/admin/moderation/notifications` | Allowed | Linked from Dashboard and sidebar |
| `/info/admin/community-guidelines` | Allowed | Linked from sidebar |
| `/info/admin/suspension-reviews` | Allowed | Linked by Account Suspension Reviews |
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

## 19. API surfaces used by moderator pages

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
