import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type RefObject
} from 'react'
import { Check, Copy, X } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { liftToasts } from '@/components/ui/sonner'
import { ToolLogo } from '@/components/app/tool-logo'
import { connectedTools } from '@/lib/data'
import { navigate } from '@/lib/router'
import { DECISIONS, useDataVersion, type Project } from '@/lib/workspace'
import { cn } from '@/lib/utils'
import { useToolNews } from './tools-model'

// A new project's start (Keller, Nov 24): a small card at the bottom right of its Home, like a cookie notice,
// that brings in what you already decided with your AI tool. A small "Quick start" sits on top. The biggest line
// says what to do, copy the prompt into your existing project in your AI tool, and names no tool: it ends with two
// AI tools' marks that roll on to two others every few seconds, so it reads as whichever ones you use. Under it,
// the start of the prompt shows what you'd copy (clicking it shows all of it), and Copy prompt copies it. Your AI
// tool logs those decisions through the Whyspace connector. With no AI tool connected yet, the line and its button
// connect one first.
// It shows until the project has its first decision, from your AI tool or anyone, and then it goes: Latest
// updates shows what came in. Closing it is remembered per project, on this computer only. It took the place
// of a tray docked at Home's foot (Nov 23), which also had a box to talk the project through with your Duet.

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
/** Closes a project's Quick start for good, on this computer: Start here does, for the project it finished on. */
export function closeStart(id: string) {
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

/** What the card offers: to connect an AI tool first, or the prompt to copy. */
export type StartLook = { kind: 'connect' } | { kind: 'copy' }

// Whether you've connected an AI tool to Whyspace, or null until that's known. Connecting happens in the AI
// tool, on Whyspace's allow page and in Settings › Connectors, which opens over this page, so it's read again
// when you come back to the window or Settings closes.
export function useConnected(): boolean | null {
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
  if (isClosed || project.archived) return null
  if (DECISIONS.some((d) => d.project === project.id)) return null
  return <LiveStart project={project} />
}

// The card while it shows: it reads whether you've connected an AI tool, looks for what your tool logs while
// you're here (as Today does), so it goes once those decisions come in, and lines toasts up above it.
function LiveStart({ project }: { project: Project }) {
  useToolNews()
  const connected = useConnected()
  const place = useRef<HTMLDivElement>(null)
  const [leaving, setLeaving] = useState(false)
  const look: StartLook | null =
    connected === null ? null : { kind: connected ? 'copy' : 'connect' }
  const showing = !!look

  useToastsAbove(place, showing)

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
        className={leaving ? 'hifi-fade-out' : 'hifi-rise'}
      />
    </div>
  )
}

// Toasts show at the window's bottom right too. While a card is there (Quick start, or Start here), they sit above it
// at its width and on its edges, so the two read as one column (Keller, Nov 24).
export function useToastsAbove(place: RefObject<HTMLElement | null>, showing: boolean) {
  useLayoutEffect(() => {
    const el = place.current
    if (!el || !showing) return
    const lift = () => {
      const box = el.getBoundingClientRect()
      liftToasts({
        bottom: Math.round(Math.max(0, window.innerHeight - box.top)),
        right: Math.round(Math.max(0, window.innerWidth - box.right)),
        width: Math.round(box.width)
      })
    }
    lift()
    const watch = new ResizeObserver(lift)
    watch.observe(el)
    window.addEventListener('resize', lift)
    return () => {
      watch.disconnect()
      window.removeEventListener('resize', lift)
      liftToasts(null)
    }
  }, [place, showing])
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
  className
}: {
  name: string
  look: StartLook
  // The Components page shows it just copied, and with the whole prompt showing.
  copied?: boolean
  whole?: boolean
  onClose?: () => void
  onConnect?: () => void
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
        {/* The small title sits close to the line it introduces. The X keeps its row as tall as the title, with its
            mark on the text's edge. */}
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <h2 id={title} className="type-label text-muted-foreground">
              Quick start
            </h2>
            <Button
              variant="ghost"
              size="icon-sm"
              className="-my-2 -mr-2 shrink-0 text-muted-foreground"
              aria-label="Close"
              onClick={onClose}
            >
              <X />
            </Button>
          </div>
          {/* The logos stay on the line of the word before them, with the comma after them. */}
          <p className="type-heading text-balance">
            {look.kind === 'connect' ? (
              <>
                Connect your AI{' '}
                <span className="whitespace-nowrap">
                  tool
                  <ToolCycle />,
                </span>{' '}
                then copy this prompt into your existing project there
              </>
            ) : (
              <>
                Copy this prompt into your existing project in your AI{' '}
                <span className="whitespace-nowrap">
                  tool
                  <ToolCycle />
                </span>
              </>
            )}
          </p>
        </div>
        <Peek text={prompt} open={wholeFirst} />
        {look.kind === 'connect' ? (
          <Button size="sm" className="w-full" onClick={onConnect}>
            Connect your AI tool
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

// The prompt, in a gray box in small type and cut short to two lines that fade out, so it reads as one quiet block
// rather than more text (Keller, Nov 25). Clicking it grows the card to show the whole prompt, and clicking again
// cuts it short (Nov 24). The card is pinned at its foot, so it grows upward.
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
      className="overflow-hidden rounded-md bg-tray px-3 py-2.5 text-left type-caption text-muted-foreground transition-colors hover:text-foreground"
    >
      <span className={open ? 'block' : 'line-clamp-2 peek-fade'}>{text}</span>
    </button>
  )
}
// The same ease as a card rising into place (.hifi-rise in globals.css).
const GROW = { duration: 240, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }

// The AI tools the prompt works in, two at a time, at the end of the big line. Every few seconds they roll on to
// the next two, so the card reads as any AI tool you use (Keller, Nov 24). Claude and ChatGPT come first, and stay
// when motion is reduced. They hold still while the pointer is on them, and while the window is out of sight.
// Screen readers skip them: the line already says "your AI tool".
const PAIRS = [
  ['Claude', 'ChatGPT'],
  ['Gemini', 'Grok Build'],
  ['GitHub Copilot', 'Perplexity']
]
const EVERY = 3000
// Each mark rolls in the same ease as the card rising into place, the second just after the first.
const ROLL = { duration: 480, easing: GROW.easing, fill: 'both' as const }
const AFTER = 110

function ToolCycle() {
  const [at, setAt] = useState(0)
  const [held, setHeld] = useState(false)
  useEffect(() => {
    if (held || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const tick = window.setInterval(() => {
      if (!document.hidden) setAt((n) => (n + 1) % PAIRS.length)
    }, EVERY)
    return () => window.clearInterval(tick)
  }, [held])
  return (
    <span
      aria-hidden
      className="-my-0.5 ml-1.5 inline-flex -space-x-1 align-middle"
      onPointerEnter={() => setHeld(true)}
      onPointerLeave={() => setHeld(false)}
    >
      {PAIRS[at].map((tool, i) => (
        <RollingMark key={i} tool={tool} delay={i * AFTER} />
      ))}
    </span>
  )
}

// One mark in its circle. When its tool changes, the old mark rolls up and out while the new one rolls up into
// place.
function RollingMark({ tool, delay }: { tool: string; delay: number }) {
  const [shown, setShown] = useState<{ now: string; was: string | null }>({ now: tool, was: null })
  if (shown.now !== tool) setShown({ now: tool, was: shown.now })
  const coming = useRef<HTMLSpanElement>(null)
  const going = useRef<HTMLSpanElement>(null)
  useLayoutEffect(() => {
    if (!shown.was) return
    const roll = { ...ROLL, delay }
    coming.current?.animate(
      [
        { transform: 'translateY(90%)', opacity: 0 },
        { transform: 'none', opacity: 1 }
      ],
      roll
    )
    const out = going.current?.animate(
      [
        { transform: 'none', opacity: 1 },
        { transform: 'translateY(-90%)', opacity: 0 }
      ],
      roll
    )
    if (out) out.onfinish = () => setShown((s) => ({ ...s, was: null }))
  }, [shown.was, delay])
  return (
    <span className="relative flex size-6 items-center justify-center overflow-hidden rounded-full border bg-background">
      {shown.was && (
        <span ref={going} className="absolute inset-0 flex items-center justify-center">
          <ToolLogo tool={shown.was} className="size-3.5" />
        </span>
      )}
      <span ref={coming} key={shown.now} className="flex items-center justify-center">
        <ToolLogo tool={shown.now} className="size-3.5" />
      </span>
    </span>
  )
}
