import { useEffect, useState } from 'react'
import { inject } from '@vercel/analytics'
import { injectSpeedInsights } from '@vercel/speed-insights'
import * as Sentry from '@sentry/react'

const CONSENT_KEY = 'ka_analytics_consent_v1'
let analyticsInitialized = false

function readConsent() {
  try {
    const value = window.localStorage.getItem(CONSENT_KEY)
    return value === 'accepted' || value === 'rejected' ? value : null
  } catch (error) {
    console.error('Unable to read analytics preference:', error)
    return null
  }
}

function initializeOptionalAnalytics() {
  if (analyticsInitialized) return
  analyticsInitialized = true

  if (import.meta.env.VITE_SENTRY_DSN) {
    Sentry.init({
      dsn: import.meta.env.VITE_SENTRY_DSN,
      environment: import.meta.env.MODE,
      tracesSampleRate: 0.1,
    })
  }

  window.dataLayer = window.dataLayer || []
  window.gtag = function gtag() {
    window.dataLayer.push(arguments)
  }
  window.gtag('js', new Date())
  window.gtag('config', 'G-BRXYEY5FPP', { send_page_view: true })

  const googleTag = document.createElement('script')
  googleTag.async = true
  googleTag.src = 'https://www.googletagmanager.com/gtag/js?id=G-BRXYEY5FPP'
  document.head.appendChild(googleTag)

  window.clarity = window.clarity || function clarity() {
    (window.clarity.q = window.clarity.q || []).push(arguments)
  }
  const clarityScript = document.createElement('script')
  clarityScript.async = true
  clarityScript.src = 'https://www.clarity.ms/tag/wirplym049'
  document.head.appendChild(clarityScript)

  inject()
  injectSpeedInsights()

  const apolloScript = document.createElement('script')
  apolloScript.async = true
  apolloScript.defer = true
  apolloScript.src = `https://assets.apollo.io/micro/website-tracker/tracker.iife.js?nocache=${Date.now()}`
  apolloScript.onload = () => {
    window.trackingFunctions?.onLoad?.({ appId: '6a4f425ea0bd51001cb7b468' })
  }
  document.head.appendChild(apolloScript)
}

export default function AnalyticsConsent() {
  const [consent, setConsent] = useState(readConsent)
  const [settingsOpen, setSettingsOpen] = useState(() => (
    new URLSearchParams(window.location.search).get('cookie-settings') === '1'
  ))
  const [storageError, setStorageError] = useState('')

  useEffect(() => {
    const url = new URL(window.location.href)
    if (url.searchParams.get('cookie-settings') === '1') {
      url.searchParams.delete('cookie-settings')
      window.history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`)
    }

    const openSettings = () => setSettingsOpen(true)
    window.addEventListener('ka:open-analytics-settings', openSettings)
    return () => window.removeEventListener('ka:open-analytics-settings', openSettings)
  }, [])

  useEffect(() => {
    if (consent === 'accepted') initializeOptionalAnalytics()
  }, [consent])

  const choose = (choice) => {
    try {
      window.localStorage.setItem(CONSENT_KEY, choice)
      setStorageError('')
    } catch (error) {
      console.error('Unable to save analytics preference:', error)
      setStorageError('Your choice applies for this visit, but could not be saved for future visits.')
    }
    setConsent(choice)
    setSettingsOpen(false)
  }

  const showBanner = consent === null || settingsOpen

  return (
    <>
      <style>{`
        @media (max-width: 480px) {
          .ka-consent-banner { bottom: 8px !important; padding: 12px !important; }
          .ka-consent-copy { font-size: 12px !important; margin-bottom: 8px !important; }
          .ka-consent-actions { flex-wrap: nowrap !important; gap: 6px !important; }
          .ka-consent-actions button { flex: 1 1 0; min-width: 0; white-space: normal; font-size: 11px !important; padding: 8px !important; }
        }
      `}</style>
      {showBanner ? (
        <section
          className="ka-consent-banner"
          aria-label="Optional analytics preferences"
          style={{ position: 'fixed', zIndex: 100000, left: '50%', bottom: '16px', transform: 'translateX(-50%)', width: 'min(940px, calc(100% - 32px))', boxSizing: 'border-box', padding: '18px 20px', borderRadius: '14px', border: '1px solid rgba(148,163,184,0.35)', background: '#101827', color: '#f8fafc', boxShadow: '0 12px 40px rgba(0,0,0,0.35)', fontFamily: 'system-ui, sans-serif' }}
        >
          <p className="ka-consent-copy" style={{ margin: '0 0 12px', fontSize: '14px', lineHeight: 1.55 }}>
            Optional analytics (Google Analytics, Clarity, Vercel, Apollo, and Sentry) stay off unless you accept. Change your choice anytime in Cookie settings.
          </p>
          {storageError && <p role="alert" style={{ margin: '0 0 10px', color: '#fca5a5', fontSize: '12px' }}>{storageError}</p>}
          <div className="ka-consent-actions" style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center' }}>
            <button type="button" onClick={() => choose('accepted')} style={buttonStyle(true)}>Accept optional analytics</button>
            <button type="button" onClick={() => choose('rejected')} style={buttonStyle(false)}>Reject optional analytics</button>
            {settingsOpen && (
              <button type="button" onClick={() => setSettingsOpen(false)} style={buttonStyle(false)}>Close</button>
            )}
          </div>
        </section>
      ) : (
        <button
          type="button"
          onClick={() => setSettingsOpen(true)}
          style={{ position: 'fixed', zIndex: 9999, left: '12px', bottom: '12px', border: '1px solid rgba(148,163,184,0.35)', borderRadius: '8px', padding: '7px 10px', background: '#101827', color: '#cbd5e1', fontSize: '11px', cursor: 'pointer' }}
        >
          Cookie settings
        </button>
      )}
    </>
  )
}

function buttonStyle(primary) {
  return {
    border: primary ? '1px solid #00ffb4' : '1px solid rgba(203,213,225,0.35)',
    borderRadius: '8px',
    padding: '9px 12px',
    background: primary ? '#00ffb4' : 'transparent',
    color: primary ? '#07120f' : '#f8fafc',
    fontSize: '12px',
    fontWeight: 700,
    cursor: 'pointer',
  }
}
