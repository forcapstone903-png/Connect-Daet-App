'use client'

import { useState } from 'react'
import { supabase } from '@/lib/supabase'

const PROVIDERS = [
  { id: 'google', label: 'Google' },
  { id: 'facebook', label: 'Facebook' },
]

export default function SocialLoginButtons() {
  const [loadingProvider, setLoadingProvider] = useState('')
  const [error, setError] = useState('')

  const startSignIn = async (provider) => {
    if (!supabase) {
      setError('Social sign-in is not configured.')
      return
    }

    setLoadingProvider(provider)
    setError('')
    try {
      const { error: signInError } = await supabase.auth.signInWithOAuth({
        provider,
        options: { redirectTo: `${window.location.origin}/info/auth/callback` },
      })
      if (signInError) throw signInError
    } catch (signInError) {
      console.error('Social sign-in failed:', signInError)
      setError(signInError.message || 'Unable to start social sign-in.')
      setLoadingProvider('')
    }
  }

  return (
    <div className="space-y-2">
      {PROVIDERS.map(({ id, label }) => (
        <button
          key={id}
          type="button"
          onClick={() => void startSignIn(id)}
          disabled={Boolean(loadingProvider)}
          className="flex min-h-11 w-full items-center justify-center rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {loadingProvider === id ? `Connecting to ${label}…` : `Continue with ${label}`}
        </button>
      ))}
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
    </div>
  )
}
