import { useState, useSyncExternalStore, type ReactNode } from 'react'
import { ArrowUp, Copy, X } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { ToolLogo } from '@/components/app/tool-logo'
import { askWhyspace, useCanAsk } from '@/lib/ask'
import { ME } from '@/lib/workspace'
import { cn } from '@/lib/utils'
import { DuetAvatar } from './duet-avatar'

// "What is this project about?" (Keller, Nov 23): a new project's two ways in, docked at the foot of its Home
// while the project has no decisions yet. Bringing them from your AI tool leads; talking it through with your
// Duet sits beside it. Knots and threads stay one click away above it, since a project can start without
// either. Closing it is remembered per project, on this computer only.
// Off Home for now (Keller, Nov 23): what it says and where it goes get designed later. The Components page still shows it.

const startPrompt = (project: string) =>
  `Use Whyspace to log what we’ve already decided for the project “${project}”. Go through this conversation and any files I’ve shared. Log each decision as one short sentence, with the reason we gave. Skip ideas we never agreed on.`

const KEY = 'whyspace.start-closed'
const watchers = new Set<() => void>()
function closedList(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '[]')
    return Array.isArray(v) ? v.map(String) : []
  } catch {
    return []
  }
}
let closed = closedList()
function closeStart(id: string) {
  closed = [...closed.filter((x) => x !== id), id]
  try {
    localStorage.setItem(KEY, JSON.stringify(closed))
  } catch {
    /* storage blocked: it stays closed until the page reloads */
  }
  watchers.forEach((w) => w())
}
const subscribe = (w: () => void) => {
  watchers.add(w)
  return () => watchers.delete(w)
}

/** Whether you closed the project's start (ProjectStart) on this computer. */
export function useStartClosed(projectId: string): boolean {
  return useSyncExternalStore(subscribe, () => closed.includes(projectId))
}

// Copies the prompt; where the browser won't copy, the toast shows it to copy by hand.
function copyPrompt(text: string) {
  const copied = navigator.clipboard?.writeText(text) ?? Promise.reject(new Error('No clipboard'))
  copied.then(
    () => toast('Prompt copied'),
    () => toast.error('Copying didn’t work. Copy the prompt from here.', { description: text })
  )
}

export function ProjectStart({
  projectId,
  name,
  onClose,
  className
}: {
  projectId: string
  name: string
  // The Components page shows it without remembering a close.
  onClose?: () => void
  className?: string
}) {
  const prompt = startPrompt(name)
  return (
    <section
      aria-labelledby="project-start"
      className={cn(
        'flex flex-col gap-1 rounded-tray bg-[color-mix(in_oklab,var(--foreground)_4%,var(--background))] p-(--tray-pad)',
        className
      )}
    >
      <div className="flex items-center gap-3 py-2 pr-2 pl-4">
        <h2 id="project-start" className="type-heading">
          What is this project about?
        </h2>
        <Button
          variant="ghost"
          size="icon-sm"
          className="ml-auto text-muted-foreground"
          aria-label="Close"
          onClick={onClose ?? (() => closeStart(projectId))}
        >
          <X />
        </Button>
      </div>
      <div className="grid grid-cols-1 gap-1 @2xl:grid-cols-2">
        <StartCard
          icon={<Tools />}
          title="Bring it from your AI tool"
          about="Paste this into Claude or ChatGPT. What you’ve decided there comes back here for you to confirm."
        >
          <div className="flex items-center gap-2 rounded-composer bg-muted p-(--composer-pad)">
            <span className="min-w-0 flex-1 truncate px-2 text-sm text-muted-foreground">
              {prompt}
            </span>
            <Button size="sm" className="shrink-0 rounded-lg" onClick={() => copyPrompt(prompt)}>
              <Copy />
              Copy prompt
            </Button>
          </div>
        </StartCard>
        <StartCard
          icon={<DuetAvatar owner={ME.id} className="size-7" />}
          title="Talk it through with Duet"
          about="Your Duet asks a few questions and writes down what you decide."
        >
          <DuetBox />
        </StartCard>
      </div>
    </section>
  )
}

function StartCard({
  icon,
  title,
  about,
  children
}: {
  icon: ReactNode
  title: string
  about: string
  children: ReactNode
}) {
  return (
    <div className="flex flex-col gap-3 rounded-tray-inner bg-background p-4">
      <div className="flex items-center gap-2.5">
        {icon}
        <h3 className="type-label text-base">{title}</h3>
      </div>
      <p className="text-sm text-muted-foreground">{about}</p>
      {/* The boxes sit at the cards' feet, so they line up whatever the words above them. */}
      <div className="mt-auto pt-1">{children}</div>
    </div>
  )
}

function Tools() {
  return (
    <span className="flex items-center -space-x-1">
      {['Claude', 'ChatGPT'].map((t) => (
        <span
          key={t}
          className="flex size-7 items-center justify-center rounded-full border bg-background"
        >
          <ToolLogo tool={t} className="size-3.5" />
        </span>
      ))}
    </span>
  )
}

// What you type here starts a new chat with your Duet, on the Duet tab.
function DuetBox() {
  const [text, setText] = useState('')
  const canAsk = useCanAsk()
  const send = () => {
    const words = text.trim()
    if (!words || !canAsk) return
    askWhyspace(words, undefined, true)
    setText('')
  }
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        send()
      }}
      className="flex items-end gap-2 rounded-composer bg-muted p-(--composer-pad)"
    >
      <Textarea
        rows={1}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault()
            send()
          }
        }}
        placeholder="Tell your Duet"
        aria-label="Tell your Duet"
        className="max-h-40 min-h-8 resize-none border-0 bg-transparent px-2 py-1.5 shadow-none focus-visible:shadow-none! focus-visible:ring-0"
      />
      {/* Forest only once there is something to send, as in every message box. */}
      <Button
        type="submit"
        size="icon-sm"
        variant={text.trim() ? 'default' : 'ghost'}
        className={cn(
          'shrink-0 rounded-lg',
          !text.trim() && 'text-muted-foreground disabled:opacity-100'
        )}
        disabled={!text.trim() || !canAsk}
        aria-label="Send"
      >
        <ArrowUp />
      </Button>
    </form>
  )
}
