import { useEffect, useId, useRef, useState } from 'react'
import { Check, Plus, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle
} from '@/components/ui/empty'
import { Illo } from '@/components/brand/illo/pieces'
import { navigate } from '@/lib/router'
import { useStore } from '@/lib/store'
import { cn } from '@/lib/utils'
import { ME, WORKSPACE, useDataVersion, type Project } from '@/lib/workspace'
import { isNewToMe, useSeen as useMarkedSeen } from './caught-model'
import {
  endStartHere,
  pressedConnect,
  skipInvite,
  startHereOpen,
  startSteps,
  touring,
  useOnboarding,
  type Step
} from './onboarding'
import { ProjectStart, closeStart, useConnected } from './project-start'
import { NewThreadDialog } from './thread-ui'
import { usePutAway } from './where-it-stands'

// Start here (Keller, Dec 6, app/onboarding.ts): one checklist for the whole app, at the top of the side column on a
// project's Home, above Events (Keller, Dec 8: it sat at the bottom right and covered Who's on what). Create a project
// starts ticked, then Connect your AI tools first (the connect flow shows the prompt to copy, so Start here doesn't),
// Add a thread, and Invite your team, which someone working alone can skip. Someone who joined the workspace gets
// their own steps instead: Connect your AI tools, Catch up on the project and Pin your projects. Each step ticks itself
// off as you do it, wherever you do it. It goes once every step is done or you close it, and the decisions hint
// follows. Quick start shows on new projects after that, at the bottom right, as before.

/** The card at the bottom right of a project's Home: Quick start, once Start here is over. */
export function ProjectCorner({ project }: { project: Project }) {
  useOnboarding()
  if (startHereOpen() && !project.archived) return null
  return <ProjectStart project={project} />
}

/** Start here, at the top of a project's side column while it's open. */
export function StartHereSide({ project, className }: { project: Project; className?: string }) {
  useOnboarding()
  // It waits for your first project's walkthrough to end (Keller, Dec 9, app/project-tour.tsx).
  if (!startHereOpen() || project.archived || touring()) return null
  return <StartHere project={project} className={className} />
}

function StartHere({ project, className }: { project: Project; className?: string }) {
  useDataVersion()
  useMarkedSeen()
  const away = usePutAway()
  const { current, setInviteOpen } = useStore()
  const connected = useConnected()
  const [adding, setAdding] = useState(false)
  const [leaving, setLeaving] = useState(false)
  // Whether it showed with a step still to do, so finishing it here closes this project's Quick start too.
  const showed = useRef(false)
  // Someone who joined the workspace, rather than the one who made it.
  const joined =
    !!WORKSPACE.ownerId && WORKSPACE.ownerId !== ME.id
      ? { project: project.name, caughtUp: !isNewToMe(project.id) || project.id in away }
      : undefined
  const steps = connected === null ? null : startSteps(connected, !current?.limited, joined)
  const done = !!steps && steps.every((s) => s.done)
  const showing = !!steps && !done
  useEffect(() => {
    if (showing) showed.current = true
    if (!done) return
    // Every step done: the checklist goes, and the decisions hint comes. Done before it ever showed, it just goes.
    if (showed.current) closeStart(project.id)
    endStartHere('done')
  }, [showing, done, project.id])
  if (!steps || done) return null
  const close = () => {
    setLeaving(true)
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    window.setTimeout(() => endStartHere('closed'), still ? 0 : 130)
  }
  const act = (step: Step) => {
    if (step.id === 'connect') {
      pressedConnect()
      navigate('/settings/connectors')
    } else if (step.id === 'thread') setAdding(true)
    else if (step.id === 'invite') setInviteOpen(true)
    else if (step.id === 'catch-up')
      document
        .getElementById('where-it-stands')
        ?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    else if (step.id === 'pin') navigate('/projects')
  }
  return (
    <div className={className}>
      <StartHereCard
        steps={steps}
        onAct={act}
        onSkip={skipInvite}
        onClose={close}
        className={cn('w-full', leaving ? 'hifi-fade-out' : 'hifi-rise')}
      />
      <NewThreadDialog projectId={project.id} open={adding} onOpenChange={setAdding} />
    </div>
  )
}

const ACTION: Partial<Record<Step['id'], string>> = {
  connect: 'Connect',
  thread: 'Add',
  invite: 'Invite',
  'catch-up': 'Open',
  pin: 'Pin'
}

/** The checklist itself, in Quick start's look: the gray tray's edge around a paper card. Only the next step to do has
 * its button. */
export function StartHereCard({
  steps,
  onAct,
  onSkip,
  onClose,
  className
}: {
  steps: Step[]
  onAct?: (step: Step) => void
  onSkip?: () => void
  onClose?: () => void
  className?: string
}) {
  const title = useId()
  const next = steps.find((s) => !s.done)
  return (
    <section
      aria-labelledby={title}
      className={cn('w-74 rounded-tray bg-tray p-(--tray-pad)', className)}
    >
      <div className="flex flex-col gap-3 rounded-tray-inner bg-background p-4">
        <div className="flex items-center justify-between gap-2">
          <h2 id={title} className="type-label text-muted-foreground">
            Start here
          </h2>
          <span className="flex items-center gap-1">
            <span className="text-xs text-muted-foreground tabular-nums">
              {steps.filter((s) => s.done).length} of {steps.length}
            </span>
            <Button
              variant="ghost"
              size="icon-sm"
              className="-my-2 -mr-2 shrink-0 text-muted-foreground"
              aria-label="Close"
              onClick={onClose}
            >
              <X />
            </Button>
          </span>
        </div>
        <ul className="flex flex-col gap-1">
          {steps.map((step) => {
            const now = step === next
            return (
              <li key={step.id} className="flex h-8 items-center gap-2.5 text-sm">
                <StepMark state={step.done ? 'done' : now ? 'now' : 'next'} />
                <span
                  className={cn(
                    'min-w-0 flex-1 truncate',
                    step.done && 'text-muted-foreground line-through',
                    now && 'font-medium'
                  )}
                >
                  {step.label}
                </span>
                {now && step.id === 'invite' && (
                  <Button
                    size="xs"
                    variant="ghost"
                    className="text-muted-foreground"
                    onClick={onSkip}
                  >
                    Skip
                  </Button>
                )}
                {now && ACTION[step.id] && (
                  <Button size="xs" variant="secondary" onClick={() => onAct?.(step)}>
                    {ACTION[step.id]}
                  </Button>
                )}
              </li>
            )
          })}
        </ul>
      </div>
    </section>
  )
}

// A step's mark: a Forest check once it's done, a ring while it's next, a fainter ring after.
function StepMark({ state }: { state: 'done' | 'now' | 'next' }) {
  if (state === 'done')
    return (
      <span className="flex size-4 shrink-0 items-center justify-center rounded-full bg-forest text-primary-foreground">
        <Check className="size-2.5" strokeWidth={3} />
      </span>
    )
  return (
    <span
      aria-hidden
      className={cn(
        'size-4 shrink-0 rounded-full ring-[1.5px] ring-inset',
        state === 'now' ? 'ring-foreground/50' : 'ring-foreground/20'
      )}
    />
  )
}

/** A project's Home before it has a thread (Keller, Dec 6): what a thread is, in one line, and one button to make the
 * first. Ideas for its name wait in the New thread pop-up, so Home stays quiet. */
export function FirstThread({ project }: { project: Project }) {
  const [adding, setAdding] = useState(false)
  return (
    <Empty className="flex-none border border-dashed py-14">
      <EmptyHeader>
        <Illo name="new-project" className="h-24" />
        <EmptyTitle>Add your first thread</EmptyTitle>
        <EmptyDescription className="max-w-sm text-balance">
          A thread is one part of the project, like Research or Design. Its decisions, artifacts and
          tasks stay together.
        </EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Button onClick={() => setAdding(true)}>
          <Plus />
          New thread
        </Button>
      </EmptyContent>
      <NewThreadDialog projectId={project.id} open={adding} onOpenChange={setAdding} />
    </Empty>
  )
}
