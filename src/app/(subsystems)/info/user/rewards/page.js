'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import {
  Award,
  BookOpenCheck,
  ChevronRight,
  Crown,
  Gift,
  History,
  Info,
  Medal,
  Sparkles,
  Star,
  Trophy,
  X,
  Zap,
} from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { getStoredSession } from '@/lib/authCookies'
import { notifyToast } from '@/lib/toast.mjs'
import { getDailyStreak, getLevelFromPoints, getLevelProgressDetails, getRewardBadges } from '@/lib/gamification'
import { DEFAULT_REWARD_SETTINGS } from '@/lib/rewardSettings.mjs'
import UserTopHeader from '@/app/(subsystems)/info/components/user/UserTopHeader'
import UserSectionHeader from '@/app/(subsystems)/info/components/user/UserSectionHeader'

function readStoredSession() {
  if (typeof window === 'undefined') return null

  try {
    const raw = getStoredSession()
    return raw ? JSON.parse(raw) : null
  } catch {
    return null
  }
}

function getInitials(name) {
  return (name || 'T')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || '')
    .join('') || 'T'
}

export default function UserRewardsPage() {
  const [loading, setLoading] = useState(true)
  const [profile, setProfile] = useState({ full_name: 'Traveler', points: 0, level: 1, avatar_url: '' })
  const [userId, setUserId] = useState('')
  const [rewards, setRewards] = useState([])
  const [badgeMilestones, setBadgeMilestones] = useState(DEFAULT_REWARD_SETTINGS.milestones)
  const [earningActions, setEarningActions] = useState(DEFAULT_REWARD_SETTINGS.actions)
  const [blogReading, setBlogReading] = useState(DEFAULT_REWARD_SETTINGS.blog_reading)
  const [earningRulesError, setEarningRulesError] = useState('')
  const [earningInfoOpen, setEarningInfoOpen] = useState(false)
  const [rewardCatalogError, setRewardCatalogError] = useState('')
  const [leaderboard, setLeaderboard] = useState([])
  const [badges, setBadges] = useState([])
  const [streakInfo, setStreakInfo] = useState({ current: 0, longest: 0 })
  const [weeklyActivityDates, setWeeklyActivityDates] = useState([])
  const [redeeming, setRedeeming] = useState('')
  const [redeemedRewards, setRedeemedRewards] = useState([])

  useEffect(() => {
    if (!earningInfoOpen) return undefined

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') setEarningInfoOpen(false)
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [earningInfoOpen])

  useEffect(() => {
    const currentSession = readStoredSession()

    const userId = currentSession?.user_id || currentSession?.id || currentSession?.userId || currentSession?.sub
    const userFullName = currentSession?.full_name || currentSession?.user_name || currentSession?.email?.split('@')[0] || 'Traveler'

    queueMicrotask(() => setProfile({
      full_name: userFullName,
      points: currentSession?.points || 0,
      level: getLevelFromPoints(currentSession?.points || 0),
      avatar_url: currentSession?.avatar_url || '',
    }))

    if (!userId) {
      queueMicrotask(() => setLoading(false))
      return
    }

    queueMicrotask(() => setUserId(userId))
    const loadRewards = async () => {
      try {
        let milestones = DEFAULT_REWARD_SETTINGS.milestones
        try {
          const catalogResponse = await fetch('/info/api/rewards/catalog', { cache: 'no-store', credentials: 'same-origin' })
          const catalog = await catalogResponse.json()
          if (!catalogResponse.ok || !catalog.success) {
            throw new Error(catalog.message || 'Unable to load available rewards.')
          }
          setRewards(catalog.rewards || [])
          setRedeemedRewards(catalog.redeemedRewardIds || [])
          milestones = catalog.milestones || milestones
          setBadgeMilestones(milestones)
          setEarningActions(catalog.actions || DEFAULT_REWARD_SETTINGS.actions)
          setBlogReading(catalog.blogReading || DEFAULT_REWARD_SETTINGS.blog_reading)
          setEarningRulesError('')
        } catch (error) {
          setRewardCatalogError(error.message || 'Unable to load available rewards.')
          setEarningRulesError('Unable to load the current point-earning rules. Try reloading this page.')
        }

        const weekStart = new Date()
        weekStart.setUTCHours(0, 0, 0, 0)
        weekStart.setUTCDate(weekStart.getUTCDate() - 6)
        const [{ data: userData }, { data: badgeRows }, { data: leaderboardRows }, { data: activityRows, error: activityError }, { data: weekActivityRows, error: weekActivityError }] = await Promise.all([
          supabase
            .from('info_users')
            .select('id, full_name, profile_image_url, points, level, created_at')
            .eq('id', userId)
            .maybeSingle(),
          supabase
            .from('user_badges')
            .select('*')
            .eq('user_id', userId)
            .order('earned_at', { ascending: false }),
          supabase
            .from('info_users')
            .select('id, full_name, profile_image_url, points')
            .order('points', { ascending: false })
            .limit(5),
          supabase
            .from('user_activity_log')
            .select('created_at')
            .eq('user_id', userId)
            .order('created_at', { ascending: false })
            .limit(8),
          supabase
            .from('user_activity_log')
            .select('created_at')
            .eq('user_id', userId)
            .gte('created_at', weekStart.toISOString())
            .order('created_at', { ascending: true })
            .limit(100),
        ])
        if (weekActivityError) console.error('Rewards weekly streak load failed:', weekActivityError.message)

        const nextPoints = Number(userData?.points || currentSession?.points || 0)
        const earnedBadges = getRewardBadges(nextPoints, milestones)
        const derivedBadges = (badgeRows || []).map((badge) => ({ ...badge, badge_name: badge.badge_name || badge.name || 'Badge' }))
        const allBadges = Array.from(new Map([...earnedBadges.map((badge) => [badge.name, badge]), ...derivedBadges.map((badge) => [badge.badge_name, { name: badge.badge_name, description: badge.badge_description || 'Community achievement' }])].map(([key, value]) => [key, value])) .values())

        setProfile({
          full_name: userData?.full_name || userFullName,
          points: nextPoints,
          level: getLevelFromPoints(nextPoints),
          avatar_url: userData?.profile_image_url || currentSession?.avatar_url || '',
        })
        if (activityError) console.error('Rewards activity load failed:', activityError)
        setBadges(allBadges)
        setLeaderboard((leaderboardRows || []).map((entry) => ({
          id: entry.id,
          name: entry.full_name || 'Traveler',
          points: Number(entry.points || 0),
          avatar_url: entry.profile_image_url || '',
        })))
        setStreakInfo(getDailyStreak((activityRows || []).map((entry) => entry.created_at?.slice(0, 10)).filter(Boolean)))
        setWeeklyActivityDates(weekActivityError ? [] : [...new Set((weekActivityRows || []).map((entry) => entry.created_at?.slice(0, 10)).filter(Boolean))])
      } catch (error) {
        console.error('Rewards load failed:', error)
      } finally {
        setLoading(false)
      }
    }

    loadRewards()
  }, [])

  const redeemReward = async (reward) => {
    if (profile.points < reward.points) {
      notifyToast(`You need ${reward.points - profile.points} more points to redeem this reward.`, 'warning')
      return
    }

    setRedeeming(reward.id)
    try {
      const response = await fetch('/info/api/rewards/redeem', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ rewardId: reward.id }),
      })
      const result = await response.json()
      if (!response.ok || !result.success) throw new Error(result.message || 'Unable to redeem this reward.')
      setProfile((current) => ({ ...current, points: result.points }))
      window.dispatchEvent(new CustomEvent('daet-user-points-updated', { detail: { points: result.points } }))
      setRedeemedRewards((current) => [...current, reward.id])
      notifyToast(result.warning ? `${result.message} ${result.warning}` : result.message, result.warning ? 'warning' : 'success')
    } catch (error) {
      notifyToast(error.message, 'error')
    } finally {
      setRedeeming('')
    }
  }

  const currentLevel = useMemo(() => getLevelFromPoints(profile.points), [profile.points])
  const levelProgressInfo = useMemo(() => getLevelProgressDetails(profile.points), [profile.points])
  const levelProgress = levelProgressInfo.progress
  const weekDays = useMemo(() => {
    const today = new Date()
    today.setUTCHours(0, 0, 0, 0)
    return Array.from({ length: 7 }, (_, index) => {
      const date = new Date(today)
      date.setUTCDate(today.getUTCDate() - (6 - index))
      const key = date.toISOString().slice(0, 10)
      return {
        key,
        label: date.toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' }).slice(0, 2),
        day: date.toLocaleDateString('en-US', { day: 'numeric', timeZone: 'UTC' }),
        active: weeklyActivityDates.includes(key),
      }
    })
  }, [weeklyActivityDates])
  const rewardSummary = [
    { label: 'Current points', value: Number(profile.points).toLocaleString('en-US', { maximumFractionDigits: 2 }), icon: Trophy },
    { label: 'Current level', value: `Lv ${currentLevel}`, icon: Crown },
    { label: 'Streak', value: `${streakInfo.current} ${streakInfo.current === 1 ? 'day' : 'days'}`, icon: Zap },
    { label: 'Badges', value: badges.length, icon: Medal },
  ]
  const earnedBadgeNames = useMemo(() => new Set(badges.map((badge) => badge.name)), [badges])

  if (loading) {
    return (
      <main className="tourism-shell usr-section-page usr-rewards min-h-screen text-slate-900" role="status" aria-label="Loading your rewards">
        <div className="usr-section-container mx-auto max-w-5xl px-3 pb-10 pt-2 sm:px-4 lg:px-6">
          <div className="usr-card mb-6 animate-pulse p-6" aria-hidden="true">
            <div className="h-3 w-24 rounded-full bg-slate-200" />
            <div className="mt-3 h-8 w-1/2 rounded-lg bg-slate-200" />
            <div className="mt-3 h-3 w-3/4 rounded-full bg-slate-100" />
          </div>
          <div className="h-48 animate-pulse rounded-3xl bg-slate-800 p-6" aria-hidden="true">
            <div className="h-7 w-1/2 rounded bg-white/20" />
            <div className="mt-4 h-4 w-2/3 rounded bg-white/10" />
          </div>
          <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4" aria-hidden="true">
            {[0, 1, 2, 3].map((item) => <div key={item} className="usr-card h-28 animate-pulse p-4" />)}
          </div>
          <div className="mt-5 grid gap-5 lg:grid-cols-2" aria-hidden="true">
            {[0, 1].map((item) => <div key={item} className="usr-card h-52 animate-pulse p-5" />)}
          </div>
        </div>
      </main>
    )
  }

  return (
    <main className="tourism-shell usr-section-page usr-rewards min-h-screen text-slate-900">
      <UserTopHeader />
      <div className="usr-section-container usr-rewards-container mx-auto max-w-5xl px-3 pb-10 pt-2 sm:px-4 lg:px-6">
        <UserSectionHeader
          eyebrow="Your progress"
          title="Your Rewards"
          description="Track your points, unlock badges, and redeem community perks as you explore Daet."
          emoji="🏆"
          hideMobileTitle
        >
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => setEarningInfoOpen(true)} aria-label="How to earn points" title="How to earn points" className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-sky-200 bg-white text-sky-700 hover:bg-sky-50">
              <Info className="h-4 w-4" aria-hidden="true" />
            </button>
            <span className="usr-section-counter usr-rewards-level-chip">Level {currentLevel}</span>
          </div>
        </UserSectionHeader>

        <div className="usr-section-hero usr-section-hero-dark usr-rewards-hero usr-enter">
          <Trophy className="usr-rewards-hero-trophy" aria-hidden="true" />
          <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
            <div className="min-w-0">
              <p className="text-[10px] font-bold uppercase tracking-[0.24em] text-white/70">Member rewards</p>
              <h2 className="mt-2 break-words text-2xl font-black sm:text-3xl">{profile.full_name}</h2>
              <p className="mt-1 max-w-prose text-sm text-white/70">Earn points by sharing stories, joining forum discussions, and attending community events.</p>
            </div>
            <div className="inline-flex shrink-0 items-center gap-2 self-start rounded-full border border-white/25 bg-white/10 px-4 py-2 text-sm font-bold backdrop-blur-sm md:self-auto">
              <Crown className="h-4 w-4" aria-hidden="true" />
              Level {currentLevel}
            </div>
          </div>

          <div className="usr-rewards-summary-grid mt-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {rewardSummary.map(({ label, value, icon: Icon }) => (
              <div key={label} className="usr-rewards-summary-tile usr-lift rounded-2xl border border-white/10 bg-white/10 p-4 backdrop-blur-sm">
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-white/60">{label}</p>
                    <p className="mt-2 text-xl font-black">{value}</p>
                  </div>
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/10" aria-hidden="true">
                    <Icon className="h-5 w-5" />
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="usr-rewards-sections grid gap-6 xl:grid-cols-[1.1fr_0.9fr]">
          <section className="usr-stagger usr-rewards-primary-column space-y-6">
            <div className="usr-card usr-enter usr-rewards-progress-card p-4 sm:p-5">
              <div className="mb-4 flex items-center justify-between gap-2">
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-slate-400">Progress</p>
                  <h3 className="mt-1 text-lg font-bold text-slate-900">Level progress</h3>
                </div>
                <Sparkles className="h-4 w-4 text-violet-600" />
              </div>

              <div className="rounded-2xl border border-slate-100 bg-slate-50 p-4">
                <div className="mb-3 flex items-center justify-between text-sm font-semibold text-slate-700">
                  <span>Lv {currentLevel}</span>
                  <span>{profile.points} pts</span>
                </div>
                <div
                  className="h-3 overflow-hidden rounded-full bg-slate-200"
                  role="progressbar"
                  aria-label="Level progress"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={levelProgress}
                  aria-valuetext={levelProgressInfo.nextLevel
                    ? `${levelProgress}% complete, ${levelProgressInfo.pointsToNextLevel} points until level ${levelProgressInfo.nextLevel}`
                    : 'Maximum level reached'}
                >
                  <div className="usr-rewards-progress-fill h-full rounded-full" style={{ width: `${levelProgress}%` }} />
                </div>
                <div className="usr-rewards-progress-caption mt-2 flex flex-wrap items-center justify-between gap-1 text-xs text-slate-500">
                  <span>{levelProgress}% progress</span>
                  {levelProgressInfo.nextLevel ? (
                    <span>
                      Next: Lv {levelProgressInfo.nextLevel} at {levelProgressInfo.nextLevelPoints.toLocaleString('en-US')} pts
                      {' · '}{levelProgressInfo.pointsToNextLevel.toLocaleString('en-US', { maximumFractionDigits: 2 })} pts to go
                    </span>
                  ) : <span>Maximum level reached</span>}
                </div>
              </div>
            </div>

            <div className="usr-card usr-enter usr-rewards-badges-card p-4 sm:p-5">
              <div className="mb-4 flex items-center justify-between gap-2">
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-slate-400">Milestones</p>
                  <h3 className="mt-1 text-lg font-bold text-slate-900">Badges & achievements</h3>
                </div>
                <Award className="h-4 w-4 text-amber-500" />
              </div>

              <div className="usr-rewards-badge-list">
                {badgeMilestones.map((badge) => {
                  const earned = earnedBadgeNames.has(badge.name)
                  return (
                  <div key={badge.name} className={`usr-rewards-badge${earned ? ' is-earned' : ' is-locked'}`}>
                    <div className="flex items-center gap-3">
                      <div className="usr-rewards-badge-icon">
                        <Star className={`h-4 w-4 ${earned ? 'fill-current' : ''}`} />
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-slate-800">{badge.name}</p>
                        <p className="text-xs text-slate-500">{earned ? (badges.find((item) => item.name === badge.name)?.description || badge.description) : `${badge.description} · ${badge.points} pts`}</p>
                      </div>
                    </div>
                  </div>
                  )
                })}
                {badges.filter((badge) => !badgeMilestones.some((milestone) => milestone.name === badge.name)).map((badge, index) => (
                  <div key={`${badge.name}-${index}`} className="usr-rewards-badge is-earned">
                    <div className="flex items-center gap-3">
                      <div className="usr-rewards-badge-icon"><Star className="h-4 w-4 fill-current" /></div>
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-slate-800">{badge.name}</p>
                        <p className="text-xs text-slate-500">{badge.description}</p>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="usr-card usr-enter usr-rewards-streak-card p-4 sm:p-5">
              <div className="mb-4 flex items-center justify-between gap-2">
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-slate-400">Streak</p>
                  <h3 className="mt-1 text-lg font-bold text-slate-900">Daily login streak</h3>
                </div>
                <Zap className="h-4 w-4 text-cyan-500" />
              </div>

              <div className="rounded-2xl border border-slate-100 bg-slate-50 p-4">
                <p className="text-3xl font-bold text-slate-900">{streakInfo.current} {streakInfo.current === 1 ? 'day' : 'days'}</p>
                <p className="mt-2 text-sm text-slate-600">Longest streak: {streakInfo.longest} {streakInfo.longest === 1 ? 'day' : 'days'}</p>
                <div className="usr-rewards-week" aria-label="Last seven days activity">
                  {weekDays.map((day) => (
                    <div key={day.key} className={`usr-rewards-week-day${day.active ? ' is-active' : ''}`} aria-label={`${day.key}${day.active ? ', active' : ', no activity'}`}>
                      <span>{day.label}</span>
                      <span>{day.day}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="usr-card usr-enter usr-rewards-history-card p-4 sm:p-5">
              <div className="profile-overview-heading">
                <div>
                  <p className="profile-overview-eyebrow">Your activity</p>
                  <h3>Reward history</h3>
                </div>
                <History aria-hidden="true" />
              </div>
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                <Link href="/info/user/rewards/history/points" className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 p-4 text-sm font-semibold text-slate-800 hover:border-sky-300 hover:bg-sky-50">
                  <span><span className="block">Points history</span><span className="mt-1 block text-xs font-normal text-slate-500">See points earned</span></span>
                  <ChevronRight className="h-4 w-4 shrink-0 text-sky-700" aria-hidden="true" />
                </Link>
                <Link href="/info/user/rewards/history/redemptions" className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 p-4 text-sm font-semibold text-slate-800 hover:border-emerald-300 hover:bg-emerald-50">
                  <span><span className="block">Redemption history</span><span className="mt-1 block text-xs font-normal text-slate-500">See rewards redeemed</span></span>
                  <ChevronRight className="h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
                </Link>
              </div>
            </div>
          </section>

          <aside className="usr-stagger usr-rewards-secondary-column space-y-6">
            <div id="rewards-leaderboard" className="usr-card usr-enter usr-rewards-leaderboard-card p-4 sm:p-5">
              <div className="mb-4 flex items-center justify-between gap-2">
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-slate-400">Leaderboards</p>
                  <h3 className="mt-1 text-lg font-bold text-slate-900">Top contributors</h3>
                </div>
                <Trophy className="h-4 w-4 text-violet-600" />
              </div>

              <div className="usr-rewards-leaderboard-list">
                {leaderboard.length ? leaderboard.map((person, index) => (
                  <div key={person.id} className={`usr-rewards-leaderboard-row${person.id === userId ? ' is-current-user' : ''}`}>
                    <div className="flex items-center gap-3">
                      <span className="usr-rewards-rank">{index + 1}</span>
                      <div className="usr-rewards-leaderboard-avatar">
                        {person.avatar_url ? <img src={person.avatar_url} alt={person.name} className="h-full w-full object-cover" /> : getInitials(person.name)}
                      </div>
                      <div>
                        <p className="text-sm font-semibold text-slate-800">{person.name}</p>
                        <p className="text-xs text-slate-500">#{index + 1}</p>
                      </div>
                    </div>
                    <span className="usr-rewards-leaderboard-points">{Number(person.points).toLocaleString('en-US', { maximumFractionDigits: 2 })} pts</span>
                  </div>
                )) : (
                  <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50 p-4 text-sm text-slate-500">
                    Leaderboard data will appear as more users participate.
                  </div>
                )}
              </div>
            </div>

            <div className="usr-card usr-enter usr-rewards-redeem-card p-4 sm:p-5">
              <div className="mb-4 flex items-center justify-between gap-2">
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-slate-400">Rewards</p>
                  <h3 className="mt-1 text-lg font-bold text-slate-900">Redeem</h3>
                </div>
                <Gift className="h-4 w-4 text-emerald-500" />
              </div>

              <div className="usr-rewards-redeem-list">
                {rewardCatalogError && <p className="usr-rewards-redemption-notice" role="alert">{rewardCatalogError}</p>}
                {rewards.map((reward) => (
                  <button
                    key={reward.id}
                    type="button"
                    onClick={() => redeemReward(reward)}
                    disabled={Boolean(redeeming) || redeemedRewards.includes(reward.id)}
                    className={`usr-rewards-redeem-row usr-lift${redeemedRewards.includes(reward.id) ? ' is-redeemed' : ''}`}
                  >
                    <span className="usr-rewards-redeem-icon" aria-hidden="true">
                      <Gift className="h-5 w-5" />
                    </span>
                    <span className="usr-rewards-redeem-copy">
                      <span className="usr-rewards-redeem-title">{reward.title}</span>
                      {reward.description && <span className="usr-rewards-redeem-description">{reward.description}</span>}
                      <span className="usr-rewards-redeem-cost">
                        <Sparkles className="h-3 w-3" aria-hidden="true" />
                        {reward.points} points
                      </span>
                    </span>
                    <span className={`usr-rewards-redeem-button${redeemedRewards.includes(reward.id) ? ' is-redeemed' : ''}`}>
                      {redeeming === reward.id ? 'Redeeming...' : redeemedRewards.includes(reward.id) ? 'Redeemed' : 'Redeem'}
                    </span>
                  </button>
                ))}
                {!rewardCatalogError && rewards.length === 0 && <p className="text-sm text-slate-500">There are no rewards available right now.</p>}
              </div>
            </div>
          </aside>
        </div>
      </div>
      {earningInfoOpen && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/55 p-4">
          <section role="dialog" aria-modal="true" aria-labelledby="earning-info-title" className="max-h-[85vh] w-full max-w-lg overflow-y-auto rounded-3xl bg-white p-5 shadow-2xl sm:p-7">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-bold uppercase tracking-[0.2em] text-sky-700">Points guide</p>
                <h2 id="earning-info-title" className="mt-1 text-xl font-black text-slate-900">How to earn points</h2>
                <p className="mt-2 text-sm text-slate-600">These earning rules are maintained by the site team.</p>
              </div>
              <button type="button" onClick={() => setEarningInfoOpen(false)} aria-label="Close points guide" className="rounded-full p-2 text-slate-500 hover:bg-slate-100">
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
            {earningRulesError ? (
              <p className="mt-5 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700" role="alert">{earningRulesError}</p>
            ) : <ul className="mt-5 space-y-3">
              {Object.entries(earningActions)
                .filter(([, action]) => action.enabled && Number(action.points) > 0)
                .map(([key, action]) => (
                  <li key={key} className="rounded-2xl border border-slate-200 p-4">
                    <p className="font-bold text-slate-900">{action.label}</p>
                    <p className="mt-1 text-sm text-slate-600">
                      {key === 'approved_community_post'
                        ? 'Earned when a community post is approved.'
                        : key === 'approved_blog'
                          ? 'Earned when a blog post is approved.'
                          : 'Earned for each helpful comment.'}
                    </p>
                    <p className="mt-2 text-sm font-bold text-violet-700">{Number(action.points).toLocaleString('en-US', { maximumFractionDigits: 2 })} points</p>
                  </li>
                ))}
              {blogReading.enabled && Number(blogReading.points) > 0 ? (
                <li className="rounded-2xl border border-sky-200 bg-sky-50 p-4">
                  <div className="flex items-center gap-2 font-bold text-slate-900"><BookOpenCheck className="h-4 w-4 text-sky-700" aria-hidden="true" /> Read a published blog</div>
                  <p className="mt-1 text-sm text-slate-600">
                    Read at least {blogReading.completion_percent}% of the text. Each section must stay visible for {blogReading.section_dwell_seconds} seconds while this tab is active. Each blog can reward you once; you can earn from up to {blogReading.daily_limit} different blogs per day.
                  </p>
                  <p className="mt-2 text-sm font-bold text-sky-800">{Number(blogReading.points).toLocaleString('en-US')} points per blog</p>
                </li>
              ) : (
                <li className="rounded-2xl border border-slate-200 p-4 text-sm text-slate-600">Blog-reading rewards are currently turned off.</li>
              )}
            </ul>}
          </section>
        </div>
      )}
    </main>
  )
}
