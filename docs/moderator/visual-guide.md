# Moderator Console Visual Guide

This guide pairs real Moderator-console screenshots with short explanations of each feature and its connections to other workflows. The screenshots were captured from the local application as a Moderator; account names, emails, conversation text, and record details are blurred where present.

The detailed behavior, permissions, forms, and API inventory are in the [Moderator Console Inventory](../mod.md).
For the exact screen order, displayed outputs, tabs, filters, forms, and buttons, see the [Moderator UI Controls and Outputs](./ui-controls-inventory.md).

## Overview

| Feature | What it does | What it connects to |
|---|---|---|
| Moderator Dashboard | Summarizes pending work, links to actionable queues, and shows recent moderation activity. | Links to blog, forum, report, appeal, and inquiry queues. Its totals and recent activity come from moderation and blog data. |

![Moderator Dashboard](./screenshots/dashboard.png)

## Work queue

| Feature | What it does | What it connects to |
|---|---|---|
| Pending Blogs | Reviews submitted blog posts before publication; moderators can approve, reject, request changes, and inspect history. | Blog submissions and the admin blogs API; decisions change a blog's review status and publication eligibility. |
| Reports & Restrictions | Investigates user or content reports, manages restrictions, and reviews appeals. | Reported content and accounts, restrictions, account oversight, suspension-review records, and moderation audit history. |
| Inquiries | Replies to open community inquiries and tracks in-progress or answered requests. | The inquiry workflow and the public-facing response to the person who submitted the inquiry. |

![Pending Blogs](./screenshots/pending-blogs.png)

![Open Reports](./screenshots/open-reports.png)

![Inquiries](./screenshots/inquiries.png)

## Accounts

| Feature | What it does | What it connects to |
|---|---|---|
| Users | Searches and reviews user accounts and their activity. | The user directory and activity data; account enforcement is handled through Account Oversight. |
| Account Oversight | Reviews account status and moderation history and manages eligible account restrictions. | User records, reports, suspensions/bans, appeals, and moderation audit history. |

![Users](./screenshots/users.png)

![Account Oversight](./screenshots/account-oversight.png)

## Community

| Feature | What it does | What it connects to |
|---|---|---|
| Dashboard Spotlight | Chooses which eligible popular places, upcoming events, and approved blogs appear in the user dashboard carousel. | Published places, upcoming events, approved blogs, and the user dashboard. The capture showed a settings API 503 error, so the page could not load its current selections. |
| Forum | Manages threads, categories, and the forum report queue; pending submissions are reviewed through the Threads status filter. | Pending and published threads, replies, and community reports. |
| Announcements | Creates and manages public announcements, including scheduled items and the staff archive. | User-facing announcements; published items expire after 24 hours and move to the archive. |
| Community Guidelines | Edits the text shown on the public Community Guidelines page. | The shared guidelines content consumed by the public page. |

![Dashboard Spotlight](./screenshots/dashboard-spotlight.png)

![Forum](./screenshots/forum.png)

![Announcements](./screenshots/announcements.png)

![Community Guidelines](./screenshots/community-guidelines.png)

## Communication

| Feature | What it does | What it connects to |
|---|---|---|
| Staff Chat | Provides a private shared conversation for active staff. | Administrators, Tourism Officers, and Moderators using the staff-chat service. |
| Notifications | Combines system notices and moderation activity in one inbox, with All, Unread, Moderation, and System filters. | The shared staff-notification feed and direct links to the relevant moderation queues; read state is persisted. |

![Staff Chat](./screenshots/staff-chat.png)

![Notifications](./screenshots/post-notifications.png)

## Account

| Feature | What it does | What it connects to |
|---|---|---|
| My Account | Manages the moderator's own profile, password, and signed-in sessions. | The authenticated staff profile and session-management endpoints; it does not manage other users. |

![My Account](./screenshots/my-account.png)

## Access and capture notes

- The screenshots are existing captures; the Forum Submissions and standalone Suspension Appeals destinations shown in older images were consolidated into Forum and Reports & Restrictions, respectively.
- Dashboard Spotlight was reachable, but its settings request returned HTTP 503 during capture. Its screenshot shows the real error state rather than a successful load.
- Record details and message contents are blurred in the screenshots to avoid publishing personal or private data.

## Workflow connections

```mermaid
flowchart LR
  Dashboard --> BlogQueue[Pending Blogs]
  Dashboard --> ForumQueue[Forum pending-review filter]
  Dashboard --> Reports[Reports & Restrictions]
  Reports --> Appeals[Appeals tab]
  Dashboard --> Inquiries
  BlogQueue --> PublishedBlogs[Eligible published blogs]
  ForumQueue --> Forum
  Reports --> AccountOversight[Account Oversight]
  Appeals --> AccountOversight
  Forum --> Reports
  Announcements --> PublicUsers[User-facing announcements]
  Announcements --> Archive[24-hour staff archive]
  Guidelines --> PublicGuidelines[Public guidelines page]
  Spotlight --> UserDashboard[User dashboard carousel]
  PostNotifications --> BlogQueue
  PostNotifications --> PostQueue
  PostNotifications --> ForumQueue
  StaffChat --> Staff[Active staff]
  Notifications --> StaffNotifications[Signed-in staff notifications]
  MyAccount --> StaffProfile[Moderator's own profile and sessions]
```
