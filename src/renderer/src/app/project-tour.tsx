import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { openConnectTools } from '@/components/app/connect-tools-dialog'
import {
  endTour,
  nextTourStep,
  prevTourStep,
  RANK,
  TOUR,
  TOUR_STEPS,
  tourStep,
  useOnboarding,
  useTipTurn
} from './onboarding'
import { Hint } from './onboarding-hint'
import { LibraryLoop, TasksLoop } from './tour-loops'

// Your first project's walkthrough (Keller, Dec 9, app/onboarding.ts): right after you create it, three cards on its
// Home, one at a time, each beside what it's about in the nav: Tasks, then Artifacts and Decisions, then Threads
// (Keller, Dec 10), with example threads in the nav, so its card has no loop of its own. The other two have a small
// loop of how the thing behaves, since nobody reads. Back goes to the card before and Skip ends it (Keller, Dec 10).
// The last Next, Skip, or putting a card away ends it and opens Connect your AI tools, and then Start here shows.

const ends = (): void => {
  endTour()
  openConnectTools()
}

/** Finds what a card points at in the nav, which draws on its own. */
export function useNav(name: string | null): HTMLElement | null {
  const [found, setFound] = useState<{ name: string; el: HTMLElement } | null>(null)
  useEffect(() => {
    if (!name) return
    let frame = 0
    const look = (): void => {
      const el = document.querySelector<HTMLElement>(`[data-tour="${name}"]`)
      if (el) setFound({ name, el })
      else frame = requestAnimationFrame(look)
    }
    frame = requestAnimationFrame(look)
    return () => cancelAnimationFrame(frame)
  }, [name])
  return found && found.name === name ? found.el : null
}

export function ProjectTour({ project }: { project: string }) {
  useOnboarding()
  const step = tourStep(project)
  const show = useTipTurn('tour', step !== null, RANK.tour)
  const at = show && step !== null ? TOUR[step] : null
  const tasks = useNav(at === 'tasks' ? `tasks:${project}` : null)
  const library = useNav(at === 'library' ? `library:${project}` : null)
  const threads = useNav(at === 'threads' ? `threads:${project}` : null)
  const threadsHead = useNav(at === 'threads' ? `threads-head:${project}` : null)
  if (!show || step === null) return null
  const last = step + 1 >= TOUR_STEPS
  const card = {
    step: `${step + 1} of ${TOUR_STEPS}`,
    className: 'w-72',
    onDismiss: ends,
    actions: (
      <>
        {!last && (
          <Button size="sm" variant="ghost" onClick={ends}>
            Skip
          </Button>
        )}
        {step > 0 && (
          <Button size="sm" variant="ghost" onClick={prevTourStep}>
            Back
          </Button>
        )}
        <Button size="sm" variant="secondary" onClick={last ? ends : nextTourStep}>
          {last ? 'Done' : 'Next'}
        </Button>
      </>
    )
  }
  if (at === 'tasks')
    return (
      <Hint key="tasks" anchor={tasks} side="right" media={<TasksLoop />} {...card}>
        Keep track of your team’s tasks here.
      </Hint>
    )
  if (at === 'library')
    return (
      <Hint key="library" anchor={library} side="right" media={<LibraryLoop />} {...card}>
        Your team’s artifacts and decisions land here, straight from your AI tools.
      </Hint>
    )
  return (
    <Hint key="threads" anchor={threadsHead} litTo={threads} side="right" {...card}>
      Threads split a project into parts. Each has its own tasks, artifacts and decisions.
    </Hint>
  )
}
