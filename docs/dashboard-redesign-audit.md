# Connect Daet Dashboard Redesign Audit

## Scope and existing implementation

- The user dashboard is the App Router client page in `src/app/(subsystems)/info/user/dashboard/page.js`. It owns the feed, composer, category navigation, recommendations, social actions, and loading/error states.
- `src/app/(subsystems)/info/user/layout.js` supplies the shared desktop header, desktop sidebar, mobile drawer, and fixed mobile bottom navigation. The sidebar width is 250px and the mobile bottom navigation already accounts for the device safe area.
- `src/app/(subsystems)/info/components/user/DaetWeatherCard.js` owns weather retrieval, loading/error presentation, manual refresh, and its 30-minute refresh interval. The dashboard also reuses existing rewards, community recommendations, and tourist-spot data.
- The project uses Next.js 16.2.10, React 19, Tailwind CSS 4, Plus Jakarta Sans, and global styles in `src/app/globals.css` plus user-route styles in `src/app/(subsystems)/info/user/user-sections.css`.
- Feed cards already include responsive post media, social actions, and loading/empty/error states. Recommendation content and people suggestions are rendered in the main feed; the right rail currently contains rewards, weather, and places.

## Findings and root causes

1. **The three-column layout activates too early.** The global stylesheet displays the right rail from 1024px, while the user dashboard assigns it 340px. At 1024px the fixed 250px navigation, page padding, 24px column gap, and right rail leave an unnecessarily narrow feed.
2. **Dashboard layout rules were duplicated.** Before the fix, the grid was declared in `globals.css` and in two separated dashboard blocks in `user-sections.css`. The later rules overrode earlier values, making the effective layout dependent on CSS order and obscuring the intended breakpoints.
3. **The auth-loading skeleton does not match the desired responsive layout.** Its secondary column also appears at 1024px, even though the authenticated dashboard cannot comfortably support the rail at that width.
4. **The inline recommendation breakpoint is tied to the old rail breakpoint.** The “Suggested for you” card is hidden at `lg` (1024px), while the right-rail version becomes visible at the same width. If the rail is moved to a wider breakpoint, the inline recommendation needs to remain visible until the rail returns.
5. **The rest of the design foundation is already in place.** Plus Jakarta Sans, mobile-first feed cards, responsive post media, 16px mobile page/card spacing tokens, minimum-width guards, overflow clipping, dark-mode styles, and safe-area-aware bottom navigation are present. Replacing these systems or rewriting feed logic would add risk without addressing the main layout issue.

## Affected files

- `src/app/(subsystems)/info/user/dashboard/page.js` — auth-loading skeleton and recommendation visibility breakpoint.
- `src/app/(subsystems)/info/user/user-sections.css` — authoritative dashboard grid and breakpoint behavior.
- `src/app/globals.css` — existing generic grid/scrolling rules are considered during cascade review; no unrelated global redesign is planned.
- `src/app/(subsystems)/info/user/layout.js`, `src/app/(subsystems)/info/components/user/MobileNav.js`, and `src/app/(subsystems)/info/components/user/UserTopHeader.js` — existing shared navigation behavior is preserved.

## Prioritized implementation plan

1. **Correct layout thresholds and proportions.** Keep the feed full-width through 1279px and hide the secondary widgets instead of placing them below the feed at 1024–1279px. Restore the three-column dashboard at 1280px with a 300px rail and a feed that can grow to a comfortable maximum width.
2. **Keep loading and recommendation layouts consistent.** Align the auth skeleton with the dashboard breakpoints and show the inline “Suggested for you” panel until the desktop rail is visible.
3. **Preserve mobile/tablet behavior.** Retain the single-column feed, compact header, drawer, fixed safe-area-aware bottom navigation, existing spacing tokens, card styling, dark mode, and touch interactions. Avoid business-logic or API changes.
4. **Validate.** Run targeted lint/build checks and the available Playwright responsive smoke coverage at 320, 375, 390, 430, 768, 1024, 1280, 1440, and 1920px. A signed-in dashboard screenshot cannot currently be captured because the available browser session redirects to sign-in; do not bypass authentication or use production credentials.

## Backend, security, and caching

- No backend, database, schema, permission, or API changes are needed. Existing authentication, Supabase queries, recommendation logic, moderation behavior, and error states remain unchanged.
- No new read-heavy data or cache is introduced. Existing weather refresh behavior and feed caching remain unchanged; no cache invalidation or manual-clear behavior is added.
- The visual changes do not replace server-side or database authorization with client-side checks.

## Visual inspection limitation

The available browser session was signed out and redirected to `/info/login`; the alternative local ports were unavailable. This source audit is therefore complete, but an authenticated before/after dashboard screenshot and interaction check require an authenticated dashboard page to be shared in the browser.

## Implementation outcomes

- The dashboard stylesheet now owns the grid: one feed column below 1280px, hidden secondary widgets from 1024–1279px, and a 300px sticky rail from 1280px upward. The desktop grid is capped at 1184px with the feed capped at 860px.
- The desktop user sidebar now reuses the moderator sidebar’s scenic background image and navy overlay without changing its navigation content.
- Removed the obsolete global grid rules and earlier duplicate grid declarations. The auth skeleton and inline recommendations now follow the same responsive thresholds.
- No feed, authentication, recommendation, or weather data logic changed.

## Validation results

- Targeted dashboard lint completed with 0 errors and 6 warnings (existing `<img>` optimization and hook-dependency warnings in the dashboard page).
- A targeted responsive Playwright fixture verified the secondary widgets stay hidden at 1024–1279px and return in the desktop right rail from 1280px.
- `git diff --check` passed.
- `npm run build` could not complete because Next.js could not fetch the existing Plus Jakarta Sans font from Google Fonts. No font or dependency changes were made to work around the network failure.
- The authenticated dashboard visual comparison remains unavailable because the shared browser session is signed out; the targeted CSS behavior was verified with a matching browser fixture.
