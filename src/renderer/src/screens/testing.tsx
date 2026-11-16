import { useState } from 'react'
import { Check, RefreshCw } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from '@/components/ui/empty'
import { Input } from '@/components/ui/input'
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow
} from '@/components/ui/table'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { AppShell, PageHeader } from '@/components/app/app-shell'
import { StandingInstructions } from '@/components/app/standing-instructions'
import { StatusBadge } from '@/components/app/status-badge'
import { ToolLogo } from '@/components/app/tool-logo'
import { errorText } from '@/lib/data'
import { formatWhen } from '@/lib/format'
import { useStore } from '@/lib/store'
import { useStatusOf } from '@/lib/work'
import {
  CLASHES,
  DECISIONS,
  ME,
  WORKSPACE,
  firstName,
  loadWorkspace,
  projectName,
  threadById,
  useDataVersion,
  type Decision
} from '@/lib/workspace'

// The testing page (#/test), only in `npm run dev`. It checks the connector and capture, the way the
// Components screen checks components. It reads through lib/data.ts like every screen, so the access
// rules apply and nothing is mocked.

const WEEK_MS = 7 * 24 * 60 * 60 * 1000
const IN_WHYSPACE = 'Logged in Whyspace'

export default function Testing() {
  useDataVersion()
  // When the page last read the database: the week counts go back 7 days from it.
  const [now, setNow] = useState(() => Date.now())
  const [busy, setBusy] = useState(false)
  const [from, setFrom] = useState<'tools' | 'all'>('tools')
  const refresh = async () => {
    setBusy(true)
    try {
      await loadWorkspace()
      setNow(Date.now())
    } catch (e) {
      toast.error(errorText(e))
    }
    setBusy(false)
  }
  const newest = [...DECISIONS].sort((a, b) => b.loggedAt.localeCompare(a.loggedAt))
  const shown = from === 'tools' ? newest.filter((d) => d.loggedByTool) : newest

  return (
    <AppShell crumbs={[{ label: WORKSPACE.name }, { label: 'Testing' }]}>
      <div className="flex w-full max-w-4xl flex-1 flex-col gap-10 p-6 sm:p-8">
        <PageHeader
          title="Testing"
          description="Checks the connector and capture. Only in npm run dev."
          actions={
            <Button variant="outline" onClick={() => void refresh()} disabled={busy}>
              <RefreshCw className={busy ? 'animate-spin' : undefined} />
              Refresh
            </Button>
          }
        />
        <WeekCounts now={now} />
        <section className="max-w-2xl">
          <StandingInstructions />
        </section>
        <section className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="type-heading">Decisions logged</h2>
            <ToggleGroup
              type="single"
              variant="outline"
              size="sm"
              value={from}
              onValueChange={(v) => v && setFrom(v as 'tools' | 'all')}
              aria-label="Which decisions"
            >
              <ToggleGroupItem value="tools">From AI tools</ToggleGroupItem>
              <ToggleGroupItem value="all">Everything</ToggleGroupItem>
            </ToggleGroup>
          </div>
          {shown.length === 0 ? (
            <Empty className="border border-dashed">
              <EmptyHeader>
                <EmptyTitle>
                  {from === 'tools' ? 'No decisions from AI tools yet.' : 'No decisions yet.'}
                </EmptyTitle>
                <EmptyDescription>
                  Connect Claude or ChatGPT in{' '}
                  <a href="#/settings/connectors">Settings › Connectors</a>, paste your standing
                  instructions, then decide something in a chat.
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          ) : (
            <ul className="flex flex-col divide-y rounded-lg border">
              {shown.map((d) => (
                <LoggedRow key={d.id} decision={d} now={now} />
              ))}
            </ul>
          )}
        </section>
      </div>
    </AppShell>
  )
}

// Counts for the week-one test: decisions logged per tool, how many had no why, how many were
// confirmed, and possible clashes.
function WeekCounts({ now }: { now: number }) {
  const statusOf = useStatusOf()
  const since = new Date(now - WEEK_MS).toISOString()
  const week = DECISIONS.filter((d) => d.loggedAt >= since)
  const confirmed = (d: Decision) => ['conf', 'chg'].includes(statusOf(d)) || !!d.confirmedBy
  const tools = [...new Set(week.map((d) => d.loggedByTool ?? IN_WHYSPACE))].sort(
    (a, b) => Number(a === IN_WHYSPACE) - Number(b === IN_WHYSPACE) || a.localeCompare(b)
  )
  const count = (list: Decision[]) => ({
    logged: list.length,
    noWhy: list.filter((d) => !d.why).length,
    confirmed: list.filter(confirmed).length
  })
  const clashes = CLASHES.filter((c) => c.at >= since)
  const total = count(week)

  return (
    <section className="flex flex-col gap-4">
      <div className="space-y-1">
        <h2 className="type-heading">The last 7 days</h2>
        <p className="text-sm text-muted-foreground">
          {clashes.length === 0
            ? 'No possible clashes.'
            : `${clashes.length} possible ${clashes.length === 1 ? 'clash' : 'clashes'}, ${clashes.filter((c) => c.open).length} still open.`}
        </p>
      </div>
      {week.length === 0 ? (
        <p className="rounded-lg border border-dashed px-4 py-6 text-center text-sm text-muted-foreground">
          Nothing logged in the last 7 days.
        </p>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Tool</TableHead>
              <TableHead className="text-right">Logged</TableHead>
              <TableHead className="text-right">No why</TableHead>
              <TableHead className="text-right">Confirmed</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {tools.map((tool) => {
              const c = count(week.filter((d) => (d.loggedByTool ?? IN_WHYSPACE) === tool))
              return (
                <TableRow key={tool}>
                  <TableCell>
                    <span className="flex items-center gap-2">
                      {tool !== IN_WHYSPACE && <ToolLogo tool={tool} className="size-3.5" />}
                      {tool}
                    </span>
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{c.logged}</TableCell>
                  <TableCell className="text-right tabular-nums">{c.noWhy}</TableCell>
                  <TableCell className="text-right tabular-nums">{c.confirmed}</TableCell>
                </TableRow>
              )
            })}
          </TableBody>
          {tools.length > 1 && (
            <TableFooter>
              <TableRow>
                <TableCell>All</TableCell>
                <TableCell className="text-right tabular-nums">{total.logged}</TableCell>
                <TableCell className="text-right tabular-nums">{total.noWhy}</TableCell>
                <TableCell className="text-right tabular-nums">{total.confirmed}</TableCell>
              </TableRow>
            </TableFooter>
          )}
        </Table>
      )}
    </section>
  )
}

// One logged decision: its mark, where it lives, the tool that logged it, its why, and "Decided by"
// until it's "Confirmed by". Confirm stays here until the summary card exists. Only the member a
// decision belongs to can confirm it, and a confirmed decision needs its why.
function LoggedRow({ decision: d, now }: { decision: Decision; now: number }) {
  const { openDecision, confirmDecision, confirmed } = useStore()
  const statusOf = useStatusOf()
  const status = statusOf(d)
  const [askWhy, setAskWhy] = useState(false)
  const [why, setWhy] = useState('')
  const confirm = (because?: string) => {
    confirmDecision(d.id, because)
    setAskWhy(false)
    toast('Decision confirmed')
  }
  const thread = threadById(d.part)?.name
  const confirmedBy = d.confirmedBy ?? (confirmed[d.id] ? ME.id : undefined)
  const by =
    d.status === 'open'
      ? `Asked by ${firstName(d.owner)}`
      : confirmedBy
        ? `Confirmed by ${firstName(confirmedBy)}`
        : `Decided by ${firstName(d.owner)}`
  const canConfirm = d.status === 'inf' && status !== 'conf' && d.owner === ME.id && !askWhy

  return (
    <li className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-start sm:gap-4">
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
          <StatusBadge status={status} />
          <span>
            {projectName(d.project)}
            {thread && ` · ${thread}`}
          </span>
          <span aria-hidden>·</span>
          {d.loggedByTool ? (
            <span className="flex items-center gap-1">
              <ToolLogo tool={d.loggedByTool} className="size-3" />
              {d.loggedByTool}
            </span>
          ) : (
            <span>{IN_WHYSPACE}</span>
          )}
          <span aria-hidden>·</span>
          <span>{formatWhen(d.loggedAt, new Date(now))}</span>
        </div>
        <button
          type="button"
          className="text-left text-sm font-medium hover:underline"
          onClick={() => openDecision(d.id)}
        >
          {d.title}
        </button>
        <p className="text-sm leading-relaxed text-muted-foreground">{d.why ?? 'No why yet.'}</p>
        {askWhy && (
          <form
            className="flex flex-wrap items-center gap-2 pt-1"
            onSubmit={(e) => {
              e.preventDefault()
              if (why.trim()) confirm(why.trim())
            }}
          >
            <Input
              value={why}
              onChange={(e) => setWhy(e.target.value)}
              placeholder="Why? It’s the part people forget first."
              aria-label="Why"
              className="h-8 min-w-0 flex-1 text-sm"
              autoFocus
            />
            <Button type="submit" size="sm" disabled={!why.trim()}>
              <Check />
              Confirm
            </Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => setAskWhy(false)}>
              Cancel
            </Button>
          </form>
        )}
      </div>
      <div className="flex shrink-0 items-center gap-3 text-xs text-muted-foreground sm:flex-col sm:items-end sm:gap-2">
        <span>{by}</span>
        {canConfirm && (
          <Button size="sm" onClick={() => (d.why ? confirm() : setAskWhy(true))}>
            <Check />
            Confirm
          </Button>
        )}
      </div>
    </li>
  )
}
