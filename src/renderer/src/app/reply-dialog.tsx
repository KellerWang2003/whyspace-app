import { useState, type ReactNode } from 'react'
import { ArrowUp, Check } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { DecisionCard as Slip } from '@/components/decisions/decision-card'
import { PersonAvatar } from '@/components/app/person'
import { answerAsk } from '@/lib/data'
import { sentence } from '@/lib/format'
import {
  DECISIONS,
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
import { cn } from '@/lib/utils'
import { whenOf } from './caught-model'
import { chatOfLine, openChatFor, useChats } from './chats-model'
import { closeReply, first, levelNow, useReply } from './duet-state'
import { answerSuggestion, saveAnswer } from './together'

// The reply window: a teammate's question your Duet held for you, opened from While you were away,
// and from Today when the question was asked outside Whyspace. It opens on your conversation with
// that teammate, so it's clear you're answering them and not your Duet. It is the same conversation
// as in Chats, and Open in Chats goes there. Sending swaps the composer for a sent receipt, and you
// can save your answer as a decision so your Duet can answer it next time.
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
  const { openDecision } = useStore()
  // The chat it was asked in, once your chats are here.
  useChats()
  const chat = chatOfLine(ask)
  // A reply your Duet drafted starts in the box, yours to change.
  const [text, setText] = useState(ask.answer ? '' : (ask.draft ?? ''))
  // What you sent, shown at once while it saves; then the saved answer.
  const [sending, setSending] = useState<string | null>(null)
  const name = first(ask.who)
  const level = levelNow()
  // Your answer goes to them in the chat they asked in. If it doesn't save, it's yours to send again.
  const send = (words: string) => {
    const answer = words.trim()
    if (!answer) return
    setSending(answer)
    setText('')
    void change(() => answerAsk(ask.id, answer)).then((ok) => {
      if (ok) return
      setSending(null)
      setText(answer)
    })
  }
  // A decision of yours that answers it: your Duet passes it on word for word. An open question of
  // yours that would answer it waits until you decide it. One you archived has left every list, so
  // it no longer answers anything.
  const found = DECISIONS.find((d) => d.id === ask.decision)
  const told = found?.status === 'decided'
  const offer = found?.status === 'open' ? found : undefined
  const sent = ask.answer ?? sending ?? (found && told ? sentence(found.title) : undefined)
  const draftFrom = ask.draft ? decisionById(ask.draftFrom) : undefined
  const held = offer
    ? 'Your Bobbin held this. Your open question answers it once you decide it.'
    : told
      ? 'Your Bobbin passed on your decision that answers it.'
      : ask.draft
        ? 'Your Bobbin drafted your reply from your decision.'
        : level === 'off'
          ? `Your Bobbin is off, so ${name}’s question came straight to you.`
          : level === 'draft'
            ? 'Your Bobbin had nothing to draft from. No decision of yours covers this yet.'
            : 'Your Bobbin held this. No decision of yours covers it yet.'
  const savedDecision = decisionById(ask.saved)
  // An answer that came from your decision is one already, and so is a draft sent as it was; a typed
  // one can become one, once it's saved.
  const canSave = !!ask.answer && !savedDecision && !told && ask.answer !== ask.draft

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
        <OpenInChats chat={chat} ask={ask.id} />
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
          {draftFrom && !sent && <DecisionCard d={draftFrom} />}
          {offer && !sent && (
            <Slip
              decision={offer}
              className="text-foreground"
              action={
                <Button
                  size="xs"
                  onClick={() => {
                    closeReply()
                    openDecision(offer.id)
                  }}
                >
                  Decide
                </Button>
              }
            />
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
                suggestion={answerSuggestion(ask, ask.answer ?? sent)}
                onSave={(title, why) => void saveAnswer(ask, title, why)}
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

// The same conversation, full size, in Chats, with the question ready to answer. Not for a question
// asked outside Whyspace: it has no chat here.
function OpenInChats({ chat, ask }: { chat?: string; ask: string }) {
  if (!chat) return null
  return (
    <Button
      variant="ghost"
      size="sm"
      className="ml-auto shrink-0 text-muted-foreground"
      onClick={() => {
        closeReply()
        openChatFor(chat, ask)
      }}
    >
      Open in Chats
    </Button>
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

// One tap turns what you said into a decision. The words are yours to change first, and the why is
// what people forget first.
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
          disabled={!title.trim()}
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

// A decision as the Duet shows it in a conversation: its folded slip.
export function DecisionCard({ d }: { d: Decision }) {
  return <Slip decision={d} className="text-foreground" />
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
