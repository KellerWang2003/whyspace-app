import { useEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react'
import { ArrowRight, Bug, LogOut, RotateCcw } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Kbd } from '@/components/ui/kbd'
import { Popover, PopoverContent } from '@/components/ui/popover'
import { Switch } from '@/components/ui/switch'
import { ProjectMark } from '@/components/app/project-mark'
import { agentWorking, markActive } from '@/app/active-model'
import { errorText, practiceSeed } from '@/lib/data'
import { endPractice, practicing, startPractice } from '@/lib/practice'
import { navigate, useRoute } from '@/lib/router'
import { ME, MY_PROJECTS, PEOPLE, WORKSPACE, useDataVersion } from '@/lib/workspace'
import { cn } from '@/lib/utils'

// The wireframe's debug tab, cut down to the two dev pages and the overlay's screens (which the
// account menu opens too), a switch per project to mark it active or inactive for demos (Keller, Dec 5), and Reset
// onboarding, which shows every tip again (Keller, Dec 6, app/onboarding.ts). `npm run dev` has it, and so do the web
// app's preview links (*.vercel.app), without the two dev pages, which only dev has; app.whyspace.app and the desktop
// app's build leave it out (App.tsx). It rests on a screen edge, opens with a click or the ` key, and drags to any
// edge, which this browser remembers.

type Edge = 'left' | 'right' | 'top' | 'bottom'
// Where the tab rests: an edge, and how far along it (0–1).
type Spot = { edge: Edge; along: number }

const SPOT_KEY = 'debug-tab-spot'
const DEFAULT_SPOT: Spot = { edge: 'left', along: 0.5 }
// Keep the tab's centre this far from the corners.
const INSET = 48
// Pointer travel before a press counts as a drag rather than a click.
const DRAG_THRESHOLD = 4
// The menu opens on the side facing into the screen.
const INTO: Record<Edge, Edge> = { left: 'right', right: 'left', top: 'bottom', bottom: 'top' }
const PAGES = [
  { label: 'Testing', to: '/test', dev: true },
  { label: 'Design system', to: '/dev', dev: true },
  { label: 'Overlay', to: '/overlay' }
].filter((page) => import.meta.env.DEV || !page.dev)

function readSpot(): Spot {
  try {
    const spot = JSON.parse(localStorage.getItem(SPOT_KEY) ?? 'null')
    if (
      spot &&
      ['left', 'right', 'top', 'bottom'].includes(spot.edge) &&
      spot.along >= 0 &&
      spot.along <= 1
    )
      return spot
  } catch {
    // Missing or unreadable: fall back to the default.
  }
  return DEFAULT_SPOT
}

function saveSpot(spot: Spot) {
  try {
    localStorage.setItem(SPOT_KEY, JSON.stringify(spot))
  } catch {
    // Storage blocked: the tab just won't remember where it was.
  }
}

// Snap a dropped point to the nearest edge.
function nearestSpot(x: number, y: number): Spot {
  const w = window.innerWidth
  const h = window.innerHeight
  const gaps: [Edge, number][] = [
    ['left', x],
    ['right', w - x],
    ['top', y],
    ['bottom', h - y]
  ]
  const [edge] = gaps.reduce((a, b) => (b[1] < a[1] ? b : a))
  return { edge, along: edge === 'left' || edge === 'right' ? y / h : x / w }
}

const clamp = (n: number, size: number) => Math.min(Math.max(n, INSET), size - INSET)

const typing = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))

function useViewport() {
  const [size, setSize] = useState({ w: window.innerWidth, h: window.innerHeight })
  useEffect(() => {
    const onResize = () => setSize({ w: window.innerWidth, h: window.innerHeight })
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])
  return size
}

export default function DebugTab() {
  const [open, setOpen] = useState(false)
  const [spot, setSpot] = useState(readSpot)
  const [drag, setDrag] = useState<{ x: number; y: number } | null>(null)
  const press = useRef<{ x: number; y: number; moved: boolean } | null>(null)
  // Set when a drag ends, so the click that follows the release doesn't toggle the menu.
  const justDragged = useRef(false)
  const tabRef = useRef<HTMLButtonElement>(null)
  const { w, h } = useViewport()
  const here = '/' + useRoute().join('/')

  // ` opens and closes the menu from anywhere, except while typing.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key !== '`' || typing(e.target) || e.metaKey || e.ctrlKey || e.altKey) return
      e.preventDefault()
      setOpen((on) => !on)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  function onPointerDown(e: PointerEvent<HTMLButtonElement>) {
    if (e.button !== 0) return
    justDragged.current = false
    press.current = { x: e.clientX, y: e.clientY, moved: false }
    e.currentTarget.setPointerCapture(e.pointerId)
  }

  function onPointerMove(e: PointerEvent<HTMLButtonElement>) {
    const p = press.current
    if (!p) return
    if (!p.moved && Math.hypot(e.clientX - p.x, e.clientY - p.y) < DRAG_THRESHOLD) return
    p.moved = true
    setOpen(false)
    setDrag({ x: e.clientX, y: e.clientY })
  }

  function onPointerUp(e: PointerEvent<HTMLButtonElement>) {
    const p = press.current
    press.current = null
    if (!p?.moved) return
    justDragged.current = true
    const next = nearestSpot(e.clientX, e.clientY)
    setSpot(next)
    saveSpot(next)
    setDrag(null)
  }

  const vertical = spot.edge === 'left' || spot.edge === 'right'
  const style: CSSProperties = drag
    ? { left: drag.x, top: drag.y, transform: 'translate(-50%, -50%)' }
    : vertical
      ? { [spot.edge]: 0, top: clamp(spot.along * h, h), transform: 'translateY(-50%)' }
      : { [spot.edge]: 0, left: clamp(spot.along * w, w), transform: 'translateX(-50%)' }

  return (
    <Popover
      open={open}
      onOpenChange={(next, details) => {
        // Clicking the tab toggles on its own; don't let it also count as a press outside.
        const target = details.event?.target
        if (!next && details.reason === 'outside-press' && target instanceof Node)
          if (tabRef.current?.contains(target)) return
        setOpen(next)
      }}
    >
      <button
        ref={tabRef}
        type="button"
        title="Debug: click to open, drag to move (`)"
        aria-label="Debug"
        aria-expanded={open}
        data-no-drag
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={() => {
          press.current = null
          setDrag(null)
        }}
        onClick={() => {
          if (justDragged.current) justDragged.current = false
          else setOpen((on) => !on)
        }}
        style={style}
        className={cn(
          'fixed z-60 flex touch-none items-center gap-1.5 border bg-background text-muted-foreground select-none transition-colors hover:bg-muted hover:text-foreground',
          drag ? 'cursor-grabbing rounded-md px-2.5 py-1' : 'cursor-grab',
          !drag && vertical && 'flex-col px-1 py-2.5',
          !drag && !vertical && 'px-2.5 py-1',
          !drag &&
            {
              left: 'rounded-r-md border-l-0',
              right: 'rounded-l-md border-r-0',
              top: 'rounded-b-md border-t-0',
              bottom: 'rounded-t-md border-b-0'
            }[spot.edge],
          open && 'bg-muted text-foreground'
        )}
      >
        <Bug className="size-3.5" />
        <span
          className={cn(
            'type-caption font-medium',
            !drag && vertical && '[writing-mode:vertical-rl]'
          )}
        >
          Debug
        </span>
      </button>

      <PopoverContent
        anchor={tabRef}
        side={INTO[spot.edge]}
        sideOffset={8}
        collisionPadding={8}
        className="w-64 p-0 text-sm"
      >
        <header className="flex items-center gap-2 border-b px-3 py-2">
          <Bug className="size-3.5 shrink-0" />
          <span className="type-caption font-medium">Debug</span>
        </header>
        <div className="flex flex-col gap-1.5 p-3">
          {PAGES.map((page) => (
            <Button
              key={page.to}
              variant="outline"
              size="sm"
              aria-current={here === page.to || here.startsWith(page.to + '/') ? 'page' : undefined}
              className="w-full justify-between font-normal"
              onClick={() => {
                setOpen(false)
                navigate(page.to)
              }}
            >
              {page.label}
              <ArrowRight className="opacity-50" />
            </Button>
          ))}
        </div>
        <ActiveSwitches />
        <section className="flex flex-col gap-1.5 border-t p-3">
          <h3 className="type-caption font-medium text-muted-foreground">Onboarding</h3>
          {practicing() ? (
            <>
              <Button
                variant="outline"
                size="sm"
                className="w-full justify-between font-normal"
                onClick={endPractice}
              >
                Exit practice
                <LogOut className="opacity-50" />
              </Button>
              <p className="type-caption text-muted-foreground">
                You’re in a practice account. Nothing you do here is saved.
              </p>
            </>
          ) : (
            <>
              <Button
                variant="outline"
                size="sm"
                className="w-full justify-between font-normal"
                onClick={() => {
                  practiceSeed(WORKSPACE.id, PEOPLE[ME.id]?.photo).then(startPractice, (e) =>
                    toast.error(errorText(e))
                  )
                }}
              >
                Reset onboarding
                <RotateCcw className="opacity-50" />
              </Button>
              <p className="type-caption text-muted-foreground">
                Opens a new practice account. Nothing you do there is saved.
              </p>
            </>
          )}
        </section>
        <footer className="flex items-center gap-1.5 border-t px-3 py-1.5 type-caption text-muted-foreground">
          <Kbd>`</Kbd> opens it. Drag the tab to move it.
        </footer>
      </PopoverContent>
    </Popover>
  )
}

// Your projects, each with a switch for whether it's active (app/active-model.ts). It shows what Active projects
// shows, work included, and flipping it marks the project by hand on this computer: on counts as working in it now,
// for 2 hours; off ends that until you work in it again.
function ActiveSwitches() {
  useDataVersion()
  if (!MY_PROJECTS.length) return null
  return (
    <section className="flex flex-col gap-1 border-t p-3">
      <h3 className="type-caption font-medium text-muted-foreground">Active projects</h3>
      <ul className="flex max-h-60 flex-col overflow-y-auto">
        {MY_PROJECTS.map((p) => {
          const on = agentWorking(p.id)
          return (
            <li key={p.id}>
              <label className="flex cursor-pointer items-center gap-2 py-1">
                <ProjectMark project={p.id} look="tile" className="size-4 shrink-0" />
                <span className="min-w-0 flex-1 truncate">{p.name}</span>
                <Switch size="sm" checked={on} onCheckedChange={(next) => markActive(p.id, next)} />
              </label>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
