// Stands in for sonner until Keller answers (see README.md). A small toaster with the same calls the
// screens use: toast("Link copied") and toast("Removed", { action: { label: "Undo", onClick } }).
// Like sonner, a toast with an id replaces the one already showing with that id.
import { useEffect, useSyncExternalStore, type CSSProperties, type ReactNode } from 'react'

type Action = { label: string; onClick: () => void }
type Options = { id?: string | number; description?: ReactNode; action?: Action; duration?: number }
type Item = Options & { id: string | number; message: ReactNode }

let items: Item[] = []
let next = 1
const listeners = new Set<() => void>()
const emit = (): void => listeners.forEach((l) => l())

function dismiss(id?: string | number): void {
  items = id === undefined ? [] : items.filter((t) => t.id !== id)
  emit()
}

function show(message: ReactNode, options: Options = {}): string | number {
  const id = options.id ?? next++
  items = [...items.filter((t) => t.id !== id).slice(-2), { ...options, id, message }]
  emit()
  return id
}

export const toast = Object.assign(show, {
  success: show,
  info: show,
  warning: show,
  error: show,
  message: show,
  dismiss
})

export type ToasterProps = {
  theme?: 'light' | 'dark' | 'system'
  position?:
    'bottom-right' | 'bottom-left' | 'top-right' | 'top-left' | 'bottom-center' | 'top-center'
  className?: string
  icons?: Record<string, ReactNode>
  style?: CSSProperties
}

function Toast({ item }: { item: Item }): React.JSX.Element {
  useEffect(() => {
    const timer = window.setTimeout(() => dismiss(item.id), item.duration ?? 4000)
    return () => window.clearTimeout(timer)
  }, [item.id, item.duration])
  return (
    <li
      role="status"
      className="flex min-w-72 items-center gap-3 rounded-2xl bg-popover px-4 py-3 text-sm text-popover-foreground ring-1 ring-black/[0.07]"
    >
      <div className="min-w-0 flex-1">
        <div>{item.message}</div>
        {item.description && <div className="text-muted-foreground">{item.description}</div>}
      </div>
      {item.action && (
        <button
          type="button"
          className="shrink-0 rounded-lg px-2 py-1 font-medium hover:bg-foreground/5"
          onClick={() => {
            item.action?.onClick()
            dismiss(item.id)
          }}
        >
          {item.action.label}
        </button>
      )}
    </li>
  )
}

export function Toaster({ className, style }: ToasterProps): React.JSX.Element {
  const list = useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => items
  )
  return (
    <ol
      aria-live="polite"
      className={`fixed right-4 bottom-4 z-[100] flex flex-col items-end gap-2 ${className ?? ''}`}
      style={style}
    >
      {list.map((item) => (
        <Toast key={item.id} item={item} />
      ))}
    </ol>
  )
}
