'use client'

import { useCallback, useEffect, useState } from 'react'
import SuspendedAccountReviewCard from '@/app/(subsystems)/info/components/SuspendedAccountReviewCard'

export default function SuspensionAppealsQueue() {
  const [reviews, setReviews] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const fetchReviews = useCallback(async () => {
    const response = await fetch('/info/api/admin/suspension-reviews', {
      credentials: 'same-origin',
      cache: 'no-store',
    })
    const result = await response.json()
    if (!response.ok || !result.success) {
      throw new Error(result.message || 'Unable to load suspension appeals.')
    }
    return (Array.isArray(result.reviews) ? result.reviews : []).filter((review) => (
      ['pending', 'needs_information'].includes(review.status)
    ))
  }, [])

  const loadReviews = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      setReviews(await fetchReviews())
    } catch (loadError) {
      console.error('Suspension appeals load failed:', loadError)
      setError(loadError.message || 'Unable to load suspension appeals.')
    } finally {
      setLoading(false)
    }
  }, [fetchReviews])

  useEffect(() => {
    let active = true
    fetchReviews()
      .then((loadedReviews) => {
        if (active) {
          setReviews(loadedReviews)
          setError('')
        }
      })
      .catch((loadError) => {
        console.error('Suspension appeals load failed:', loadError)
        if (active) setError(loadError.message || 'Unable to load suspension appeals.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [fetchReviews])

  return (
    <section className="space-y-4 rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
      <div>
        <h2 className="text-lg font-semibold text-gray-800">Suspension appeal reviews</h2>
        <p className="mt-1 text-sm text-gray-500">
          Review the original report, restriction, account history, and appeal before recording a decision.
        </p>
      </div>
      {error ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800" role="alert">
          <span>{error}</span>
          <button type="button" onClick={() => { setLoading(true); setError(''); void loadReviews() }} className="font-semibold underline">
            Retry
          </button>
        </div>
      ) : null}
      {loading ? (
        <p className="text-sm text-gray-500" role="status">Loading suspension appeals...</p>
      ) : reviews.length ? (
        <div className="space-y-4">
          {reviews.map((review) => (
            <SuspendedAccountReviewCard key={review.id} review={review} onReview={loadReviews} />
          ))}
        </div>
      ) : (
        <p className="text-sm text-gray-500">No pending suspension appeal reviews.</p>
      )}
    </section>
  )
}
