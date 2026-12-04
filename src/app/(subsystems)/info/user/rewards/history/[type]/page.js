'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useParams } from 'next/navigation'
import { ArrowLeft, ChevronLeft, ChevronRight, Clock3 } from 'lucide-react'
import UserTopHeader from '@/app/(subsystems)/info/components/user/UserTopHeader'

const PAGE_SIZE = 10

function formatDate(value) {
  const date = new Date(value)
  return Number.isNaN(date.getTime())
    ? 'Recently'
    : date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
}

export default function RewardHistoryPage() {
  const params = useParams()
  const type = params?.type
  const isPoints = type === 'points'
  const isRedemptions = type === 'redemptions'
  const validType = isPoints || isRedemptions
  const [page, setPage] = useState(1)
  const [rows, setRows] = useState([])
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!validType) return undefined

    let active = true
    const loadHistory = async () => {
      setLoading(true)
      setError('')
      try {
        const query = new URLSearchParams({ type, page: String(page), pageSize: String(PAGE_SIZE) })
        const response = await fetch(`/info/api/rewards/history?${query}`, {
          cache: 'no-store',
          credentials: 'same-origin',
        })
        const data = await response.json()
        if (!response.ok || !data.success) {
          throw new Error(data.message || 'Unable to load reward history.')
        }
        if (active) {
          setRows(data.rows || [])
          setTotal(data.total || 0)
        }
      } catch (loadError) {
        if (active) setError(loadError.message || 'Unable to load reward history.')
      } finally {
        if (active) setLoading(false)
      }
    }

    loadHistory()
    return () => {
      active = false
    }
  }, [type, page, validType])

  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE))
  const historyError = validType ? error : 'This reward history is not available.'

  return (
    <main className="tourism-shell usr-section-page usr-rewards min-h-screen text-slate-900">
      <UserTopHeader />
      <div className="usr-section-container mx-auto max-w-4xl px-3 pb-10 pt-2 sm:px-4 lg:px-6">
        <Link href="/info/user/rewards" className="mb-5 inline-flex items-center gap-2 text-sm font-semibold text-sky-700 hover:text-sky-900">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Back to rewards
        </Link>
        <section className="usr-card p-5 sm:p-7">
          <div className="flex items-start gap-3">
            <Clock3 className="mt-1 h-5 w-5 shrink-0 text-violet-600" aria-hidden="true" />
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.2em] text-slate-400">Reward records</p>
              <h1 className="mt-1 text-2xl font-black text-slate-900">
                {isPoints ? 'Points history' : isRedemptions ? 'Redemption history' : 'Reward history'}
              </h1>
              <p className="mt-1 text-sm text-slate-600">
                {isPoints ? 'Points earned from eligible activities.' : 'Rewards redeemed with your points.'}
              </p>
            </div>
          </div>

          {historyError && <p className="mt-5 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700" role="alert">{historyError}</p>}
          {!validType ? null : loading ? (
            <p className="mt-6 text-sm text-slate-500" role="status">Loading history…</p>
          ) : !historyError && rows.length === 0 ? (
            <p className="mt-6 rounded-xl border border-dashed border-slate-200 p-6 text-center text-sm text-slate-500">
              {isPoints ? 'You have not earned reward points yet.' : 'You have not redeemed any rewards yet.'}
            </p>
          ) : !historyError && (
            <ul className="profile-point-history mt-6">
              {rows.map((entry) => (
                <li key={entry.id} className="border-b border-slate-100 py-3 last:border-0">
                  <span>
                    <strong>{isPoints ? entry.reason || 'Activity reward' : entry.reward_title}</strong>
                    <small>{formatDate(entry.created_at)}</small>
                  </span>
                  <b data-positive={isPoints ? 'true' : 'false'}>
                    {isPoints ? '+' : '-'}{Number(isPoints ? entry.points : entry.points_spent).toLocaleString('en-US', { maximumFractionDigits: 2 })} pts
                  </b>
                </li>
              ))}
            </ul>
          )}

          {validType && !loading && !historyError && total > PAGE_SIZE && (
            <nav className="mt-5 flex items-center justify-between gap-3" aria-label="Reward history pagination">
              <button type="button" onClick={() => setPage((current) => Math.max(1, current - 1))} disabled={page <= 1} className="inline-flex items-center gap-1 rounded-full border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 disabled:opacity-40">
                <ChevronLeft className="h-4 w-4" aria-hidden="true" /> Previous
              </button>
              <span className="text-sm text-slate-500">Page {page} of {pageCount}</span>
              <button type="button" onClick={() => setPage((current) => Math.min(pageCount, current + 1))} disabled={page >= pageCount} className="inline-flex items-center gap-1 rounded-full border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 disabled:opacity-40">
                Next <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </nav>
          )}
        </section>
      </div>
    </main>
  )
}
