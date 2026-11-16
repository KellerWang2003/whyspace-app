import './styles/globals.css'

import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import { platform } from './lib/platform'

// The page makes room for its own title bar (styles/globals.css, :root[data-titlebar]).
if (platform.titleBar) document.documentElement.dataset.titlebar = ''

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
)
