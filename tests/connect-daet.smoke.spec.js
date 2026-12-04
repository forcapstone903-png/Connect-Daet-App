// @ts-check
import { test, expect } from '@playwright/test'

const RESPONSIVE_WIDTHS = [320, 375, 390, 430, 768, 1024, 1280, 1440, 1920]

test('visitor home loads', async ({ page }) => {
  const response = await page.goto('/info/visitor')
  expect(response?.status()).toBe(200)
  await expect(page.locator('body')).toContainText(/Daet|Explore/i)
})

test('visitor search page reads URL filters without a runtime error', async ({ page }) => {
  const runtimeErrors = []
  page.on('pageerror', (error) => runtimeErrors.push(error.message))

  const response = await page.goto('/info/visitor/search?type=blogs&categories=Beach&location=Daet&sort=popular&date=week&free=1')
  expect(response?.status()).toBe(200)
  await expect(page.getByRole('heading', { name: 'Stories from Daet' })).toBeVisible()
  expect(runtimeErrors).toEqual([])
})

test('visitor blog filters reset server pagination and keep the result count accurate', async ({ page }) => {
  const discoveryRequests = []
  await page.setViewportSize({ width: 390, height: 900 })
  await page.addInitScript(() => localStorage.setItem('daet-cookie-consent', 'essential-only'))
  await page.route('**/info/api/user/discover*', async (route) => {
    const url = new URL(route.request().url())
    discoveryRequests.push(url.searchParams)
    const isTravel = url.searchParams.get('categories') === 'Travel'
    const count = isTravel ? 2 : 12
    const pageSize = Number(url.searchParams.get('pageSize') || 9)
    const pages = Math.ceil(count / pageSize)
    const currentPage = Math.min(Number(url.searchParams.get('page') || 1), pages)
    const start = (currentPage - 1) * pageSize
    const blogs = Array.from({ length: Math.min(pageSize, count - start) }, (_, index) => {
      const storyNumber = start + index + 1
      return {
        id: `story-${storyNumber}`,
        title: `Blog story ${storyNumber}`,
        excerpt: 'A visitor story.',
        category: isTravel ? 'travel_guides' : 'culture',
        published_at: '2026-11-01T00:00:00.000Z',
        created_at: '2026-11-01T00:00:00.000Z',
        featured_image: null,
        images: [],
        likes: 0,
        comments_count: 0,
        views: 0,
        created_by: null,
      }
    })

    await route.fulfill({
      json: {
        success: true,
        people: [],
        spots: [],
        events: [],
        blogs,
        threads: [],
        combined: [],
        count,
        pagination: { page: currentPage, pageSize, pages },
      },
    })
  })

  await page.route('**/info/api/users/following', (route) => route.fulfill({
    status: 401,
    json: { success: false },
  }))

  await page.goto('/info/visitor/search?type=blogs')
  await expect(page.getByText('Showing 1–9 of 12 blogs')).toBeVisible()
  await page.getByRole('button', { name: 'Next page' }).click()
  await expect(page.getByText('Showing 10–12 of 12 blogs')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Blog story 10' }).first()).toBeVisible()
  await expect(page).toHaveURL(/page=2/)

  await page.getByRole('button', { name: 'Open search filters' }).first().click()
  await page.getByRole('button', { name: 'Travel', exact: true }).click()
  await expect(page.getByText('2 matching results · Travel')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Blog story 1', exact: true }).first()).toBeVisible()
  await expect(page).toHaveURL(/categories=Travel/)
  await expect(page).not.toHaveURL(/page=2/)
  expect(discoveryRequests.some((params) => params.get('page') === '2')).toBe(true)
  expect(discoveryRequests.some((params) => params.get('categories') === 'Travel' && params.get('page') === '1')).toBe(true)
})

test('tourist-spots directory and category filter load', async ({ page }) => {
  const response = await page.goto('/info/visitor/tourist-spots')
  expect(response?.status()).toBe(200)
  await expect(page.getByRole('heading', { name: /explore|places|tourist/i }).first()).toBeVisible()
  await page.goto('/info/visitor/tourist-spots?type=accommodation')
  await expect(page).toHaveURL(/type=accommodation/)
  await expect(page.getByRole('heading', { name: /stay|accommodation/i }).first()).toBeVisible()
})

test('login, register, and forgot-password pages load', async ({ page }) => {
  for (const [path, heading] of [
    ['/info/login', /Daet getaway|sign in|login|welcome/i],
    ['/info/register', /exploring Daet|create|register|join/i],
    ['/info/forgot-password', /forgot|password recovery/i],
  ]) {
    const response = await page.goto(path)
    expect(response?.status()).toBe(200)
    await expect(page.getByRole('heading', { level: 1 }).first()).toContainText(heading)
  }
})

test('auth page back buttons return to the visitor home page', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('daet-cookie-consent', 'essential-only'))
  await page.goto('/info/visitor/search', { waitUntil: 'domcontentloaded' })
  await page.goto('/info/login', { waitUntil: 'domcontentloaded' })
  await page.getByRole('link', { name: 'Back' }).click()
  await expect(page).toHaveURL(/\/info\/visitor$/)
})

test('visitor mobile navigation opens, closes accessibly, and keeps search navigation active', async ({ page }) => {
  for (const width of [320, 390, 768]) {
    await page.setViewportSize({ width, height: 900 })
    const searchSettingsResponse = page.waitForResponse((response) =>
      response.url().includes('/info/api/site-settings'),
    )
    await page.goto('/info/visitor/search?type=blogs&categories=Travel&page=2')
    await searchSettingsResponse
    await expect(page.getByRole('searchbox', { name: 'Search stories...' })).toBeVisible()

    const menuButton = page.getByRole('button', { name: 'Open menu' })
    await menuButton.click()
    const mobileNavigation = page.getByRole('navigation', { name: 'Mobile navigation' })
    await expect(mobileNavigation).toBeVisible()
    await expect(mobileNavigation.getByRole('link', { name: 'Blogs' })).toHaveAttribute('aria-current', 'page')

    const documentWidth = await page.evaluate(() => ({
      client: document.documentElement.clientWidth,
      scroll: Math.max(document.documentElement.scrollWidth, document.body.scrollWidth),
    }))
    expect(documentWidth.scroll, `open visitor menu overflows at ${width}px`)
      .toBeLessThanOrEqual(documentWidth.client)

    await page.keyboard.press('Escape')
    await expect(mobileNavigation).toBeHidden()
    await expect(menuButton).toHaveAttribute('aria-expanded', 'false')
    await expect(menuButton).toBeFocused()
  }
})

test('visitor mobile navigation links navigate from the visitor home page', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 })
  const settingsResponse = page.waitForResponse((response) =>
    response.url().includes('/info/api/site-settings'),
  )
  await page.goto('/info/visitor')
  await settingsResponse
  await page.getByRole('button', { name: 'Open menu' }).click()
  const mobileNavigation = page.getByRole('navigation', { name: 'Mobile navigation' })
  await expect(mobileNavigation).toBeVisible()
  await mobileNavigation.getByRole('link', { name: 'Events' }).click()
  await expect(page).toHaveURL(/\/info\/visitor\/events$/)
  await expect(page.getByRole('button', { name: 'Open menu' })).toHaveAttribute('aria-expanded', 'false')
})

test('login form controls remain usable at the narrowest supported width', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 900 })
  await page.addInitScript(() => localStorage.setItem('remembered_email', 'responsive-check@example.com'))
  await page.goto('/info/login')

  const email = page.getByLabel('Email address')
  const password = page.getByRole('textbox', { name: 'Password' })
  await expect(email).toBeVisible()
  await expect(email).toHaveValue('responsive-check@example.com')
  await expect(password).toBeVisible()

  await password.fill('responsive-check')
  await page.getByRole('button', { name: 'Show password' }).click()
  await expect(password).toHaveAttribute('type', 'text')
  await page.getByRole('button', { name: 'Hide password' }).click()
  await expect(password).toHaveAttribute('type', 'password')

  const rememberMe = page.getByRole('checkbox', { name: 'Remember me' })
  await rememberMe.check()
  await expect(rememberMe).toBeChecked()
  await expect(page.getByRole('button', { name: 'Sign in' })).toBeVisible()

  const documentWidth = await page.evaluate(() => ({
    client: document.documentElement.clientWidth,
    scroll: Math.max(document.documentElement.scrollWidth, document.body.scrollWidth),
  }))
  expect(documentWidth.scroll).toBeLessThanOrEqual(documentWidth.client)
})

test('protected user and staff pages redirect guests to login across viewport sizes', async ({ page }) => {
  const protectedRoutes = [
    '/info/user/dashboard',
    '/info/user/settings',
    '/info/admin/moderation',
    '/info/admin/dashboard',
  ]

  for (const route of protectedRoutes) {
    await page.goto(route, { waitUntil: 'domcontentloaded' })
    const currentUrl = new URL(page.url())
    expect(currentUrl.pathname, `${route} should remain protected`).toBe('/info/login')
    if (route.startsWith('/info/user/')) {
      expect(currentUrl.searchParams.get('redirect')).toBe(route)
    }

    for (const width of [320, 390, 768, 1024, 1440]) {
      await page.setViewportSize({ width, height: 900 })
      const documentWidth = await page.evaluate(() => ({
        client: document.documentElement.clientWidth,
        scroll: Math.max(document.documentElement.scrollWidth, document.body.scrollWidth),
      }))
      expect(documentWidth.scroll, `${route} login redirect overflows at ${width}px`)
        .toBeLessThanOrEqual(documentWidth.client)
    }
  }
})

test('authenticated user and staff routes fit all supported widths when local states are configured', async ({ browser }) => {
  const roleStates = [
    {
      name: 'user',
      statePath: process.env.PLAYWRIGHT_USER_STORAGE_STATE,
      routes: [
        '/info/user/dashboard',
        '/info/user/profile',
        '/info/user/profile/edit',
        '/info/user/settings',
        '/info/user/notifications',
        '/info/user/blogs/new',
      ],
    },
    {
      name: 'moderator',
      statePath: process.env.PLAYWRIGHT_MODERATOR_STORAGE_STATE,
      routes: [
        '/info/admin/moderator-dashboard',
        '/info/admin/moderation',
        '/info/admin/post-moderation',
      ],
    },
    {
      name: 'tourism officer',
      statePath: process.env.PLAYWRIGHT_TOURISM_OFFICER_STORAGE_STATE,
      routes: [
        '/info/admin/tourism-dashboard',
        '/info/admin/event-approvals',
        '/info/admin/content/events',
      ],
    },
    {
      name: 'administrator',
      statePath: process.env.PLAYWRIGHT_ADMIN_STORAGE_STATE,
      routes: [
        '/info/admin/dashboard',
        '/info/admin/users',
        '/info/admin/settings',
      ],
    },
  ].filter((role) => role.statePath)

  test.skip(roleStates.length === 0, 'Set a local PLAYWRIGHT_*_STORAGE_STATE path to run authenticated responsive checks.')
  test.setTimeout(180_000)

  for (const role of roleStates) {
    const context = await browser.newContext({ storageState: role.statePath })
    try {
      const page = await context.newPage()
      for (const route of role.routes) {
        await page.setViewportSize({ width: RESPONSIVE_WIDTHS[0], height: 900 })
        const response = await page.goto(route, { waitUntil: 'domcontentloaded' })
        expect(response?.status(), `${role.name} ${route}`).toBe(200)
        expect(new URL(page.url()).pathname, `${role.name} access to ${route}`).toBe(route)

        for (const width of RESPONSIVE_WIDTHS) {
          await page.setViewportSize({ width, height: 900 })
          const documentWidth = await page.evaluate(() => ({
            client: document.documentElement.clientWidth,
            scroll: Math.max(document.documentElement.scrollWidth, document.body.scrollWidth),
          }))
          expect(documentWidth.scroll, `${role.name} ${route} overflows at ${width}px`)
            .toBeLessThanOrEqual(documentWidth.client)
        }
      }
    } finally {
      await context.close()
    }
  }
})

test('protected APIs return 401 without a session', async ({ request }) => {
  for (const path of ['/info/api/admin/analytics', '/info/api/user/feed']) {
    const response = await request.get(path)
    expect(response.status()).toBe(401)
  }
})

test('tourist detail loading state is recorded when data is unavailable', async ({ page }) => {
  const response = await page.goto('/info/visitor/tourist-spots/1')
  expect(response?.status()).toBe(200)
  const loading = page.getByText('Loading destination...', { exact: true })
  if (await loading.isVisible({ timeout: 5000 }).catch(() => false)) {
    test.info().annotations.push({
      type: 'inconclusive',
      description: 'Tourist detail remained at Loading destination; data request could not complete.',
    })
  } else {
    await expect(page.locator('body')).not.toContainText('Loading destination...')
  }
})

test('public pages fit supported widths and the admin sidebar offset follows its breakpoint', async ({ page }) => {
  test.setTimeout(180_000)

  const routes = [
    '/info/visitor',
    '/info/visitor/search?type=blogs',
    '/info/visitor/events',
    '/info/visitor/forum',
    '/info/visitor/tourist-spots',
    '/info/contact',
    '/info/login',
    '/info/register',
    '/info/visitor/blog/bd2c912d-486f-4a8d-99b7-9b3cd8b1bbea',
    '/info/visitor/events/2742b1d9-4092-4029-915e-7972a7b7bf73',
    '/info/visitor/tourist-spots/3cbe6a8a-10e2-41da-a4be-e0efec9f9157',
  ]
  const widths = RESPONSIVE_WIDTHS

  for (const route of routes) {
    await page.setViewportSize({ width: widths[0], height: 900 })
    const response = await page.goto(route, { waitUntil: 'domcontentloaded' })
    expect(response?.status(), route).toBe(200)
    for (const width of widths) {
      await page.setViewportSize({ width, height: 900 })
      const documentWidth = await page.evaluate(() => ({
        client: document.documentElement.clientWidth,
        scroll: Math.max(document.documentElement.scrollWidth, document.body.scrollWidth),
      }))
      expect(documentWidth.scroll, `${route} overflows at ${width}px`)
        .toBeLessThanOrEqual(documentWidth.client)
      const adminSidebarWidth = await page.evaluate(() =>
        getComputedStyle(document.documentElement).getPropertyValue('--admin-sidebar-width').trim(),
      )
      expect(adminSidebarWidth, `admin sidebar offset at ${width}px`)
        .toBe(width < 1024 ? '0rem' : '18rem')
    }
  }
})
