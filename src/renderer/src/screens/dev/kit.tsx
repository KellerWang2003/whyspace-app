import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

// The Components screen's own pieces, drawn with the app's theme and type roles, so the page changes
// when the system does. Type and hairlines carry the layout; nothing here is decoration.

export function Section({
  id,
  title,
  children
}: {
  id: string
  title: string
  children: ReactNode
}) {
  return (
    <section
      id={id}
      aria-labelledby={`${id}-title`}
      className="scroll-mt-6 border-t border-foreground/80 pt-5 pb-20"
    >
      <header className="mb-10">
        <h2 id={`${id}-title`} className="type-title">
          {title}
        </h2>
      </header>
      <div className="flex flex-col divide-y">{children}</div>
    </section>
  )
}

// One kind of thing inside a section: its name in the margin, the specimens beside it.
export function Group({
  title,
  note,
  children,
  className
}: {
  title: string
  note?: ReactNode
  children: ReactNode
  className?: string
}) {
  return (
    <div className="grid gap-4 py-8 first:pt-0 last:pb-0 lg:grid-cols-[140px_minmax(0,1fr)] lg:gap-10">
      <div className="flex flex-col gap-1">
        <h3 className="type-label">{title}</h3>
        {note && <div className="type-caption text-muted-foreground">{note}</div>}
      </div>
      <div className={cn('min-w-0', className)}>{children}</div>
    </div>
  )
}

// A variable or class name, as you would type it.
export function Code({ children, className }: { children: ReactNode; className?: string }) {
  return <code className={cn('type-code text-muted-foreground', className)}>{children}</code>
}

// One specimen with its name under it, and an optional measurement.
export function Specimen({
  name,
  note,
  children,
  className
}: {
  name: ReactNode
  note?: ReactNode
  children: ReactNode
  className?: string
}) {
  return (
    <figure className="flex min-w-0 flex-col items-start gap-3">
      <div className={cn('flex min-h-10 items-center', className)}>{children}</div>
      <figcaption className="flex flex-col gap-0.5">
        <Code className="text-foreground">{name}</Code>
        {note && <span className="type-caption text-muted-foreground tabular-nums">{note}</span>}
      </figcaption>
    </figure>
  )
}

// Specimens side by side, wrapping on narrow screens.
export function Row({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn('flex flex-wrap items-start gap-x-10 gap-y-8', className)}>{children}</div>
  )
}

// Shown where a specimen needs the pilot workspace's data and there's none to show.
export function NoData() {
  return (
    <p className="type-caption text-muted-foreground">
      Needs a project with data. Sign in to the pilot workspace.
    </p>
  )
}
