import { useState } from 'react'
import { ArrowUp } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { StatusIcon } from '@/components/app/status-badge'
import { ThinkingLoop } from '@/components/brand/ribbons'
import { CaughtList } from '@/app/caught'
import type { DuetMsg } from '@/app/duet-state'
import { threadOf } from '@/app/threads'
import { ASK_LABEL } from '@/lib/ask'
import { useStore } from '@/lib/store'
import { cn } from '@/lib/utils'
import { useStatusOf } from '@/lib/work'
import { DECISIONS, ME, useDataVersion } from '@/lib/workspace'
import type { Jumpstart } from './conversation'

// The parts of a conversation with your Duet: the messages, the hello of a new chat with a few ways
// in, and the box you type in. The Duet tab puts them together (app/duet-page.tsx).

// A small time-aware hello.
function greeting(name: string, hour = new Date().getHours()) {
  if (hour < 5) return 'Hey, night owl'
  if (hour < 12) return `Good morning, ${name}`
  if (hour < 18) return `Good afternoon, ${name}`
  if (hour < 22) return `Good evening, ${name}`
  return `Still up, ${name}?`
}

// Yours sit on the right in a bubble; your Duet's are plain text, with the decisions it cites under
// them. A citation opens the decision over the page you're on. A decision that was withdrawn since
// has left every list, and leaves here too.
export function Messages({ msgs }: { msgs: DuetMsg[] }) {
  const { openDecision } = useStore()
  const statusOf = useStatusOf()
  useDataVersion()
  return msgs.map((msg) => (
    <div key={msg.id} className={cn('space-y-1.5', msg.who === 'me' && 'flex justify-end')}>
      {msg.thinking && !msg.text ? (
        <span role="status" className="flex items-center gap-2 text-sm">
          <ThinkingLoop className="h-6 w-11" />
          <span className="font-medium">Your Duet</span>
          <span className="text-muted-foreground">Thinking</span>
        </span>
      ) : (
        <div
          className={cn(
            'text-sm whitespace-pre-line',
            msg.who === 'me' && 'max-w-[80%] rounded-2xl bg-muted px-3 py-1.5'
          )}
        >
          {msg.text}
        </div>
      )}
      {msg.refs?.map((id) => {
        const d = DECISIONS.find((x) => x.id === id)
        if (!d) return null
        return (
          <button
            key={d.id}
            type="button"
            onClick={() => openDecision(d.id)}
            className="flex w-full items-center gap-2 rounded-md border px-2.5 py-1.5 text-left text-xs hover:bg-muted"
          >
            <StatusIcon status={statusOf(d)} className="size-3.5 text-muted-foreground" />
            <span className="flex-1 truncate">{d.title}</span>
            {d.part && (
              <span className="text-muted-foreground">{threadOf(d.project, d.part).name}</span>
            )}
          </button>
        )
      })}
      {msg.caught && (
        <div className="pt-1.5">
          <CaughtList projectId={msg.caught.project} compact />
        </div>
      )}
    </div>
  ))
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
export function Composer({
  placeholder,
  onSend,
  busy,
  className
}: {
  placeholder: string
  onSend: (q: string) => Promise<boolean>
  busy?: boolean
  className?: string
}) {
  const [text, setText] = useState('')
  const submit = () => {
    const words = text.trim()
    if (!words || busy) return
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
      <div className="mt-1 flex items-center justify-end gap-1">
        <Button
          type="submit"
          size="icon"
          className="size-7 shrink-0 rounded-lg shadow-none"
          disabled={!text.trim() || busy}
          aria-label="Send message"
        >
          <ArrowUp className="size-4" />
        </Button>
      </div>
    </form>
  )
}
