import { ElectronAPI } from '@electron-toolkit/preload'
import type { OverlayApi } from './overlay'
import type { UpdatesApi } from './updates'

declare global {
  interface Window {
    electron: ElectronAPI
    // Only in the desktop app. Screens reach it through lib/platform.ts, which the web app answers too.
    api: {
      overlay: OverlayApi
      wheel: { watch: (on: boolean) => void; onEvent: (listener: () => void) => () => void }
      links?: {
        take: () => Promise<string[]>
        onLink: (listener: (url: string) => void) => () => void
      }
      updates?: UpdatesApi
    }
  }
}
