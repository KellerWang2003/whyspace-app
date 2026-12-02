import { Archive, Check, ChevronRight, Pencil } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from '@/components/ui/empty'
import {
  Sheet,
  SheetColumn,
  SheetContent,
  SheetDescription,
  SheetTitle
} from '@/components/ui/sheet'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { DecisionCard } from '@/components/decisions/decision-card'
import { StatusIcon } from '@/components/app/status-badge'
import { ToolLogo } from '@/components/app/tool-logo'
import { Illo } from '@/components/brand/illo/pieces'
import { archiveNow } from '@/lib/decision-actions'
import { dayLabel } from '@/lib/format'
import { stateLabel } from '@/lib/marks'
import { useStore } from '@/lib/store'
import type { Decision } from '@/lib/workspace'
import { Where } from './hifi-kit'
import {
  TOOLS_PREVIEW,
  lookedOver,
  openToolsPanel,
  sessionName,
  useCameIn,
  type ToolSession
} from './tools-model'

// From your AI tools: what your AI tools logged since you last looked, as one card in Today's Needs
// you and a panel that lists it all (Keller picked "one short card, then a panel", Nov 18). Each
// decision is decided already (Nov 25), so the card is for looking it over: Edit what's off, Archive
// what wasn't a decision, and Looks right for the rest. The card shows the first three, one line
// each, so it stays as tall as every other card. More, and "N more" and Review all open the panel,
// grouped by session: one conversation in Claude or ChatGPT. Its link is #/today/ai-tools.

// The card's body: the first three decisions, one line each (mark and word, the decision, the tool
// it came from), then "N more". Pointing at a line shows Edit and Archive for that one.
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
  const { openDecision } = useStore()
  return (
    <div className="group/row flex h-9 items-center gap-3 border-b border-background text-sm last:border-b-0">
      <span className="flex w-24 shrink-0 items-center gap-1.5 text-xs text-muted-foreground">
        <StatusIcon status={d.status} className="size-3.5 shrink-0" />
        {stateLabel(d.status)}
      </span>
      <button
        type="button"
        onClick={() => openDecision(d.id)}
        className="min-w-0 flex-1 truncate text-left font-medium hover:underline"
      >
        {d.title}
      </button>
      <span className="flex shrink-0 items-center gap-1 opacity-0 transition-opacity group-focus-within/row:opacity-100 group-hover/row:opacity-100">
        <EditButton decision={d} />
        <ArchiveButton decision={d} />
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

// Edit opens the decision window ready to change it: in the why when the tool logged none.
function EditButton({ decision: d, label = false }: { decision: Decision; label?: boolean }) {
  const { openDecision } = useStore()
  const edit = () => openDecision(d.id, { edit: d.why ? 'title' : 'why' })
  if (label)
    return (
      <Button type="button" size="xs" variant="outline" onClick={edit}>
        <Pencil />
        Edit
      </Button>
    )
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            aria-label={`Edit: ${d.title}`}
            onClick={edit}
            className="text-muted-foreground"
          >
            <Pencil />
          </Button>
        }
      />
      <TooltipContent>Edit</TooltipContent>
    </Tooltip>
  )
}

// Archive takes a decision that wasn't one out of every list. The toast can undo it.
function ArchiveButton({ decision: d, label = false }: { decision: Decision; label?: boolean }) {
  const archive = () => void archiveNow(d)
  if (label)
    return (
      <Button type="button" size="xs" variant="outline" onClick={archive}>
        <Archive />
        Archive
      </Button>
    )
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            aria-label={`Archive: ${d.title}`}
            onClick={archive}
            className="text-muted-foreground"
          >
            <Archive />
          </Button>
        }
      />
      <TooltipContent>Archive</TooltipContent>
    </Tooltip>
  )
}

// The panel over Today: everything that came in, under the session it came from. Each decision can be
// edited or archived; Looks right says you've looked it all over. It reads the same list as the card,
// so both change together. Like every drawer, it can turn into an overlay; its header, list and footer
// sit in one SheetColumn for both looks.
export function ToolsPanel({ open, onClose }: { open: boolean; onClose: () => void }) {
  const sessions = useCameIn()
  const n = sessions.reduce((sum, s) => sum + s.decisions.length, 0)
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
                {n} {n === 1 ? 'decision' : 'decisions'} from {sessions.length}{' '}
                {sessions.length === 1 ? 'session' : 'sessions'}
              </SheetDescription>
            )}
          </header>
          {n > 0 ? (
            <>
              <div className="min-h-0 flex-1 overflow-y-auto px-8 pb-8">
                <ToolsList sessions={sessions} />
              </div>
              <footer className="border-t px-8 py-4">
                <Button
                  onClick={() => {
                    lookedOver(sessions)
                    onClose()
                  }}
                >
                  <Check />
                  Looks right
                </Button>
              </footer>
            </>
          ) : (
            <div className="px-8 pb-8">
              <Empty className="border border-dashed py-16">
                <EmptyHeader>
                  <Illo name="caught-up" className="mb-3 h-20" />
                  <EmptyTitle>You’re caught up.</EmptyTitle>
                  <EmptyDescription>What your AI tools log shows up here.</EmptyDescription>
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
export function ToolsList({ sessions }: { sessions: ToolSession[] }) {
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
              <ToolDecision key={d.id} decision={d} />
            ))}
          </section>
        )
      })}
    </div>
  )
}

// One decision in the panel, as its folded slip: its words (which open it), its why, then its mark and
// word, like every decision, with Edit and Archive.
function ToolDecision({ decision: d }: { decision: Decision }) {
  const { openDecision } = useStore()
  return (
    <DecisionCard
      decision={d}
      size="sm"
      className="min-w-0"
      onOpen={() => openDecision(d.id)}
      action={
        <>
          <EditButton decision={d} label />
          <ArchiveButton decision={d} label />
        </>
      }
    />
  )
}
