import './styles/globals.css'

import { lazy, StrictMode, Suspense, useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import { coverUp, OpeningCover, savedSession } from './app/opening'
import { platform } from './lib/platform'

// The app arrives in a second, larger file. Until then, someone who was signed in here sees the painted skeleton of
// the page they're opening (app/opening.tsx), so there's something to look at while it downloads.
const App = lazy(() => import('./App'))
const WebAnalytics = lazy(() =>
  import('./components/app/web-analytics').then((m) => ({ default: m.WebAnalytics }))
)

// Once the app has drawn, the desktop app hears that these screens work. New ones that never say so are put away for
// the ones the app came with (src/main/screens/).
function Alive() {
  useEffect(() => platform.updates.alive?.(), [])
  return null
}

// The overlay's own window (screens/overlay-window.tsx) is see-through, with no title bar
// (styles/globals.css, :root[data-overlay-window]).
if (platform.isOverlayWindow) document.documentElement.dataset.overlayWindow = ''
// The page makes room for its own title bar (styles/globals.css, :root[data-titlebar]).
else if (platform.titleBar) document.documentElement.dataset.titlebar = ''
// Sign out on whyspace.app opens app.whyspace.app/sign-out (lib/site-note.ts), which signs out and
// goes back to the site without drawing the app.
const signingOut = platform.kind === 'web' && location.pathname.replace(/\/+$/, '') === '/sign-out'
if (signingOut)
  void import('./lib/site-note').then(
    (m) => m.signOutForSite(),
    () => location.replace('https://www.whyspace.app/')
  )
if (!signingOut && !platform.isOverlayWindow && savedSession()) coverUp()
// Scrollbars that always take room, like Windows' (or a Mac set to always show them), are drawn slim and quiet
// (styles/globals.css, :root[data-scrollbars]). Where they only show while scrolling, the browser's own stay.
{
  const probe = document.createElement('div')
  probe.style.cssText = 'position:absolute;top:-999px;width:100px;height:100px;overflow:scroll'
  document.documentElement.append(probe)
  if (probe.offsetWidth - probe.clientWidth > 0) document.documentElement.dataset.scrollbars = ''
  probe.remove()
}

if (!signingOut)
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <Suspense fallback={null}>
        <App />
        <Alive />
      </Suspense>
      {platform.kind === 'web' && import.meta.env.PROD && (
        <Suspense fallback={null}>
          <WebAnalytics />
        </Suspense>
      )}
      <OpeningCover />
    </StrictMode>
  )
