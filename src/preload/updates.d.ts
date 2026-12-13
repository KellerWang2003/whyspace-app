// Updates to the desktop app (src/main/updates.ts), as the screens reach them through window.api.updates and
// lib/platform.ts. Types only: the main process, the preload and the screens share them.

// Nothing to say (up to date, or not checked yet), looking for a new version, getting it, or got it and waiting
// for a restart. Only `ready` shows anywhere (the account menu and the dot on your face in the nav).
export type UpdateStatus = 'none' | 'checking' | 'downloading' | 'ready'

export type UpdateState = {
  // The version running now, like 1.0.0.
  version: string
  status: UpdateStatus
  // The version that's coming, while it downloads and once it's ready.
  next?: string
  // What's ready is a small update: new screens for the version running, with no number of its own. It only needs
  // Reload (src/main/screens/).
  small?: boolean
}

export type UpdatesApi = {
  state: () => Promise<UpdateState>
  onState: (listener: (state: UpdateState) => void) => () => void
  // Quits and opens the new version, or loads the windows again for a small update. Only does something while
  // `ready`.
  install: () => void
  // This page is up, so a small update that's new here can stay.
  alive: () => void
}
