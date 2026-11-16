import { useState, type ReactNode } from 'react'
import { ArrowUp, Check } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { PersonAvatar } from '@/components/app/person'
import { StatusIcon } from '@/components/app/status-badge'
import { answerDuetQuestion, logDecision } from '@/lib/data'
import {
  DUET_LOG,
  ME,
  PEOPLE,
  change,
  decisionById,
  projectName,
  useDataVersion,
  type Decision,
  type DuetLine
} from '@/lib/workspace'
import { useStore } from '@/lib/store'
import { useStatusOf } from '@/lib/work'
import { cn } from '@/lib/utils'
import { whenOf } from './caught-model'
import { closeReply, first, levelNow, useReply } from './duet-state'

// The reply window: a teammate's question your Duet held for you, opened from Today, While you were
// away and the Duet. It opens on your conversation with that teammate, so it's clear you're answering
// them and not your Duet. Sending swaps the composer for a sent receipt, and you can save your answer
// as a decision so your Duet can answer it next time.
export function ReplyDialog() {
  useDataVersion()
  const id = useReply()
  const ask = DUET_LOG.find((l) => l.id === id && l.kind === 'asked')
  return (
    <Dialog open={!!ask} onOpenChange={(o) => !o && closeReply()}>
      {ask && <Conversation key={ask.id} ask={ask} />}
    </Dialog>
  )
}

const shortName = (project: string) => projectName(project).replace(/\s*\(.*\)$/, '')

function Conversation({ ask }: { ask: DuetLine }) {
  const { confirmed, confirmDecision } = useStore()
  const [text, setText] = useState('')
  // What you sent, shown at once while it saves; then the saved answer.
  const [sending, setSending] = useState<string | null>(null)
  const [saved, setSaved] = useState<string | null>(null)
  const sent = ask.answer ?? sending ?? undefined
  const name = first(ask.who)
  const level = levelNow()
  const send = (words: string) => {
    const answer = words.trim()
    if (!answer) return
    setSending(answer)
    setText('')
    void change(() => answerDuetQuestion(ask.id, answer))
  }
  // A guess of yours would answer it: confirming the guess sends it as your reply.
  const guess = decisionById(ask.decision)
  const offer = guess && guess.status !== 'conf' && !confirmed[guess.id] ? guess : undefined
  const held = offer
    ? 'Your Duet held this. Your guess answers it once you confirm it.'
    : level === 'off'
      ? `Your Duet is off, so ${name}’s question came straight to you.`
      : level === 'draft'
        ? 'Your Duet had nothing to draft from. No decision of yours covers this yet.'
        : 'Your Duet held this. No decision of yours covers it yet.'
  const savedDecision = decisionById(saved ?? ask.saved)
  // An answer made by confirming your guess is already a decision; a typed one can become one.
  const canSave = !!sent && !savedDecision && sent !== guess?.title
  const save = async (title: string, why: string) => {
    let made = ''
    const ok = await change(async () => {
      made = await logDecision({
        projectId: ask.project,
        threadId: ask.part ?? null,
        title,
        why,
        state: 'confirmed'
      })
    }, 'Saved as your decision')
    if (ok) setSaved(made)
  }

  return (
    <DialogContent className="flex max-h-[85vh] flex-col gap-0 overflow-hidden p-0 sm:max-w-md">
      <header className="flex items-center gap-3 border-b py-2 pr-12 pl-4">
        <PersonAvatar id={ask.who} className="size-8" />
        <div className="min-w-0">
          <DialogTitle className="truncate text-sm leading-tight font-medium">
            {PEOPLE[ask.who]?.name ?? name}
          </DialogTitle>
          <DialogDescription className="truncate text-xs">
            {[shortName(ask.project), ask.where].filter(Boolean).join(' · ')}
          </DialogDescription>
        </div>
      </header>

      <div
        className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 py-5"
        aria-live="polite"
      >
        <Bubble who={ask.who} when={whenOf(ask)}>
          {ask.message ?? `Asked ${ask.text}`}
        </Bubble>
        <DuetNote>
          <p className="leading-4">{held}</p>
          {offer && !sent && (
            <div className="flex flex-col items-start gap-2 rounded-lg border bg-background px-3 py-2 text-foreground">
              <p className="text-sm">{offer.title}</p>
              {offer.why ? (
                <Button
                  size="xs"
                  onClick={() => {
                    confirmDecision(offer.id)
                    send(offer.title)
                  }}
                >
                  Confirm and send
                </Button>
              ) : (
                <p className="text-xs text-muted-foreground">
                  It needs a why before you can confirm it.
                </p>
              )}
            </div>
          )}
        </DuetNote>
        {sent && (
          <Bubble who={ME.id} mine when={ask.answer ? undefined : 'Just now'}>
            {sent}
          </Bubble>
        )}
        {savedDecision && (
          <DuetNote>
            <p className="leading-4">Saved as your decision. Next time I can answer this.</p>
            <DecisionCard d={savedDecision} />
          </DuetNote>
        )}
      </div>

      <footer className={cn('flex flex-col gap-2.5 border-t p-3', sent && 'bg-muted/50')}>
        {sent ? (
          <>
            <Sent to={name} />
            {canSave && (
              <SaveAsDecision
                suggestion={ask.save ?? sent}
                onSave={(title, why) => void save(title, why)}
              />
            )}
          </>
        ) : (
          <Composer
            label={`Reply to ${name}`}
            placeholder={`Reply to ${name}…`}
            send={`Send to ${name}`}
            value={text}
            onChange={setText}
            onSend={() => send(text)}
          />
        )}
      </footer>
    </DialogContent>
  )
}

function Sent({ to }: { to: string }) {
  return (
    <div role="status" className="flex items-center gap-2.5 pl-1">
      <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-foreground text-background">
        <Check className="size-3" strokeWidth={3} />
      </span>
      <span className="min-w-0 flex-1 text-sm font-medium">Sent to {to}</span>
      <Button size="sm" onClick={closeReply}>
        Done
      </Button>
    </div>
  )
}

function Composer({
  label,
  placeholder,
  send,
  value,
  onChange,
  onSend
}: {
  label: string
  placeholder: string
  send: string
  value: string
  onChange: (v: string) => void
  onSend: () => void
}) {
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        onSend()
      }}
      className="flex items-end gap-2"
    >
      <Textarea
        autoFocus
        rows={1}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault()
            onSend()
          }
        }}
        placeholder={placeholder}
        aria-label={label}
        className="max-h-40 min-h-9 resize-none py-2"
      />
      <Button type="submit" size="icon" disabled={!value.trim()} aria-label={send}>
        <ArrowUp />
      </Button>
    </form>
  )
}

// One tap turns what you said into a decision. The words are yours to change first, and a confirmed
// decision needs its why.
function SaveAsDecision({
  suggestion,
  onSave
}: {
  suggestion: string
  onSave: (title: string, why: string) => void
}) {
  const [title, setTitle] = useState(suggestion)
  const [why, setWhy] = useState('')
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        onSave(title.trim(), why.trim())
      }}
      className="flex flex-col gap-2"
    >
      <Input
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        aria-label="Decision"
        className="h-8 bg-background text-sm"
      />
      <div className="flex items-center gap-2">
        <Input
          value={why}
          onChange={(e) => setWhy(e.target.value)}
          placeholder="Why? It’s the part people forget first."
          aria-label="Why"
          className="h-8 flex-1 bg-background text-sm"
        />
        <Button
          type="submit"
          size="sm"
          variant="outline"
          className="bg-background"
          disabled={!title.trim() || !why.trim()}
        >
          Save as decision
        </Button>
      </div>
    </form>
  )
}

// What your Duet says in the conversation: small, on its own line, under its mark.
export function DuetNote({ children }: { children: ReactNode }) {
  return (
    <div className="flex items-start gap-2 pl-8 text-xs text-muted-foreground">
      <PersonAvatar id={ME.id} agent className="size-4 shrink-0" />
      <div className="flex min-w-0 flex-1 flex-col items-stretch gap-2">{children}</div>
    </div>
  )
}

// A decision with whose it is and why, as the Duet shows it in a conversation.
export function DecisionCard({ d }: { d: Decision }) {
  const statusOf = useStatusOf()
  return (
    <div className="flex flex-col gap-1 rounded-lg border bg-background px-3 py-2 text-foreground">
      <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <PersonAvatar id={d.owner} className="size-4 text-[8px]" />
        {d.by ?? first(d.owner)}
        {d.when && ` · ${whenOf(d)}`}
      </span>
      <span className="flex items-start gap-1.5 text-sm font-medium">
        <StatusIcon status={statusOf(d)} className="mt-1 size-3 shrink-0" />
        {d.title}
      </span>
      {d.why && <span className="text-xs leading-relaxed text-muted-foreground">{d.why}</span>}
    </div>
  )
}

// One message: theirs on the left, yours on the right. In a group, theirs carry the sender's name.
export function Bubble({
  who,
  mine = false,
  name,
  when,
  children
}: {
  who: string
  mine?: boolean
  name?: string
  when?: string
  children: ReactNode
}) {
  return (
    <div className={cn('flex items-end gap-2', mine && 'flex-row-reverse')}>
      <PersonAvatar id={who} className="size-6 shrink-0" />
      <div className={cn('flex max-w-[80%] flex-col gap-1', mine && 'items-end')}>
        {name && <span className="px-1 text-[11px] text-muted-foreground">{name}</span>}
        <p
          className={cn(
            'rounded-2xl px-3.5 py-2 text-sm leading-relaxed',
            mine ? 'rounded-br-md bg-foreground text-background' : 'rounded-bl-md bg-muted'
          )}
        >
          {children}
        </p>
        {when && (
          <span className="px-1 text-[11px] text-muted-foreground tabular-nums">{when}</span>
        )}
      </div>
    </div>
  )
}
