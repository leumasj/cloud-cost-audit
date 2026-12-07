import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App.jsx'
import AnalyticsConsent from './AnalyticsConsent.jsx'
import ErrorBoundary from './ErrorBoundary.jsx'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <ErrorBoundary>
      <>
        <App />
        <AnalyticsConsent />
      </>
    </ErrorBoundary>
  </StrictMode>,
)
