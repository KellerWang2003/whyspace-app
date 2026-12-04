import { useEffect, useState } from 'react'
import { ChevronDown, ChevronRight, CircleCheck, ListTodo, RotateCcw, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { MarkIcon } from '@/components/app/status-badge'
import { PersonAvatar } from '@/components/app/person'
import { CardBand, Suggestions } from '@/app/needs-focus'
import type { Answer, Side } from '@/app/needs-model'
import { Illo } from '@/components/brand/illo/pieces'
import type { Mark } from '@/lib/marks'
import { cn } from '@/lib/utils'

// The open overlay, one at a time (Keller picked it Nov 13): the Needs you card from Today, one thing at a
// time, in the same words. Alerts (a possible misalignment) come first; asks (anything that needs your judgment)
// after. Since Nov 25, when what's logged became decided, only alerts show here.
// Under the card: Saved, the log of this session, folded; then what waits elsewhere, in Today.
// Whoever shows it turns what needs you into OverlayItems (screens/overlay-items.ts).

// What the card shows for a moment after you answer: what was saved, and Undo where it can be taken back.
export type Flash = { text: string; note?: string; undo?: () => void }
// What an answer says back: nothing, or whether it saved, once it has.
type Saved = void | Promise<boolean>
// An answer, plus the note it leaves (`flash`, given what you typed, when it asks you to type).
export type OverlayAnswer = Omit<Answer, 'run' | 'input'> & {
  run?: () => Saved
  input?: { placeholder: string; save: string; run: (text: string) => Saved; optional?: boolean }
  flash?: (text?: string) => Flash
}
export type OverlayItem = {
  id: string
  // alert: a possible misalignment, the only thing that opens the overlay by itself. ask: needs your judgment.
  level: 'alert' | 'ask'
  title: string
  sides: Side[]
  answers: OverlayAnswer[]
  // A clash's "Ask Trevor why": the other person's Duet answers in the card from their decision, then you
  // can still ask them. The card shows it; `send` asks the person.
  ask?: { face: string; name: string; text: string; why?: string; when?: string; send?: () => void }
  // A way out that isn't a suggestion, beside Skip: "Not a clash" on a clash.
  quiet?: { label: string; run: () => Saved; flash?: () => Flash }
  // Runs once the card is the one on top. A clash notes that you've seen it.
  shown?: () => void
}
// A line in Saved: a decision's mark (or a knot), your words, your why.
export type LogEntry = {
  id: string
  mark: Mark | 'task'
  title: string
  note?: string
  onRemove?: () => void
}

export function OverlayStack({
  items,
  log,
  more,
  first,
  className
}: {
  items: OverlayItem[]
  log: LogEntry[]
  // What waits outside this thread: "3 more in Today". Without a count, it says "Open Today".
  more?: { n?: number; onOpen: () => void }
  // The card to show first, like the clash that opened the overlay by itself.
  first?: string
  className?: string
}) {
  // Skip takes a card out of the stack, into a short list you can put it back from (as in Today).
  const [skipped, setSkipped] = useState<string[]>([])
  const [front, setFront] = useState<string[]>(() => (first ? [first] : []))
  // "1 of 4" counts what you've moved past since it opened, skipped cards included.
  const [seen, setSeen] = useState<string[]>(() => items.map((i) => i.id))
  const added = items.filter((i) => !seen.includes(i.id)).map((i) => i.id)
  if (added.length) setSeen([...seen, ...added])
  const [typing, setTyping] = useState<{ id: string; answer: number } | null>(null)
  const [text, setText] = useState('')
  const [flash, setFlash] = useState<Flash | null>(null)
  // The clashes whose other owner's Duet has answered in the card.
  const [asked, setAsked] = useState<string[]>([])

  // The note after an answer stays a few seconds, then the log keeps it.
  useEffect(() => {
    if (!flash) return
    const t = setTimeout(() => setFlash(null), 4000)
    return () => clearTimeout(t)
  }, [flash])

  const rank = (i: OverlayItem) => (front.includes(i.id) ? front.indexOf(i.id) : front.length)
  const queue = items.filter((i) => !skipped.includes(i.id)).sort((a, b) => rank(a) - rank(b))
  const out = items.filter((i) => skipped.includes(i.id))
  const it = queue[0]
  const total = seen.length + added.length
  const pos = total - queue.length + 1
  const stop = () => {
    setTyping(null)
    setText('')
  }

  // "Ask Trevor why" turns into "Ask Trevor" once his Duet has answered.
  const answersOf = (item: OverlayItem): OverlayAnswer[] => {
    const ask = item.ask
    if (!ask) return item.answers
    return item.answers.map((a): OverlayAnswer => {
      if (a.icon !== 'talk') return a
      if (!asked.includes(item.id)) return { ...a, run: () => setAsked((x) => [...x, item.id]) }
      return { label: `Ask ${ask.name}`, icon: 'talk', run: () => ask.send?.() }
    })
  }
  // The note shows once the answer has saved. One that didn't save leaves none: a toast says why.
  const leave = (saved: Saved, note?: () => Flash) => {
    if (!note) return
    if (!saved) return setFlash(note())
    void saved.then((ok) => ok && setFlash(note()))
  }
  const answers = it ? answersOf(it) : []
  const writing = it && typing?.id === it.id ? answers[typing.answer] : undefined

  const top = it?.id
  useEffect(() => {
    it?.shown?.()
    // Once for each card that comes on top, not for each new copy of it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [top])

  return (
    <div className={cn('flex flex-col gap-2 p-(--overlay-pad)', className)}>
      {flash && (
        <FlashNote
          flash={flash}
          onUndo={() => {
            flash.undo?.()
            setFlash(null)
          }}
        />
      )}

      {it ? (
        <section aria-label="Needs you" className="flex flex-col gap-1.5">
          {(total > 1 || out.length > 0) && (
            <div className="flex items-center gap-2 px-2 text-xs text-muted-foreground tabular-nums">
              <span className="flex-1">
                {pos} of {total}
              </span>
              {out.length > 0 && (
                <SkippedMenu
                  items={out}
                  onPutBack={(item) => {
                    setSkipped((s) => s.filter((x) => x !== item.id))
                    setFront((f) => [item.id, ...f.filter((x) => x !== item.id)])
                  }}
                />
              )}
            </div>
          )}
          <Card
            key={it.id}
            item={it}
            answers={answers}
            asked={asked.includes(it.id)}
            behind={Math.min(queue.length - 1, 2)}
            writing={writing?.input}
            text={text}
            onText={setText}
            onSubmit={() => {
              const words = text.trim()
              if (!writing?.input || (!words && !writing.input.optional)) return
              const { flash: note } = writing
              leave(writing.input.run(words), note && (() => note(words)))
              stop()
            }}
            onCancel={stop}
            onPick={(a, i) => {
              if (a.input) {
                setTyping({ id: it.id, answer: i })
                setText('')
              } else leave(a.run?.(), a.flash)
            }}
            onSkip={() => {
              setSkipped((s) => [...s, it.id])
              setFront((f) => f.filter((x) => x !== it.id))
              stop()
            }}
            onQuiet={() => {
              const quiet = it.quiet
              if (quiet) leave(quiet.run(), quiet.flash)
              stop()
            }}
          />
        </section>
      ) : (
        <div className="flex flex-col items-center gap-2 px-2 pt-3 pb-2 text-center">
          <Illo name="caught-up" className="h-12" />
          <p className="text-xs text-muted-foreground">Nothing needs you here.</p>
          {out.length > 0 && (
            <SkippedMenu
              items={out}
              onPutBack={(item) => setSkipped((s) => s.filter((x) => x !== item.id))}
            />
          )}
        </div>
      )}

      <SavedFold log={log} />
      {more && (more.n === undefined || more.n > 0) && (
        <button
          type="button"
          onClick={more.onOpen}
          className="flex w-full items-center gap-2 rounded-md px-2 py-2 text-xs text-muted-foreground outline-none hover:bg-foreground/5 hover:text-foreground focus-ring"
        >
          <span className="flex-1 text-left">
            {more.n === undefined ? 'Open Today' : `${more.n} more in Today`}
          </span>
          <ChevronRight className="size-3.5" />
        </button>
      )}
    </div>
  )
}

// One thing that needs you: the sentence, the two sides, and the answers as Suggested chips, with Skip at
// the end of their row. The next ones peek out underneath.
function Card({
  item,
  answers,
  asked,
  behind,
  writing,
  text,
  onText,
  onSubmit,
  onCancel,
  onPick,
  onSkip,
  onQuiet
}: {
  item: OverlayItem
  answers: OverlayAnswer[]
  asked: boolean
  behind: number
  writing?: OverlayAnswer['input']
  text: string
  onText: (text: string) => void
  onSubmit: () => void
  onCancel: () => void
  onPick: (a: OverlayAnswer, i: number) => void
  onSkip: () => void
  onQuiet: () => void
}) {
  const alert = item.level === 'alert'
  return (
    <div className={cn('relative isolate', behind > 0 && (behind > 1 ? 'mb-3' : 'mb-1.5'))}>
      {/* The cards still to come, as edges under this one. */}
      {Array.from({ length: behind }, (_, i) => (
        <span
          key={i}
          aria-hidden
          className={cn(
            'absolute inset-x-0 h-10 rounded-overlay-card ring-1 ring-foreground/7',
            i === 0 ? '-bottom-1.5 z-[-1] mx-2.5 bg-card/80' : '-bottom-3 z-[-2] mx-5 bg-card/50'
          )}
        />
      ))}
      <article
        aria-label={item.title}
        data-level={item.level}
        className={cn(
          'animate-in rounded-overlay-card bg-card px-4 pt-3.5 pb-4 ring-1 duration-200 fade-in-0 slide-in-from-bottom-1',
          alert ? 'ring-rose-ink/28' : 'ring-foreground/5'
        )}
      >
        <CardBand
          kind={alert ? 'misalign' : 'open'}
          className="-mx-4 -mt-3.5 mb-3 rounded-t-overlay-card px-4 py-1.5"
        />
        <p className="font-serif text-[17px] leading-[1.25] text-balance">
          {/* A clash's title is a sentence about two decisions, so it has no mark of its own (Nov 25: no ▲). */}
          {!alert && (
            <MarkIcon mark="empty" className="mr-1.5 inline-block size-3.5 align-[-1px]" />
          )}
          {item.title}
        </p>

        <div className={cn('mt-3 grid gap-1.5', item.sides.length > 1 && 'grid-cols-2')}>
          {item.sides.map((s, i) => (
            <div
              key={i}
              className={cn(
                'min-w-0 rounded-xl bg-muted px-3 py-2',
                item.ask && asked && i === 1 && 'ring-1 ring-foreground/15'
              )}
            >
              <p className="text-[11px] leading-4 text-muted-foreground">{s.label}</p>
              <p className="mt-0.5 text-xs leading-snug font-medium">{s.text}</p>
              {s.note && (
                <p className="mt-0.5 text-[11px] leading-snug text-muted-foreground">{s.note}</p>
              )}
            </div>
          ))}
        </div>

        {item.ask && asked && <Reply ask={item.ask} />}

        {writing ? (
          <form
            className="mt-4 flex flex-wrap gap-1.5"
            onSubmit={(e) => {
              e.preventDefault()
              onSubmit()
            }}
          >
            <Input
              autoFocus
              value={text}
              onChange={(e) => onText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  e.stopPropagation()
                  onCancel()
                }
              }}
              placeholder={writing.placeholder}
              aria-label={writing.placeholder}
              className="h-7 min-w-0 flex-1 basis-full text-xs"
            />
            <Button type="submit" size="xs" disabled={!text.trim() && !writing.optional}>
              {writing.save}
            </Button>
            <Button
              type="button"
              size="xs"
              variant="ghost"
              className="text-muted-foreground"
              onClick={onCancel}
            >
              Cancel
            </Button>
          </form>
        ) : (
          <Suggestions
            compact
            answers={answers}
            pick={(_, i) => onPick(answers[i], i)}
            note={
              <span className="flex items-center gap-1">
                {item.quiet && (
                  <Button
                    variant="ghost"
                    size="xs"
                    className="text-muted-foreground"
                    onClick={onQuiet}
                  >
                    {item.quiet.label}
                  </Button>
                )}
                <Button
                  variant="ghost"
                  size="xs"
                  className="text-muted-foreground"
                  onClick={onSkip}
                >
                  Skip
                </Button>
              </span>
            }
          />
        )}
      </article>
    </div>
  )
}

// Their Duet's answer, from their decision and its why. It hangs off their side (a small notch points up at
// it), so it reads as theirs (Keller, Nov 14).
function Reply({ ask }: { ask: NonNullable<OverlayItem['ask']> }) {
  return (
    <div className="relative mt-2 animate-in rounded-xl border border-foreground/10 bg-card px-3 py-2.5 duration-200 fade-in-0">
      <span
        aria-hidden
        className="absolute -top-[5px] right-[22%] size-2.5 rotate-45 border-t border-l border-foreground/10 bg-card"
      />
      <span className="flex min-w-0 items-center gap-1.5 text-[11px] leading-4 text-muted-foreground">
        <PersonAvatar id={ask.face} agent className="size-4 shrink-0" />
        <span>
          <span className="font-medium text-foreground">{ask.name}’s Bobbin</span> answers for{' '}
          {ask.name}
        </span>
      </span>
      <p className="mt-1.5 text-xs leading-5">{ask.why ?? ask.text}</p>
      <p className="mt-1 text-[11px] leading-4 text-muted-foreground">
        From {ask.name}’s decision{ask.when ? `, ${ask.when}` : ''}
      </p>
    </div>
  )
}

// Saved a moment ago, with Undo while it shows.
function FlashNote({ flash, onUndo }: { flash: Flash; onUndo: () => void }) {
  return (
    <div
      role="status"
      className="flex animate-in items-start gap-2 rounded-overlay-card bg-card/70 px-3 py-2 duration-200 fade-in-0"
    >
      <CircleCheck className="mt-px size-3.5 shrink-0 text-primary" />
      <div className="min-w-0 flex-1">
        <p className="text-xs font-medium">{flash.text}</p>
        {flash.note && (
          <p className="mt-0.5 text-[11px] leading-snug text-muted-foreground">{flash.note}</p>
        )}
      </div>
      {flash.undo && (
        <button
          type="button"
          onClick={onUndo}
          className="shrink-0 rounded-sm text-[11px] font-medium outline-none hover:underline focus-ring"
        >
          Undo
        </button>
      )}
    </div>
  )
}

// What you saved this session: a record, not something to act on, so it sits on the layer, folded.
function SavedFold({ log }: { log: LogEntry[] }) {
  const [open, setOpen] = useState(false)
  return (
    <section aria-label="Saved this session">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center gap-2 rounded-md px-2 py-2 text-xs outline-none hover:bg-foreground/5 focus-ring"
      >
        <span className="flex-1 text-left font-medium">Saved</span>
        <span className="text-muted-foreground tabular-nums">{log.length}</span>
        <ChevronDown
          className={cn(
            'size-3.5 text-muted-foreground transition-transform duration-300',
            open && 'rotate-180'
          )}
        />
      </button>
      {open &&
        (log.length ? (
          <ul className="flex flex-col gap-0.5 pb-1">
            {log.map((e) => (
              <li
                key={e.id}
                className="group flex items-start gap-2 rounded-md px-2 py-1.5 text-xs"
              >
                {e.mark === 'task' ? (
                  <ListTodo className="mt-px size-3.5 shrink-0 text-muted-foreground" />
                ) : (
                  <MarkIcon mark={e.mark} className="mt-px size-3.5 shrink-0" />
                )}
                <span className="min-w-0 flex-1 leading-snug">
                  {e.title}
                  {e.note && <span className="text-muted-foreground"> · {e.note}</span>}
                </span>
                {e.onRemove && (
                  <button
                    type="button"
                    aria-label={`Remove: ${e.title}`}
                    onClick={e.onRemove}
                    className="rounded-sm p-0.5 text-muted-foreground opacity-0 group-hover:opacity-100 hover:text-foreground focus-visible:opacity-100"
                  >
                    <X className="size-3" />
                  </button>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p className="px-2 pb-2 text-xs text-muted-foreground">Nothing yet</p>
        ))}
    </section>
  )
}

// "1 skipped": the cards you skipped, to put one back on top.
function SkippedMenu({
  items,
  onPutBack
}: {
  items: OverlayItem[]
  onPutBack: (item: OverlayItem) => void
}) {
  const [open, setOpen] = useState(false)
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <button
            type="button"
            className="inline-flex items-center gap-1 text-xs text-muted-foreground tabular-nums transition-colors hover:text-foreground data-popup-open:text-foreground"
          >
            {items.length} skipped
            <ChevronDown className="size-3" />
          </button>
        }
      />
      <PopoverContent align="end" className="w-72 max-w-[calc(100vw-2rem)] p-1.5">
        <ul className="flex flex-col">
          {items.map((it) => (
            <li key={it.id}>
              <button
                type="button"
                onClick={() => {
                  onPutBack(it)
                  setOpen(false)
                }}
                className="group flex w-full items-start gap-2.5 rounded-[10px] px-2.5 py-2 text-left text-xs transition-colors hover:bg-[var(--hifi-fill,var(--muted))] focus-ring"
              >
                <span className="line-clamp-2 min-w-0 flex-1">{it.title}</span>
                <span className="mt-px inline-flex shrink-0 items-center gap-1 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">
                  <RotateCcw className="size-3" />
                  Put back
                </span>
              </button>
            </li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  )
}
