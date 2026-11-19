import { useEffect, useState, type ReactNode } from 'react'
import { toast } from 'sonner'
import {
  AppWindow,
  BookOpen,
  CalendarDays,
  Check,
  CircleDot,
  FileText,
  FlaskConical,
  History,
  Maximize2,
  MessageSquare,
  PanelRight,
  Play,
  Sparkles,
  Users
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent } from '@/components/ui/dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet'
import { PersonAvatar } from '@/components/app/person'
import { StatusBadge } from '@/components/app/status-badge'
import {
  LINKS,
  ME,
  MY_PROJECTS,
  PEOPLE,
  PROJECTS,
  canConfirm,
  change,
  confirmedByOther,
  decisionById,
  stillHere,
  useDataVersion,
  type Decision,
  type Evidence
} from '@/lib/workspace'
import { askWhyspace, useCanAsk } from '@/lib/ask'
import { decideQuestion, updateDecision } from '@/lib/data'
import { sentence } from '@/lib/format'
import { navigate, useRoute } from '@/lib/router'
import { useStore } from '@/lib/store'
import { useReach, useStatusOf } from '@/lib/work'
import { cn } from '@/lib/utils'
import { ThreadTag } from '@/app/thread-ui'
import { KIND_ICON } from '@/components/app/artifact-icon'

// The one detailed view of a decision. Every touch point opens it: Today, Home, an artifact,
// the Decisions table and Duet's citations.
// On the Decisions tab it follows the route (/p/<id>/decisions/<decisionId>) so it can be linked;
// everywhere else it opens over the current page.
export function DecisionSheetHost() {
  // The window shows the decision as it is now: a why you just added, a teammate's change.
  useDataVersion()
  const [first, second, third, fourth] = useRoute()
  const { sheet, openDecision } = useStore()
  // Older links (/decisions/<id>, /projects/decisions/<id>) open over All projects.
  const base =
    first === 'p' && third === 'decisions'
      ? `/p/${second}/decisions`
      : first === 'decisions' && second
        ? '/decisions'
        : first === 'projects' && second === 'decisions'
          ? '/projects/decisions'
          : null
  const routed = base
    ? first === 'p'
      ? fourth
      : first === 'decisions'
        ? second
        : third
    : undefined
  const decision = decisionById(
    routed ?? (sheet?.at === window.location.hash ? sheet.id : undefined)
  )
  const [mode, setMode] = useOpenMode()
  // A link to a decision that was deleted: say so and show the list. A project you're not in
  // shows No access instead, so it says nothing about what's inside.
  const gone = !!routed && !decision && (first !== 'p' || MY_PROJECTS.some((p) => p.id === second))
  useEffect(() => {
    if (!gone || !base) return
    toast('This decision isn’t here anymore', { id: 'decision-gone' })
    navigate(base === '/decisions' || base === '/projects/decisions' ? '/projects' : base)
  }, [gone, base])

  const close = () =>
    routed ? navigate(base === `/p/${second}/decisions` ? base : '/projects') : openDecision(null)
  const leave = (path: string) => {
    openDecision(null)
    navigate(path)
  }
  const body = decision && (
    <DecisionBody
      key={decision.id}
      decision={decision}
      mode={mode}
      onMode={setMode}
      onLeave={leave}
      onClose={close}
    />
  )

  // Opens like a task: centered window (default), side panel or full page.
  if (mode === 'side') {
    return (
      <Sheet open={!!decision} onOpenChange={(open) => !open && close()}>
        <SheetContent
          resizeKey="decision"
          initialFocus={false}
          className="w-[560px] gap-0 overflow-y-auto sm:max-w-[560px]"
        >
          {body}
        </SheetContent>
      </Sheet>
    )
  }
  return (
    <Dialog open={!!decision} onOpenChange={(open) => !open && close()}>
      <DialogContent
        initialFocus={false}
        className={cn(
          'gap-0 overflow-y-auto p-0',
          mode === 'full'
            ? 'top-0 left-0 h-screen w-screen max-w-none translate-x-0 translate-y-0 rounded-none border-0 sm:max-w-none'
            : 'max-h-[85vh] max-w-2xl sm:max-w-2xl'
        )}
      >
        {body}
      </DialogContent>
    </Dialog>
  )
}

type OpenMode = 'center' | 'side' | 'full'
const OPEN_MODES: [OpenMode, string, typeof PanelRight][] = [
  ['center', 'Center peek', AppWindow],
  ['side', 'Side peek', PanelRight],
  ['full', 'Full page', Maximize2]
]
function useOpenMode() {
  const [mode, setMode] = useState<OpenMode>(() => {
    try {
      const m = localStorage.getItem('whyspace-decision-open')
      return m === 'side' || m === 'full' ? m : 'center'
    } catch {
      return 'center'
    }
  })
  return [
    mode,
    (m: OpenMode) => {
      setMode(m)
      try {
        localStorage.setItem('whyspace-decision-open', m)
      } catch {
        /* storage blocked: still switches for now */
      }
    }
  ] as const
}

const EVIDENCE_ICON: Record<Evidence['kind'], typeof Play> = {
  clip: Play,
  research: BookOpen,
  test: FlaskConical,
  chat: MessageSquare,
  feedback: Users,
  meeting: CalendarDays,
  doc: FileText
}

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex min-w-0 flex-col gap-2.5">
      <h3 className="type-label text-muted-foreground">{title}</h3>
      {children}
    </section>
  )
}

// A small card in a horizontal row: a source behind the why, or an artifact the decision affects.
function Tile({
  icon: Icon,
  label,
  sub,
  strong,
  onClick
}: {
  icon: typeof Play
  label: string
  sub?: string
  strong?: boolean
  onClick?: () => void
}) {
  return (
    <button
      onClick={onClick}
      disabled={!onClick}
      title={label}
      className="flex min-w-0 items-center gap-2.5 rounded-lg border px-3 py-2 text-left transition-colors enabled:hover:bg-accent/50"
    >
      <Icon className="size-4 shrink-0 text-muted-foreground" />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm">{label}</span>
        {sub && (
          <span
            className={cn(
              'block truncate text-xs',
              strong ? 'font-medium text-foreground' : 'text-muted-foreground'
            )}
          >
            {sub}
          </span>
        )}
      </span>
    </button>
  )
}

// Cards sit side by side and wrap, so nothing hides off to the side.
const Row = ({ children }: { children: ReactNode }) => (
  <div className="grid grid-cols-[repeat(auto-fill,minmax(11rem,1fr))] gap-2">{children}</div>
)

function DecisionBody({
  decision: d,
  mode,
  onMode,
  onLeave,
  onClose
}: {
  decision: Decision
  mode: OpenMode
  onMode: (m: OpenMode) => void
  onLeave: (path: string) => void
  onClose: () => void
}) {
  const { replies: added, addReply, confirmed, confirmDecision, clashes, settleClash } = useStore()
  const statusOf = useStatusOf()
  const status = statusOf(d)
  // The confirmed decision this one clashes with, and how you settled it, if you did.
  const clashWith = d.status === 'flag' ? decisionById(d.clashes) : undefined
  const settled = clashes[d.id]
  const [reason, setReason] = useState('')
  const reach = useReach(d.id)
  const [reply, setReply] = useState('')
  // Yours to confirm, decide or give its why: your own, or one whose author left (canConfirm).
  const yours = canConfirm(d)
  // A decision with no why yet, like one an AI tool logged without one: you add it here.
  const canAddWhy = !d.why && d.status !== 'open' && yours
  const [why, setWhy] = useState('')
  const [savingWhy, setSavingWhy] = useState(false)
  // An open question you decide here: your answer becomes the decision.
  const [deciding, setDeciding] = useState(false)
  const [answer, setAnswer] = useState('')
  const [savingAnswer, setSavingAnswer] = useState(false)
  // Who confirmed it, when that wasn't whoever decided it, like a member confirming the guess of
  // someone who left. Yours shows as soon as you confirm.
  const confirmer =
    confirmedByOther(d) ?? (confirmed[d.id] && d.owner !== ME.id ? ME.id : undefined)
  // "Ask Duet" opens the Duet tab with the question, as long as something listens for it.
  const canAsk = useCanAsk()
  const project = PROJECTS.find((p) => p.id === d.project)
  const replies = [...(d.replies ?? []), ...(added[d.id] ?? [])]
  const who = d.status === 'open' ? PEOPLE[d.owner]?.name : (d.by ?? PEOPLE[d.owner]?.name)
  // History: what this decision replaced, or the confirmed decision it follows.
  const replaced = decisionById(d.replaces)
  const precedents =
    status === 'prec'
      ? LINKS.flatMap(([a, b]) => (b === d.id ? [decisionById(a)] : [])).filter(
          (x): x is Decision => !!x
        )
      : []
  const ModeIcon = OPEN_MODES.find(([m]) => m === mode)![2]

  return (
    <div
      className={cn(
        'relative flex min-w-0 flex-col gap-8 p-8',
        mode === 'full' && 'mx-auto w-full max-w-2xl py-16'
      )}
    >
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              variant="ghost"
              size="icon"
              className={cn(
                'absolute right-11 size-7 text-muted-foreground',
                mode === 'full' ? 'top-3 fixed' : 'top-2.5'
              )}
              aria-label="Open as"
            >
              <ModeIcon />
            </Button>
          }
        />
        <DropdownMenuContent align="end">
          {OPEN_MODES.map(([m, label, Icon]) => (
            <DropdownMenuItem key={m} onClick={() => onMode(m)}>
              <Icon />
              {label}
              {m === mode && <Check className="ml-auto" />}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>

      <header className="flex flex-col gap-2">
        <SheetDescription className="flex items-center gap-1 text-xs">
          {project?.name} · <ThreadTag projectId={d.project} part={d.part} link />
        </SheetDescription>
        <SheetTitle className="type-title">{d.title}</SheetTitle>
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <StatusBadge status={status} />
          <span>
            {who}
            {d.when ? ` · ${d.when}` : d.due ? ` · due ${d.due}` : ''}
            {confirmer && ` · Confirmed by ${PEOPLE[confirmer]?.name.split(' ')[0] ?? 'someone'}`}
          </span>
          {d.status === 'inf' && status !== 'conf' && yours && (
            <Button
              size="sm"
              className="ml-auto"
              onClick={() => {
                confirmDecision(d.id, canAddWhy && why.trim() ? sentence(why) : undefined)
                toast('Decision confirmed')
              }}
            >
              <Check />
              Confirm
            </Button>
          )}
          {d.status === 'open' && status === 'open' && yours && !deciding && (
            <Button size="sm" className="ml-auto" onClick={() => setDeciding(true)}>
              <Check />
              Decide
            </Button>
          )}
        </div>
        {deciding && (
          <form
            className="flex items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault()
              const text = answer.trim()
              if (!text || savingAnswer) return
              setSavingAnswer(true)
              void change(
                () => decideQuestion(d.id, text.charAt(0).toUpperCase() + text.slice(1)),
                'Decision saved'
              ).then((saved) => {
                setSavingAnswer(false)
                if (saved) setDeciding(false)
              })
            }}
          >
            <Input
              autoFocus
              value={answer}
              onChange={(e) => setAnswer(e.target.value)}
              placeholder="What did you decide?"
              aria-label="What did you decide"
              maxLength={200}
              className="h-8"
            />
            <Button type="submit" size="sm" disabled={!answer.trim() || savingAnswer}>
              Save decision
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="text-muted-foreground"
              onClick={() => {
                setDeciding(false)
                setAnswer('')
              }}
            >
              Cancel
            </Button>
          </form>
        )}
      </header>

      <Block title="Why">
        {canAddWhy ? (
          <form
            className="flex items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault()
              if (!why.trim() || savingWhy) return
              setSavingWhy(true)
              void change(() => updateDecision(d.id, { why: sentence(why) }), 'Why saved').then(
                () => setSavingWhy(false)
              )
            }}
          >
            <Input
              value={why}
              onChange={(e) => setWhy(e.target.value)}
              placeholder={d.owner === ME.id ? 'Why did you decide this?' : 'Why was this decided?'}
              aria-label="Why"
              maxLength={1999}
              className="h-8"
            />
            <Button type="submit" size="sm" variant="outline" disabled={!why.trim() || savingWhy}>
              Save
            </Button>
          </form>
        ) : (
          <p className="leading-relaxed">
            {d.why ?? (d.status === 'open' ? 'Not decided yet.' : 'No reason yet.')}
          </p>
        )}
        {!!d.evidence?.length && (
          <Row>
            {d.evidence.map((e) => (
              <Tile
                key={e.label}
                icon={EVIDENCE_ICON[e.kind]}
                label={e.label}
                sub={e.detail}
                onClick={
                  e.artifact ? () => onLeave(`/p/${d.project}/artifacts/${e.artifact}`) : undefined
                }
              />
            ))}
          </Row>
        )}
      </Block>

      {clashWith && (
        <Block title="Clashes with">
          <Row>
            <Tile
              icon={CircleDot}
              label={clashWith.title}
              sub={`${clashWith.by ?? PEOPLE[clashWith.owner]?.name}${clashWith.when ? ` · ${clashWith.when}` : ''}`}
              onClick={() => onLeave(`/p/${clashWith.project}/decisions/${clashWith.id}`)}
            />
          </Row>
          {clashWith.why && (
            <p className="text-sm leading-relaxed text-muted-foreground">
              {PEOPLE[clashWith.owner]?.name.split(' ')[0]}: {clashWith.why}
            </p>
          )}
          {settled?.choice === 'theirs' ? (
            <p className="text-sm text-muted-foreground">
              You took {PEOPLE[clashWith.owner]?.name.split(' ')[0]}’s decision. Yours is withdrawn.
            </p>
          ) : settled?.choice === 'mine' ? (
            <p className="text-sm text-muted-foreground">
              You kept yours{settled.reason ? `: ${settled.reason}` : ''}.
              {/* Someone who left the workspace doesn't see it anymore. */}
              {stillHere(clashWith.owner) &&
                ` ${PEOPLE[clashWith.owner]?.name.split(' ')[0]} sees the clash until one of you changes it.`}
            </p>
          ) : (
            d.owner === ME.id && (
              <form
                className="flex flex-wrap items-center gap-2"
                onSubmit={(e) => {
                  e.preventDefault()
                  settleClash(d.id, 'mine', reason.trim() || undefined)
                  toast('Kept yours')
                }}
              >
                <Button
                  type="button"
                  size="sm"
                  onClick={() => {
                    settleClash(d.id, 'theirs')
                    toast(`Took ${PEOPLE[clashWith.owner]?.name.split(' ')[0]}’s decision`)
                  }}
                >
                  Take {PEOPLE[clashWith.owner]?.name.split(' ')[0]}’s
                </Button>
                <Input
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="Why keep yours?"
                  aria-label="Why keep yours"
                  className="h-8 w-56 text-sm"
                />
                <Button type="submit" size="sm" variant="outline">
                  Keep mine
                </Button>
              </form>
            )
          )}
        </Block>
      )}

      {(replaced || precedents.length > 0) && (
        <Block title={replaced ? 'Replaced' : 'Precedent'}>
          <Row>
            {replaced && (
              <Tile
                icon={History}
                label={replaced.title}
                sub={`${replaced.by ?? PEOPLE[replaced.owner]?.name}${replaced.when ? ` · ${replaced.when}` : ''}`}
                onClick={() => onLeave(`/p/${d.project}/decisions/${replaced.id}`)}
              />
            )}
            {precedents.map((p) => (
              <Tile
                key={p.id}
                icon={CircleDot}
                label={p.title}
                sub={`${p.by ?? PEOPLE[p.owner]?.name}${p.when ? ` · ${p.when}` : ''}`}
                onClick={() => onLeave(`/p/${d.project}/decisions/${p.id}`)}
              />
            ))}
          </Row>
        </Block>
      )}

      {reach.length > 0 && (
        <Block title="Artifacts">
          <Row>
            {[...reach]
              .sort((a, b) => Number(b.needsUpdate) - Number(a.needsUpdate))
              .map(({ artifact: a, needsUpdate }) => (
                <Tile
                  key={a.id}
                  icon={KIND_ICON[a.kind]}
                  label={a.name}
                  sub={needsUpdate ? 'Needs update' : PEOPLE[a.owner]?.name}
                  strong={needsUpdate}
                  onClick={() => onLeave(`/p/${d.project}/artifacts/${a.id}`)}
                />
              ))}
          </Row>
        </Block>
      )}

      <Block title={`Replies${replies.length ? ` · ${replies.length}` : ''}`}>
        {replies.map((r, i) => (
          <div key={i} className="flex gap-2.5 text-sm">
            <PersonAvatar id={r.who} className="mt-0.5" />
            <div className="min-w-0">
              <div className="text-xs">
                <span className="font-medium">{PEOPLE[r.who]?.name}</span>{' '}
                <span className="text-muted-foreground">{r.when}</span>
              </div>
              <p className="leading-relaxed">{r.text}</p>
            </div>
          </div>
        ))}
        <form
          className="flex items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            if (!reply.trim()) return
            addReply(d.id, { who: ME.id, text: reply.trim(), when: 'Just now' })
            setReply('')
            toast('Reply sent')
          }}
        >
          <Input
            value={reply}
            onChange={(e) => setReply(e.target.value)}
            placeholder="Reply…"
            className="h-8"
          />
          <Button type="submit" size="sm" variant="outline" disabled={!reply.trim()}>
            Reply
          </Button>
          {canAsk && (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="text-muted-foreground"
              onClick={() => {
                onClose()
                askWhyspace(
                  `Why ${d.title.charAt(0).toLowerCase()}${d.title.slice(1)}?`,
                  undefined,
                  true
                )
              }}
            >
              <Sparkles />
              Ask Duet
            </Button>
          )}
        </form>
      </Block>
    </div>
  )
}
