import { useEffect } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { useDataVersion, type Project } from '@/lib/workspace'
import { useRoute } from '@/lib/router'
import {
  firstDecisionLanded,
  markSeen,
  RANK,
  startHereOver,
  startOnboarding,
  useTipTurn
} from './onboarding'
import { Hint } from './onboarding-hint'
import { useNav } from './project-tour'

// The one-time tips that sit beside the page (Keller, Dec 6, app/onboarding.ts). The nav's swipe tips and the
// overview's first visit are in app/active-nav.tsx.

/** Beside the nav's Artifacts and Decisions, right after Start here is over: where a project's artifacts and decisions
 * live, and that working in your AI tools fills them. It goes on Got it, or once you open either page. */
export function DecisionsHint({ project }: { project: Project }) {
  const route = useRoute()
  const open = route[0] === 'p' && (route[2] === 'artifacts' || route[2] === 'decisions')
  const show = useTipTurn(
    'decisions',
    !project.archived && startHereOver() && !open,
    RANK.decisions
  )
  const anchor = useNav(show ? `library:${project.id}` : null)
  // Opening them is what the hint is about, so it's done, shown or not.
  useEffect(() => {
    if (open) markSeen('decisions')
  }, [open])
  if (!show) return null
  return (
    <Hint
      anchor={anchor}
      side="right"
      className="w-72"
      onDismiss={() => markSeen('decisions')}
      actions={
        <Button size="sm" variant="secondary" onClick={() => markSeen('decisions')}>
          Got it
        </Button>
      }
    >
      Your artifacts and decisions land here as you work in your AI tools.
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
      Pin a project to keep it in your nav.
    </Hint>
  )
}

/** Starts your onboarding once Whyspace has loaded for you, and says so when your first decision lands, however it
 * was logged: in Whyspace, by your Bobbin or by an AI tool. */
export function OnboardingListener() {
  const version = useDataVersion()
  useEffect(() => {
    startOnboarding()
    if (firstDecisionLanded()) toast('Your first decision is in. Your team can see it now.')
  }, [version])
  return null
}
