import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { openConnectTools } from '@/components/app/connect-tools-dialog'
import {
  endTour,
  nextTourStep,
  RANK,
  TOUR_STEPS,
  tourStep,
  useOnboarding,
  useTipTurn
} from './onboarding'
import { Hint } from './onboarding-hint'
import { LibraryLoop, TasksLoop, ThreadsLoop } from './tour-loops'

// Your first project's walkthrough (Keller, Dec 9, app/onboarding.ts): right after you create it, three cards on its
// Home, one at a time. Decisions and artifacts, beside its button; threads, with example threads in the nav; and
// tasks, beside Tasks in the nav. Each has a small loop of how the thing behaves, since nobody reads, and only Next:
// nothing has to be done there. The last Next, or putting a card away, ends it and opens Connect your AI tools, and
// then Start here shows.

const ends = (): void => {
  endTour()
  openConnectTools()
}

/** Finds what a card points at in the nav, which draws on its own. */
function useNav(name: string | null): HTMLElement | null {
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

export function ProjectTour({
  project,
  library
}: {
  project: string
  library: HTMLElement | null
}) {
  useOnboarding()
  const step = tourStep(project)
  const show = useTipTurn('tour', step !== null, RANK.tour)
  const threads = useNav(show && step === 1 ? `threads:${project}` : null)
  const threadsHead = useNav(show && step === 1 ? `threads-head:${project}` : null)
  const tasks = useNav(show && step === 2 ? `tasks:${project}` : null)
  if (!show || step === null) return null
  const last = step + 1 >= TOUR_STEPS
  const card = {
    step: `${step + 1} of ${TOUR_STEPS}`,
    className: 'w-72',
    onDismiss: ends,
    actions: (
      <Button size="sm" variant="secondary" onClick={last ? ends : nextTourStep}>
        Next
      </Button>
    )
  }
  if (step === 0)
    return (
      <Hint key="library" anchor={library} align="end" media={<LibraryLoop />} {...card}>
        Everything your team decides and makes is saved here. Work in your AI tools and it shows up.
      </Hint>
    )
  if (step === 1)
    return (
      <Hint
        key="threads"
        anchor={threadsHead}
        litTo={threads}
        side="right"
        media={<ThreadsLoop />}
        {...card}
      >
        Threads split your project into parts, like these. Each keeps its own tasks, decisions and
        artifacts.
      </Hint>
    )
  return (
    <Hint key="tasks" anchor={tasks} side="right" media={<TasksLoop />} {...card}>
      Create tasks here and assign them to your team. Their AI tools keep them up to date.
    </Hint>
  )
}
