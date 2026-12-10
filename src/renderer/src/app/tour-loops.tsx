import { useEffect, useState, type ReactNode } from 'react'
import { Circle, CircleCheckBig, FileText } from 'lucide-react'
import { PersonAvatar } from '@/components/app/person'
import { Teammate } from '@/app/overview-examples'
import { StatusIcon } from '@/components/app/status-badge'
import { ToolLogo } from '@/components/app/tool-logo'
import { pigmentOf } from '@/app/hifi-model'
import { SUGGESTED_THREADS, ThreadIcon } from '@/app/thread-ui'
import { ME } from '@/lib/workspace'
import { cn } from '@/lib/utils'

// The small loops in your first project's walkthrough (Keller, Dec 9, app/project-tour.tsx): nobody reads, so each card
// shows how the thing behaves. Every loop runs on one clock of LOOP ms: things come in one by one, hold, and all go
// together before it starts again. With reduced motion each holds still on its last picture.

const LOOP = 4800
// Where in the loop everything goes again, as a share of it.
const OUT = 0.92

const still = (): boolean => window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** Where the loop is, from 0 to 1. */
export function useLoop(): number {
  const [t, setT] = useState(() => (still() ? OUT - 0.01 : 0))
  useEffect(() => {
    if (still()) return
    const start = performance.now()
    const every = window.setInterval(() => setT(((performance.now() - start) % LOOP) / LOOP), 50)
    return () => window.clearInterval(every)
  }, [])
  return t
}

/** Shows its children from `at` in the loop until it starts again, sliding in a little. */
export function Appear({
  t,
  at,
  from = 'above',
  className,
  children
}: {
  t: number
  at: number
  from?: 'above' | 'right'
  className?: string
  children: ReactNode
}) {
  const on = t >= at && t < OUT
  return (
    <div
      className={cn(
        'transition-[opacity,translate] duration-300 ease-out motion-reduce:transition-none',
        on
          ? 'translate-0 opacity-100'
          : from === 'right'
            ? 'translate-x-1.5 opacity-0'
            : '-translate-y-1.5 opacity-0',
        className
      )}
    >
      {children}
    </div>
  )
}

/** The gray stage at the top of a walkthrough card that a loop plays on. */
function Stage({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <div
      aria-hidden
      className={cn('relative h-32 overflow-hidden rounded-tour-media bg-tray', className)}
    >
      {children}
    </div>
  )
}

const ROW = 'flex h-7 items-center gap-2 rounded-md px-2 text-xs'

/** Artifacts and decisions: your AI tool saves a doc and logs two decisions, and they land in the panel. */
export function LibraryLoop() {
  const t = useLoop()
  const row = (at: number, icon: ReactNode, label: string) => (
    <Appear t={t} at={at} className="flex h-6 items-center gap-1.5 px-1 text-xs">
      {icon}
      <span className="truncate">{label}</span>
    </Appear>
  )
  return (
    <Stage className="flex items-center gap-3 px-3">
      <div className="flex w-16 shrink-0 flex-col items-center gap-1.5">
        <span className="flex size-9 items-center justify-center rounded-xl bg-background">
          <ToolLogo tool="Claude" className="size-5" />
        </span>
        <span className="text-center text-xs leading-tight text-muted-foreground">
          Your AI tool
        </span>
      </div>
      <div className="flex h-26 min-w-0 flex-1 flex-col gap-0.5 rounded-lg bg-background p-2">
        <div className="mb-0.5 flex items-center gap-3 border-b px-1 pb-1 text-xs text-muted-foreground">
          <span className="text-foreground">Artifacts</span>
          <span>Decisions</span>
        </div>
        {row(0.25, <FileText className="size-3 shrink-0 text-muted-foreground" />, 'Launch plan')}
        {row(0.5, <StatusIcon status="decided" className="size-3 shrink-0" />, 'Launch on March 4')}
        {row(
          0.75,
          <StatusIcon status="decided" className="size-3 shrink-0" />,
          'Use blue on the end card'
        )}
      </div>
    </Stage>
  )
}

/** Tasks: they're handed to teammates, and one is ticked off. */
export function TasksLoop() {
  const t = useLoop()
  const done = t >= 0.7 && t < OUT
  const who = (face: ReactNode, at: number) => (
    <Appear t={t} at={at} from="right" className="ml-auto">
      {face}
    </Appear>
  )
  return (
    <Stage className="px-3 py-3">
      <div className="flex flex-col gap-0.5 rounded-lg bg-background p-1.5">
        <div className={ROW}>
          {done ? (
            <CircleCheckBig className="size-3.5 shrink-0 text-foreground" />
          ) : (
            <Circle className="size-3.5 shrink-0 text-muted-foreground" />
          )}
          <span className={cn('transition-colors', done && 'text-muted-foreground line-through')}>
            Book the venue
          </span>
          {who(<Teammate who="maya" className="size-5" />, 0.2)}
        </div>
        <div className={ROW}>
          <Circle className="size-3.5 shrink-0 text-muted-foreground" />
          <span>Draft the email</span>
          {who(<Teammate who="sam" className="size-5" />, 0.35)}
        </div>
        <div className={ROW}>
          <Circle className="size-3.5 shrink-0 text-muted-foreground" />
          <span>Pick the launch date</span>
          {who(<PersonAvatar id={ME.id} className="size-5" />, 0.5)}
        </div>
      </div>
    </Stage>
  )
}

/** Threads: one opens, and its own task, decision and artifact come in. */
export function ThreadsLoop() {
  const t = useLoop()
  const open = t >= 0.12 && t < OUT
  const item = (at: number, icon: ReactNode, label: string) => (
    <Appear t={t} at={at} className="flex h-6 items-center gap-1.5 px-1 text-xs">
      {icon}
      <span className="truncate">{label}</span>
    </Appear>
  )
  return (
    <Stage className="flex items-center gap-2 px-3">
      <div className="flex w-24 shrink-0 flex-col gap-0.5">
        {SUGGESTED_THREADS.map((x, i) => (
          <div
            key={x.name}
            className={cn(
              'flex h-7 items-center gap-1.5 rounded-md px-1.5 text-xs transition-colors',
              i === 0 && open && 'bg-background'
            )}
          >
            <ThreadIcon
              thread={{ icon: x.icon, part: x.name }}
              className="size-3.5 shrink-0"
              style={{ color: pigmentOf(x) }}
            />
            <span className="truncate">{x.name}</span>
          </div>
        ))}
      </div>
      <div className="flex h-26 min-w-0 flex-1 flex-col gap-0.5 rounded-lg bg-background p-2">
        <div className="mb-0.5 border-b px-1 pb-1 text-xs text-muted-foreground">
          {SUGGESTED_THREADS[0].name}
        </div>
        {item(
          0.3,
          <Circle className="size-3 shrink-0 text-muted-foreground" />,
          'Interview 5 users'
        )}
        {item(
          0.5,
          <StatusIcon status="decided" className="size-3 shrink-0" />,
          'Talk to teachers first'
        )}
        {item(
          0.7,
          <FileText className="size-3 shrink-0 text-muted-foreground" />,
          'Interview notes'
        )}
      </div>
    </Stage>
  )
}
