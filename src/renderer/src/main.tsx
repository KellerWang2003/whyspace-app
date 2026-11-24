import './styles/globals.css'

import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import { WebAnalytics } from './components/app/web-analytics'
import { platform } from './lib/platform'

// The overlay's own window (screens/overlay-window.tsx) is see-through, with no title bar
// (styles/globals.css, :root[data-overlay-window]).
if (platform.isOverlayWindow) document.documentElement.dataset.overlayWindow = ''
// The page makes room for its own title bar (styles/globals.css, :root[data-titlebar]).
else if (platform.titleBar) document.documentElement.dataset.titlebar = ''

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
    {platform.kind === 'web' && import.meta.env.PROD && <WebAnalytics />}
  </StrictMode>
)
