import { useSyncExternalStore } from 'react'
import { CircleCheckIcon, InfoIcon, OctagonXIcon, TriangleAlertIcon } from 'lucide-react'
import { Toaster as Sonner, type ToasterProps } from 'sonner'
import { ThinkingLoop } from '@/components/brand/ribbons'

// Room for a card that floats where toasts show, at the window's bottom right: a new project's start
// (app/project-start.tsx). While it's there, toasts sit above it at its width and on its right edge, so the two
// read as one column (Keller, Nov 24). `bottom` is how far the card's top is from the window's bottom, `right`
// how far its right edge is from the window's right, and `width` its width; null once it's gone.
export type ToastRoom = { bottom: number; right: number; width: number }
let room: ToastRoom | null = null
const lifted = new Set<() => void>()
export function liftToasts(next: ToastRoom | null) {
  const same =
    next && room
      ? next.bottom === room.bottom && next.right === room.right && next.width === room.width
      : next === room
  if (same) return
  room = next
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
  const up = useSyncExternalStore(subscribe, () => room)
  return (
    <Sonner
      theme="light"
      position="bottom-right"
      className="toaster group"
      offset={up ? { bottom: up.bottom + GAP, right: up.right } : undefined}
      icons={{
        success: <CircleCheckIcon className="size-4" />,
        info: <InfoIcon className="size-4" />,
        warning: <TriangleAlertIcon className="size-4" />,
        error: <OctagonXIcon className="size-4" />,
        // A small wait keeps the thread loop, not a spinner (Keller, Dec 2).
        loading: <ThinkingLoop className="-my-1 h-4 w-7 shrink-0" />
      }}
      style={
        {
          '--normal-bg': 'var(--popover)',
          '--normal-text': 'var(--popover-foreground)',
          '--normal-border': 'var(--border)',
          '--border-radius': 'var(--radius)',
          ...(up && { '--width': `${up.width}px` })
        } as React.CSSProperties
      }
      {...props}
    />
  )
}

export { Toaster }
