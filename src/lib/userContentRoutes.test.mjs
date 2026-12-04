import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { getUserContentPath } from './userContentRoutes.mjs'

const root = process.cwd()

test('maps public events, forum, and tourist-spot routes to matching user routes', () => {
  assert.equal(getUserContentPath('/info/visitor/events'), '/info/user/events')
  assert.equal(getUserContentPath('/info/visitor/events/event-123'), '/info/user/events/event-123')
  assert.equal(getUserContentPath('/info/visitor/forum'), '/info/user/forums')
  assert.equal(getUserContentPath('/info/visitor/forum/thread-123'), '/info/user/forums/thread-123')
  assert.equal(getUserContentPath('/info/visitor/tourist-spots'), '/info/user/tourist-spots')
  assert.equal(getUserContentPath('/info/visitor/tourist-spots/spot-123'), '/info/user/tourist-spots/spot-123')
})

test('does not remap unrelated visitor paths or similarly prefixed routes', () => {
  assert.equal(getUserContentPath('/info/visitor'), null)
  assert.equal(getUserContentPath('/info/visitor/alerts'), null)
  assert.equal(getUserContentPath('/info/visitor/forum-search'), null)
})

test('signed-in content routes have user-shell pages and are used by the proxy', () => {
  const proxy = readFileSync(path.join(root, 'src', 'proxy.js'), 'utf8')
  const userPages = [
    ['user', 'events', 'page.js'],
    ['user', 'forums', 'page.js'],
    ['user', 'tourist-spots', 'page.js'],
    ['user', 'tourist-spots', '[id]', 'page.js'],
  ]

  assert.match(proxy, /getUserContentPath\(normalizedPathname\)/)
  assert.match(proxy, /userContentUrl\.pathname = userContentPath/)
  for (const route of userPages) {
    assert.ok(readFileSync(path.join(root, 'src', 'app', '(subsystems)', 'info', ...route), 'utf8'))
  }
})
