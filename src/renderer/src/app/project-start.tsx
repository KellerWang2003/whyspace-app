import { useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import { ArrowRight, Check, Copy, X } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { liftToasts } from '@/components/ui/sonner'
import { ToolLogo } from '@/components/app/tool-logo'
import { connectedTools } from '@/lib/data'
import { navigate } from '@/lib/router'
import { DECISIONS, useDataVersion, type Project } from '@/lib/workspace'
import { cn } from '@/lib/utils'
import { openToolsPanel, useToConfirm, useToolNews } from './tools-model'

// A new project's start (Keller, Nov 24): a small card at the bottom right of its Home, like a cookie notice,
// that brings in what you already decided with your AI tool. The big title says what it's for, the start of
// the prompt shows what you'd copy (clicking it shows all of it), and Copy prompt copies it for Claude or
// ChatGPT, which logs those decisions through the Whyspace connector. With no AI tool connected yet, its
// button connects one first.
// It shows until the project has its first decision. When those come from your AI tool, it says how many
// came in and opens them where they wait for your yes, until you've answered them. Closing it is remembered
// per project, on this computer only. It took the place of a tray docked at Home's foot (Nov 23), which also
// had a box to talk the project through with your Duet.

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

// Whether you closed the project's start on this computer.
function useStartClosed(projectId: string): boolean {
  return useSyncExternalStore(subscribe, () => closed.includes(projectId))
}

/** What the card offers: to connect an AI tool first, the prompt to copy, or what came in. */
export type StartLook =
  { kind: 'connect' } | { kind: 'copy' } | { kind: 'came'; count: number; tools: string[] }

const BOTH = ['Claude', 'ChatGPT']

// Whether you've connected an AI tool to Whyspace, or null until that's known. Connecting happens in the AI
// tool, on Whyspace's allow page and in Settings › Connectors, which opens over this page, so it's read again
// when you come back to the window or Settings closes.
function useConnected(): boolean | null {
  const [connected, setConnected] = useState<boolean | null>(null)
  useEffect(() => {
    let live = true
    const look = () =>
      connectedTools().then(
        (tools) => live && setConnected(tools.length > 0),
        // Can't tell: the prompt works once a tool is connected, so the card offers it.
        () => live && setConnected((was) => was ?? true)
      )
    const back = () => {
      if (document.visibilityState === 'visible') void look()
    }
    void look()
    window.addEventListener('focus', back)
    window.addEventListener('hashchange', back)
    document.addEventListener('visibilitychange', back)
    return () => {
      live = false
      window.removeEventListener('focus', back)
      window.removeEventListener('hashchange', back)
      document.removeEventListener('visibilitychange', back)
    }
  }, [])
  return connected
}

/** A project's start on its Home, while it has one to show. */
export function ProjectStart({ project }: { project: Project }) {
  useDataVersion()
  const isClosed = useStartClosed(project.id)
  const waiting = useToConfirm()
  if (isClosed || project.archived) return null
  const decisions = DECISIONS.filter((d) => d.project === project.id)
  // What your AI tools logged here that still waits for your yes, by the tool that logged it.
  const cameFrom = waiting.flatMap((s) =>
    s.decisions.filter((d) => d.project === project.id).map(() => s.tool)
  )
  // Every decision here came from your own AI tools: only your own sessions load, so `chat` says so.
  const broughtIn = decisions.length > 0 && cameFrom.length > 0 && decisions.every((d) => d.chat)
  if (decisions.length > 0 && !broughtIn) return null
  return (
    <LiveStart
      project={project}
      came={
        broughtIn ? { kind: 'came', count: cameFrom.length, tools: [...new Set(cameFrom)] } : null
      }
    />
  )
}

// The card while it shows: it reads whether you've connected an AI tool, looks for what your tool logs while
// you're here (as Today does), and keeps toasts above it.
function LiveStart({
  project,
  came
}: {
  project: Project
  came: Extract<StartLook, { kind: 'came' }> | null
}) {
  useToolNews()
  const connected = useConnected()
  const place = useRef<HTMLDivElement>(null)
  const [leaving, setLeaving] = useState(false)
  const look: StartLook | null =
    came ?? (connected === null ? null : { kind: connected ? 'copy' : 'connect' })
  const showing = !!look

  // Toasts show at the window's bottom right too. While the card is there, they stack above it.
  useLayoutEffect(() => {
    const el = place.current
    if (!el || !showing) return
    const lift = () => liftToasts(Math.max(0, window.innerHeight - el.getBoundingClientRect().top))
    lift()
    const watch = new ResizeObserver(lift)
    watch.observe(el)
    window.addEventListener('resize', lift)
    return () => {
      watch.disconnect()
      window.removeEventListener('resize', lift)
      liftToasts(0)
    }
  }, [showing])

  if (!look) return null
  // It fades out, then stays closed.
  const close = () => {
    setLeaving(true)
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    window.setTimeout(() => closeStart(project.id), still ? 0 : 130)
  }
  return (
    <div ref={place}>
      <StartCard
        name={project.name}
        look={look}
        onClose={close}
        onConnect={() => navigate('/settings/connectors')}
        onReview={openToolsPanel}
        className={leaving ? 'hifi-fade-out' : 'hifi-rise'}
      />
    </div>
  )
}

// Copies the prompt; where the browser won't copy, the toast shows it to copy by hand.
function copyPrompt(text: string): Promise<boolean> {
  const copied = navigator.clipboard?.writeText(text) ?? Promise.reject(new Error('No clipboard'))
  return copied.then(
    () => true,
    () => {
      toast.error('Copying didn’t work. Copy the prompt from here.', { description: text })
      return false
    }
  )
}

/** The card itself: the gray tray's edge around a paper card, so it stands apart without a shadow. */
export function StartCard({
  name,
  look,
  copied: copiedFirst = false,
  whole: wholeFirst = false,
  onClose,
  onConnect,
  onReview,
  className
}: {
  name: string
  look: StartLook
  // The Components page shows it just copied, and with the whole prompt showing.
  copied?: boolean
  whole?: boolean
  onClose?: () => void
  onConnect?: () => void
  onReview?: () => void
  className?: string
}) {
  const title = useId()
  const prompt = startPrompt(name)
  const [copied, setCopied] = useState(copiedFirst)
  const timer = useRef(0)
  useEffect(() => () => window.clearTimeout(timer.current), [])
  // Copied shows on the button for a moment, not in a toast: toasts show where the card is.
  const copy = () =>
    void copyPrompt(prompt).then((ok) => {
      if (!ok) return
      setCopied(true)
      window.clearTimeout(timer.current)
      timer.current = window.setTimeout(() => setCopied(false), 2000)
    })
  return (
    <section
      aria-labelledby={title}
      className={cn('w-74 rounded-tray bg-tray p-(--tray-pad)', className)}
    >
      <div className="flex flex-col gap-4 rounded-tray-inner bg-background p-4">
        <div className="flex items-start justify-between">
          <Tools names={look.kind === 'came' ? look.tools : BOTH} />
          <Button
            variant="ghost"
            size="icon-sm"
            className="-mt-1 -mr-1 shrink-0 text-muted-foreground"
            aria-label="Close"
            onClick={onClose}
          >
            <X />
          </Button>
        </div>
        <h2 id={title} className="type-heading">
          {look.kind === 'came'
            ? `${look.count} ${look.count === 1 ? 'decision' : 'decisions'} came in`
            : 'Bring in what you’ve decided'}
        </h2>
        {look.kind !== 'came' && <Peek text={prompt} open={wholeFirst} />}
        {look.kind === 'connect' ? (
          <Button size="sm" className="w-full" onClick={onConnect}>
            Connect Claude or ChatGPT
          </Button>
        ) : look.kind === 'came' ? (
          <Button size="sm" className="w-full" onClick={onReview}>
            Review
            <ArrowRight />
          </Button>
        ) : (
          <Button size="sm" className="w-full" onClick={copy}>
            {copied ? <Check /> : <Copy />}
            {copied ? 'Copied' : 'Copy prompt'}
          </Button>
        )}
        <span className="sr-only" aria-live="polite">
          {copied ? 'Prompt copied' : ''}
        </span>
      </div>
    </section>
  )
}

// The prompt, cut short to three lines that fade out. Clicking it grows the card to show the whole prompt, and
// clicking again cuts it short (Keller, Nov 24). The card is pinned at its foot, so it grows upward.
function Peek({ text, open: openFirst }: { text: string; open: boolean }) {
  const [open, setOpen] = useState(openFirst)
  const box = useRef<HTMLButtonElement>(null)
  const was = useRef<number | null>(null)
  // The height eases from what it was to what it is now.
  useLayoutEffect(() => {
    const el = box.current
    const from = was.current
    was.current = null
    if (!el || from === null || window.matchMedia('(prefers-reduced-motion: reduce)').matches)
      return
    el.animate([{ height: `${from}px` }, { height: `${el.offsetHeight}px` }], GROW)
  }, [open])
  return (
    <button
      ref={box}
      type="button"
      aria-expanded={open}
      onClick={() => {
        was.current = box.current?.offsetHeight ?? null
        setOpen((o) => !o)
      }}
      className="overflow-hidden border-l-2 pl-3.5 text-left text-sm text-muted-foreground transition-colors hover:text-foreground"
    >
      <span className={open ? 'block' : 'line-clamp-3 peek-fade'}>{text}</span>
    </button>
  )
}
// The same ease as a card rising into place (.hifi-rise in globals.css).
const GROW = { duration: 240, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }

// The AI tools it's about, as overlapping marks: Claude and ChatGPT, or the ones that logged what came in.
function Tools({ names }: { names: string[] }) {
  return (
    <span className="flex items-center -space-x-1">
      {names.map((t) => (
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
