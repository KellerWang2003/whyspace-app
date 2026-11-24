import { app } from 'electron'
import { readFileSync, writeFileSync } from 'fs'
import { join } from 'path'
import type { OverlayMode } from '../../preload/overlay'

// Settings › Overlay and where the pill was left, in a small file in the app's own folder. They belong to this
// computer, so they aren't saved to Whyspace or synced.
export type OverlaySettings = {
  mode: OverlayMode
  // The pill's edge, and where along it: its middle, from the top of the screen (0) to the bottom (1).
  side: 'left' | 'right'
  y: number
  // The screen it was left on.
  display?: number
}

// Floating is the default for new people, since the menu bar can hide its mark.
const DEFAULT: OverlaySettings = { mode: 'floating', side: 'right', y: 0.5 }
const MODES: OverlayMode[] = ['floating', 'menubar', 'off']

const file = (): string => join(app.getPath('userData'), 'overlay.json')

let settings: OverlaySettings | null = null

export function overlaySettings(): OverlaySettings {
  if (settings) return settings
  try {
    const saved = JSON.parse(readFileSync(file(), 'utf8')) as Partial<OverlaySettings>
    settings = {
      mode: MODES.includes(saved.mode as OverlayMode) ? (saved.mode as OverlayMode) : DEFAULT.mode,
      side: saved.side === 'left' ? 'left' : 'right',
      y: typeof saved.y === 'number' && saved.y >= 0 && saved.y <= 1 ? saved.y : DEFAULT.y,
      display: typeof saved.display === 'number' ? saved.display : undefined
    }
  } catch {
    // No file yet, or one that can't be read: start from the defaults.
    settings = { ...DEFAULT }
  }
  return settings
}

export function saveOverlaySettings(patch: Partial<OverlaySettings>): OverlaySettings {
  settings = { ...overlaySettings(), ...patch }
  try {
    writeFileSync(file(), JSON.stringify(settings))
  } catch (e) {
    // The choice still holds until the app quits.
    console.error('Could not save the overlay settings', e)
  }
  return settings
}
