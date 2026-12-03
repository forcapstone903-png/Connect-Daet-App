'use client'

import { useEffect, useState } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { ChevronLeft, ChevronRight } from 'lucide-react'

export function SpotlightCarousel({ slides, label = 'Community highlights', variant = 'default' }) {
  const [activeIndex, setActiveIndex] = useState(0)
  const [paused, setPaused] = useState(false)

  useEffect(() => {
    if (slides.length < 2 || paused || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined

    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        setActiveIndex((current) => (current + 1) % slides.length)
      }
    }, 6500)

    return () => window.clearInterval(timer)
  }, [paused, slides.length])

  const visibleIndex = slides.length ? activeIndex % slides.length : 0

  const moveBy = (amount) => {
    setActiveIndex((current) => (current + amount + slides.length) % slides.length)
  }

  return (
    <section
      className={`dashboard-spotlight${variant === 'recommendation' ? ' dashboard-spotlight--recommendation' : ''}`}
      aria-label={label}
      aria-roledescription="carousel"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocusCapture={() => setPaused(true)}
      onBlurCapture={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setPaused(false)
      }}
    >
      <div className="dashboard-spotlight-viewport">
        <div
          className="dashboard-spotlight-track"
          style={{ transform: `translateX(-${visibleIndex * 100}%)` }}
          aria-live="off"
        >
          {slides.map((slide, index) => (
            <article
              key={slide.id}
              className="dashboard-spotlight-slide"
              aria-label={slide.eyebrow}
              aria-hidden={index !== visibleIndex}
            >
              <Image
                src={slide.image}
                alt=""
                fill
                sizes="(max-width: 767px) 100vw, (max-width: 1279px) 80vw, 900px"
                unoptimized
                className="dashboard-spotlight-image"
              />
              <div className="dashboard-spotlight-shade" aria-hidden="true" />
              <div className="dashboard-spotlight-content">
                <p className="dashboard-spotlight-eyebrow">{slide.eyebrow}</p>
                <h2>{slide.title}</h2>
                {slide.description ? <p className="dashboard-spotlight-description">{slide.description}</p> : null}
                <Link href={slide.href} className="dashboard-spotlight-action" tabIndex={index === visibleIndex ? 0 : -1}>
                  {slide.action}
                  <ChevronRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </div>
            </article>
          ))}
        </div>
      </div>

      {slides.length > 1 ? (
        <div
          className="dashboard-spotlight-controls"
          role="group"
          aria-label={variant === 'recommendation' ? 'Recommendation controls' : 'Spotlight controls'}
        >
          <button
            type="button"
            onClick={() => moveBy(-1)}
            aria-label={variant === 'recommendation' ? 'Previous recommendation' : 'Previous highlight'}
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          </button>
          {variant !== 'recommendation' ? slides.map((slide, index) => (
            <button
              key={slide.id}
              type="button"
              className={`dashboard-spotlight-dot${index === visibleIndex ? ' is-active' : ''}`}
              onClick={() => setActiveIndex(index)}
              aria-label={`Show ${slide.eyebrow}`}
              aria-current={index === visibleIndex ? 'true' : undefined}
            />
          )) : null}
          <button
            type="button"
            onClick={() => moveBy(1)}
            aria-label={variant === 'recommendation' ? 'Next recommendation' : 'Next highlight'}
          >
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      ) : null}
    </section>
  )
}

export default function DashboardSpotlight() {
  const [slides, setSlides] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    let isCurrent = true

    fetch('/info/api/user/dashboard-spotlight', {
      credentials: 'same-origin',
      cache: 'no-store',
      headers: { Accept: 'application/json' },
    })
      .then(async (response) => {
        const result = await response.json()
        if (!response.ok || !result.success || !Array.isArray(result.slides)) {
          throw new Error(result.message || 'Unable to load community highlights.')
        }
        return result.slides
      })
      .then((nextSlides) => {
        if (!isCurrent) return
        setSlides(nextSlides)
      })
      .catch((loadError) => {
        if (!isCurrent) return
        console.error('Dashboard spotlight load failed:', loadError)
        setError(loadError.message || 'Unable to load community highlights.')
      })
      .finally(() => {
        if (isCurrent) setLoading(false)
      })

    return () => {
      isCurrent = false
    }
  }, [reloadKey])

  if (loading) {
    return <div className="dashboard-spotlight-skeleton" aria-label="Loading community highlights" role="status" />
  }

  if (error) {
    return (
      <div className="dashboard-spotlight-error" role="alert">
        <span>{error}</span>
        <button
          type="button"
          onClick={() => {
            setLoading(true)
            setError('')
            setReloadKey((current) => current + 1)
          }}
        >
          Try again
        </button>
      </div>
    )
  }

  if (!slides.length) return null

  return <SpotlightCarousel slides={slides} />
}
