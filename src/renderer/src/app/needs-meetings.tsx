import { useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { StatusIcon } from '@/components/app/status-badge'
import { DecisionWhere } from '@/components/decisions/decision-card'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { stateLabel } from '@/lib/marks'
import { cn } from '@/lib/utils'
import { WherePicker } from './chats'
import {
  dismissMeetingDecision,
  logMeetingDecision,
  type MeetingAsk,
  type MeetingCard
} from './granola-model'

// From your meetings (Keller, Dec 7, A): one card per Granola meeting in Today's Needs you, with what
// your Bobbin found decided in it, only for you. Nothing is logged until you say, since a meeting is
// other people's words too. Each line shows its mark, the decision and where it would go; pointing at
// it shows Not a decision, Edit and Log it. Edit opens the line to change its words, project or
// thread. A line with no project asks you to pick one. Log all (the card's answer) logs every line
// that has a project, as written.

// How many lines show before "N more".
const SHOWN = 4

export function MeetingPreview({ card }: { card: MeetingCard }) {
  const [all, setAll] = useState(false)
  const shown = all ? card.asks : card.asks.slice(0, SHOWN)
  const more = card.asks.length - shown.length
  return (
    <div className="mt-5 flex flex-col rounded-2xl bg-muted px-4 py-1">
      {shown.map((a) => (
        <MeetingLine key={a.id} ask={a} />
      ))}
      {more > 0 && (
        <button
          type="button"
          onClick={() => setAll(true)}
          className="flex h-9 items-center gap-1 self-start text-sm text-muted-foreground transition-colors hover:text-foreground"
        >
          {more} more
          <ChevronDown className="size-3.5" />
        </button>
      )}
    </div>
  )
}

function MeetingLine({ ask }: { ask: MeetingAsk }) {
  const [editing, setEditing] = useState(false)
  const [where, setWhere] = useState<{ project?: string; part?: string }>({
    project: ask.project,
    part: ask.part
  })
  const [title, setTitle] = useState(ask.title)
  const [why, setWhy] = useState(ask.why)
  const words = editing ? { title: title.trim(), why: why.trim() } : ask
  const can = !!where.project && !!words.title
  const log = (): void => {
    if (can)
      void logMeetingDecision(ask, {
        title: words.title,
        why: words.why,
        project: where.project!,
        part: where.part
      })
  }
  const cancel = (): void => {
    setTitle(ask.title)
    setWhy(ask.why)
    setWhere({ project: ask.project, part: ask.part })
    setEditing(false)
  }
  const keys = (e: React.KeyboardEvent, enter: boolean): void => {
    if (e.key === 'Escape') {
      e.preventDefault()
      cancel()
    } else if (
      e.key === 'Enter' &&
      (enter || e.metaKey || e.ctrlKey) &&
      !e.nativeEvent.isComposing
    ) {
      e.preventDefault()
      log()
    }
  }

  if (editing)
    return (
      <div className="flex flex-col gap-2 border-b border-background py-3 text-sm last:border-b-0">
        <div className="flex min-h-5 items-center text-xs text-muted-foreground">
          <WherePicker
            project={where.project}
            part={where.part}
            onPick={(project, part) => setWhere({ project, part })}
          />
        </div>
        <Textarea
          autoFocus
          rows={1}
          value={title}
          maxLength={200}
          onChange={(e) => setTitle(e.target.value.replace(/\n/g, ' '))}
          onKeyDown={(e) => keys(e, true)}
          aria-label="Decision"
          placeholder="What was decided?"
          className="min-h-0 resize-none bg-background px-2.5 py-1.5 font-medium md:text-sm"
        />
        <Textarea
          rows={2}
          value={why}
          maxLength={2000}
          onChange={(e) => setWhy(e.target.value)}
          onKeyDown={(e) => keys(e, false)}
          aria-label="Why"
          placeholder="Why was it decided?"
          className="min-h-0 resize-none bg-background px-2.5 py-1.5 text-xs leading-relaxed md:text-xs"
        />
        <div className="flex items-center justify-end gap-2">
          <Button size="xs" variant="ghost" onClick={cancel}>
            Cancel
          </Button>
          <Button size="xs" disabled={!can} onClick={log}>
            Log it
          </Button>
        </div>
      </div>
    )

  return (
    <div className="group/row flex h-9 items-center gap-3 border-b border-background text-sm last:border-b-0">
      <span className="flex w-24 shrink-0 items-center gap-1.5 text-xs text-muted-foreground">
        <StatusIcon status="decided" className="size-3.5 shrink-0" />
        {stateLabel('decided')}
      </span>
      <button
        type="button"
        onClick={() => setEditing(true)}
        className="min-w-0 flex-1 truncate text-left font-medium hover:underline"
      >
        {ask.title}
      </button>
      {/* Where it goes, until you point at the line; then its answers. With no project, the picker stays. */}
      {where.project ? (
        <span className="shrink-0 text-xs text-muted-foreground group-focus-within/row:hidden group-hover/row:hidden">
          <DecisionWhere d={{ project: where.project, part: where.part ?? '' }} />
        </span>
      ) : (
        <span className="shrink-0 text-xs text-muted-foreground">
          <WherePicker onPick={(project, part) => setWhere({ project, part })} />
        </span>
      )}
      <span
        className={cn(
          'shrink-0 items-center gap-1',
          where.project ? 'hidden group-focus-within/row:flex group-hover/row:flex' : 'flex'
        )}
      >
        <Button
          size="xs"
          variant="ghost"
          className="text-muted-foreground"
          onClick={() => dismissMeetingDecision(ask)}
        >
          Not a decision
        </Button>
        <Button
          size="xs"
          variant="outline"
          className="bg-background"
          onClick={() => setEditing(true)}
        >
          Edit
        </Button>
        <Button size="xs" disabled={!can} onClick={log}>
          Log it
        </Button>
      </span>
    </div>
  )
}
