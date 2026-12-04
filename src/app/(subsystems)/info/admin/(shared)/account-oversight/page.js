'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import AdminShell from '@/app/(subsystems)/info/components/admin/AdminShell'
import AdminPanel from '@/app/(subsystems)/info/components/admin/AdminPanel'
import AdminStatCard, { AdminStatGrid } from '@/app/(subsystems)/info/components/admin/AdminStatCard'
import AdminAvatar from '@/app/(subsystems)/info/components/admin/AdminAvatar'
import AccountStatusSelect, {
  ACCOUNT_STATUS_DESCRIPTIONS,
  ACCOUNT_STATUS_LABELS,
  ACCOUNT_STATUS_OPTIONS,
} from '@/app/(subsystems)/info/components/admin/AccountStatusSelect'
import { formatSuspensionDuration, getTotalSuspensionDays } from '@/lib/suspensionDuration.mjs'

const EMPTY_STATS = {
  activeAccounts: 0,
  pendingReviews: 0,
  suspendedAccounts: 0,
  permanentBans: 0,
  pendingAppeals: 0,
  recentlyLiftedSuspensions: 0,
}

const REVIEW_LABELS = {
  pending_tourism_officer_review: 'Pending Tourism Officer Review',
  pending_administrator_review: 'Pending Administrator Review',
  approved_suspension: 'Suspension Approved',
  approved_permanent_ban: 'Permanent Ban Authorized',
  rejected: 'Rejected',
  returned: 'Returned for Investigation',
  reversed: 'Decision Reversed',
}

function formatDate(value) {
  if (!value) return '—'
  const date = new Date(value)
  return Number.isNaN(date.getTime())
    ? '—'
    : date.toLocaleString('en-PH', { dateStyle: 'medium', timeStyle: 'short' })
}

function formatAction(value) {
  return String(value || 'No moderation action')
    .replaceAll('_', ' ')
    .toLowerCase()
    .replace(/\b\w/g, (letter) => letter.toUpperCase())
}

function getActivityHref(item) {
  const id = encodeURIComponent(item.id)
  if (item.type === 'Blog') return `/info/user/blogs/${id}`
  if (item.type === 'Community post') return `/info/user/posts/${id}`
  if (item.type === 'Forum topic') return `/info/user/forums/${id}`
  if (item.type === 'Forum reply' && item.thread_id) {
    return `/info/user/forums/${encodeURIComponent(item.thread_id)}#reply-${id}`
  }
  if (item.type === 'Blog comment' && item.blog_id) {
    return `/info/user/blogs/${encodeURIComponent(item.blog_id)}#comment-${id}`
  }
  if (item.type === 'Comment' && item.content_type && item.content_id) {
    const destinations = {
      blog: '/info/user/blogs',
      event: '/info/user/events',
      forum_thread: '/info/user/forums',
      user_post: '/info/user/posts',
      announcement: '/info/user/announcements',
      tourist_spot: '/info/visitor/tourist-spots',
    }
    const destination = destinations[item.content_type]
    return destination ? `${destination}/${encodeURIComponent(item.content_id)}#comment-${id}` : ''
  }
  return ''
}

export default function AccountOversightPage() {
  const [role, setRole] = useState('')
  const [accounts, setAccounts] = useState([])
  const [stats, setStats] = useState(EMPTY_STATS)
  const [pagination, setPagination] = useState({ page: 1, pageCount: 1, total: 0 })
  const [page, setPage] = useState(1)
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState('all')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [modal, setModal] = useState(null)
  const [reason, setReason] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [notice, setNotice] = useState('')
  const [historyAccount, setHistoryAccount] = useState(null)
  const [accountReviewData, setAccountReviewData] = useState(null)
  const [accountReviewLoading, setAccountReviewLoading] = useState(false)
  const [accountReviewError, setAccountReviewError] = useState('')
  const [durationMonths, setDurationMonths] = useState('0')
  const [durationDays, setDurationDays] = useState('7')
  const [reportId, setReportId] = useState('')
  const [finalBanConfirmed, setFinalBanConfirmed] = useState(false)
  const [requestedUserId, setRequestedUserId] = useState('')
  const [requestedStatus, setRequestedStatus] = useState('')
  const [requestedReview, setRequestedReview] = useState(false)
  const [loadedUserId, setLoadedUserId] = useState('')
  const handledStatusRequest = useRef(false)
  const handledAccountReview = useRef(false)

  const apiUrl = useMemo(() => {
    const params = new URLSearchParams({
      page: String(page),
      pageSize: '20',
      q: query,
      status,
    })
    if (requestedUserId) params.set('userId', requestedUserId)
    return `/info/api/admin/account-oversight?${params.toString()}`
  }, [page, query, requestedUserId, status])

  const loadAccounts = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const response = await fetch(apiUrl, {
        credentials: 'same-origin',
        cache: 'no-store',
      })
      const result = await response.json().catch(() => ({}))
      if (!response.ok || !result.success) throw new Error(result.message || 'Unable to load account oversight data.')
      setRole(result.role || '')
      setAccounts(Array.isArray(result.accounts) ? result.accounts : [])
      setStats(result.stats || EMPTY_STATS)
      setPagination(result.pagination || { page: 1, pageCount: 1, total: 0 })
      setLoadedUserId(requestedUserId)
    } catch (loadError) {
      console.error('Account Oversight load failed:', loadError)
      setError(loadError.message || 'Unable to load account oversight data.')
    } finally {
      setLoading(false)
    }
  }, [apiUrl, requestedUserId])

  useEffect(() => {
    const timeout = window.setTimeout(() => { void loadAccounts() }, 0)
    return () => window.clearTimeout(timeout)
  }, [loadAccounts])

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const params = new URLSearchParams(window.location.search)
      setRequestedUserId(params.get('userId') || '')
      setRequestedStatus(params.get('requestedStatus') || '')
      setRequestedReview(params.get('review') === '1')
    }, 0)
    return () => window.clearTimeout(timer)
  }, [])

  const openAction = useCallback((action, account, targetStatus = '') => {
    setModal({ action, account, targetStatus })
    setReason('')
    setDurationMonths('0')
    setDurationDays('7')
    setReportId('')
    setFinalBanConfirmed(false)
    setNotice('')
  }, [])

  const openAccountReview = useCallback(async (account) => {
    const now = Date.now()
    setHistoryAccount({
      ...account,
      restriction_history: (account.restriction_history || []).map((restriction) => ({
        ...restriction,
        expired: Boolean(restriction.expires_at && new Date(restriction.expires_at).getTime() <= now),
      })),
    })
    setAccountReviewData(null)
    setAccountReviewError('')
    setAccountReviewLoading(true)
    try {
      const response = await fetch(`/info/api/admin/moderation?userId=${encodeURIComponent(account.id)}`, {
        credentials: 'same-origin',
        cache: 'no-store',
      })
      const result = await response.json().catch(() => ({}))
      if (!response.ok || !result.success) {
        throw new Error(result.message || 'Unable to load account activity.')
      }
      setAccountReviewData(result)
    } catch (reviewError) {
      console.error('Account review load failed:', reviewError)
      setAccountReviewError(reviewError.message || 'Unable to load account activity.')
    } finally {
      setAccountReviewLoading(false)
    }
  }, [])

  const continueStatusChange = (account, targetStatus) => {
    if (account.owner_deactivated) {
      return 'This account was deactivated by its owner. They must reactivate it before account status can be changed.'
    }
    if (account.deletion_requested) {
      return 'This account has a pending deletion request. Cancel the request before changing its status.'
    }
    const moderatorCanRestoreSuspendedAccount = role === 'moderator'
      && targetStatus === 'active'
      && account.status === 'suspended'
    if (role === 'moderator' && !moderatorCanRestoreSuspendedAccount) {
      return 'Moderators must submit an account investigation for Tourism Officer review before an account suspension or permanent ban. Only an existing suspension can be restored here.'
    }
    if (['admin', 'administrator', 'tourism_officer', 'moderator'].includes(String(account.user_type || '').toLowerCase())) {
      return 'Staff account status must be managed through staff administration.'
    }
    openAction('set_status', account, targetStatus)
    return ''
  }

  const submitAction = async (event) => {
    event.preventDefault()
    if (!modal) return
    if (modal.account.owner_deactivated || modal.account.deletion_requested) {
      setNotice(modal.account.owner_deactivated
        ? 'This account was deactivated by its owner. They must reactivate it before account status can be changed.'
        : 'This account has a pending deletion request. Cancel the request before changing its status.')
      return
    }
    const isStatusAction = modal.action === 'set_status'
    const reasonRequired = !isStatusAction || modal.targetStatus !== 'pending' || !reportId
    if ((reasonRequired && !reason.trim()) || (isStatusAction && modal.targetStatus === 'pending' && !reason.trim() && !reportId)) {
      setNotice(modal.targetStatus === 'pending'
        ? 'Provide a moderation reason or select a related report.'
        : 'A detailed reason is required.')
      return
    }
    if (isStatusAction && modal.targetStatus === 'banned' && !finalBanConfirmed) {
      setNotice('Confirm the permanent ban before submitting.')
      return
    }
    const suspensionDurationDays = isStatusAction && modal.targetStatus === 'suspended'
      ? getTotalSuspensionDays(durationMonths, durationDays)
      : null
    if (isStatusAction && modal.targetStatus === 'suspended' && suspensionDurationDays === null) {
      setNotice('Enter a valid duration from 1 to 365 days. Each month is 30 days.')
      return
    }
    setSubmitting(true)
    setNotice('')
    try {
      const response = await fetch('/info/api/admin/account-oversight', {
        method: 'PATCH',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: modal.action,
          userId: modal.account.id,
          investigationId: modal.account.reversible_investigation_id || modal.account.latest_investigation_id,
          status: isStatusAction ? modal.targetStatus : undefined,
          reportId: isStatusAction ? reportId || null : undefined,
          durationDays: suspensionDurationDays ?? undefined,
          reason: reason.trim(),
        }),
      })
      const result = await response.json().catch(() => ({}))
      if (!response.ok || !result.success) throw new Error(result.message || 'Unable to save this action.')
      setNotice([result.message, result.sessionRevocationWarning].filter(Boolean).join(' '))
      setModal(null)
      await loadAccounts()
    } catch (actionError) {
      setNotice(actionError.message || 'Unable to save this action.')
    } finally {
      setSubmitting(false)
    }
  }

  const activePage = Math.min(pagination.page || page, pagination.pageCount || 1)

  useEffect(() => {
    if (loading || loadedUserId !== requestedUserId || handledStatusRequest.current || !requestedUserId || !requestedStatus) return
    handledStatusRequest.current = true
    const timer = window.setTimeout(() => {
      if (!ACCOUNT_STATUS_OPTIONS.includes(requestedStatus)) {
        setNotice('The requested account status is not supported.')
        return
      }
      const account = accounts.find((item) => item.id === requestedUserId)
      if (!account) {
        setNotice('The selected account could not be found in Account Oversight.')
        return
      }
      openAction('set_status', account, requestedStatus)
      window.history.replaceState(null, '', '/info/admin/account-oversight')
      setRequestedUserId('')
      setRequestedStatus('')
    }, 0)
    return () => window.clearTimeout(timer)
  }, [accounts, loadedUserId, loading, openAction, requestedStatus, requestedUserId])

  useEffect(() => {
    if (loading || loadedUserId !== requestedUserId || handledAccountReview.current || !requestedUserId || !requestedReview) return
    const account = accounts.find((item) => item.id === requestedUserId)
    if (!account) return
    handledAccountReview.current = true
    const timer = window.setTimeout(() => {
      void openAccountReview(account)
      window.history.replaceState(null, '', '/info/admin/account-oversight')
      setRequestedReview(false)
    }, 0)
    return () => window.clearTimeout(timer)
  }, [accounts, loadedUserId, loading, openAccountReview, requestedReview, requestedUserId])

  return (
    <AdminShell
      roleLabel={role === 'tourism_officer' ? 'Tourism Officer' : role === 'moderator' ? 'Moderator' : 'Administrator'}
      eyebrow={role === 'admin' ? 'System Administration' : 'Moderation'}
      title="Account Oversight"
      description={role === 'tourism_officer'
        ? 'View community account status and open suspension cases for Tourism Officer review.'
        : role === 'moderator'
          ? 'Review account status, apply reasoned suspensions or permanent bans, and restore suspended accounts.'
          : 'Review account status, escalated cases, restrictions, and appeal activity.'}
      headerIcon="users"
    >
      <div className="space-y-6">
        {role === 'tourism_officer' ? (
          <p className="rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-sm text-sky-900">
            Account status is read-only here. Review and decide suspension cases in{' '}
            <Link href="/info/admin/suspension-cases" className="font-semibold underline">Suspension Cases</Link>.
          </p>
        ) : null}
        <AdminStatGrid>
          <AdminStatCard label="Total Active Accounts" value={stats.activeAccounts} icon="users" tone="success" />
          <AdminStatCard label="Pending Reviews" value={stats.pendingReviews} icon="moderation" tone="warning" />
          <AdminStatCard label="Suspended Accounts" value={stats.suspendedAccounts} icon="lock" tone="danger" />
          <AdminStatCard label="Permanent Bans" value={stats.permanentBans} icon="lock" tone="danger" />
          <AdminStatCard label="Pending Appeals" value={stats.pendingAppeals} icon="feedback" tone="warning" />
          <AdminStatCard label="Recently Lifted Suspensions" value={stats.recentlyLiftedSuspensions} icon="analytics" tone="success" />
        </AdminStatGrid>

        {notice ? (
          <p className="rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-sm text-sky-900" role="status">{notice}</p>
        ) : null}
        {error ? (
          <p className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800" role="alert">{error}</p>
        ) : null}

        <AdminPanel
          title="Account Management"
          description="Account status changes require an audited moderation workflow."
        >
          <details className="mb-4 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3">
            <summary className="cursor-pointer text-sm font-semibold text-slate-800">Account status definitions</summary>
            <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-2">
              {ACCOUNT_STATUS_OPTIONS.map((item) => (
                <div key={item}>
                  <dt className="font-semibold text-slate-800">{ACCOUNT_STATUS_LABELS[item]}</dt>
                  <dd className="mt-1 leading-5 text-slate-600">{ACCOUNT_STATUS_DESCRIPTIONS[item]}</dd>
                </div>
              ))}
            </dl>
          </details>
          <div className="mb-4 flex flex-col gap-3 sm:flex-row">
            <label className="sr-only" htmlFor="account-search">Search accounts</label>
            <input
              id="account-search"
              type="search"
              value={query}
              onChange={(event) => {
                setQuery(event.target.value)
                setPage(1)
              }}
              placeholder="Search name, username, or email"
              className="min-w-0 flex-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 outline-none focus:ring-2 focus:ring-sky-600"
            />
            <label className="sr-only" htmlFor="account-status-filter">Filter by account status</label>
            <select
              id="account-status-filter"
              value={status}
              onChange={(event) => {
                setStatus(event.target.value)
                setPage(1)
              }}
              className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 outline-none focus:ring-2 focus:ring-sky-600"
            >
              <option value="all">All Statuses</option>
              <option value="active">Active</option>
              <option value="pending">Pending account status</option>
              <option value="suspended">Suspended</option>
              <option value="banned">Banned</option>
            </select>
          </div>

          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full min-w-[1100px] table-fixed border-collapse text-left">
              <colgroup>
                <col className="w-[24%]" />
                <col className="w-[20%]" />
                <col className="w-[34%]" />
                <col className="w-[22%]" />
              </colgroup>
              <thead>
                <tr className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                  <th className="px-4 py-3 font-semibold">Account</th>
                  <th className="px-3 py-3 font-semibold">Account Status</th>
                  <th className="px-3 py-3 font-semibold">Moderation Summary</th>
                  <th className="px-3 py-3 font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  Array.from({ length: 5 }, (_, row) => (
                    <tr key={`loading-${row}`} aria-hidden="true">
                      {Array.from({ length: 4 }, (_, column) => (
                        <td key={column} className="px-3 py-4">
                          <span className={`block h-4 animate-pulse rounded-full bg-slate-100 ${column === 0 ? 'w-4/5' : 'w-2/3'}`} />
                        </td>
                      ))}
                    </tr>
                  ))
                ) : accounts.length ? accounts.map((account) => {
                  const pendingAdminReview = account.review_status === 'pending_administrator_review'
                  return (
                    <tr key={account.id} className="align-top text-sm text-slate-700">
                      <td className="px-4 py-4">
                        <div className="flex min-w-0 items-center gap-3">
                          <AdminAvatar
                            user={{
                              full_name: account.full_name,
                              user_name: account.username,
                              email: account.email,
                              profile_image_url: account.profile_image_url,
                            }}
                            size={44}
                          />
                          <div className="min-w-0">
                            <p className="break-words font-semibold text-slate-900">{account.full_name || account.username || 'Unnamed account'}</p>
                            {account.full_name && account.username && account.full_name !== account.username ? (
                              <p className="mt-1 break-words text-xs text-slate-500">@{account.username}</p>
                            ) : null}
                            <p className="mt-1 break-all text-xs text-slate-600">{account.email || 'No email available'}</p>
                          </div>
                        </div>
                      </td>
                      <td className="px-3 py-4">
                        {account.owner_deactivated || account.deletion_requested || role === 'tourism_officer' || (role === 'moderator' && account.status !== 'suspended') ? (
                          <div>
                            <span className="inline-flex rounded-full border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700">
                              {ACCOUNT_STATUS_LABELS[account.status] || account.status}
                            </span>
                            {account.owner_deactivated ? (
                              <p className="mt-1 max-w-48 text-xs text-amber-800">Deactivated by owner; account status actions are unavailable.</p>
                            ) : null}
                            {account.deletion_requested ? (
                              <p className="mt-1 max-w-48 text-xs text-amber-800">Deletion requested; account status actions are unavailable.</p>
                            ) : null}
                          </div>
                        ) : (
                          <AccountStatusSelect
                            key={`${account.id}-${account.status}`}
                            account={account}
                            statusOptions={role === 'moderator'
                              ? ['active', 'suspended']
                              : ACCOUNT_STATUS_OPTIONS}
                            onContinue={continueStatusChange}
                          />
                        )}
                      </td>
                      <td className="px-3 py-4">
                        <dl className="grid grid-cols-2 gap-x-4 gap-y-3">
                          <div className="min-w-0">
                            <dt className="text-[11px] font-medium uppercase tracking-wide text-slate-500">Violations</dt>
                            <dd className="mt-0.5 font-semibold text-slate-800">{account.violation_count}</dd>
                          </div>
                          <div className="min-w-0">
                            <dt className="text-[11px] font-medium uppercase tracking-wide text-slate-500">Latest action</dt>
                            <dd className="mt-0.5 break-words text-slate-800">
                              {account.latest_moderation_action ? (
                                <span title={account.latest_moderation_action.reason}>
                                  {formatAction(account.latest_moderation_action.decision_type)}
                                </span>
                              ) : '—'}
                            </dd>
                          </div>
                          <div className="min-w-0">
                            <dt className="text-[11px] font-medium uppercase tracking-wide text-slate-500">Suspension expires</dt>
                            <dd className="mt-0.5 text-slate-800">{formatDate(account.suspension_expires_at)}</dd>
                          </div>
                          <div className="min-w-0">
                            <dt className="text-[11px] font-medium uppercase tracking-wide text-slate-500">Review status</dt>
                            <dd className="mt-0.5">
                              <span className="inline-flex max-w-full rounded-full bg-slate-100 px-2 py-1 text-xs font-medium text-slate-700">
                                {REVIEW_LABELS[account.review_status] || (account.review_status ? formatAction(account.review_status) : 'No review')}
                              </span>
                            </dd>
                          </div>
                        </dl>
                      </td>
                      <td className="px-3 py-4">
                        <div className="flex flex-col items-start gap-2">
                          {role === 'admin' && pendingAdminReview ? (
                            <Link
                              href={`/info/admin/suspension-cases?case=${encodeURIComponent(account.latest_investigation_id)}`}
                              className="inline-flex max-w-full items-center rounded-lg border border-sky-200 bg-sky-50 px-3 py-1.5 text-xs font-semibold text-sky-800 hover:bg-sky-100"
                            >
                              Review case
                            </Link>
                          ) : null}
                          {role === 'admin' && account.status === 'suspended' && account.has_active_suspension && !account.owner_deactivated && !account.deletion_requested ? (
                            <button type="button" onClick={() => openAction('lift_suspension', account)} className="inline-flex max-w-full items-center rounded-lg border border-sky-200 bg-sky-50 px-3 py-1.5 text-xs font-semibold text-sky-800 hover:bg-sky-100">
                              Lift suspension
                            </button>
                          ) : null}
                          {role === 'admin' && ['suspended', 'banned'].includes(account.status) && account.reversible_investigation_id && !account.owner_deactivated && !account.deletion_requested ? (
                            <button type="button" onClick={() => openAction('reverse_decision', account)} className="inline-flex max-w-full items-center rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-800 hover:bg-amber-100">
                              Reverse decision
                            </button>
                          ) : null}
                          {role === 'admin' && account.status === 'suspended' && !account.owner_deactivated && !account.deletion_requested && !account.has_active_suspension ? (
                            <span className="text-xs text-slate-500">No active moderation suspension to lift.</span>
                          ) : null}
                          {role === 'tourism_officer' && account.review_status === 'pending_tourism_officer_review' && account.latest_investigation_id ? (
                            <Link
                              href={`/info/admin/suspension-cases?case=${encodeURIComponent(account.latest_investigation_id)}`}
                              className="inline-flex max-w-full items-center rounded-lg border border-sky-200 bg-sky-50 px-3 py-1.5 text-xs font-semibold text-sky-800 hover:bg-sky-100"
                            >
                              Review suspension case
                            </Link>
                          ) : null}
                          <Link
                            href={`/info/user/profile/${encodeURIComponent(account.id)}`}
                            className="inline-flex max-w-full items-center rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                            target="_blank"
                            rel="noreferrer"
                          >
                            View public profile
                          </Link>
                          <button type="button" onClick={() => void openAccountReview(account)} className="inline-flex max-w-full items-center rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100">
                            {role === 'moderator' || role === 'admin' ? 'View Account Review' : 'Moderation history'}
                          </button>
                        </div>
                      </td>
                    </tr>
                  )
                }) : (
                  <tr><td colSpan={4} className="px-3 py-10 text-center text-sm text-slate-500">No accounts match these filters.</td></tr>
                )}
              </tbody>
            </table>
          </div>

          <div className="mt-4 flex items-center justify-between gap-3 border-t border-slate-100 pt-4 text-sm text-slate-600">
            <p>{pagination.total || 0} accounts · Page {activePage} of {pagination.pageCount || 1}</p>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={loading || activePage <= 1}
                onClick={() => setPage((value) => Math.max(1, value - 1))}
                className="rounded-lg border border-slate-300 px-3 py-1.5 font-medium disabled:opacity-40"
              >
                Previous
              </button>
              <button
                type="button"
                disabled={loading || activePage >= (pagination.pageCount || 1)}
                onClick={() => setPage((value) => value + 1)}
                className="rounded-lg border border-slate-300 px-3 py-1.5 font-medium disabled:opacity-40"
              >
                Next
              </button>
            </div>
          </div>
        </AdminPanel>
      </div>

      {modal ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4" role="presentation">
          <form onSubmit={submitAction} role={modal.action === 'set_status' && modal.targetStatus === 'banned' ? 'alertdialog' : 'dialog'} aria-modal="true" aria-labelledby="account-action-title" className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl">
            <h2 id="account-action-title" className="text-lg font-bold text-slate-900">
              {modal.action === 'set_status'
                ? modal.targetStatus === 'banned' ? 'Confirm Permanent Ban' : `Change Account Status to ${ACCOUNT_STATUS_LABELS[modal.targetStatus]}`
                : modal.action === 'lift_suspension' ? 'Lift Suspension' : 'Reverse Moderation Decision'}
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              {modal.account.full_name || modal.account.email} · {ACCOUNT_STATUS_LABELS[modal.account.status] || modal.account.status}
            </p>
            {modal.action === 'set_status' && modal.targetStatus === 'pending' ? (
              <>
                <label htmlFor="account-related-report" className="mt-5 block text-sm font-semibold text-slate-800">Related open report (optional)</label>
                <select
                  id="account-related-report"
                  value={reportId}
                  onChange={(event) => setReportId(event.target.value)}
                  className="mt-2 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800"
                >
                  <option value="">No report selected</option>
                  {(modal.account.open_reports || []).map((report) => (
                    <option key={report.id} value={report.id}>
                      {report.report_type || 'Report'} · {report.reason || 'No reason'} · {formatDate(report.created_at)}
                    </option>
                  ))}
                </select>
                {!(modal.account.open_reports || []).length ? <p className="mt-1 text-xs text-slate-500">No open report is currently linked to this account.</p> : null}
              </>
            ) : null}
            {modal.action === 'set_status' && modal.targetStatus === 'suspended' ? (
              <>
                <p className="mt-5 text-sm font-semibold text-slate-800">Suspension duration (1 month = 30 days; maximum 365 days)</p>
                <div className="mt-2 grid grid-cols-2 gap-3">
                  <label htmlFor="account-suspension-months" className="text-xs font-medium text-slate-600">
                    Months
                    <input id="account-suspension-months" type="number" min="0" max="12" step="1" value={durationMonths} onChange={(event) => setDurationMonths(event.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800" />
                  </label>
                  <label htmlFor="account-suspension-days" className="text-xs font-medium text-slate-600">
                    Additional days
                    <input id="account-suspension-days" type="number" min="0" max="29" step="1" value={durationDays} onChange={(event) => setDurationDays(event.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800" />
                  </label>
                </div>
                <p className="mt-2 text-xs text-slate-500">The account will be restored automatically when the approved suspension expires, unless another restriction remains.</p>
              </>
            ) : null}
            <label htmlFor="account-action-reason" className="mt-5 block text-sm font-semibold text-slate-800">
              {modal.action === 'set_status'
                ? modal.targetStatus === 'pending'
                  ? 'Moderation reason or context'
                  : modal.targetStatus === 'active'
                    ? 'Reason for restoring account access'
                    : modal.targetStatus === 'banned'
                      ? 'Final ban reason'
                      : 'Suspension reason'
                : modal.action === 'lift_suspension' ? 'Reason for lifting the suspension' : 'Detailed reversal explanation'}
            </label>
            <textarea
              id="account-action-reason"
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              maxLength={5000}
              required={!(modal.action === 'set_status' && modal.targetStatus === 'pending' && reportId)}
              rows={5}
              className="mt-2 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-800 outline-none focus:ring-2 focus:ring-sky-600"
            />
            {modal.action === 'set_status' && modal.targetStatus === 'banned' ? (
              <label className="mt-4 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-900">
                <input
                  type="checkbox"
                  checked={finalBanConfirmed}
                  onChange={(event) => setFinalBanConfirmed(event.target.checked)}
                  className="mt-1"
                />
                <span>I understand this permanently restricts this account from logging in and will send a ban notification.</span>
              </label>
            ) : null}
            {modal.action === 'set_status' && modal.targetStatus === 'active' ? (
              <p className="mt-3 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-900">
                {role === 'moderator'
                  ? 'The account-level suspension will be lifted. Separate posting-only restrictions remain in effect.'
                  : 'Account-level suspensions or bans will be lifted. Separate posting-only restrictions remain in effect.'}
              </p>
            ) : null}
            {notice ? <p className="mt-3 text-sm text-red-700" role="alert">{notice}</p> : null}
            <div className="mt-5 flex justify-end gap-3">
              <button type="button" disabled={submitting} onClick={() => setModal(null)} className="rounded-full border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700">
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting
                  || (!reason.trim() && !(modal.action === 'set_status' && modal.targetStatus === 'pending' && reportId))
                  || (modal.action === 'set_status' && modal.targetStatus === 'banned' && !finalBanConfirmed)}
                className={`rounded-full px-5 py-2 text-sm font-semibold text-white disabled:opacity-50 ${modal.action === 'set_status' && modal.targetStatus === 'banned' ? 'bg-red-700 hover:bg-red-800' : 'bg-sky-700'}`}
              >
                {submitting ? 'Saving…' : modal.action === 'set_status' && modal.targetStatus === 'banned' ? 'Confirm Permanent Ban' : 'Confirm Status Change'}
              </button>
            </div>
          </form>
        </div>
      ) : null}
      {historyAccount ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4" role="presentation">
          <section role="dialog" aria-modal="true" aria-labelledby="account-review-title" className="max-h-[90vh] w-full max-w-4xl overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl">
            <h2 id="account-review-title" className="text-lg font-bold text-slate-900">Account Review</h2>
            <div className="mt-4 flex items-center gap-4">
              {historyAccount.profile_image_url ? (
                <img src={historyAccount.profile_image_url} alt="" className="h-14 w-14 rounded-full object-cover" />
              ) : <span className="h-14 w-14 rounded-full bg-slate-100" aria-hidden="true" />}
              <div>
                <p className="font-semibold text-slate-900">{historyAccount.full_name || historyAccount.username || 'Account holder'}</p>
                <p className="text-sm text-slate-600">
                  @{historyAccount.username || 'unknown'} · {historyAccount.email || 'Email unavailable'}
                </p>
              </div>
            </div>
            <dl className="mt-4 grid gap-3 rounded-xl bg-slate-50 p-4 text-sm sm:grid-cols-2 lg:grid-cols-3">
              <div><dt className="text-xs font-semibold uppercase text-slate-500">Account type</dt><dd className="mt-1 text-slate-800">{historyAccount.user_type || 'Community member'}</dd></div>
              <div><dt className="text-xs font-semibold uppercase text-slate-500">Status</dt><dd className="mt-1 text-slate-800">{ACCOUNT_STATUS_LABELS[historyAccount.status] || historyAccount.status}</dd></div>
              <div><dt className="text-xs font-semibold uppercase text-slate-500">Registered</dt><dd className="mt-1 text-slate-800">{formatDate(historyAccount.created_at)}</dd></div>
              <div><dt className="text-xs font-semibold uppercase text-slate-500">Last login</dt><dd className="mt-1 text-slate-800">{formatDate(historyAccount.last_login)}</dd></div>
              <div><dt className="text-xs font-semibold uppercase text-slate-500">Visible activity</dt><dd className="mt-1 text-slate-800">{formatDate(accountReviewData?.postingHistory?.[0]?.created_at)}</dd></div>
              <div><dt className="text-xs font-semibold uppercase text-slate-500">Active restriction</dt><dd className="mt-1 text-slate-800">{accountReviewData?.activeRestriction?.ban_type || 'None'}</dd></div>
            </dl>
            {accountReviewError ? <p className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-800" role="alert">{accountReviewError}</p> : null}
            {accountReviewLoading ? <p className="mt-4 text-sm text-slate-500" role="status">Loading account activity and restrictions...</p> : null}

            <section className="mt-5">
              <h3 className="font-semibold text-slate-900">Open reports and investigation context</h3>
              {(historyAccount.open_reports || []).length ? (
                <ul className="mt-2 space-y-2">
                  {historyAccount.open_reports.map((report) => (
                    <li key={report.id} className="rounded-lg border border-slate-200 p-3 text-sm">
                      <p className="font-medium text-slate-800">{report.reason} · {report.report_type}</p>
                      <p className="mt-1 text-slate-600">{report.description || 'No additional evidence description.'}</p>
                      <p className="mt-1 text-xs text-slate-500">{report.status} · {formatDate(report.created_at)}</p>
                      <Link href="/info/admin/moderation?tab=reports" onClick={() => setHistoryAccount(null)} className="mt-2 inline-flex text-xs font-semibold text-sky-700 underline">
                        Open Reports & Restrictions
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : <p className="mt-2 text-sm text-slate-500">No open reports are linked to this account.</p>}
            </section>

            <section className="mt-5">
              <h3 className="font-semibold text-slate-900">Restriction history</h3>
              {(historyAccount.restriction_history || []).length ? (
                <ul className="mt-2 space-y-2">
                  {historyAccount.restriction_history.map((restriction) => {
                    const restrictionStatus = restriction.lifted_at ? 'Lifted' : restriction.expired ? 'Expired' : 'Active'
                    return (
                      <li key={restriction.id} className="rounded-lg border border-slate-200 p-3 text-sm">
                        <p className="font-medium text-slate-800">
                          {formatAction(restriction.ban_type)} · {restrictionStatus}
                        </p>
                        <p className="mt-1 text-slate-600">{restriction.reason}</p>
                        <p className="mt-1 text-xs text-slate-500">
                          Applied {formatDate(restriction.banned_at)}
                          {restriction.expires_at ? ` · Expires ${formatDate(restriction.expires_at)}` : ''}
                          {restriction.lifted_at ? ` · Lifted ${formatDate(restriction.lifted_at)}` : ''}
                        </p>
                      </li>
                    )
                  })}
                </ul>
              ) : <p className="mt-2 text-sm text-slate-500">No restriction records were found.</p>}
            </section>

            <section className="mt-5">
              <h3 className="font-semibold text-slate-900">Recent account activity</h3>
              {accountReviewData?.postingHistory?.length ? (
                <ul className="mt-2 divide-y divide-slate-100">
                  {accountReviewData.postingHistory.slice(0, 30).map((item) => {
                    const href = getActivityHref(item)
                    return (
                      <li key={`${item.type}-${item.id}`} className="flex flex-wrap items-start justify-between gap-2 py-3">
                        <div>
                          <p className="font-medium text-slate-800">{item.type}: {item.title || 'Untitled activity'}</p>
                          <p className="text-xs text-slate-500">{item.status || 'submitted'} · {formatDate(item.created_at)}</p>
                        </div>
                        {href ? <Link href={href} target="_blank" rel="noreferrer" className="text-xs font-semibold text-sky-700 underline">View content</Link> : null}
                      </li>
                    )
                  })}
                </ul>
              ) : accountReviewLoading ? null : <p className="mt-2 text-sm text-slate-500">No visible posts, comments, or replies were found.</p>}
            </section>

            <section className="mt-5">
              <h3 className="font-semibold text-slate-900">Warnings and moderation history</h3>
              {accountReviewData?.warnings?.length ? (
                <ul className="mt-2 space-y-2">
                  {accountReviewData.warnings.map((warning) => (
                    <li key={warning.id} className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950">
                      {warning.reason} · {formatDate(warning.created_at)}
                    </li>
                  ))}
                </ul>
              ) : <p className="mt-2 text-sm text-slate-500">No warnings recorded.</p>}
              {(historyAccount.moderation_history || []).length ? (
                <div className="mt-3 divide-y divide-slate-100">
                  {historyAccount.moderation_history.map((item) => (
                    <article key={item.id} className="py-3">
                      <div className="flex flex-wrap justify-between gap-2">
                        <p className="font-semibold text-slate-900">{formatAction(item.decision_type)} · {formatDate(item.created_at)}</p>
                        <p className="text-xs text-slate-500">Reviewer ID: {item.reviewer_id || 'System'}</p>
                      </div>
                      <p className="mt-1 text-sm text-slate-600">
                        {ACCOUNT_STATUS_LABELS[item.previous_status] || item.previous_status || '—'} → {ACCOUNT_STATUS_LABELS[item.new_status] || item.new_status || '—'}
                        {item.suspension_duration_days ? ` · ${formatSuspensionDuration(item.suspension_duration_days)}` : ''}
                        {item.expires_at ? ` · Expires ${formatDate(item.expires_at)}` : ''}
                      </p>
                      <p className="mt-2 whitespace-pre-wrap text-sm text-slate-700">{item.reason}</p>
                    </article>
                  ))}
                </div>
              ) : <p className="mt-2 text-sm text-slate-500">No moderation decisions have been recorded for this account.</p>}
            </section>

            <section className="mt-5">
              <h3 className="font-semibold text-slate-900">Appeals</h3>
              {(historyAccount.appeals || []).length ? (
                <ul className="mt-2 space-y-2">
                  {historyAccount.appeals.map((appeal) => (
                    <li key={appeal.id} className="rounded-lg border border-slate-200 p-3 text-sm">
                      <p className="font-medium text-slate-800">{appeal.appeal_type?.replaceAll('_', ' ')} · {appeal.status?.replaceAll('_', ' ')}</p>
                      <p className="mt-1 text-slate-600">{appeal.explanation || appeal.reason}</p>
                      {appeal.decision_notes ? <p className="mt-1 text-slate-500">Decision: {appeal.decision_notes}</p> : null}
                      <p className="mt-1 text-xs text-slate-500">{formatDate(appeal.created_at)}</p>
                    </li>
                  ))}
                </ul>
              ) : <p className="mt-2 text-sm text-slate-500">No appeals recorded.</p>}
            </section>
            <div className="mt-5 flex justify-end">
              <button type="button" onClick={() => setHistoryAccount(null)} className="rounded-full border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700">Close</button>
            </div>
          </section>
        </div>
      ) : null}
    </AdminShell>
  )
}
