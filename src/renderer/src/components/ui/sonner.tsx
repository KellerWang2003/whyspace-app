import { useSyncExternalStore } from 'react'
import {
  CircleCheckIcon,
  InfoIcon,
  Loader2Icon,
  OctagonXIcon,
  TriangleAlertIcon
} from 'lucide-react'
import { Toaster as Sonner, type ToasterProps } from 'sonner'

// Room for a card that floats where toasts show, at the window's bottom right: a new project's start
// (app/project-start.tsx). While it's there, toasts stack above it instead of covering it. `px` is how far
// the card's top is from the window's bottom, and 0 once it's gone.
let lift = 0
const lifted = new Set<() => void>()
export function liftToasts(px: number) {
  if (px === lift) return
  lift = px
  lifted.forEach((l) => l())
}
const subscribe = (l: () => void) => {
  lifted.add(l)
  return () => {
    lifted.delete(l)
  }
}
// Sonner's own space between two toasts, so the card reads as one more in the stack.
const GAP = 14

const Toaster = ({ ...props }: ToasterProps) => {
  const up = useSyncExternalStore(subscribe, () => lift)
  return (
    <Sonner
      theme="light"
      position="bottom-right"
      className="toaster group"
      offset={up ? { bottom: up + GAP } : undefined}
      icons={{
        success: <CircleCheckIcon className="size-4" />,
        info: <InfoIcon className="size-4" />,
        warning: <TriangleAlertIcon className="size-4" />,
        error: <OctagonXIcon className="size-4" />,
        loading: <Loader2Icon className="size-4 animate-spin" />
      }}
      style={
        {
          '--normal-bg': 'var(--popover)',
          '--normal-text': 'var(--popover-foreground)',
          '--normal-border': 'var(--border)',
          '--border-radius': 'var(--radius)'
        } as React.CSSProperties
      }
      {...props}
    />
  )
}

export { Toaster }
