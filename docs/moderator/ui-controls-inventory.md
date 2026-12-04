# Moderator UI Controls and Outputs

This is a source-based, screen-by-screen reference for reviewing or redesigning the Moderator console. The sidebar list below is in navigation order; page entries are grouped by workflow. Controls within a page are listed from the header down. "Outputs" means data rendered in the UI, not every raw field returned by an API. Values and rows are live data, so counts, messages, and empty states can differ between visits.

For screenshots and workflow connections, see the [visual guide](./visual-guide.md). For permissions, routes, and API surfaces, see the [Moderator Console Inventory](../mod.md).

## Shared console shell

The sidebar order is:

1. Moderator Dashboard
2. Pending Blogs
3. Reports & Restrictions
4. Inquiries
5. Forum
6. Announcements
7. Community Guidelines
8. Dashboard Spotlight
9. Users
10. Account Oversight
11. Staff Chat
12. Notifications
13. My Account

Forum submissions are reviewed in Forum > Threads with the Pending review status filter. Suspension appeal reviews are in Reports & Restrictions > Appeals. The old notification inbox and post-notification destinations are consolidated into Notifications.

Most pages show a title, short description, and optional header actions, then summary data, filters/tabs, and a list, table, or form. Asynchronous pages may show loading placeholders, an empty state, and/or an error with a retry action.

## 1. Moderator Dashboard

Route: `/info/admin/moderator-dashboard`

**Outputs, top to bottom**

1. Community-safety heading and unread Notifications link.
2. Moderation workload list with live counts/progress for pending blogs, forum submissions, open reports, appeals, and inquiries.
3. Needs-attention links for non-zero queues.
4. Recent moderation activity with actor and timestamp.
5. Summary totals for reports received, reports resolved, and active restrictions.

**Controls**

- `Notifications`: opens the unified staff inbox.
- `Refresh`: reloads the dashboard summary.
- Needs-attention rows: open the related work queue or filter.

There are no page tabs or forms.

## 2. Pending Blogs

Route: `/info/admin/blogs?status=pending`

**Outputs, top to bottom**

1. Header with `Create Post`.
2. Nine summary cards: Total posts, High-risk queue, Medium-risk posts, Pending review, Auto-published, Approved posts, Rejected posts, Changes requested, and Reported posts.
3. Moderator workload assignments, or `No active review assignments`.
4. Content moderation panel with a queue and a selected-post preview; the panel can be switched to moderation history.

**Tabs and views**

- Status tabs, in order: All submissions, Pending review, Approved, Rejected, Reported.
- Panel view: Posts or Moderation history.
- Display layout: Board or List.
- Some summary cards link to additional statuses, including priority, auto-published, and changes requested; these are not additional status tabs.

**Filters, in order**

1. Search posts or authors.
2. Category.
3. Submitted-from and submitted-to dates.
4. Sort by submission date.
5. Board/List layout.

**Queue/preview output**

- Queue cards or table rows show title, author, category, submission date, risk/wait, last modified, status, and available actions.
- Selecting a post shows author identity, status, featured image and attachments, excerpt, article content, moderation details, automated flags/reasons, rejection reason, reports, and any discussion-moderation controls.
- The history view shows moderation decisions and feedback.

**Actions and forms**

- Header: `Create Post`.
- Queue/preview: Approve, Request changes, Reject; depending on state, Unpublish, Return to pending, Review revision, Preview, Edit, Delete, and View moderation history.
- Pending items can be selected individually or with Select all; bulk actions are Approve selected, Request changes, and Reject selected.
- Decision dialog: required moderation feedback for reject/request-changes decisions; Cancel and the matching confirmation action.
- Edit dialog fields, in order: Title, Category, Featured image URL, Excerpt, Content; Cancel and Save changes.
- Delete dialog: Cancel and Delete post.

## 3. Removed Community Posts page

The Community Posts moderation screen and its navigation entry have been removed. The legacy route `/info/admin/post-moderation` redirects to Reports & Restrictions.

## 4. Reports & Restrictions

Route: `/info/admin/moderation`

The shared moderation page serves Inquiries and Reports & Restrictions. Reports & Restrictions has six subtabs, in order:

1. Open reports
2. Restricted accounts
3. Trust & verification
4. Appeals
5. Safety policies
6. History

The report header also summarizes open reports, restricted accounts, and open appeals.

**Open reports output and actions**

- Each report shows reason, reporter or automatic profanity source, report type/time, description, reported content/table and ID, reported account, and any available title/excerpt/photo.
- Actions can include View Account, Posting history, Warn, Restrict, Edit content, Unpublish/Hide, Delete, Investigate Report, Resolve, and Dismiss, depending on report type and permissions.
- Related dialogs include report preview, posting history, account investigation, restriction, lift restriction, and reported-content edit.

**Restricted accounts**

- Shows account, restriction type/reason, restricted date, expiry/permanent status, and a Lift Ban or Lift Suspension action when available.
- Lift dialog requires a reason.

**Trust & verification**

- Verification applications show applicant, email/account status, join date, applied date, and application reason.
- Each application has a trusted-auto-publishing checkbox and Decline/Approve actions.
- Individual account trust provides optional name/email search, account results, Verified badge and Trusted auto-publishing checkboxes, Save trust settings, and Previous/Next pagination.
- Trust auto-publishing remains subject to other safety checks.

**Appeals**

- Shows account/posting-restriction appeal identity, type/status, restriction details, user explanation, submitted date, evidence, and review history.
- Actions may include Start Review, Approve Appeal, Reject Appeal, Reduce Duration, and Request Information.
- The same Appeals tab embeds suspension-review cases with the original report, restriction, account history, warnings, evidence, and prior decisions.
- Suspension-review actions: Uphold suspension, Lift suspension, Modify suspension, and Request information; a required review note is saved to the case history.
- Account Review links open the account investigation panel from reports, account oversight, user activity, moderation history, and appeal records.

**Safety policies**

- Low-risk auto-publishing: enable toggle and numeric limits for account age, prior approved posts, rejections, violations, and recent submissions; `Save auto-publishing policy`.
- Profanity filter: one word/phrase per line, up to 250 terms and 10,000 characters; `Save filter`.

**History**

- Shows actor, action, table, timestamp, and details.

**Other dialogs**

- Restrict user: restriction type (posting ban, temporary suspension, permanent ban), reason, duration as applicable, and permanent-ban confirmation; Cancel/Apply restriction.
- Account investigation: account and evidence panels, assessment/recommendation, recommendation type, suspension duration where applicable, reason, supporting explanation, and submit.
- Report preview and posting-history dialogs are read-only and have Close actions.
- Reported-content edit: editable content fields, required edit reason, Cancel, and Save.

## 5. Inquiries

Route: `/info/admin/inquiry-forum`

**Outputs**

- Header counts: Open inquiries and average response time.
- Sections: Open inquiries, In-progress inquiries, Answered inquiries.
- Inquiry cards show the user's inquiry details, creation time, status, and any existing staff response/note. Items older than two days are marked urgent; older items receive stronger urgency styling.

**Controls and dialogs**

- Filter by inquiry status/type.
- Reply opens a public-reply dialog with inquiry details and response text; the response is visible to the user.
- Internal note opens a private staff-note dialog.
- View opens the inquiry and existing response.
- Dialogs provide Close/Cancel and a save/send action; loading and empty sections are data-dependent.

## 10. Users

Route: `/info/admin/users`

**Outputs, top to bottom**

1. Header; administrator-only Export CSV and Add new user controls are hidden for moderators.
2. Summary cards: Total users, Tourists, Businesses, Moderators, Staff accounts, Active, Suspended, Pending.
3. Search, account-type filter, status filter, sort selector, and filtered/total count.
4. Table columns: User, Type, Status, Points, Joined, Last Login, Actions.
5. Pagination.

**Row actions and activity**

- View Activity is available. Adjust Points, Edit User, account-status management, and Schedule account deletion are hidden without `users.manage`.
- User Activity dialog tabs, in order: Posts, Comments, Hearts. Each tab shows a count.
- Posts show title, status, post type, content, likes, comment count, date, optional location, and moderation notes. Available actions include Moderate and Delete.
- Comments show content type, target, status, body, reply indicator, and date; Delete is available. Hearts show content type, target, and date.
- The activity dialog can open the Moderate Post workflow; administrator-only Add/Edit User, Schedule Account Deletion, and Adjust Points dialogs are not available to moderators.

**Dialog fields**

- Moderate Post: post title/content, optional Moderation Notes, then Cancel, Approve, or Reject.
- Add/Edit User, Schedule Account Deletion, and Adjust Points are administrator-only and hidden for moderators without `users.manage`.
- Activity close button; delete-post/comment actions use a confirmation prompt. Results are reported by a toast and the affected list is refreshed.

**Permissions**

User creation, export, account-status management, points adjustment, editing, and deletion require `users.manage` and are hidden for moderators. Activity review remains available. Post moderation is sent through the moderation API and requires a reason.

## 11. Account Oversight

Route: `/info/admin/account-oversight`

**Outputs, top to bottom**

1. Six summary cards: Total Active Accounts, Pending Reviews, Suspended Accounts, Permanent Bans, Pending Appeals, Recently Lifted Suspensions.
2. Optional notice/error message.
3. Expandable Account status definitions.
4. Search by name/username/email and status filter: All, Active, Pending, Suspended, Banned.
5. Table columns: User Name, Email, Account Status, Violation Count, Latest Moderation Action, Suspension Expiration, Review Status, Actions.
6. Pagination with total account count and Previous/Next.

**Row actions**

- Moderator status choices are limited to suspending, permanently banning, or restoring an eligible suspended account.
- View public profile opens the public profile in a new tab.
- Moderation history opens recorded decisions.
- Owner-deactivated or deletion-requested accounts show a notice and disable status changes.

**Status-action dialog**

- Optional related open report when changing to Pending (where that status is available).
- For Suspended: Months and Additional days (1-365 total days; one month is 30 days).
- Reason/context textarea; required except when a related report supplies context for Pending.
- Permanent ban requires a confirmation checkbox.
- Active/restoration warns that posting-only restrictions remain.
- Buttons: Cancel and Confirm Status Change / Confirm Permanent Ban.
- Success refreshes the account list and shows the returned message; failures appear in the dialog notice.

Moderation History shows action/date, reviewer, previous-to-new status, duration/expiry, and reason, or a no-history message; Close dismisses it.

## 9. Dashboard Spotlight

Route: `/info/admin/dashboard-spotlight`

**Outputs and fields**

- Header action: Save spotlight.
- Dashboard carousel panel with three cards, in order: Popular place, Upcoming event, Popular blog.
- Each card has Show this category and Featured item controls. The selector can choose automatic popularity-based selection or a specific eligible published item.
- Place choices display name/location; event choices title/start date; blog choices title/category. Each card reports the number of eligible items or that none are available.

**Feedback**

- Loading placeholders, error with Try again, and success message (`Dashboard spotlight updated.`).
- Save is disabled while loading/saving; selectors are disabled while saving or when their category is off.
- No page tabs or modal forms.

The screenshot in the visual guide records the real 503 error state seen during capture.

## 6. Forum

Route: `/info/admin/forum`

**Tabs, in order**

1. Threads
2. Categories
3. Report queue

**Threads**

- Header: Create thread.
- Controls: Search threads, Status filter, Category filter, Refresh.
- Set Status to Pending review to work the forum-submission queue previously linked as a separate destination.
- Thread cards show title/content, category, author/status and discussion details.
- Actions: Pin/Unpin, Lock/Unlock, View, Edit, Archive, Delete.
- Create/Edit Thread dialog fields, in order: Title, Category, Content, Status; Close/Cancel and Save.
- Thread preview dialog shows thread details and Close.

**Categories**

- Shows categories with Add category input/button, Edit and Delete actions, and Previous/Next pagination.
- Add/Rename forms require a category name; deletion is confirmed.

**Report queue**

- Shows recent thread/reply/comment reports, report details, and links to the reported thread/reply.

## 7. Announcements

Route: `/info/admin/announcement`

**Outputs, top to bottom**

1. Header action to create a new announcement.
2. Summary metrics for views, opens, and open rate.
3. Announcement view selector: All, Scheduled, Archive.
4. Search, Type, Severity, and Status filters.
5. Announcement cards with image/no-image state, severity, effective status/expired badge, type, priority, title, message preview, audience, schedule, views, opens, open rate, creation time, and expiry.

**Card actions**

- Preview, Edit, and More actions.
- More actions include Archive for published items, Publish for draft/archived items, and Delete.
- Empty results show a New Announcement action. Scheduled/Archive views offer Show all.

**Create/Edit form, in order**

1. Announcement Type: Info, Important, Urgent, Event, Weather.
2. Priority: Normal, High, Critical.
3. Severity: Info, Warning, Critical.
4. Target Audience: All Users, Tourists, Businesses, Admins.
5. Title (required, maximum 100 characters).
6. Message/content (required).
7. Image upload (maximum 5 MB) and optional Video URL.
8. Status.
9. Schedule for future publish.
10. 24-hour visibility/archive notice.
11. Cancel and Publish/Update.

Preview dialog displays the user-facing announcement; delete requires confirmation. Published announcements expire after 24 hours and appear in Archive.

## 8. Community Guidelines

Route: `/info/admin/community-guidelines`

- Header action: Save guidelines.
- Public guidelines panel contains the Guidelines text textarea (maximum 20,000 characters) and live character count.
- Loading placeholder; error with Try again; success message `Community guidelines saved.`
- Saving disables the textarea. Saved content is shown on the public guidelines page.
- No tabs or modal forms.

## 12. Staff Chat

Route: `/info/admin/staff-chat`

**Outputs**

- Header Refresh action.
- Shared staff conversation, newest messages in the scrollable message window.
- Each message shows sender (`You` for the current moderator), staff role where applicable, timestamp, and body.
- Empty state: `No messages yet. Start the staff conversation.`

**Composer**

- Message textarea, maximum length with character count.
- `Send message` submits the text; disabled when blank or sending.
- Loading skeleton and inline error output are supported.
- No tabs.

## 13. Notifications

Route: `/info/admin/moderation/notifications`

- Header actions: Refresh and Mark all read; the page shows the unread count.
- Filters, in order: All, Unread, Moderation, System.
- Rows show title, message, actor or system source, timestamp, and read/unread status.
- Clicking a row marks it read and follows its in-app link; invalid/missing links fall back to the moderation page.
- Empty states distinguish an empty inbox from no results for the selected filter; errors offer Try again.
- Notifications refresh every 30 seconds. The former general inbox and post-notification destinations are consolidated here.

## 14. My Account

Route: `/info/admin/account`

**Tabs, in order**

1. Overview
2. Profile
3. Change Password
4. Sessions

**Overview**

- Profile photo, name, email, role, account role/status/points cards.
- Actions: Edit profile, Security, Save changes; shortcut cards open Profile, Change Password, Sessions.

**Profile form**

- Profile photo; Full name; Email (read-only); Phone number; City; Address; Bio.
- Save changes; upload/save feedback uses a toast.

**Change Password form**

- Current password, New password, Confirm new password.
- Password requirement shown: at least eight characters with letters, numbers, and symbols.
- Change password action.

**Sessions**

- Session/activity type, device/user agent, and date/time.
- Sign out other devices action; empty state explains that sign-in activity appears here.

Direct `/account/profile`, `/account/password`, and `/account/sessions` routes redirect to the corresponding tabs. `/account/2fa` redirects to `/info/admin/settings/security`, which is not a My Account tab and is not a moderator-accessible security-settings page.

## Access and source discrepancies to consider during cleanup

- Media Library is configured but currently hidden/denied to moderators; it is not an available sidebar page.
- User creation, export, account-status management, points adjustment, editing, and deletion are hidden from moderators without `users.manage`. Activity review and post decisions use their separate moderation permissions and APIs.
- The Users page retains admin-oriented header wording even when opened by a Moderator.
- `/info/admin/account/2fa` redirects to System Settings rather than an account tab; check its access behavior before presenting it as a moderator feature.
- Dashboard Spotlight showed an HTTP 503 during screenshot capture; its controls are documented from the page source, not a successful live settings load.
- This inventory lists rendered controls and possible outputs. It does not recommend changing permissions or performing moderation actions.
