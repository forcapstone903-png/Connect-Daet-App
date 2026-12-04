'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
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
  const [resendingEmail, setResendingEmail] = useState(false)
  const [applicationReason, setApplicationReason] = useState('')
  const [error, setError] = useState('')
  const [emailNotice, setEmailNotice] = useState('')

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

  const submitApplication = async () => {
    setSubmitting(true)
    setError('')
    try {
      const response = await fetch('/info/api/user/verification', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'apply', reason: applicationReason }),
      })
      const result = await response.json()
      if (!response.ok || !result.success) throw new Error(result.message || 'Unable to submit your application.')
      notifyToast(result.message || 'Your application was submitted for review.', 'success')
      setApplicationReason('')
      await loadStatus()
    } catch (submitError) {
      setError(submitError.message || 'Unable to submit your application.')
    } finally {
      setSubmitting(false)
    }
  }

  const resendVerificationEmail = async () => {
    if (!status?.email) {
      setError('Your account email is unavailable. Update your account details or contact support.')
      return
    }

    setResendingEmail(true)
    setError('')
    setEmailNotice('')
    try {
      const response = await fetch('/info/api/resend-verification', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: status.email }),
      })
      const result = await response.json()
      if (!response.ok || !result.success) {
        throw new Error(result.error || result.message || 'Unable to resend the verification email.')
      }
      setEmailNotice(`${result.message || 'If this account needs verification, a confirmation link was requested.'} Check your inbox and spam folder, then refresh the status below.`)
    } catch (resendError) {
      setError(resendError.message || 'Unable to resend the verification email.')
    } finally {
      setResendingEmail(false)
    }
  }

  const application = status?.application
  const emailCheck = status?.checks?.find((check) => check.id === 'email-verified')
  const missingProfileDetails = status?.checks?.some((check) => (
    ['profile-picture', 'cover-photo', 'profile-complete'].includes(check.id) && !check.passed
  ))

  return (
    <section className="space-y-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-700 dark:bg-slate-900">
      <div className="flex items-start gap-3">
        <span className="rounded-xl bg-sky-50 p-2 text-sky-700 dark:bg-sky-950 dark:text-sky-300">
          <BadgeCheck className="h-5 w-5" aria-hidden="true" />
        </span>
        <div>
          <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">Account verification</h3>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
            Complete the account checks, explain your request, and apply for a verified badge. A moderator reviews every application. Trusted auto-publishing is a separate setting and is never guaranteed for every post.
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
          <p className="text-sm font-semibold text-amber-900 dark:text-amber-100">Your verified badge application is awaiting moderator review.</p>
          <p className="mt-1 text-sm text-amber-800 dark:text-amber-200">You’ll receive an account notification when a moderator makes a decision.</p>
        </div>
      ) : null}
      {!loading && !status?.isVerified && application?.status === 'rejected' ? (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 dark:border-rose-900 dark:bg-rose-950">
          <p className="text-sm font-semibold text-rose-900 dark:text-rose-100">Your previous application was not approved.</p>
          {application.review_notes ? <p className="mt-1 text-sm text-rose-800 dark:text-rose-200">{application.review_notes}</p> : null}
          <p className="mt-1 text-sm text-rose-800 dark:text-rose-200">You can submit a new application after reviewing the checks below.</p>
        </div>
      ) : null}

      {!loading && status?.checks?.length ? (
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-700 dark:bg-slate-800">
          <h4 className="text-sm font-semibold text-slate-800 dark:text-slate-100">Required account checks</h4>
          <ul className="mt-3 grid gap-2 sm:grid-cols-2">
            {status.checks.map((check) => <CheckRow key={check.id} check={check} />)}
          </ul>
          <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
            All eight checks must pass before you can apply. The verified badge is granted only after moderator approval.
          </p>
          {!emailCheck?.passed && status.email ? (
            <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-3 dark:border-amber-900 dark:bg-amber-950">
              <p className="text-sm text-amber-900 dark:text-amber-100">
                Verify your account email ({status.email}) before applying. We’ll send you a confirmation link.
              </p>
              <button
                type="button"
                onClick={() => void resendVerificationEmail()}
                disabled={resendingEmail}
                className="mt-2 inline-flex items-center gap-2 text-sm font-semibold text-amber-900 underline underline-offset-2 disabled:opacity-50 dark:text-amber-100"
              >
                {resendingEmail ? 'Sending confirmation email…' : 'Resend verification email'}
              </button>
              {emailNotice ? <p className="mt-2 text-xs text-amber-800 dark:text-amber-200" role="status">{emailNotice}</p> : null}
              {emailNotice ? (
                <button
                  type="button"
                  onClick={() => void loadStatus()}
                  className="mt-2 text-xs font-semibold text-amber-900 underline underline-offset-2 dark:text-amber-100"
                >
                  Refresh verification status
                </button>
              ) : null}
            </div>
          ) : null}
          {missingProfileDetails ? (
            <Link
              href="/info/user/profile/edit"
              className="mt-4 inline-flex text-sm font-semibold text-sky-700 underline underline-offset-2 dark:text-sky-300"
            >
              Update your profile picture, cover, and profile details
            </Link>
          ) : null}
        </div>
      ) : null}

      {!loading && status?.staffManaged ? (
        <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-100">
          A moderator has previously managed this account’s verification status. Applications still require all checks and moderator review.
        </p>
      ) : null}

      {!loading && status?.canApply ? (
        <div className="space-y-3">
          <label className="block text-sm font-medium text-slate-700 dark:text-slate-200">
            Why are you applying for a verified badge?
            <textarea
              value={applicationReason}
              onChange={(event) => setApplicationReason(event.target.value)}
              minLength={20}
              maxLength={1000}
              rows={4}
              className="mt-2 w-full rounded-xl border border-slate-300 bg-white p-3 text-sm text-slate-900 outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-100 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100"
              placeholder="Tell moderators about your account and why you’re requesting verification."
            />
            <span className="mt-1 block text-xs text-slate-500 dark:text-slate-400">
              Enter 20–1000 characters. Moderators will review this along with your profile.
            </span>
          </label>
          <button
            type="button"
            onClick={() => void submitApplication()}
            disabled={submitting || applicationReason.trim().length < 20}
            className="inline-flex items-center gap-2 rounded-full bg-sky-700 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-800 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <BadgeCheck className="h-4 w-4" aria-hidden="true" />
            {submitting ? 'Submitting application…' : 'Apply for verified badge'}
          </button>
        </div>
      ) : null}

      {!loading && !status?.isVerified && application?.status !== 'pending' && !status?.canApply ? (
        <p className="text-sm text-slate-600 dark:text-slate-300">Complete the remaining account checks above before applying for moderator review.</p>
      ) : null}
    </section>
  )
}
