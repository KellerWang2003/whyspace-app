import { app } from 'electron'

// Whether the app is on its way out. Windows that only hide when you close them (the overlay's) close for real
// then. Quitting to install an update closes every window before the app hears it's quitting, so ./updates says
// so first.
let quitting = false
app.on('before-quit', () => {
  quitting = true
})

export const isQuitting = (): boolean => quitting
export function markQuitting(): void {
  quitting = true
}
