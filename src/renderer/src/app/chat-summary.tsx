import { useState } from 'react'
import { Check, ChevronRight, X } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { Input } from '@/components/ui/input'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { StatusIcon } from '@/components/app/status-badge'
import { ToolLogo } from '@/components/app/tool-logo'
import { sentence } from '@/lib/format'
import { stateLabel } from '@/lib/marks'
import { useStore } from '@/lib/store'
import { useStatusOf } from '@/lib/work'
import {
  ME,
  decisionById,
  firstName,
  projectName,
  threadById,
  type Decision,
  type Status
} from '@/lib/workspace'
import { chatName, chatWhen, type ChatSummary, type Summaries } from './chat-summary-model'
import { useDuetActivity } from './duet-state'
import { names } from './needs-model'

// The summary cards on Today: what you decided in each chat with an AI tool, one card a chat. A
// decision reads "Decided by" you until you confirm it, and then "Confirmed by" you. Done puts the
// card away. It comes from the overlay's check when you share (the prototype's overlay-panel.tsx):
// the same rows, a why for the ones that have none, and Done.

// A guess of yours is yours to confirm, also one that follows an earlier confirmed decision.
const yoursToConfirm = (d: Decision, status: Status) =>
  d.owner === ME.id && (status === 'inf' || status === 'prec')

export function ChatSummaries({ summaries }: { summaries: Summaries }) {
  const { chats, done, remove } = summaries
  // One chat is open at a time: the newest, until you open another. '' is all of them closed.
  const [picked, setPicked] = useState<string | null>(null)
  const open = picked === '' || chats.some((c) => c.id === picked) ? picked : chats[0]?.id
  return (
    <ul className="flex flex-col">
      {chats.map((chat) => (
        <li key={chat.id}>
          <ChatCard
            chat={chat}
            open={chat.id === open}
            onOpenChange={(o) => setPicked(o ? chat.id : '')}
            onDone={() => done(chat)}
            onRemove={remove}
          />
        </li>
      ))}
    </ul>
  )
}

export function ChatCard({
  chat,
  open,
  onOpenChange,
  onDone,
  onRemove
}: {
  chat: ChatSummary
  open: boolean
  onOpenChange: (open: boolean) => void
  onDone: () => void
  onRemove: (d: Decision) => void
}) {
  const n = chat.decisions.length
  const statusOf = useStatusOf()
  // With nothing left to confirm, Done is the one thing left to do.
  const left = chat.decisions.some((d) => yoursToConfirm(d, statusOf(d)))
  return (
    <Collapsible open={open} onOpenChange={onOpenChange}>
      <div className="flex items-center gap-2">
        <CollapsibleTrigger className="group flex min-w-0 flex-1 items-center gap-3 rounded-md px-2 py-2.5 text-left text-sm hover:bg-muted/50">
          <ChevronRight className="size-4 shrink-0 text-muted-foreground transition-transform group-data-panel-open:rotate-90" />
          <ToolLogo tool={chat.tool} />
          <span className="min-w-0 truncate font-medium">{chatName(chat)}</span>
          <span className="shrink-0 text-muted-foreground">
            {chat.title && `${chat.tool} · `}
            {n} {n === 1 ? 'decision' : 'decisions'}
          </span>
          <span className="ml-auto shrink-0 text-xs text-muted-foreground tabular-nums">
            {chatWhen(chat.at)}
          </span>
        </CollapsibleTrigger>
        {open && (
          <Button variant={left ? 'outline' : 'default'} size="sm" onClick={onDone}>
            Done
          </Button>
        )}
      </div>
      <CollapsibleContent className="pt-1.5 pb-4">
        <ul data-rows className="flex flex-col">
          {chat.decisions.map((d) => (
            <ChatDecision key={d.id} decision={d} onRemove={() => onRemove(d)} />
          ))}
        </ul>
      </CollapsibleContent>
    </Collapsible>
  )
}

// One decision from the chat: its mark and who stands behind it, where it lives, its words and
// its why. A guess of yours has Confirm, and a why to fill in when the tool logged none.
function ChatDecision({ decision: d, onRemove }: { decision: Decision; onRemove: () => void }) {
  const { confirmDecision, unconfirmDecision, openDecision, confirmed, clashes } = useStore()
  const { asked } = useDuetActivity()
  const statusOf = useStatusOf()
  const status = statusOf(d)
  const [why, setWhy] = useState('')
  const canConfirm = yoursToConfirm(d, status)
  const confirmedBy = d.confirmedBy ?? (confirmed[d.id] ? ME.id : undefined)
  // The confirmed decision it clashes with, until you settle it.
  const clash = status === 'flag' && !clashes[d.id] ? decisionById(d.clashes) : undefined
  const by =
    (status === 'conf' || status === 'chg') && confirmedBy
      ? `Confirmed by ${firstName(confirmedBy)}`
      : `${stateLabel(status)} · Decided by ${d.by ?? firstName(d.owner)}`
  const where = [projectName(d.project).replace(/\s*\(.*\)$/, ''), threadById(d.part)?.name]
    .filter(Boolean)
    .join(' › ')
  // Teammates who asked your Duet something this guess answers. Confirming it tells them, in the
  // chat they asked in, so it can't be taken back after that: as in Needs you and the overlay.
  const told = names(asked.filter((l) => l.decision === d.id).map((l) => l.who))
  const confirm = () => {
    confirmDecision(d.id, why.trim() ? sentence(why) : undefined)
    if (told) toast(`Confirmed and told ${told}`)
    else
      toast('Decision confirmed', {
        action: { label: 'Undo', onClick: () => unconfirmDecision(d.id) }
      })
  }

  return (
    <li className="group/decision flex">
      <form
        className="flex min-w-0 flex-1 items-start gap-4"
        onSubmit={(e) => {
          e.preventDefault()
          if (canConfirm) confirm()
        }}
      >
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <StatusIcon status={status} className="size-3.5 shrink-0" />
            <span className="truncate">
              {by} · {where}
            </span>
          </p>
          <button
            type="button"
            onClick={() => openDecision(d.id)}
            className="self-start text-left text-sm font-medium hover:underline"
          >
            {d.title}
          </button>
          {clash ? (
            <p className="text-xs leading-relaxed text-muted-foreground">
              Clashes with {firstName(clash.owner)}’s “{clash.title}”.
            </p>
          ) : d.why ? (
            <p className="line-clamp-2 text-xs leading-relaxed text-muted-foreground">{d.why}</p>
          ) : canConfirm ? (
            <Input
              value={why}
              onChange={(e) => setWhy(e.target.value)}
              placeholder="Why?"
              aria-label={`Why: ${d.title}`}
              maxLength={1999}
              className="mt-1 h-7 text-xs md:text-xs"
            />
          ) : (
            <p className="text-xs leading-relaxed text-muted-foreground">No reason yet.</p>
          )}
        </div>
        {canConfirm && (
          <div className="flex shrink-0 items-center gap-1">
            {/* Remove shows when you point at the row, so Confirm stays the one thing to press. */}
            <Tooltip>
              <TooltipTrigger
                render={
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-xs"
                    aria-label={`Remove: ${d.title}`}
                    onClick={onRemove}
                    className="text-muted-foreground opacity-0 group-hover/decision:opacity-100 focus-visible:opacity-100"
                  >
                    <X />
                  </Button>
                }
              />
              <TooltipContent>Remove</TooltipContent>
            </Tooltip>
            <Button type="submit" size="xs">
              <Check />
              Confirm
            </Button>
          </div>
        )}
        {clash && (
          <Button
            type="button"
            size="xs"
            variant="outline"
            className="shrink-0"
            onClick={() => openDecision(d.id)}
          >
            Settle it
          </Button>
        )}
      </form>
    </li>
  )
}
