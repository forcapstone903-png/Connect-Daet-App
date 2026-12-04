'use client'

import { useCallback, useEffect, useState } from 'react'
import { BadgeCheck, CheckCircle2, ShieldAlert } from 'lucide-react'
import { notifyToast } from '@/lib/toast.mjs'

function CheckRow({ check }) {
  const Icon = check.passed ? CheckCircle2 : ShieldAlert
  return (
    <li className="flex items-start gap-2 text-sm">
      <Icon
        className={`mt-0.5 h-4 w-4 shrink-0 ${check.passed ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}`}
        aria-hidden="true"
      />
      <span className={check.passed ? 'text-slate-700 dark:text-slate-200' : 'text-slate-600 dark:text-slate-300'}>{check.label}</span>
    </li>
  )
}

export default function VerificationApplicationSection() {
  const [status, setStatus] = useState(null)
  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')

  const loadStatus = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const response = await fetch('/info/api/user/verification', { cache: 'no-store' })
      const result = await response.json()
      if (!response.ok || !result.success) throw new Error(result.message || 'Unable to load verification status.')
      setStatus(result)
    } catch (loadError) {
      setError(loadError.message || 'Unable to load verification status.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    let active = true
    fetch('/info/api/user/verification', { cache: 'no-store' })
      .then(async (response) => {
        const result = await response.json()
        if (!response.ok || !result.success) throw new Error(result.message || 'Unable to load verification status.')
        return result
      })
      .then((result) => {
        if (active) setStatus(result)
      })
      .catch((loadError) => {
        if (active) setError(loadError.message || 'Unable to load verification status.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [])

  const completeVerification = async () => {
    setSubmitting(true)
    setError('')
    try {
      const response = await fetch('/info/api/user/verification', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'complete' }),
      })
      const result = await response.json()
      if (!response.ok || !result.success) throw new Error(result.message || 'Unable to verify your account.')
      notifyToast(result.message || 'Your account is verified.', 'success')
      await loadStatus()
    } catch (submitError) {
      setError(submitError.message || 'Unable to verify your account.')
    } finally {
      setSubmitting(false)
    }
  }

  const application = status?.application

  return (
    <section className="space-y-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-700 dark:bg-slate-900">
      <div className="flex items-start gap-3">
        <span className="rounded-xl bg-sky-50 p-2 text-sky-700 dark:bg-sky-950 dark:text-sky-300">
          <BadgeCheck className="h-5 w-5" aria-hidden="true" />
        </span>
        <div>
          <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">Account verification</h3>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
            Complete the account checks to earn trusted-posting eligibility automatically. Eligible posts can publish without waiting for human review, but content, media, safety, report, and restriction checks still apply.
          </p>
        </div>
      </div>

      {error ? (
        <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-900 dark:bg-red-950 dark:text-red-200">{error}</p>
      ) : null}
      {loading ? <p className="text-sm text-slate-500 dark:text-slate-400">Checking your account status...</p> : null}

      {!loading && status?.isVerified ? (
        <div className="rounded-xl border border-sky-200 bg-sky-50 p-4 text-sm text-sky-900 dark:border-sky-900 dark:bg-sky-950 dark:text-sky-100">
          <p className="font-semibold">Your account is verified.</p>
          <p className="mt-1">
            {status.autoPublishOverride
              ? 'Trusted auto-publishing is enabled. Posts still need to pass automated safety checks; flagged or unscannable content goes to moderators.'
              : 'Trusted auto-publishing is not enabled for this account. Posts remain subject to normal review.'}
          </p>
        </div>
      ) : null}

      {!loading && !status?.isVerified && application?.status === 'pending' ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 dark:border-amber-900 dark:bg-amber-950">
          <p className="text-sm font-semibold text-amber-900 dark:text-amber-100">A previous verification application is still pending.</p>
          <p className="mt-1 text-sm text-amber-800 dark:text-amber-200">You can complete automatic verification as soon as every account check below passes.</p>
        </div>
      ) : null}

      {!loading && status?.checks?.length ? (
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-700 dark:bg-slate-800">
          <h4 className="text-sm font-semibold text-slate-800 dark:text-slate-100">Required account checks</h4>
          <ul className="mt-3 grid gap-2 sm:grid-cols-2">
            {status.checks.map((check) => <CheckRow key={check.id} check={check} />)}
          </ul>
          <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
            All six checks must pass. Trusted posting never bypasses a posting restriction or automated content and media safety checks.
          </p>
        </div>
      ) : null}

      {!loading && status?.staffManaged ? (
        <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-100">
          A moderator has disabled automatic verification for this account. Contact a moderator if you believe this is incorrect.
        </p>
      ) : null}

      {!loading && status?.canVerify ? (
        <button
          type="button"
          onClick={() => void completeVerification()}
          disabled={submitting}
          className="inline-flex items-center gap-2 rounded-full bg-sky-700 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-800 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <BadgeCheck className="h-4 w-4" aria-hidden="true" />
          {submitting ? 'Verifying account...' : 'Verify account and enable trusted posting'}
        </button>
      ) : null}

      {!loading && !status?.isVerified && !status?.staffManaged && !status?.canVerify ? (
        <p className="text-sm text-slate-600 dark:text-slate-300">Complete the remaining account checks above to unlock automatic verification.</p>
      ) : null}
    </section>
  )
}
