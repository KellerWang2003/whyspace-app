import { useState } from 'react'
import { Check, ChevronRight, X } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from '@/components/ui/empty'
import { Input } from '@/components/ui/input'
import {
  Sheet,
  SheetColumn,
  SheetContent,
  SheetDescription,
  SheetTitle
} from '@/components/ui/sheet'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { StatusIcon } from '@/components/app/status-badge'
import { ToolLogo } from '@/components/app/tool-logo'
import { Illo } from '@/components/brand/illo/pieces'
import { dayLabel, sentence } from '@/lib/format'
import { stateLabel } from '@/lib/marks'
import { useStore } from '@/lib/store'
import { useStatusOf } from '@/lib/work'
import type { Decision } from '@/lib/workspace'
import { Where } from './hifi-kit'
import {
  TOOLS_PREVIEW,
  openToolsPanel,
  removeToolDecision,
  sessionName,
  useToConfirm,
  type ToolSession
} from './tools-model'

// From your AI tools: the decisions your AI tools logged that only need your yes, as one card in
// Today's Needs you and a panel that lists them all (Keller picked "one short card, then a panel",
// Nov 18). The card shows the first three, one line each, so it stays as tall as every other card.
// Three or fewer, and Confirm all finishes them there. More, and "N more" and Review all open the
// panel, grouped by session: one conversation in Claude or ChatGPT. Its link is #/today/ai-tools.

// The card's body: the first three decisions, one line each (mark and word, the decision, the tool
// it came from), then "N more". Pointing at a line shows Remove and Confirm for that one.
export function ToolsPreview({ sessions }: { sessions: ToolSession[] }) {
  const rows = sessions.flatMap((s) => s.decisions.map((d) => ({ d, s })))
  const more = rows.length - Math.min(rows.length, TOOLS_PREVIEW)
  return (
    <div className="mt-5 flex flex-col rounded-2xl bg-muted px-4 py-1">
      {rows.slice(0, TOOLS_PREVIEW).map(({ d, s }) => (
        <PreviewRow key={d.id} decision={d} session={s} />
      ))}
      {more > 0 && (
        <button
          type="button"
          onClick={openToolsPanel}
          className="flex h-9 items-center gap-1 self-start text-sm text-muted-foreground transition-colors hover:text-foreground"
        >
          {more} more
          <ChevronRight className="size-3.5" />
        </button>
      )}
    </div>
  )
}

function PreviewRow({ decision: d, session }: { decision: Decision; session: ToolSession }) {
  const { openDecision, confirmDecision, unconfirmDecision } = useStore()
  const status = useStatusOf()(d)
  return (
    <div className="group/row flex h-9 items-center gap-3 border-b border-background text-sm last:border-b-0">
      <span className="flex w-32 shrink-0 items-center gap-1.5 text-xs text-muted-foreground">
        <StatusIcon status={status} className="size-3.5 shrink-0" />
        {stateLabel(status)}
      </span>
      <button
        type="button"
        onClick={() => openDecision(d.id)}
        className="min-w-0 flex-1 truncate text-left font-medium hover:underline"
      >
        {d.title}
      </button>
      <span className="flex shrink-0 items-center gap-1 opacity-0 transition-opacity group-focus-within/row:opacity-100 group-hover/row:opacity-100">
        <RemoveButton decision={d} />
        <Button
          type="button"
          size="xs"
          variant="outline"
          className="bg-card"
          onClick={() => {
            confirmDecision(d.id)
            toast('Decision confirmed', {
              action: { label: 'Undo', onClick: () => unconfirmDecision(d.id) }
            })
          }}
        >
          <Check />
          Confirm
        </Button>
      </span>
      <Tooltip>
        <TooltipTrigger
          render={
            <span className="shrink-0">
              <ToolLogo tool={session.tool} className="size-3.5" />
            </span>
          }
        />
        <TooltipContent>{sessionName(session)}</TooltipContent>
      </Tooltip>
    </div>
  )
}

function RemoveButton({ decision: d }: { decision: Decision }) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            aria-label={`Remove: ${d.title}`}
            onClick={() => removeToolDecision(d)}
            className="text-muted-foreground"
          >
            <X />
          </Button>
        }
      />
      <TooltipContent>Remove</TooltipContent>
    </Tooltip>
  )
}

// The panel over Today: every decision to confirm, under the session it came from. Each one can be
// confirmed, removed, or given a why when the tool logged none; Confirm all does the rest, with any
// why you typed. It reads the same list as the card, so both change together. Like every drawer, it
// can turn into an overlay; its header, list and footer sit in one SheetColumn for both looks.
export function ToolsPanel({ open, onClose }: { open: boolean; onClose: () => void }) {
  const sessions = useToConfirm()
  const { confirmDecisions, unconfirmDecisions } = useStore()
  const [whys, setWhys] = useState<Record<string, string>>({})
  const ids = sessions.flatMap((s) => s.decisions.map((d) => d.id))
  const n = ids.length
  const confirmAll = () => {
    const typed = Object.fromEntries(
      ids.flatMap((id) => (whys[id]?.trim() ? [[id, sentence(whys[id])]] : []))
    )
    confirmDecisions(ids, typed)
    toast(n > 1 ? `${n} decisions confirmed` : 'Decision confirmed', {
      action: { label: 'Undo', onClick: () => unconfirmDecisions(ids) }
    })
    setWhys({})
    onClose()
  }
  return (
    <Sheet open={open} onOpenChange={(o) => !o && onClose()}>
      <SheetContent
        remember="ai-tools"
        initialFocus={false}
        className="w-(--side-panel-w) gap-0 sm:max-w-(--side-panel-w)"
      >
        <SheetColumn className="flex h-full min-h-0 flex-col">
          <header className="flex flex-col gap-1.5 px-8 pt-8 pb-4">
            <SheetTitle className="type-title">From your AI tools</SheetTitle>
            {n > 0 && (
              <SheetDescription className="text-sm text-muted-foreground tabular-nums">
                {n} {n === 1 ? 'decision' : 'decisions'} to confirm, from {sessions.length}{' '}
                {sessions.length === 1 ? 'session' : 'sessions'}
              </SheetDescription>
            )}
          </header>
          {n > 0 ? (
            <>
              <div className="min-h-0 flex-1 overflow-y-auto px-8 pb-8">
                <ToolsList
                  sessions={sessions}
                  whys={whys}
                  onWhy={(id, why) => setWhys((all) => ({ ...all, [id]: why }))}
                />
              </div>
              <footer className="border-t px-8 py-4">
                <Button onClick={confirmAll}>
                  <Check />
                  {n > 1 ? `Confirm all ${n}` : 'Confirm'}
                </Button>
              </footer>
            </>
          ) : (
            <div className="px-8 pb-8">
              <Empty className="border border-dashed py-16">
                <EmptyHeader>
                  <Illo name="caught-up" className="mb-3 h-20" />
                  <EmptyTitle>Nothing left to confirm.</EmptyTitle>
                  <EmptyDescription>
                    Decisions your AI tools log wait here for your yes.
                  </EmptyDescription>
                </EmptyHeader>
              </Empty>
            </div>
          )}
        </SheetColumn>
      </SheetContent>
    </Sheet>
  )
}

// The panel's list: each session's name, day and place, then its decisions in soft boxes.
export function ToolsList({
  sessions,
  whys = {},
  onWhy
}: {
  sessions: ToolSession[]
  whys?: Record<string, string>
  onWhy?: (id: string, why: string) => void
}) {
  return (
    <div className="flex flex-col gap-6">
      {sessions.map((s) => {
        const latest = s.decisions.map((d) => d.loggedAt).sort()[s.decisions.length - 1]
        const first = s.decisions[0]
        // The project and thread, when every decision in the session shares them.
        const shared = s.decisions.every(
          (d) => d.project === first.project && d.part === first.part
        )
        return (
          <section key={s.id} aria-label={sessionName(s)} className="flex flex-col gap-2.5">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
              <span className="inline-flex min-w-0 items-center gap-2">
                <ToolLogo tool={s.tool} className="size-4" />
                <span className="truncate font-medium">{sessionName(s)}</span>
                <span className="shrink-0 text-muted-foreground">{dayLabel(latest)}</span>
              </span>
              {shared && (
                <span className="ml-auto">
                  <Where project={first.project} part={first.part || undefined} />
                </span>
              )}
            </div>
            {s.decisions.map((d) => (
              <ToolDecision
                key={d.id}
                decision={d}
                place={!shared}
                why={whys[d.id] ?? ''}
                onWhy={(why) => onWhy?.(d.id, why)}
              />
            ))}
          </section>
        )
      })}
    </div>
  )
}

// One decision in the panel: its mark and word, its words (which open it), and its why, or a "Why?"
// to fill in when the tool logged none. `place` names its project and thread, when its session's
// decisions aren't all in one.
function ToolDecision({
  decision: d,
  place,
  why,
  onWhy
}: {
  decision: Decision
  place: boolean
  why: string
  onWhy: (why: string) => void
}) {
  const { confirmDecision, unconfirmDecision, openDecision } = useStore()
  const status = useStatusOf()(d)
  return (
    <form
      className="flex min-w-0 items-start gap-4 rounded-2xl bg-muted px-4 py-3.5"
      onSubmit={(e) => {
        e.preventDefault()
        confirmDecision(d.id, why.trim() ? sentence(why) : undefined)
        toast('Decision confirmed', {
          action: { label: 'Undo', onClick: () => unconfirmDecision(d.id) }
        })
      }}
    >
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <p className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
          <StatusIcon status={status} className="size-3.5 shrink-0" />
          <span className="shrink-0">{stateLabel(status)}</span>
          {place && (
            <>
              <span aria-hidden>·</span>
              <span className="min-w-0 truncate">
                <Where project={d.project} part={d.part || undefined} />
              </span>
            </>
          )}
        </p>
        <button
          type="button"
          onClick={() => openDecision(d.id)}
          className="self-start text-left text-sm font-medium hover:underline"
        >
          {d.title}
        </button>
        {d.why ? (
          <p className="line-clamp-2 text-xs leading-relaxed text-muted-foreground">{d.why}</p>
        ) : (
          <Input
            value={why}
            onChange={(e) => onWhy(e.target.value)}
            placeholder="Why?"
            aria-label={`Why: ${d.title}`}
            maxLength={1999}
            className="mt-1 h-7 bg-card text-xs md:text-xs"
          />
        )}
      </div>
      <div className="flex shrink-0 items-center gap-1">
        <RemoveButton decision={d} />
        <Button type="submit" size="xs" variant="outline" className="bg-card">
          <Check />
          Confirm
        </Button>
      </div>
    </form>
  )
}
