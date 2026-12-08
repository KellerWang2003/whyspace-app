import { useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { StatusIcon } from '@/components/app/status-badge'
import { errorText, fixDoc, undoDocFix } from '@/lib/data'
import { useStore } from '@/lib/store'
import { ME, WORKSPACE, loadWorkspace, type Decision } from '@/lib/workspace'
import { decisionChangedAt, onDay } from '@/app/artifact-model'
import { DuetAvatar } from '@/app/duet-avatar'
import { toastUndo } from '@/app/undo'

// A doc Whyspace found still saying what a decision changed (Keller, Dec 8, from the UX audit): on top of the doc, what
// it still says and the decision behind it, newest change first, and Update with Bobbin on the right. Bobbin changes only
// what the decisions make wrong and saves that as the doc's next version, in your name through your Bobbin, with Undo
// in its toast. Whyspace finds these docs in app/doc-checks.ts; the card goes once the doc follows its decisions.

export type Behind = { decision: Decision; says: string }

// "Changed today", "Decided yesterday", "Changed on Thursday": when the decision got the words the doc doesn't follow.
function whenOf(d: Decision): string {
  return `${d.version > 1 ? 'Changed' : 'Decided'} ${onDay(decisionChangedAt(d))}`
}

// How it looks. `onFix` is left out where Bobbin can't help: AI is off, or the credits are used.
export function OutOfDateCardView({
  behind,
  working = false,
  onFix,
  onOpen
}: {
  behind: Behind[]
  working?: boolean
  onFix?: () => void
  onOpen?: (d: Decision) => void
}) {
  return (
    <section
      aria-label="This doc seems out of date"
      className="mb-6 flex flex-col gap-3 rounded-card bg-rose-ink/7 p-4"
    >
      <div className="flex min-h-8 items-center gap-4">
        <h2 className="min-w-0 flex-1 text-sm font-medium">This doc seems out of date</h2>
        {onFix && (
          <Button size="sm" disabled={working} onClick={onFix}>
            <DuetAvatar owner={ME.id} hop={working} className="size-4" />
            {working ? 'Updating…' : 'Update with Bobbin'}
          </Button>
        )}
      </div>
      <ul className="flex flex-col gap-3 rounded-card-inner bg-paper px-3.5 py-3">
        {behind.map(({ decision: d, says }) => (
          <li key={d.id} className="flex min-w-0 flex-col gap-1.5">
            <span className="text-sm">{says}</span>
            <button
              type="button"
              onClick={() => onOpen?.(d)}
              className="flex min-w-0 items-center gap-1.5 rounded-sm text-left text-xs text-muted-foreground outline-none hover:text-foreground focus-ring"
            >
              <StatusIcon status={d.status} className="size-3 shrink-0" />
              <span className="truncate text-foreground/80">{d.title}</span>
              <span aria-hidden>·</span>
              <span className="shrink-0">{whenOf(d)}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}

// The card on a doc kept in Whyspace. `before` saves what's typed first, so Bobbin starts from your newest words;
// `after` puts the editor on the version Bobbin saved, or on the words Undo brought back.
export function OutOfDateCard({
  artifactId,
  behind,
  before,
  after
}: {
  artifactId: string
  behind: Behind[]
  before: () => Promise<void>
  after: () => void
}) {
  const { openDecision } = useStore()
  const [working, setWorking] = useState(false)

  const fix = async (): Promise<void> => {
    setWorking(true)
    try {
      await before()
      const number = await fixDoc(artifactId)
      await loadWorkspace().catch(() => undefined)
      after()
      if (number == null) return
      toastUndo(`Your Bobbin saved v${number}`, () => {
        void undoDocFix(artifactId, number)
          .then(async (back) => {
            await loadWorkspace().catch(() => undefined)
            after()
            toast(`Put back as v${back}`)
          })
          .catch((e: unknown) => toast.error(errorText(e)))
      })
    } catch (e) {
      toast.error(errorText(e))
      await loadWorkspace().catch(() => undefined)
    } finally {
      setWorking(false)
    }
  }

  if (!behind.length) return null
  return (
    <OutOfDateCardView
      behind={behind}
      working={working}
      onFix={WORKSPACE.answersOn ? () => void fix() : undefined}
      onOpen={(d) => openDecision(d.id)}
    />
  )
}
