import { useEffect, useState } from 'react'
import { platform, type UpdateState } from './platform'

// The desktop app's version and its update (src/main/updates.ts), kept current. On the web it stays empty and
// nothing about updates shows.
export function useUpdates(): UpdateState {
  const [state, setState] = useState<UpdateState>({ version: '', status: 'none' })
  useEffect(() => {
    let live = true
    void platform.updates.state().then((s) => live && setState(s))
    const stop = platform.updates.onState(setState)
    return () => {
      live = false
      stop()
    }
  }, [])
  return state
}

// The dot on your face in the nav while an update waits for a restart (app/main-nav.tsx).
export function useUpdateReady(): boolean {
  const update = useUpdates()
  return platform.hasUpdates && update.status === 'ready'
}
