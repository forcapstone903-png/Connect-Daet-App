'use client'

import { useEffect, useRef, useState } from 'react'
import { BookOpenCheck } from 'lucide-react'
import { notifyToast } from '@/lib/toast.mjs'
import { getBlogReadingMissionMessage, getBlogReadingProgressPercent, getPageScrollProgress } from '@/lib/blogReading.mjs'

const SECTION_SELECTOR = 'p, li, blockquote, h1, h2, figcaption'

async function sendReadingEvent(payload) {
  const response = await fetch('/info/api/rewards/blog-reading', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'same-origin',
    body: JSON.stringify(payload),
  })
  const result = await response.json()
  if (!response.ok || !result.success) {
    throw new Error(result.message || 'Unable to save reading progress.')
  }
  return result.progress
}

export default function BlogReadingProgress({ blogId, userId, children }) {
  const containerRef = useRef(null)
  const scrollTrackRef = useRef(null)
  const scrollProgressRef = useRef(null)
  const awardNotifiedRef = useRef(false)
  const missionLimitNotifiedRef = useRef(false)
  const [reading, setReading] = useState(null)
  const [savedProgress, setSavedProgress] = useState(null)
  const [completedSections, setCompletedSections] = useState(0)
  const [totalSections, setTotalSections] = useState(0)
  const [status, setStatus] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    let animationFrame = 0
    const userPageShell = containerRef.current?.closest('.user-page-shell')

    const updateTrackPosition = () => {
      if (!scrollTrackRef.current) return
      const shellLeft = userPageShell?.getBoundingClientRect().left || 0
      const shellPaddingLeft = userPageShell
        ? Number.parseFloat(window.getComputedStyle(userPageShell).paddingLeft) || 0
        : 0
      scrollTrackRef.current.style.left = `${Math.max(0, shellLeft + shellPaddingLeft)}px`
    }

    const updateProgress = () => {
      animationFrame = 0
      const root = document.documentElement
      const scrollHeight = Math.max(root.scrollHeight, document.body?.scrollHeight || 0)
      const scrollTop = Math.max(0, window.scrollY || root.scrollTop)
      const progress = getPageScrollProgress(scrollTop, scrollHeight, window.innerHeight)

      if (scrollProgressRef.current) {
        scrollProgressRef.current.style.transform = `scaleX(${progress})`
      }
    }

    const scheduleProgressUpdate = () => {
      if (!animationFrame) animationFrame = window.requestAnimationFrame(updateProgress)
    }

    const handleResize = () => {
      updateTrackPosition()
      scheduleProgressUpdate()
    }

    updateTrackPosition()
    scheduleProgressUpdate()
    window.addEventListener('scroll', scheduleProgressUpdate, { passive: true })
    window.addEventListener('resize', handleResize)

    const resizeObserver = typeof ResizeObserver === 'undefined'
      ? null
      : new ResizeObserver(handleResize)
    resizeObserver?.observe(document.documentElement)
    if (document.body) resizeObserver?.observe(document.body)
    if (userPageShell) resizeObserver?.observe(userPageShell)

    return () => {
      window.removeEventListener('scroll', scheduleProgressUpdate)
      window.removeEventListener('resize', handleResize)
      resizeObserver?.disconnect()
      if (animationFrame) window.cancelAnimationFrame(animationFrame)
    }
  }, [])

  useEffect(() => {
    if (!userId || !blogId) return undefined

    let active = true
    const loadProgress = async () => {
      try {
        const response = await fetch(`/info/api/rewards/blog-reading?blogId=${encodeURIComponent(blogId)}`, {
          cache: 'no-store',
          credentials: 'same-origin',
        })
        const data = await response.json()
        if (!response.ok || !data.success) {
          throw new Error(data.message || 'Unable to load reading progress.')
        }
        if (active) {
          setReading(data.reading)
          setSavedProgress(data.progress)
          awardNotifiedRef.current = Boolean(data.progress.alreadyAwarded || data.progress.awarded)
          missionLimitNotifiedRef.current = false
          if (data.progress.alreadyAwarded) {
            setTotalSections(data.progress.totalSections)
            setCompletedSections(data.progress.totalSections)
            setStatus('You already earned points for this blog. Each blog can earn points only once.')
          } else if (data.progress.awarded) {
            setStatus(`You earned ${data.progress.pointsAwarded} points for reading this blog today.`)
          }
        }
      } catch (loadError) {
        if (active) setError(loadError.message || 'Unable to load reading progress.')
      }
    }

    loadProgress()
    return () => {
      active = false
    }
  }, [blogId, userId])

  useEffect(() => {
    if (!userId || !blogId || !reading?.enabled || reading.points <= 0 || !savedProgress || savedProgress.alreadyAwarded) return undefined

    const container = containerRef.current
    if (!container) return undefined

    const candidates = Array.from(container.querySelectorAll(SECTION_SELECTOR))
      .filter((element) => !Array.from(element.children).some((child) =>
        child.matches(SECTION_SELECTOR) || child.querySelector(SECTION_SELECTOR)
      ))
    const elements = candidates.length ? candidates : [container]
    if (elements.length !== savedProgress.sectionWords.length) {
      setError('Reading sections could not be matched to the published blog.')
      return undefined
    }
    const sections = elements.map((element, index) => ({
      element,
      words: savedProgress.sectionWords[index],
    }))
    const measuredTotalSections = sections.length
    if (measuredTotalSections < 1 || measuredTotalSections > 5000) {
      setError('This blog is too long to track reading progress.')
      return undefined
    }

    const restoredIndexes = savedProgress.totalSections === measuredTotalSections
      && savedProgress.contentHash
      ? new Set(savedProgress.readSections)
      : new Set()
    let currentCompletedSections = restoredIndexes.size
    const activeSections = new Map()
    const requestQueues = new Map()
    let disposed = false

    setTotalSections(measuredTotalSections)
    setCompletedSections(currentCompletedSections)

    const enqueueEvent = (index, action) => {
      const previous = requestQueues.get(index) || Promise.resolve()
      const next = previous.catch(() => {}).then(() => sendReadingEvent({
        blogId,
        action,
        sectionIndex: index,
        sectionWords: sections[index].words,
        totalSections: measuredTotalSections,
      }))
      requestQueues.set(index, next)
      return next
    }

    const stopSection = (index, cancelOnServer = true) => {
      const activeSection = activeSections.get(index)
      if (!activeSection) return
      if (activeSection.completePending && cancelOnServer) return
      activeSection.active = false
      if (activeSection.timer) clearTimeout(activeSection.timer)
      activeSections.delete(index)
      if (cancelOnServer) {
        enqueueEvent(index, 'cancel').catch((eventError) => {
          if (!disposed) setError(eventError.message || 'Unable to update reading progress.')
        })
      }
    }

    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        const index = sections.findIndex((section) => section.element === entry.target)
        if (index < 0 || restoredIndexes.has(index)) continue
        const visible = entry.isIntersecting && entry.intersectionRatio > 0
          && document.visibilityState === 'visible'

        if (!visible) {
          if (activeSections.get(index)?.completePending) continue
          stopSection(index)
          continue
        }
        if (activeSections.has(index)) continue

        const activeSection = { active: true, timer: null }
        activeSections.set(index, activeSection)
        enqueueEvent(index, 'start')
          .then(() => {
            if (disposed || !activeSection.active) return
            activeSection.timer = setTimeout(() => {
              activeSection.completePending = true
              enqueueEvent(index, 'complete')
                .then((progress) => {
                  if (disposed) return
                  const previousProgressPercent = getBlogReadingProgressPercent(currentCompletedSections, measuredTotalSections)
                  restoredIndexes.add(index)
                  currentCompletedSections += 1
                  setCompletedSections(currentCompletedSections)
                  if (progress.already_awarded && !progress.awarded) {
                    setStatus('You already earned points for this blog. Each blog can earn points only once.')
                    setSavedProgress((current) => current ? { ...current, alreadyAwarded: true } : current)
                    stopSection(index, false)
                    return
                  }
                  if (progress.awarded) {
                    setStatus(`You earned ${progress.points_awarded} points for reading this blog today.`)
                    if (progress.newly_awarded) {
                      setSavedProgress((current) => current ? { ...current, alreadyAwarded: true } : current)
                    }
                    if (progress.newly_awarded && Number.isFinite(Number(progress.total_points))) {
                      window.dispatchEvent(new CustomEvent('daet-user-points-updated', {
                        detail: { points: Number(progress.total_points) },
                      }))
                    }
                    if (!awardNotifiedRef.current) {
                      const missionMessage = getBlogReadingMissionMessage(progress)
                      if (missionMessage) notifyToast(missionMessage.message, missionMessage.type, 7000)
                      awardNotifiedRef.current = true
                    }
                  } else if (progress.daily_awards >= progress.daily_limit) {
                    setStatus("You've reached today's blog-reading reward limit.")
                    if (!missionLimitNotifiedRef.current
                        && previousProgressPercent < reading.completion_percent
                        && getBlogReadingProgressPercent(currentCompletedSections, measuredTotalSections) >= reading.completion_percent) {
                      const missionMessage = getBlogReadingMissionMessage(progress)
                      if (missionMessage) notifyToast(missionMessage.message, missionMessage.type, 7000)
                      missionLimitNotifiedRef.current = true
                    }
                  }
                  stopSection(index, false)
                })
                .catch((eventError) => {
                  if (!disposed) setError(eventError.message || 'Unable to update reading progress.')
                  activeSection.completePending = false
                  stopSection(index)
                })
            }, reading.section_dwell_seconds * 1000)
          })
          .catch((eventError) => {
            if (!disposed) setError(eventError.message || 'Unable to update reading progress.')
            stopSection(index, false)
          })
      }
    }, { threshold: 0.01 })

    for (const section of sections) observer.observe(section.element)

    const handleVisibilityChange = () => {
      if (document.visibilityState !== 'visible') {
        for (const index of activeSections.keys()) stopSection(index)
      }
    }
    document.addEventListener('visibilitychange', handleVisibilityChange)

    return () => {
      disposed = true
      observer.disconnect()
      document.removeEventListener('visibilitychange', handleVisibilityChange)
      for (const index of activeSections.keys()) stopSection(index)
    }
  }, [blogId, userId, reading, savedProgress])

  const progressPercent = getBlogReadingProgressPercent(completedSections, totalSections)
  return (
    <>
      <div ref={scrollTrackRef} aria-hidden="true" className="pointer-events-none fixed right-0 top-16 z-[49] h-[3px] bg-slate-500/20">
        <div
          ref={scrollProgressRef}
          className="h-full origin-left will-change-transform"
          style={{ backgroundColor: 'var(--primary-blue)', transform: 'scaleX(0)' }}
        />
      </div>
      <div className="space-y-4">
        {userId && (
          <section className="rounded-2xl border border-sky-100 bg-sky-50 p-4" aria-label="Blog reading progress" aria-busy={!reading && !error}>
            <div className="flex items-start gap-3">
              <BookOpenCheck className="mt-0.5 h-5 w-5 shrink-0 text-sky-700" aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-semibold text-slate-900">Reading progress</p>
                  <p className="text-sm font-bold text-sky-800">{progressPercent}%</p>
                </div>
                <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-sky-100" role="progressbar" aria-label="Blog reading progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progressPercent}>
                  <div className="h-full rounded-full bg-gradient-to-r from-sky-500 to-violet-500 transition-[width]" style={{ width: `${progressPercent}%` }} />
                </div>
                <p className="mt-2 text-xs text-slate-600">
                  {savedProgress?.alreadyAwarded
                    ? 'Reading rewards can be claimed once per blog.'
                    : reading
                    ? reading.enabled && reading.points > 0
                      ? `${progressPercent >= reading.completion_percent ? status || 'Reading goal reached. Checking reward eligibility…' : `Read ${reading.completion_percent}% to qualify for ${reading.points} points.`} Sections count after staying visible for ${reading.section_dwell_seconds} seconds.`
                      : 'Blog-reading rewards are currently turned off.'
                    : error
                      ? 'Reading progress is unavailable right now.'
                      : 'Loading reading rewards…'}
                </p>
                {status && <p className="mt-2 text-sm font-semibold text-emerald-700" role="status">{status}</p>}
                {error && <p className="mt-2 text-sm text-red-700" role="alert">{error}</p>}
              </div>
            </div>
          </section>
        )}
        <div ref={containerRef}>{children}</div>
      </div>
    </>
  )
}
