import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import type { OverlayMode, OverlayState } from '../../../preload/overlay'
import { Kbd, KbdGroup } from '@/components/ui/kbd'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { platform } from '@/lib/platform'
import { cn } from '@/lib/utils'

// Settings › Overlay, in the desktop app only (Keller, Nov 23): where the overlay lives on this computer.
// Floating: a pill on the screen's edge. Menu bar: the Whyspace mark at the top of the screen. Off: nothing,
// though a clash still sends a notification. ⌘⇧Y opens and closes it from any app. The choice belongs to
// this computer (src/main/overlay/settings.ts) and switches right away.

const MODES: { value: OverlayMode; label: string }[] = [
  { value: 'floating', label: 'Floating' },
  { value: 'menubar', label: 'Menu bar' },
  { value: 'off', label: 'Off' }
]

export function OverlaySettings() {
  const [state, setState] = useState<OverlayState | null>(null)
  useEffect(() => {
    let live = true
    void platform.overlay.state().then((s) => live && setState(s))
    const deaf = platform.overlay.onState(setState)
    return () => {
      live = false
      deaf()
    }
  }, [])

  // Shows the choice at once, and goes back if it doesn't take.
  const pick = (mode: OverlayMode) => {
    if (!state || mode === state.mode) return
    const was = state
    setState({ ...state, mode })
    platform.overlay.setMode(mode).catch(() => {
      setState(was)
      toast.error('Couldn’t change the overlay. Try again.')
    })
  }

  return (
    <div className="flex flex-col gap-8">
      <RadioGroup
        value={state?.mode ?? null}
        onValueChange={(v) => pick(v as OverlayMode)}
        aria-label="Overlay"
        className="grid grid-cols-3 gap-3"
      >
        {MODES.map((m) => (
          <label
            key={m.value}
            htmlFor={`overlay-${m.value}`}
            className="flex cursor-pointer flex-col gap-2.5 rounded-xl border p-2 pb-3 transition-colors hover:bg-muted/40 has-[[data-checked]]:border-primary has-[[data-checked]]:ring-1 has-[[data-checked]]:ring-primary"
          >
            <ModePreview mode={m.value} />
            <span className="flex items-center gap-2 px-1">
              <RadioGroupItem id={`overlay-${m.value}`} value={m.value} />
              <span className="type-body">{m.label}</span>
            </span>
          </label>
        ))}
      </RadioGroup>
      {state && state.mode !== 'off' && (
        <div className="flex min-h-13 items-center justify-between gap-4 border-t border-(--hifi-hairline) pt-4">
          <span className="type-body">Open and close</span>
          {state.shortcut ? (
            <KbdGroup aria-label={platform.overlayShortcut.join(' ')}>
              {platform.overlayShortcut.map((k) => (
                <Kbd key={k}>{k}</Kbd>
              ))}
            </KbdGroup>
          ) : (
            <span className="text-sm text-muted-foreground">Another app uses this shortcut.</span>
          )}
        </div>
      )}
    </div>
  )
}

// A small screen for each choice: the menu bar on top, and where the overlay sits.
export function ModePreview({ mode, className }: { mode: OverlayMode; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn('relative block h-24 overflow-hidden rounded-sm bg-muted', className)}
    >
      <span className="absolute inset-x-0 top-0 h-2.5 bg-foreground/80" />
      {mode === 'floating' && (
        <span className="absolute top-1/2 right-1.5 h-8 w-3.5 -translate-y-1/2 rounded-full bg-layer ring-1 ring-(--hifi-hairline)" />
      )}
      {mode === 'menubar' && (
        <>
          <span className="absolute top-0.5 right-7 h-1.5 w-3 rounded-full bg-background/70" />
          <span className="absolute top-4 right-3 h-14 w-12 rounded-md bg-layer ring-1 ring-(--hifi-hairline)" />
        </>
      )}
    </span>
  )
}
