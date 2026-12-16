import { useState, type ReactNode } from 'react'
import { ArrowUpRight, CircleCheck, FileText } from 'lucide-react'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { PersonAvatar } from '@/components/app/person'
import { Face } from '@/components/app/presence'
import { MarkTile } from '@/components/app/project-mark'
import { projectWash, type MarkColor } from '@/components/app/project-icon'
import { StatusIcon } from '@/components/app/status-badge'
import { ToolLogo } from '@/components/app/tool-logo'
import { PaintedFill } from '@/components/brand/painted-fill'
import { cn } from '@/lib/utils'
import { ME } from '@/lib/workspace'
import { ThreadIcon } from './thread-ui'

// The Projects overview's first visit (Keller, Dec 6, app/onboarding.ts): until its tip is put away, the overview
// shows these made-up projects in place of yours, lit, with the tip beside them in the nav (OverviewIntro in
// app/active-nav.tsx). Got it brings in your own. They're drawn like the real groups and cards (Board and ProjectCard
// in app/active-nav.tsx, app/board-card.tsx) and come in with the same motion, but nothing on them does anything. You
// are you, with your own Bobbin; the teammates are made up.

type Who = 'you' | 'maya' | 'sam'
const TEAMMATES = { maya: { name: 'Maya', letters: 'MC' }, sam: { name: 'Sam', letters: 'SO' } }
type Thread = { name: string; icon: string }
type Example = {
  id: string
  name: string
  icon: string
  color: MarkColor
  since: string
  needs?: { icon: ReactNode; text: string; act: string }[]
  people: { who: Who; text: string; live?: boolean; tool?: string; thread?: Thread }[]
  /** Minutes ago, newest first. */
  today: {
    ago: number
    mark: 'decided' | 'doc' | 'done'
    text: string
    by: Who | { tool: string }
  }[]
}

const SPRING: Example = {
  id: 'example-spring',
  name: 'Spring launch',
  icon: 'rocket',
  color: 'apricot',
  since: 'Maya settled the launch date: May 12. Claude added two decisions to Research.',
  needs: [{ icon: <ToolLogo tool="Claude" />, text: '2 decisions from Claude', act: 'Look over' }],
  people: [
    { who: 'you', text: 'Drafting the launch email', live: true, tool: 'Claude' },
    { who: 'maya', text: 'Launch day checklist', thread: { name: 'Planning', icon: 'calendar' } }
  ],
  today: [
    { ago: 10, mark: 'decided', text: 'Send the launch email on Monday', by: { tool: 'Claude' } },
    { ago: 25, mark: 'decided', text: 'Launch the beta on May 12', by: 'maya' },
    { ago: 50, mark: 'doc', text: 'Survey results', by: { tool: 'Claude' } },
    { ago: 150, mark: 'done', text: 'Write the interview guide', by: 'sam' }
  ]
}
const HIRING: Example = {
  id: 'example-hiring',
  name: 'Hiring',
  icon: 'users',
  color: 'lavender',
  since: 'Sam is screening portfolios. Maya started on the job post.',
  needs: [{ icon: <StatusIcon status="open" />, text: 'Hire one designer or two?', act: 'Answer' }],
  people: [
    { who: 'maya', text: 'Writing the job post', live: true, tool: 'ChatGPT' },
    { who: 'sam', text: 'Screening portfolios', thread: { name: 'Interviews', icon: 'messages' } }
  ],
  today: [{ ago: 290, mark: 'decided', text: 'Post the designer role first', by: 'maya' }]
}
const MOBILE: Example = {
  id: 'example-mobile',
  name: 'Mobile app',
  icon: 'phone',
  color: 'sky',
  since: 'ChatGPT logged a decision in Onboarding: skip sign-up until the second visit.',
  people: [
    { who: 'you', text: 'Onboarding screens', live: true, tool: 'ChatGPT' },
    { who: 'sam', text: 'Sign-up flow notes', tool: 'Gemini' }
  ],
  today: [
    {
      ago: 35,
      mark: 'decided',
      text: 'Skip sign-up until the second visit',
      by: { tool: 'ChatGPT' }
    },
    { ago: 120, mark: 'doc', text: 'Sign-up flow notes', by: { tool: 'Gemini' } }
  ]
}
const WEBSITE: Example = {
  id: 'example-website',
  name: 'Website refresh',
  icon: 'globe',
  color: 'leaf',
  since: 'Gemini saved the new home page copy.',
  people: [{ who: 'sam', text: 'Home page copy', tool: 'Gemini' }],
  today: [{ ago: 95, mark: 'doc', text: 'Home page copy', by: { tool: 'Gemini' } }]
}
const GROUPS = [
  { label: 'Pinned projects', projects: [SPRING, HIRING] },
  { label: 'Active projects', projects: [MOBILE, WEBSITE] }
]

const clock = new Intl.DateTimeFormat('en-US', {
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23'
})

/** Both groups of made-up projects, in place of the board's own. */
export function OverviewExamples() {
  const [now] = useState(() => new Date().getTime())
  return (
    <div data-overview-examples className="flex flex-none">
      {GROUPS.map((g, n) => (
        <div key={g.label} className={cn('flex flex-none flex-col', n > 0 && 'relative ml-6')}>
          {n > 0 && (
            <span aria-hidden className="absolute top-2 bottom-0 -left-3 w-px bg-foreground/12" />
          )}
          <h2
            data-title-bar
            data-board-top
            className="sticky left-0 flex h-(--titlebar-h) shrink-0 items-center self-start pr-3.5 pl-3.5 type-caption text-muted-foreground will-change-[opacity]"
          >
            {g.label}
          </h2>
          <div className="flex min-h-0 flex-1 gap-2">
            {g.projects.map((p, k) => (
              <ExampleCard key={p.id} example={p} seed={n * 2 + k + 3} now={now} />
            ))}
          </div>
        </div>
      ))}
    </div>
  )
}

/** A made-up teammate's face, for examples (also the walkthrough's tasks loop). */
export function Teammate({ who, className }: { who: Exclude<Who, 'you'>; className?: string }) {
  return (
    <Avatar className={cn('size-6', className)}>
      <AvatarFallback className="text-[10px]" aria-label={TEAMMATES[who].name}>
        {TEAMMATES[who].letters}
      </AvatarFallback>
    </Avatar>
  )
}
const faceOf = (who: Who, className: string) =>
  who === 'you' ? (
    <PersonAvatar id={ME.id} className={className} />
  ) : (
    <Teammate who={who} className={className} />
  )
const MARK = {
  decided: <StatusIcon status="decided" className="size-3.5 shrink-0" />,
  doc: <FileText className="size-3.5 shrink-0 text-muted-foreground" strokeWidth={1.5} />,
  done: <CircleCheck className="size-3.5 shrink-0 stroke-[1.5] text-muted-foreground" />
}

function ExampleCard({ example: p, seed, now }: { example: Example; seed: number; now: number }) {
  const caption = 'px-0.5 pt-4 pb-1.5 type-caption text-muted-foreground'
  return (
    <section
      data-card={p.id}
      aria-label={p.name}
      className="relative isolate flex w-(--active-card-w) flex-none snap-start flex-col overflow-hidden rounded-sheet bg-(--panel-tint) px-3 pb-3 will-change-[transform,opacity] [--muted-foreground:var(--muted-on-wash)]"
    >
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-(--active-tint-reach) mask-b-from-30%"
      >
        <PaintedFill color={projectWash(p.color)} seed={seed} radius={20} wobble={4} bleed={30} />
      </div>
      <header className="relative flex shrink-0 flex-col items-center gap-2 px-8 pt-4 pb-5">
        <MarkTile
          id={p.id}
          name={p.name}
          icon={{ icon: p.icon, color: p.color }}
          look="tile"
          className="size-10"
        />
        <h2 className="max-w-full truncate type-heading [-webkit-text-stroke:var(--text-title--stroke)_currentColor]">
          {p.name}
        </h2>
        <span
          aria-hidden
          className="absolute top-2.5 right-0 flex size-7 items-center justify-center text-muted-foreground"
        >
          <ArrowUpRight className="size-4" />
        </span>
      </header>
      <h3 className="flex justify-between px-0.5 pt-1 pb-1.5 type-caption text-muted-foreground">
        <span>Latest updates</span>
        <span>Since yesterday</span>
      </h3>
      <div className="flex h-(--active-said-h) shrink-0 gap-2.5 rounded-lg bg-background p-3">
        <PersonAvatar id={ME.id} agent className="size-6 shrink-0" />
        <p className="line-clamp-3 min-w-0 flex-1 text-sm">{p.since}</p>
      </div>
      <h3 className={caption}>Needs you</h3>
      {p.needs ? (
        <div className="flex h-(--active-needs-h) shrink-0 flex-col rounded-lg bg-background p-1">
          {p.needs.map((n) => (
            <div key={n.text} className="flex h-9 items-center gap-2.5 rounded-md px-2 text-sm">
              <span className="flex size-5 shrink-0 items-center justify-center">{n.icon}</span>
              <span className="min-w-0 flex-1 truncate">{n.text}</span>
              <span className="shrink-0 rounded-md bg-sidebar px-2 py-0.5 text-xs font-medium">
                {n.act}
              </span>
            </div>
          ))}
        </div>
      ) : (
        <p className="h-(--active-needs-h) shrink-0 flex items-center justify-center rounded-lg border border-dashed border-foreground/15 px-4 text-center text-sm text-muted-foreground">
          Nothing needs you here.
        </p>
      )}
      <h3 className={caption}>Who’s on what</h3>
      <div className="-mx-3 flex shrink-0 gap-2 overflow-hidden px-3">
        {p.people.map((d) => (
          <div
            key={d.who}
            className="flex h-(--active-person-h) w-(--active-person-w) shrink-0 flex-col gap-1.5 rounded-lg bg-background p-2.5"
          >
            <div className="flex items-center gap-2">
              {d.who === 'you' ? (
                <Face id={ME.id} size="sm" />
              ) : (
                <Teammate who={d.who} className="size-5 shrink-0" />
              )}
              <span className="min-w-0 flex-1 truncate text-sm font-medium">
                {d.who === 'you' ? 'You' : TEAMMATES[d.who].name}
              </span>
              {d.live && (
                <span className="flex size-4 shrink-0 items-center justify-center">
                  <span aria-hidden className="breathe-dot size-1.5 rounded-full bg-foreground" />
                  <span className="sr-only">Working now</span>
                </span>
              )}
            </div>
            <p className="line-clamp-2 min-h-10 text-sm">{d.text}</p>
            <p className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
              {d.tool ? (
                <ToolLogo tool={d.tool} className="size-3" />
              ) : (
                d.thread && (
                  <ThreadIcon thread={{ icon: d.thread.icon, part: '' }} className="size-3" />
                )
              )}
              <span className="truncate">{d.tool ?? d.thread?.name}</span>
            </p>
          </div>
        ))}
      </div>
      <h3 className={cn('mt-auto', caption)}>Today</h3>
      <div className="flex h-(--active-today-h) shrink-0 flex-col overflow-hidden rounded-lg bg-background p-1">
        {p.today.map((e) => (
          <div
            key={e.text}
            className="flex h-9 shrink-0 items-center gap-2.5 rounded-md px-2 text-sm"
          >
            <span className="w-10 shrink-0 text-xs text-muted-foreground tabular-nums">
              {clock.format(now - e.ago * 60_000)}
            </span>
            <span className="flex size-4 shrink-0 items-center justify-center">{MARK[e.mark]}</span>
            <span className="min-w-0 flex-1 truncate">{e.text}</span>
            <span className="flex size-4 shrink-0 items-center justify-center">
              {typeof e.by === 'string' ? (
                faceOf(e.by, 'size-4')
              ) : (
                <ToolLogo tool={e.by.tool} className="size-3.5" />
              )}
            </span>
          </div>
        ))}
      </div>
    </section>
  )
}
