import { StrictMode, Suspense, lazy } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
// Applies the remembered theme (data-theme on <html>) before the first render
import './theme/theme.js'
import App from './App.jsx'
import TimeframesGate from './components/common/TimeframesGate.jsx'

// `?guide=<file>` opens a page of the user guide (a Helper citation, in a new browser tab) instead of the app
const GuidePage = lazy(() => import('./components/helper/GuidePage.jsx'))
const guideFile = new URLSearchParams(window.location.search).get('guide')

createRoot(document.getElementById('root')).render(
  <StrictMode>
    {guideFile
      ? <Suspense fallback={null}><GuidePage file={guideFile} /></Suspense>
      : <TimeframesGate><App /></TimeframesGate>}
  </StrictMode>,
)
