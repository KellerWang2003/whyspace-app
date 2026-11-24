import { Notification } from 'electron'
import type { OverlayClash } from '../../preload/overlay'

// A clash when Floating isn't on (Menu bar or Off): a notification from the system. A click opens Whyspace on
// the clash. Each one is kept until it's clicked or closed, so its click still arrives.
const live = new Set<Notification>()

export function notifyClash(clash: OverlayClash, open: () => void): boolean {
  if (!Notification.isSupported()) return false
  const n = new Notification({ title: clash.title, body: clash.text })
  const drop = (): void => {
    live.delete(n)
  }
  n.on('click', () => {
    drop()
    open()
  })
  n.on('close', drop)
  n.on('failed', drop)
  live.add(n)
  n.show()
  return true
}
