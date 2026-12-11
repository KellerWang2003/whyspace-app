import { useEffect, useState } from 'react'
import { ArrowRight, ArrowUp } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { FieldError } from '@/components/ui/field'
import { ArtifactChip } from '@/components/app/artifact-card'
import { DecisionRow } from '@/components/decisions/decision-card'
import { ThinkingLoop } from '@/components/brand/ribbons'
import { CaughtList } from '@/app/caught'
import { DriveChangeCard } from '@/app/drive-change'
import { SURE_LABEL } from '@/app/duet'
import type { DuetMsg } from '@/app/duet-state'
import { SureMark } from '@/app/sure-mark'
import { ToldSlip } from '@/app/told-slip'
import { itemOf } from '@/app/work'
import { openArtifact } from '@/app/artifact-open'
import { ASK_LABEL, filterDecisions } from '@/lib/ask'
import { navigate } from '@/lib/router'
import { useStore } from '@/lib/store'
import { cn } from '@/lib/utils'
import { useWithdrawn } from '@/lib/work'
import { ARTIFACTS, DECISIONS, ME, useDataVersion } from '@/lib/workspace'
import type { Jumpstart } from './conversation'

// The parts of a conversation with your Duet: the messages, the hello of a new chat with a few ways
// in, and the box you type in. The Duet tab puts them together (app/duet-page.tsx).

// How close to a box's limit its count starts to show.
const COUNT_FROM = 200

// A small time-aware hello.
function greeting(name: string, hour = new Date().getHours()) {
  if (hour < 5) return 'Hey, night owl'
  if (hour < 12) return `Good morning, ${name}`
  if (hour < 18) return `Good afternoon, ${name}`
  if (hour < 22) return `Good evening, ${name}`
  return `Still up, ${name}?`
}

// Yours sit on the right in a bubble; your Duet's are plain text. Under an answer: how sure your
// Duet was, then what it cites. A decision opens over the page you're on, and so does a doc, in
// its drawer. A doc kept in Whyspace says which version your Duet read, and the newest one when it
// has changed since. A decision that was withdrawn since has left every list, and leaves here too,
// like a doc that was removed.
// While an answer is on its way it says "Thinking", or the doc it's reading, then its words show
// as they're written. A decision you told your Bobbin shows as its slip (app/told-slip.tsx), and a change it
// suggested to a Google Drive file as its card, with Make the change (app/drive-change.tsx).
export function Messages({ msgs }: { msgs: DuetMsg[] }) {
  const { openDecision } = useStore()
  const withdrawn = useWithdrawn()
  useDataVersion()
  return (
    <>
      {msgs.map((msg, i) => {
        const decisions = (msg.refs ?? []).flatMap((id) =>
          DECISIONS.filter((x) => x.id === id && !withdrawn(x))
        )
        // A Drive file it suggested a change to shows on the change's card, not again as a source.
        const changing = new Set(msg.changes?.map((c) => c.artifact))
        const docs = (msg.docs ?? []).flatMap(({ id, version }) => {
          const a = ARTIFACTS.find((x) => x.id === id)
          return a && !changing.has(id) ? [{ doc: itemOf(a), version }] : []
        })
        // Several decisions of one project also open together, on that project's Decisions tab.
        const project = decisions[0]?.project
        const together =
          msg.who === 'ai' && decisions.length > 1 && decisions.every((d) => d.project === project)
        // The question this answers, to name the filter by.
        const question = msgs
          .slice(0, i)
          .reverse()
          .find((m) => m.who === 'me')?.text
        return (
          <div key={msg.id} className={cn('space-y-1.5', msg.who === 'me' && 'flex justify-end')}>
            {msg.thinking && !msg.text ? (
              <span role="status" className="flex items-center gap-2 text-sm">
                <ThinkingLoop className="h-6 w-11 shrink-0" />
                <span className="shrink-0 font-medium">Your Bobbin</span>
                <span className="min-w-0 truncate text-muted-foreground">
                  {msg.reading
                    ? `Reading ${msg.reading}`
                    : msg.changing
                      ? `Suggesting a change to ${msg.changing}`
                      : 'Thinking'}
                </span>
              </span>
            ) : msg.log ? (
              <ToldSlip log={msg.log} said={msg.text} />
            ) : (
              <div
                className={cn(
                  'text-sm whitespace-pre-line select-text',
                  msg.who === 'me' && 'max-w-[80%] rounded-2xl bg-muted px-3 py-1.5'
                )}
              >
                {msg.text}
              </div>
            )}
            {msg.changes && msg.changes.length > 0 && (
              <div className="flex flex-col gap-2 pt-1.5">
                {msg.changes.map((c) => (
                  <DriveChangeCard key={c.id} change={c} />
                ))}
              </div>
            )}
            {msg.sure && (
              <span className="flex items-center gap-2 pt-0.5 text-xs text-muted-foreground">
                <SureMark sure={msg.sure} />
                <span className={cn(msg.sure === 'unsure' && 'font-medium text-foreground')}>
                  {SURE_LABEL[msg.sure]}
                </span>
              </span>
            )}
            {decisions.length > 0 && (
              <div className="flex flex-col divide-y overflow-hidden rounded-xl border bg-paper">
                {decisions.map((d) => (
                  <DecisionRow
                    key={d.id}
                    decision={d}
                    stacked
                    onOpen={() => openDecision(d.id)}
                    className="rounded-none px-3 py-2"
                  />
                ))}
              </div>
            )}
            {docs.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {docs.map(({ doc, version }) => {
                  const newest = doc.versions?.[0]?.number
                  return (
                    <ArtifactChip
                      key={doc.id}
                      artifact={doc}
                      note={
                        version
                          ? newest && newest > version
                            ? `v${version} · now v${newest}`
                            : `v${version}`
                          : undefined
                      }
                      onOpen={() => openArtifact(doc.id)}
                    />
                  )
                })}
              </div>
            )}
            {together && (
              <Button
                variant="ghost"
                size="xs"
                className="-ml-2 text-muted-foreground"
                onClick={() => {
                  filterDecisions(
                    decisions.map((d) => d.id),
                    question ?? ''
                  )
                  navigate(`/p/${project}/decisions`)
                }}
              >
                See these in Decisions
                <ArrowRight />
              </Button>
            )}
            {msg.caught && (
              <div className="pt-1.5">
                <CaughtList projectId={msg.caught.project} compact />
              </div>
            )}
          </div>
        )
      })}
    </>
  )
}

// Empty conversation: a small hello, then a few ways in.
export function Greeting({ className }: { className?: string }) {
  return (
    <h2 className={cn('text-center type-display', className)}>{greeting(ME.name.split(' ')[0])}</h2>
  )
}

export function Jumpstarts({
  jumpstarts,
  onSend,
  className
}: {
  jumpstarts: Jumpstart[]
  onSend: (q: string) => void
  className?: string
}) {
  return (
    <div className={cn('space-y-0.5', className)}>
      {jumpstarts.map(({ icon: Icon, label }) => (
        <button
          key={label}
          type="button"
          onClick={() => onSend(label)}
          className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground"
        >
          <Icon className="size-3.5 shrink-0" />
          <span className="truncate">{label}</span>
        </button>
      ))}
    </div>
  )
}

// A text box that sends on Enter. What you typed leaves the box at once; if it didn't save, the
// words come back. `busy`: your Duet is still answering, so the next message waits.
// `max`: the most characters it sends. Near it a count shows; past it Send waits and `tooLong`
// says why. `given`: words to put in the box, like a question asked from a decision that got no
// answer; `onGiven` once they're in. `note`: a line in the box's corner, like how much of the
// month's AI credits are used.
export function Composer({
  placeholder,
  onSend,
  busy,
  max,
  tooLong,
  given,
  onGiven,
  onDraft,
  note,
  className
}: {
  placeholder: string
  onSend: (q: string) => Promise<boolean>
  busy?: boolean
  max?: number
  tooLong?: string
  given?: string
  onGiven?: () => void
  // Told what's typed and not sent yet, and '' when the box goes away.
  onDraft?: (words: string) => void
  note?: string
  className?: string
}) {
  const [text, setText] = useState('')
  // Words given to the box go in once, unless you've typed something since.
  const [taken, setTaken] = useState<string>()
  if (given !== taken) {
    setTaken(given)
    if (given && !text) setText(given)
  }
  useEffect(() => {
    if (given) onGiven?.()
  }, [given, onGiven])
  useEffect(() => onDraft?.(text), [text, onDraft])
  useEffect(() => () => onDraft?.(''), [onDraft])
  const length = text.trim().length
  const over = max !== undefined && length > max
  const submit = () => {
    const words = text.trim()
    if (!words || busy || over) return
    setText('')
    void onSend(words).then((ok) => {
      if (!ok) setText((now) => now || words)
    })
  }
  return (
    <form
      className={cn(
        'rounded-2xl border border-border/80 bg-background p-2.5 transition-colors focus-within:border-ring/50',
        className
      )}
      onSubmit={(e) => {
        e.preventDefault()
        submit()
      }}
    >
      <textarea
        rows={2}
        aria-label={ASK_LABEL}
        aria-invalid={over || undefined}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault()
            submit()
          }
        }}
        placeholder={placeholder}
        className="block max-h-40 min-h-12 w-full resize-none bg-transparent px-1.5 py-1 text-sm leading-relaxed outline-none placeholder:text-muted-foreground/70"
      />
      <div className="mt-1 flex items-center justify-end gap-2">
        {over && tooLong ? (
          <FieldError className="mr-auto px-1.5 text-xs">{tooLong}</FieldError>
        ) : (
          note && (
            <p role="status" className="mr-auto min-w-0 px-1.5 text-xs text-muted-foreground">
              {note}
            </p>
          )
        )}
        {max !== undefined && length > max - COUNT_FROM && (
          <span
            className={cn(
              'shrink-0 text-xs whitespace-nowrap tabular-nums',
              over ? 'text-destructive' : 'text-muted-foreground'
            )}
          >
            {length.toLocaleString('en-US')} / {max.toLocaleString('en-US')}
          </span>
        )}
        <Button
          type="submit"
          size="icon"
          className="size-7 shrink-0 rounded-lg shadow-none"
          disabled={!text.trim() || busy || over}
          aria-label="Send message"
        >
          <ArrowUp className="size-4" />
        </Button>
      </div>
    </form>
  )
}
