'use client'

import { useState } from 'react'
import { createPortal } from 'react-dom'
import { Flag, X } from 'lucide-react'
import { notifyToast } from '@/lib/toast.mjs'

const REPORT_REASONS = [
  'Spam or misleading content',
  'Harassment or bullying',
  'Hate speech or discrimination',
  'Inappropriate or offensive content',
  'Scam or fraud',
  'Impersonation',
  'Privacy violation',
  'Other',
]

export default function ReportFormDialog({ subject = 'content', onClose, onSubmit }) {
  const [reason, setReason] = useState('')
  const [description, setDescription] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')

  const handleSubmit = async (event) => {
    event.preventDefault()
    const details = description.trim()
    if (!reason || details.length < 20) {
      setError('Choose a reason and explain what happened in at least 20 characters.')
      return
    }

    setSubmitting(true)
    setError('')
    try {
      await onSubmit({ reason, description: details })
      notifyToast('Your report was submitted for review.', 'success')
      onClose()
    } catch (submitError) {
      setError(submitError?.message || 'Unable to submit your report right now.')
    } finally {
      setSubmitting(false)
    }
  }

  if (typeof document === 'undefined') return null

  return createPortal(
    <div
      className="fixed inset-0 z-[160] flex items-center justify-center bg-slate-950/55 p-3 backdrop-blur-sm"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !submitting) onClose()
      }}
    >
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl"
        role="dialog"
        aria-modal="true"
        aria-labelledby="report-form-title"
        aria-describedby="report-form-help"
      >
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-rose-50 text-rose-600">
              <Flag className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <h2 id="report-form-title" className="text-lg font-bold text-slate-900">Report {subject}</h2>
              <p id="report-form-help" className="mt-1 text-sm text-slate-600">
                Choose a reason and provide specific details so moderators can review it fairly.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100 disabled:opacity-50"
            aria-label="Close report form"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <label className="mt-5 block text-sm font-semibold text-slate-800">
          Report reason
          <select
            value={reason}
            onChange={(event) => {
              setReason(event.target.value)
              setError('')
            }}
            required
            className="mt-1.5 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm font-normal text-slate-900 outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-100"
          >
            <option value="">Select a reason</option>
            {REPORT_REASONS.map((option) => <option key={option} value={option}>{option}</option>)}
          </select>
        </label>

        <label className="mt-4 block text-sm font-semibold text-slate-800">
          Explanation or evidence
          <textarea
            value={description}
            onChange={(event) => {
              setDescription(event.target.value)
              setError('')
            }}
            required
            minLength={20}
            maxLength={2000}
            rows={5}
            placeholder="Describe what happened and where to find the issue. Include relevant context or a link if helpful."
            className="mt-1.5 w-full resize-y rounded-lg border border-slate-300 px-3 py-2 text-sm font-normal text-slate-900 outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-100"
          />
          <span className="mt-1 block text-right text-xs font-normal text-slate-500">
            {description.trim().length}/2000 characters · at least 20 required
          </span>
        </label>

        {error && <p role="alert" className="mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800">{error}</p>}

        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="min-h-11 rounded-lg border border-slate-300 px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting || !reason || description.trim().length < 20}
            className="min-h-11 rounded-lg bg-rose-600 px-4 text-sm font-semibold text-white hover:bg-rose-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {submitting ? 'Submitting…' : 'Submit report'}
          </button>
        </div>
      </form>
    </div>,
    document.body,
  )
}
