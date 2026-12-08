import {
  DECISIONS,
  TASKS,
  decisionById,
  needsYou,
  reachOf,
  useDataVersion,
  type Decision
} from '@/lib/workspace'
import { useStore } from '@/lib/store'

// Hooks that read the shared work state: knots with their latest status, what needs you,
// and decisions with any change you just made that is still saving.

export function useTasks() {
  useDataVersion()
  const { taskPatches } = useStore()
  return TASKS.map((t) => (taskPatches[t.id] ? { ...t, ...taskPatches[t.id] } : t))
}

export function useNeedsYou(projectId: string) {
  const { clashes, closedClashes } = useStore()
  // A clash you settled or just closed waits on nobody.
  return needsYou(projectId, useTasks()).filter(
    (r) =>
      r.kind !== 'decide' ||
      (!clashes[r.decision.id] && !(r.decision.clashId && closedClashes[r.decision.clashId]))
  )
}

// A clash you settled by taking the other decision withdraws yours: it leaves every list at once.
export function useWithdrawn() {
  const { clashes } = useStore()
  return (d: Decision) => clashes[d.id]?.choice === 'theirs'
}

export function useReach(decisionId: string) {
  return reachOf(decisionId, useTasks())
}

// What a decision goes against: the decision its open clash is with, until someone settles it or
// says it isn't a clash. Lists show "Goes against" in its mark's place (Keller, Dec 8); a decision's card keeps its
// mark and adds a "Goes against" line.
export function useGoesAgainst() {
  const { clashes, closedClashes } = useStore()
  return (d: Decision): Decision | undefined =>
    d.clashes && !clashes[d.id] && !(d.clashId && closedClashes[d.clashId])
      ? decisionById(d.clashes)
      : undefined
}

// How many decisions a list holds, for "5 decisions" on a card.
export function useDecisionCount(all: Decision[]): number {
  const withdrawn = useWithdrawn()
  return all.filter((d) => !withdrawn(d)).length
}

// Decisions an artifact follows: the ones whose reach includes it.
export const decisionsFor = (artifactId: string) =>
  DECISIONS.filter((d) => reachOf(d.id).some((r) => r.artifact.id === artifactId))
