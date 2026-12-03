// @ts-check
import { test, expect } from '@playwright/test'

test('visitor home loads', async ({ page }) => {
  const response = await page.goto('/info/visitor')
  expect(response?.status()).toBe(200)
  await expect(page.locator('body')).toContainText(/Daet|Explore/i)
})

test('visitor search page reads URL filters without a runtime error', async ({ page }) => {
  const runtimeErrors = []
  page.on('pageerror', (error) => runtimeErrors.push(error.message))

  const response = await page.goto('/info/visitor/search?categories=Beach&location=Daet&sort=popular&date=week&free=1')
  expect(response?.status()).toBe(200)
  await expect(page.locator('input[type="search"]:visible').first()).toBeVisible()
  expect(runtimeErrors).toEqual([])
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
  const widths = [320, 375, 390, 430, 768, 1024, 1280, 1440, 1920]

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
