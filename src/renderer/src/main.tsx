import './styles/globals.css'

import { lazy, StrictMode, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import { coverUp, OpeningCover, savedSession } from './app/opening'
import { platform } from './lib/platform'

// The app arrives in a second, larger file. Until then, someone who was signed in here sees the painted skeleton of
// the page they're opening (app/opening.tsx), so there's something to look at while it downloads.
const App = lazy(() => import('./App'))
const WebAnalytics = lazy(() =>
  import('./components/app/web-analytics').then((m) => ({ default: m.WebAnalytics }))
)

// The overlay's own window (screens/overlay-window.tsx) is see-through, with no title bar
// (styles/globals.css, :root[data-overlay-window]).
if (platform.isOverlayWindow) document.documentElement.dataset.overlayWindow = ''
// The page makes room for its own title bar (styles/globals.css, :root[data-titlebar]).
else if (platform.titleBar) document.documentElement.dataset.titlebar = ''
if (!platform.isOverlayWindow && savedSession()) coverUp()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Suspense fallback={null}>
      <App />
    </Suspense>
    {platform.kind === 'web' && import.meta.env.PROD && (
      <Suspense fallback={null}>
        <WebAnalytics />
      </Suspense>
    )}
    <OpeningCover />
  </StrictMode>
)
