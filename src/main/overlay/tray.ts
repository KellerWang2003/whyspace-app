import { nativeImage, Tray, type NativeImage } from 'electron'
import icon from '../../../resources/icon.png?asset'
// The Whyspace mark for the macOS menu bar, black on clear, with trayTemplate@2x.png beside it for Retina
// screens. "Template" tells macOS to tint it for a light or dark menu bar.
import macMark from '../../../resources/trayTemplate.png?asset'
import type { OverlayStatus } from '../../preload/overlay'

// Menu bar mode: the Whyspace mark with how many things wait beside it.
// A click opens the panel under it (src/main/overlay/index.ts).

const isMac = process.platform === 'darwin'

function markImage(): NativeImage {
  if (!isMac) return nativeImage.createFromPath(icon).resize({ width: 16, height: 16 })
  const image = nativeImage.createFromPath(macMark)
  image.setTemplateImage(true)
  return image
}

export function createTray(onClick: () => void): Tray {
  const tray = new Tray(markImage())
  tray.setToolTip('Whyspace')
  tray.on('click', onClick)
  return tray
}

// What shows beside the mark: the count, or nothing when nothing waits or no one is signed in. A clash counts
// like anything else (Nov 25: no clash mark).
export function showStatus(tray: Tray, { signedIn, count }: OverlayStatus): void {
  const text = !signedIn ? '' : count > 99 ? '99+' : count > 0 ? String(count) : ''
  if (isMac) tray.setTitle(text, { fontType: 'monospacedDigit' })
  tray.setToolTip(text ? `Whyspace · ${text}` : 'Whyspace')
}
