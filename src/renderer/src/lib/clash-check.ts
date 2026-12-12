// Whyspace is the one judge of clashes. Each time a decision is made, decided, reworded or restored
// in Whyspace, this asks the duet function to check it against every decision that stands in its
// project (supabase/functions/duet/clash). The check runs in the background and blocks nothing:
// the save is already done. When it finds a clash the lists load again, so the decision shows
// what it goes against and its card waits in Needs you for both people, and a toast says so once.
//
// The same check sees when a decision takes the place of an earlier one (it answers the same
// question). One of your own, or an open question, it becomes that decision's next version at once,
// and a toast says so with Undo. A teammate's waits on you: "Update Ana's decision?". And when it
// makes an exception to a rule of your own, it asks "Add this exception to your rule?".
//
// A decision an AI tool logs is checked by the connector instead, inside log_decision.
import { createElement } from 'react'
import { toast } from 'sonner'
import { Rewording } from '@/components/app/rewording'
import { toastUndo } from '@/app/undo'
import { checkClash, onDecisionSaved, unfoldDecision } from './data'
import { navigate } from './router'
import {
  CLASHES,
  DECISION_VERSIONS,
  DECISIONS,
  EXCEPTION_ASKS,
  ME,
  UPDATE_ASKS,
  announceChange,
  change,
  decisionById,
  firstName,
  loadWorkspace
} from './workspace'

// A decision saved twice in a row (decided, then its why) is checked once, after the last save.
const WAIT_MS = 600
// How many checks run at once.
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

// Whose an earlier decision is, for a toast: "your", "Ana’s".
const whose = (owner: string): string => (owner === ME.id ? 'your' : `${firstName(owner)}’s`)

async function check(id: string): Promise<void> {
  const found = await checkClash(id)
  if (found.check === 'folded') {
    announceChange()
    await loadWorkspace().catch(() => undefined)
    const into = decisionById(found.into.id)
    // It answered an open question when the version before this one was still a question.
    const answered = DECISION_VERSIONS[found.into.id]?.[1]?.open
    const owner = into?.owner ?? ME.id
    toastUndo(
      answered
        ? `Saved as the answer to ${whose(owner)} open question`
        : `Saved as V${found.into.version} of ${whose(owner)} earlier decision`,
      () =>
        void change(() => unfoldDecision(id), 'Kept as a decision of its own', {
          failed: 'Someone changed it since. Open it to change it back.'
        })
    )
    // The new version is read against the rest, like any change to a decision.
    queue(found.into.id)
    return
  }
  if (found.check === 'update') {
    const { ask, fresh } = found
    if (!fresh && UPDATE_ASKS.some((a) => a.id === ask.id)) return
    announceChange()
    await loadWorkspace().catch(() => undefined)
    if (!fresh) return
    const d = DECISIONS.find((x) => x.id === id)
    const name = ask.with.by?.trim().split(' ')[0]
    toast(name ? `Update ${name}’s decision?` : 'Update an earlier decision?', {
      description: ask.with.title,
      action: d && {
        label: 'Open',
        onClick: () => navigate(`/p/${d.project}/decisions/${d.id}`)
      }
    })
    return
  }
  if (found.check === 'exception') {
    const { ask, fresh } = found
    if (!fresh && EXCEPTION_ASKS.some((a) => a.id === ask.id)) return
    announceChange()
    await loadWorkspace().catch(() => undefined)
    if (!fresh) return
    const d = DECISIONS.find((x) => x.id === id)
    toast('Add this exception to your rule?', {
      // Your rule with the exception highlighted in it (Keller, Dec 12).
      description: ask.together
        ? createElement(Rewording, { was: ask.with.title, now: ask.together, highlight: true })
        : ask.with.title,
      action: d && {
        label: 'Open',
        onClick: () => navigate(`/p/${d.project}/decisions/${d.id}`)
      }
    })
    return
  }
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
      ? 'Goes against a decision of yours'
      : name
        ? `Goes against ${name}’s decision`
        : 'Goes against another decision',
    {
      description: d?.title,
      action: d && {
        label: 'Open',
        onClick: () => navigate(`/p/${d.project}/decisions/${d.id}`)
      }
    }
  )
}

function queue(id: string): void {
  clearTimeout(timers.get(id))
  timers.set(
    id,
    setTimeout(() => {
      timers.delete(id)
      if (!waiting.includes(id)) waiting.push(id)
      next()
    }, WAIT_MS)
  )
}

// Starts listening for saved decisions. Called once, when the app opens.
export function checkSavedDecisions(): void {
  onDecisionSaved(queue)
}
