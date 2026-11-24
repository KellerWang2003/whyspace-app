// Whyspace is the one judge of clashes. Each time a decision is made, confirmed or reworded in
// Whyspace, this asks the duet function to check it against every confirmed decision in its
// project (supabase/functions/duet/clash). The check runs in the background and blocks nothing:
// the save is already done. When it finds a clash the lists load again, so the decision shows
// ▲ Clash and its card waits in Needs you for both people, and a toast says so once.
//
// A decision an AI tool logs is checked by the connector instead, inside log_decision.
import { toast } from 'sonner'
import { checkClash, onDecisionSaved } from './data'
import { navigate } from './router'
import { CLASHES, DECISIONS, ME, announceChange, decisionById, loadWorkspace } from './workspace'

// A decision saved twice in a row (confirmed, then its why) is checked once, after the last save.
const WAIT_MS = 600
// How many checks run at once, like after Confirm all.
const AT_ONCE = 3

const timers = new Map<string, ReturnType<typeof setTimeout>>()
const waiting: string[] = []
let running = 0

function next(): void {
  while (running < AT_ONCE && waiting.length) {
    const id = waiting.shift()!
    running += 1
    void check(id).finally(() => {
      running -= 1
      next()
    })
  }
}

async function check(id: string): Promise<void> {
  const found = await checkClash(id)
  if (found.check === 'clear') {
    // A clash Whyspace found on the old words is over, or one it found against this decision.
    const stale = CLASHES.some(
      (c) => c.open && c.byWhyspace && (c.decision === id || c.clashesWith === id)
    )
    if (stale) {
      announceChange()
      await loadWorkspace().catch(() => undefined)
    }
    return
  }
  if (found.check !== 'clash') return
  const { clash, fresh } = found
  // One it already shows needs nothing more.
  if (!fresh && CLASHES.some((c) => c.open && c.id === clash.id)) return
  // The overlay's window loads it too (lib/workspace.ts), and its clash rule takes it from there.
  announceChange()
  await loadWorkspace().catch(() => undefined)
  if (!fresh) return
  const d = DECISIONS.find((x) => x.id === id)
  const name = clash.with.by?.trim().split(' ')[0]
  toast(
    decisionById(clash.with.id)?.owner === ME.id
      ? 'Clashes with a decision you confirmed'
      : name
        ? `Clashes with ${name}’s decision`
        : 'Clashes with a confirmed decision',
    {
      description: d?.title,
      action: d && {
        label: 'Open',
        onClick: () => navigate(`/p/${d.project}/decisions/${d.id}`)
      }
    }
  )
}

// Starts listening for saved decisions. Called once, when the app opens.
export function checkSavedDecisions(): void {
  onDecisionSaved((id) => {
    clearTimeout(timers.get(id))
    timers.set(
      id,
      setTimeout(() => {
        timers.delete(id)
        if (!waiting.includes(id)) waiting.push(id)
        next()
      }, WAIT_MS)
    )
  })
}
