import './styles/globals.css'

import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { DrivePick } from './screens/drive-pick'

// app.whyspace.app/drive-pick: Google's picker, on a page of its own (screens/drive-pick.tsx). It never loads the
// app: the one-time code in its address is all it needs.
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <DrivePick />
  </StrictMode>
)
