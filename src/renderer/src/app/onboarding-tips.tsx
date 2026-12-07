import { useEffect } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { useDataVersion, type Project } from '@/lib/workspace'
import { useLibrary } from './library-state'
import {
  firstDecisionLanded,
  markSeen,
  RANK,
  startHereOver,
  startOnboarding,
  useTipTurn
} from './onboarding'
import { Hint } from './onboarding-hint'

// The one-time tips that sit beside the page (Keller, Dec 6, app/onboarding.ts). The nav's swipe tips and the
// overview's first visit are in app/active-nav.tsx.

/** Under Decisions and artifacts, right after Start here is over: where a project's decisions and artifacts live,
 * and that working in your AI tools fills it. It goes on Got it, or once the panel opens. */
export function DecisionsHint({
  project,
  anchor
}: {
  project: Project
  anchor: HTMLElement | null
}) {
  const { open } = useLibrary()
  const show = useTipTurn(
    'decisions',
    !project.archived && startHereOver() && !open,
    RANK.decisions
  )
  // Opening the panel is what the hint is about, so it's done, shown or not.
  useEffect(() => {
    if (open) markSeen('decisions')
  }, [open])
  if (!show) return null
  return (
    <Hint
      anchor={anchor}
      align="end"
      className="w-72"
      onDismiss={() => markSeen('decisions')}
      actions={
        <Button size="sm" variant="secondary" onClick={() => markSeen('decisions')}>
          Got it
        </Button>
      }
    >
      This project’s decisions and artifacts live here. Just work on your project in your AI tools,
      and they’ll show up.
    </Hint>
  )
}

/** On All projects, the first time it lists a project: Pin puts it in your nav. New projects start pinned, so it's
 * where you'd unpin one too. Pinning or unpinning ends it. */
export function PinTip({ anchor }: { anchor: HTMLElement | null }) {
  const show = useTipTurn('pin', true, RANK.pin)
  if (!show) return null
  return (
    <Hint
      anchor={anchor}
      align="end"
      onDismiss={() => markSeen('pin')}
      actions={
        <Button size="sm" variant="secondary" onClick={() => markSeen('pin')}>
          Got it
        </Button>
      }
    >
      Pin a project so it shows up in your nav.
    </Hint>
  )
}

/** Starts your onboarding once Whyspace has loaded for you, and says so when your first decision lands, however it
 * was logged: in Whyspace, by your Bobbin or by an AI tool. */
export function OnboardingListener() {
  const version = useDataVersion()
  useEffect(() => {
    startOnboarding()
    if (firstDecisionLanded())
      toast('Your first decision is in. Your team and their AI tools can see it.')
  }, [version])
  return null
}
