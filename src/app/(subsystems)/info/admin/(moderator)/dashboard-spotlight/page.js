'use client'

import { useEffect, useState } from 'react'
import AdminShell from '@/app/(subsystems)/info/components/admin/AdminShell'
import AdminPanel from '@/app/(subsystems)/info/components/admin/AdminPanel'
import AdminButton from '@/app/(subsystems)/info/components/admin/AdminButton'

const DEFAULT_SETTINGS = {
  show_place: true,
  place_id: '',
  show_event: true,
  event_id: '',
  show_blog: true,
  blog_id: '',
}

const SPOTLIGHT_TYPES = [
  {
    key: 'place',
    title: 'Popular place',
    showField: 'show_place',
    idField: 'place_id',
    optionsKey: 'places',
    automaticLabel: 'Automatically choose the most popular place',
  },
  {
    key: 'event',
    title: 'Upcoming event',
    showField: 'show_event',
    idField: 'event_id',
    optionsKey: 'events',
    automaticLabel: 'Automatically choose the most popular upcoming event',
  },
  {
    key: 'blog',
    title: 'Popular blog',
    showField: 'show_blog',
    idField: 'blog_id',
    optionsKey: 'blogs',
    automaticLabel: 'Automatically choose the most popular approved blog',
  },
]

function formSettings(settings = {}) {
  return {
    show_place: settings.show_place !== false,
    place_id: settings.place_id || '',
    show_event: settings.show_event !== false,
    event_id: settings.event_id || '',
    show_blog: settings.show_blog !== false,
    blog_id: settings.blog_id || '',
  }
}

function optionLabel(type, item) {
  if (type === 'place') return [item.name, item.location].filter(Boolean).join(' — ')
  if (type === 'event') return [item.title, item.start_date].filter(Boolean).join(' — ')
  return [item.title, item.category].filter(Boolean).join(' — ')
}

export default function DashboardSpotlightPage() {
  const [settings, setSettings] = useState(DEFAULT_SETTINGS)
  const [options, setOptions] = useState({ places: [], events: [], blogs: [] })
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    let isCurrent = true

    fetch('/info/api/admin/dashboard-spotlight', {
      credentials: 'same-origin',
      cache: 'no-store',
      headers: { Accept: 'application/json' },
    })
      .then(async (response) => {
        const result = await response.json()
        if (!response.ok || !result.success) {
          throw new Error(result.message || 'Unable to load dashboard spotlight settings.')
        }
        return result
      })
      .then((result) => {
        if (!isCurrent) return
        setSettings(formSettings(result.settings))
        setOptions(result.options || { places: [], events: [], blogs: [] })
      })
      .catch((loadError) => {
        if (!isCurrent) return
        console.error('Dashboard spotlight settings load failed:', loadError)
        setError(loadError.message || 'Unable to load dashboard spotlight settings.')
      })
      .finally(() => {
        if (isCurrent) setLoading(false)
      })

    return () => {
      isCurrent = false
    }
  }, [reloadKey])

  const saveSpotlight = async () => {
    setSaving(true)
    setError('')
    setMessage('')
    try {
      const response = await fetch('/info/api/admin/dashboard-spotlight', {
        method: 'PUT',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(settings),
      })
      const result = await response.json()
      if (!response.ok || !result.success) {
        throw new Error(result.message || 'Unable to save dashboard spotlight settings.')
      }
      setSettings(formSettings(result.settings))
      setMessage('Dashboard spotlight updated.')
    } catch (saveError) {
      console.error('Dashboard spotlight settings save failed:', saveError)
      setError(saveError.message || 'Unable to save dashboard spotlight settings.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <AdminShell
      roleLabel="Moderator"
      eyebrow="Dashboard"
      title="Featured spotlight"
      description="Choose which popular places, upcoming events, and blogs appear in the user dashboard carousel."
      headerIcon="content"
      actions={(
        <AdminButton icon="save" variant="primary" onClick={() => void saveSpotlight()} disabled={loading || saving}>
          {saving ? 'Saving...' : 'Save spotlight'}
        </AdminButton>
      )}
    >
      <div className="space-y-5 px-4 py-5 sm:px-6 lg:px-8">
        {error ? (
          <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700" role="alert">
            <p>{error}</p>
            <button
              type="button"
              onClick={() => {
                setLoading(true)
                setError('')
                setReloadKey((current) => current + 1)
              }}
              className="mt-2 font-semibold underline"
            >
              Try again
            </button>
          </div>
        ) : null}
        {message ? (
          <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700" role="status">
            {message}
          </p>
        ) : null}

        <AdminPanel
          title="Dashboard carousel"
          description="Choose a specific published item or let the dashboard automatically use the most popular eligible content. Disabled categories will not appear."
        >
          {loading ? (
            <div className="grid min-w-0 gap-4 md:grid-cols-3" aria-label="Loading spotlight content">
              {[0, 1, 2].map((item) => (
                <div key={item} className="h-40 min-w-0 max-w-full animate-pulse rounded-xl bg-slate-100" />
              ))}
            </div>
          ) : (
            <div className="grid gap-4 md:grid-cols-3">
              {SPOTLIGHT_TYPES.map((type) => {
                const items = options[type.optionsKey] || []
                const selectedId = settings[type.idField]
                const selectedIsMissing = selectedId && !items.some((item) => item.id === selectedId)
                return (
                  <section key={type.key} className="rounded-xl border border-slate-200 bg-white p-4">
                    <h3 className="font-semibold text-slate-900">{type.title}</h3>
                    <label className="mt-3 flex min-h-11 items-center gap-2 text-sm text-slate-700">
                      <input
                        type="checkbox"
                        checked={settings[type.showField]}
                        onChange={(event) => setSettings((current) => ({
                          ...current,
                          [type.showField]: event.target.checked,
                        }))}
                        disabled={saving}
                        className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                      />
                      Show this category
                    </label>
                    <label htmlFor={`spotlight-${type.key}`} className="mt-3 block text-xs font-semibold text-slate-600">
                      Featured item
                    </label>
                    <select
                      id={`spotlight-${type.key}`}
                      value={selectedId}
                      onChange={(event) => setSettings((current) => ({
                        ...current,
                        [type.idField]: event.target.value,
                      }))}
                      disabled={saving || !settings[type.showField]}
                      className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 disabled:bg-slate-100"
                    >
                      <option value="">{type.automaticLabel}</option>
                      {selectedIsMissing ? <option value={selectedId}>Selected item is no longer available</option> : null}
                      {items.map((item) => (
                        <option key={item.id} value={item.id}>{optionLabel(type.key, item)}</option>
                      ))}
                    </select>
                    <p className="mt-2 text-xs leading-5 text-slate-500">
                      {items.length
                        ? `${items.length} eligible items, ordered by popularity.`
                        : 'No eligible content is currently available.'}
                    </p>
                  </section>
                )
              })}
            </div>
          )}
        </AdminPanel>
      </div>
    </AdminShell>
  )
}
