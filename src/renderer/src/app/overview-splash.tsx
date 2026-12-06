import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { ArrowUpRight, CircleCheck, FileText, MessageCircle, Minimize2, Search } from 'lucide-react'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { MarkTile } from '@/components/app/project-mark'
import { projectWash, type MarkColor } from '@/components/app/project-icon'
import { StatusIcon } from '@/components/app/status-badge'
import { ToolLogo } from '@/components/app/tool-logo'
import { WhyspaceMark } from '@/components/brand/logo'
import { PaintedFill } from '@/components/brand/painted-fill'
import { cn } from '@/lib/utils'
import { DuetAvatar } from './duet-avatar'
import { pigmentOf } from './hifi-model'
import { DateGlyph } from './main-nav'
import { THREAD_COLORS } from './threads'
import { ThreadIcon } from './thread-ui'

// The first time you open the Projects overview (Keller, Dec 6, app/onboarding.ts): a sheet in the dialog's look over
// it, with a small copy of the page moving the way the page does, what it's for in a title and one line, and Got it.
// No tour. The picture is a made-up team, so it reads as an example: the cards come in, a decision lands, a teammate
// starts on something, and the row scrolls to the projects past the edge and back (globals.css, `onb-*`). With
// reduced motion it's a still picture.

export function OverviewSplash({ open, onDone }: { open: boolean; onDone: () => void }) {
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onDone()}>
      {/* Esc here closes only the splash: the overview under it stays open (Board in app/active-nav.tsx). */}
      <DialogContent data-overview-splash showCloseButton={false}>
        <MiniOverview />
        <div className="flex flex-col gap-2 pt-1">
          <DialogTitle className="type-title text-balance">
            See what’s happening across the projects you’re working on
          </DialogTitle>
          <DialogDescription className="text-pretty">
            Switch between projects easily, stay on top of the bigger decisions, and see who’s
            working on what.
          </DialogDescription>
        </div>
        <Button size="lg" className="mt-1 w-full" onClick={onDone}>
          Got it
        </Button>
      </DialogContent>
    </Dialog>
  )
}

// The whole window, small: drawn at 1280 x 800 and scaled down to the sheet's width.
const PAGE_W = 1280
const PAGE_H = 800

function MiniOverview() {
  const box = useRef<HTMLDivElement>(null)
  const [wide, setWide] = useState(0)
  useLayoutEffect(() => {
    const el = box.current
    if (!el) return
    const read = () => setWide(el.clientWidth)
    read()
    const ro = new ResizeObserver(read)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return (
    <div
      ref={box}
      aria-hidden
      className="relative aspect-16/10 w-full shrink-0 overflow-hidden rounded-picture bg-layer inset-ring inset-ring-foreground/10"
    >
      {wide > 0 && (
        <div
          className="onb-mini pointer-events-none absolute top-0 left-0 flex origin-top-left overflow-hidden bg-layer select-none"
          style={{ width: PAGE_W, height: PAGE_H, transform: `scale(${wide / PAGE_W})` }}
        >
          <MiniNav />
          <MiniCards />
        </div>
      )}
    </div>
  )
}

// ---- A made-up team ------------------------------------------------------------------------------------------------

type P = { id: string; name: string; icon: string; color: MarkColor }
const SPRING: P = { id: 'splash-spring', name: 'Spring launch', icon: 'rocket', color: 'apricot' }
const HIRING: P = { id: 'splash-hiring', name: 'Hiring', icon: 'users', color: 'lavender' }
const MOBILE: P = { id: 'splash-mobile', name: 'Mobile app', icon: 'phone', color: 'sky' }
const WEBSITE: P = { id: 'splash-website', name: 'Website refresh', icon: 'globe', color: 'leaf' }
const PEOPLE = {
  alex: { name: 'You', letters: 'AR' },
  maya: { name: 'Maya', letters: 'MC' },
  sam: { name: 'Sam', letters: 'SO' }
}
type Who = keyof typeof PEOPLE
const INTERVIEWS = { icon: 'messages', part: '', color: THREAD_COLORS[0].value, name: 'Interviews' }

const Mark = ({ p, className }: { p: P; className?: string }) => (
  <MarkTile
    id={p.id}
    name={p.name}
    icon={{ icon: p.icon, color: p.color }}
    look="tile"
    className={className}
  />
)
const Letters = ({ who, className }: { who: Who; className?: string }) => (
  <Avatar className={cn('size-5 shrink-0', className)}>
    <AvatarFallback className="text-[10px]">{PEOPLE[who].letters}</AvatarFallback>
  </Avatar>
)
const Bobbin = ({ className }: { className?: string }) => (
  <DuetAvatar owner="splash-alex" badge={false} className={className} />
)

// ---- The nav, opened down to the dots, as it is in the overview ------------------------------------------------------

function Row({ icon, label, end }: { icon: ReactNode; label: string; end?: ReactNode }) {
  return (
    <div className="flex h-(--nav-row-h) w-full shrink-0 items-center gap-2.5 rounded-nav-tray-inner px-2.5 text-sm text-sidebar-foreground">
      <span className="flex size-5 shrink-0 items-center justify-center text-muted-foreground">
        {icon}
      </span>
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {end}
    </div>
  )
}

function MiniNav() {
  return (
    <div className="relative z-30 flex w-58 shrink-0 flex-col px-2 pb-1">
      <div className="flex h-(--titlebar-h) shrink-0 items-center justify-between pr-1 pl-3">
        <WhyspaceMark title={null} className="w-5" />
        <span className="flex size-8 items-center justify-center text-muted-foreground">
          <Search className="size-4" />
        </span>
      </div>
      <div className="relative z-10 flex min-h-0 flex-1 flex-col gap-0.5 rounded-sheet bg-nav-tray p-(--nav-tray-pad) inset-ring inset-ring-foreground/12">
        <Row icon={<DateGlyph day={6} />} label="Today" />
        <Row icon={<Bobbin className="size-5" />} label="Bobbin" />
        <Row icon={<MessageCircle className="size-4" />} label="Chats" />
        <div className="mx-2.5 my-1.5 shrink-0 border-t" />
        <p className="px-2.5 pt-0.5 pb-1 text-xs text-muted-foreground">Pinned</p>
        <Row icon={<Mark p={SPRING} className="size-5" />} label={SPRING.name} />
        <Row icon={<Mark p={HIRING} className="size-5" />} label={HIRING.name} />
        <p className="px-2.5 pt-1.5 pb-1 text-xs text-muted-foreground">All projects</p>
        <Row
          icon={<Mark p={MOBILE} className="size-5" />}
          label={MOBILE.name}
          end={<span className="breathe-dot mr-1 size-1.5 rounded-full bg-foreground" />}
        />
        <Row icon={<Mark p={WEBSITE} className="size-5" />} label={WEBSITE.name} />
      </div>
      <div className="relative mt-1 flex h-11 shrink-0 items-center justify-center gap-2">
        <span className="grid grid-cols-2 gap-0.5">
          {[0, 1, 2, 3].map((i) => (
            <span key={i} className="h-1 w-2 rounded-xs bg-foreground/70" />
          ))}
        </span>
        <span className="size-2 rounded-full bg-foreground/20" />
        <span className="size-2 rounded-full bg-foreground/20" />
        <span className="h-3 w-px bg-foreground/15" />
        <span className="size-2 rounded-full bg-foreground/20" />
        <span className="size-2 rounded-full bg-foreground/20" />
        <span className="absolute top-1/2 right-0 flex size-7 -translate-y-1/2 items-center justify-center text-muted-foreground">
          <Minimize2 className="size-4" />
        </span>
      </div>
      <div className="mx-2.5 mt-1 h-px shrink-0 bg-border" />
      <div className="flex h-11 shrink-0 items-center gap-2.5 px-2.5">
        <Letters who="alex" className="size-6" />
        <span className="flex min-w-0 flex-col leading-tight">
          <span className="text-sm">Alex</span>
          <span className="text-xs text-muted-foreground">Northwind</span>
        </span>
      </div>
    </div>
  )
}

// ---- The cards -------------------------------------------------------------------------------------------------------

type Need = { icon: ReactNode; text: string; act: string }
type Person = { who: Who; text: string; live?: boolean; tool?: string; thread?: typeof INTERVIEWS }
type Change = { at: string; mark: ReactNode; text: string; by: ReactNode }

const decided = <StatusIcon status="decided" className="size-3.5 shrink-0" />
const done = <CircleCheck className="size-3.5 shrink-0 stroke-[1.5] text-muted-foreground" />
const doc = <FileText className="size-3.5 shrink-0 text-muted-foreground" strokeWidth={1.5} />
const by = (who: Who) => <Letters who={who} className="size-4" />
const tool = (name: string) => <ToolLogo tool={name} className="size-3.5" />

function Caption({
  children,
  end,
  className
}: {
  children: ReactNode
  end?: ReactNode
  className?: string
}) {
  return (
    <h3
      className={cn(
        'flex items-center gap-1.5 px-0.5 pt-4 pb-1.5 type-caption text-muted-foreground',
        className
      )}
    >
      <span className="flex-1">{children}</span>
      {end}
    </h3>
  )
}

function Card({
  p,
  seed,
  since,
  needs = [],
  people = [],
  joining,
  fresh,
  today = [],
  delay = 0
}: {
  p: P
  seed: number
  since: string
  needs?: Need[]
  people?: Person[]
  /** Someone who starts on something as the picture plays. */
  joining?: Person
  /** A change that lands at the top of Today as the picture plays. */
  fresh?: Change
  today?: Change[]
  /** When it comes in, after the card before it. */
  delay?: number
}) {
  const crowd = joining ? [...people, joining] : people
  const rows = fresh ? [fresh, ...today] : today
  return (
    <section
      className="onb-card relative isolate flex w-(--active-card-w) flex-none flex-col overflow-hidden rounded-sheet bg-(--panel-tint) px-3 pb-3 [--muted-foreground:var(--muted-on-wash)]"
      style={delay ? { animationDelay: `${delay}s` } : undefined}
    >
      <div className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-(--active-tint-reach) mask-b-from-30%">
        <PaintedFill color={projectWash(p.color)} seed={seed} radius={20} wobble={4} bleed={30} />
      </div>
      <header className="relative flex shrink-0 flex-col items-center gap-2 px-8 pt-4 pb-5">
        <Mark p={p} className="size-10" />
        <h2 className="max-w-full truncate type-heading">{p.name}</h2>
        <span className="absolute top-2.5 right-0 flex size-7 items-center justify-center text-muted-foreground">
          <ArrowUpRight className="size-4" />
        </span>
      </header>
      <Caption className="pt-0" end={<span>Today</span>}>
        Since you looked
      </Caption>
      <div className="flex gap-2.5 rounded-lg bg-background p-3">
        <Bobbin className="size-6" />
        <p className="line-clamp-3 text-sm">{since}</p>
      </div>
      {needs.length > 0 && (
        <>
          <Caption>Needs you</Caption>
          <div className="flex flex-col rounded-lg bg-background p-1">
            {needs.map((n) => (
              <div key={n.text} className="flex h-9 items-center gap-2.5 rounded-md px-2 text-sm">
                <span className="flex size-5 shrink-0 items-center justify-center">{n.icon}</span>
                <span className="min-w-0 flex-1 truncate">{n.text}</span>
                <span className="shrink-0 rounded-md bg-sidebar px-2 py-0.5 text-xs font-medium">
                  {n.act}
                </span>
              </div>
            ))}
          </div>
        </>
      )}
      <Caption>Who’s on what</Caption>
      <div className="-mx-3 flex shrink-0 gap-2 overflow-hidden px-3">
        {crowd.map((d) => (
          <div
            key={d.who}
            className={cn(
              'flex w-(--active-person-w) shrink-0 flex-col gap-1.5 rounded-lg bg-background p-2.5',
              d === joining && 'onb-join'
            )}
          >
            <div className="flex items-center gap-2">
              <Letters who={d.who} />
              <span className="min-w-0 flex-1 truncate text-sm font-medium">
                {PEOPLE[d.who].name}
              </span>
              {d.live && (
                <span className="flex size-4 shrink-0 items-center justify-center">
                  <span className="breathe-dot size-1.5 rounded-full bg-foreground" />
                </span>
              )}
            </div>
            <p className="line-clamp-2 min-h-10 text-sm">{d.text}</p>
            <p className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
              {d.tool ? (
                <ToolLogo tool={d.tool} className="size-3" />
              ) : (
                d.thread && (
                  <ThreadIcon
                    thread={d.thread}
                    className="size-3"
                    style={{ color: pigmentOf(d.thread) }}
                  />
                )
              )}
              <span className="truncate">{d.tool ?? d.thread?.name}</span>
            </p>
          </div>
        ))}
      </div>
      <Caption className="mt-auto">Today</Caption>
      <div className="flex h-(--active-today-h) shrink-0 flex-col overflow-hidden rounded-lg bg-background p-1">
        {rows.map((e) => (
          <div
            key={e.text}
            className={cn(
              'flex h-9 shrink-0 items-center gap-2.5 rounded-md px-2 text-sm',
              e === fresh && 'onb-fresh'
            )}
          >
            <span className="w-10 shrink-0 text-xs text-muted-foreground tabular-nums">{e.at}</span>
            <span className="flex size-4 shrink-0 items-center justify-center">{e.mark}</span>
            <span className="min-w-0 flex-1 truncate">{e.text}</span>
            <span className="flex size-4 shrink-0 items-center justify-center">{e.by}</span>
          </div>
        ))}
      </div>
    </section>
  )
}

function MiniCards() {
  const label =
    'flex h-(--titlebar-h) shrink-0 items-center self-start px-3.5 type-caption text-muted-foreground'
  return (
    <div className="relative flex min-w-0 flex-1 overflow-hidden pr-2 pb-2">
      <div className="onb-track flex flex-none">
        <div className="flex flex-none flex-col">
          <h2 className={label}>Pinned projects</h2>
          <div className="flex min-h-0 flex-1 gap-2">
            <Card
              p={SPRING}
              seed={3}
              since="Maya settled the launch date: May 12. Claude added two decisions to Research."
              needs={[
                {
                  icon: <ToolLogo tool="Claude" />,
                  text: '2 decisions from Claude',
                  act: 'Look over'
                }
              ]}
              people={[
                { who: 'alex', text: 'Drafting the launch email', live: true, tool: 'Claude' }
              ]}
              fresh={{
                at: '14:20',
                mark: decided,
                text: 'Send the launch email on Monday',
                by: tool('Claude')
              }}
              today={[
                { at: '14:05', mark: decided, text: 'Launch the beta on May 12', by: by('maya') },
                { at: '13:40', mark: doc, text: 'Survey results', by: tool('Claude') },
                { at: '11:20', mark: done, text: 'Write the interview guide', by: by('sam') }
              ]}
            />
            <Card
              p={HIRING}
              seed={4}
              delay={0.08}
              since="Sam is screening portfolios. Maya started on the job post."
              people={[{ who: 'sam', text: 'Screening portfolios', thread: INTERVIEWS }]}
              joining={{ who: 'maya', text: 'Writing the job post', live: true, tool: 'ChatGPT' }}
              today={[
                { at: '09:30', mark: decided, text: 'Post the designer role first', by: by('maya') }
              ]}
            />
          </div>
        </div>
        <div className="relative ml-6 flex flex-none flex-col">
          <span className="absolute top-2 bottom-0 -left-3 w-px bg-foreground/12" />
          <h2 className={label}>Active projects</h2>
          <div className="flex min-h-0 flex-1 gap-2">
            <Card
              p={MOBILE}
              seed={5}
              delay={0.16}
              since="ChatGPT logged a decision in Onboarding: skip sign-up until the second visit."
              people={[{ who: 'alex', text: 'Onboarding screens', live: true, tool: 'ChatGPT' }]}
              today={[
                {
                  at: '12:15',
                  mark: decided,
                  text: 'Skip sign-up until the second visit',
                  by: tool('ChatGPT')
                }
              ]}
            />
            <Card
              p={WEBSITE}
              seed={6}
              delay={0.24}
              since="Gemini saved the new home page copy."
              people={[{ who: 'sam', text: 'Home page copy', tool: 'Gemini' }]}
              today={[{ at: '10:45', mark: doc, text: 'Home page copy', by: tool('Gemini') }]}
            />
          </div>
        </div>
      </div>
    </div>
  )
}
