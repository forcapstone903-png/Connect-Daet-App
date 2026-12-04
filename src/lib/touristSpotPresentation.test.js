import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import test from 'node:test'

const root = process.cwd()
const read = (...parts) => readFileSync(path.join(root, ...parts), 'utf8')

test('tourist spot pages omit likes and display rating separately from review count', () => {
  const detail = read('src', 'app', '(subsystems)', 'info', 'visitor', 'tourist-spots', '[id]', 'page.js')
  const directory = read('src', 'app', '(subsystems)', 'info', 'visitor', 'tourist-spots', 'page.js')
  const home = read('src', 'app', '(subsystems)', 'info', 'visitor', 'page.js')

  assert.doesNotMatch(detail, /content_reactions|toggleReaction|likeCount|Like destination/)
  assert.match(detail, /Ratings &amp; reviews/)
  assert.match(directory, /Rated \$\{Number\(spot\.rating\)\.toFixed\(1\)\} out of 5/)
  assert.match(directory, /Number\(spot\.review_count\) \|\| 0\} \$\{Number\(spot\.review_count\) === 1 \? 'review' : 'reviews'\}/)
  assert.match(home, /Rated \$\{item\.rating\} out of 5/)
  assert.match(home, /item\.reviewCount\.toLocaleString\(\)\} \{item\.reviewCount === 1/)
})

test('visitor featured destinations rank by rating, then review count', () => {
  const home = read('src', 'app', '(subsystems)', 'info', 'visitor', 'page.js')

  assert.match(home, /\.order\('rating', \{ ascending: false, nullsFirst: false \}\)/)
  assert.match(home, /\.order\('review_count', \{ ascending: false \}\)/)
  assert.ok(home.indexOf(".order('rating'") < home.indexOf(".order('review_count'"))
  assert.doesNotMatch(home, /\.order\('featured'/)
})
