import { useEffect, useState, type ReactNode } from 'react'
import { RefreshCw } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from '@/components/ui/empty'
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
import {
  connectedTools,
  errorText,
  toolSignIn,
  type ConnectedTool,
  type ToolSignIn
} from '@/lib/data'
import { formatDate, formatWhen } from '@/lib/format'
import { platform } from '@/lib/platform'
import { useStore } from '@/lib/store'
import { CONNECTOR_URL } from '@/lib/tools'
import { ClashPairs } from '@/screens/test-clashes'
import { ContextChecks } from '@/screens/test-context'
import { DocChecks } from '@/screens/test-docs'
import { DuetQuestions } from '@/screens/test-duet'
import { LogChats } from '@/screens/test-log'
import { MeetingTests } from '@/screens/test-meetings'
import { ReplyChats } from '@/screens/test-replies'
import {
  CLASHES,
  DECISIONS,
  TOOL_CHATS,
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
// Each AI feature adds a section of its own, in a file of its own: your Duet's test questions are
// in test-duet.tsx, the clash check's test pairs in test-clashes.tsx, and the chats your Bobbin logs
// decisions from in test-log.tsx.

const WEEK_MS = 7 * 24 * 60 * 60 * 1000
const IN_WHYSPACE = 'Logged in Whyspace'

export default function Testing() {
  useDataVersion()
  // When the page last read the database: the week counts go back 7 days from it.
  const [now, setNow] = useState(() => Date.now())
  const [busy, setBusy] = useState(false)
  const [from, setFrom] = useState<'tools' | 'all'>('tools')
  // What connecting needs: Supabase's sign-in for AI tools, and the tools you connected so far.
  const [connection, setConnection] = useState<Found | null>(null)
  useEffect(() => {
    let live = true
    void readConnection().then((found) => live && setConnection(found))
    return () => {
      live = false
    }
  }, [])
  const refresh = async () => {
    setBusy(true)
    try {
      const [found] = await Promise.all([readConnection(), loadWorkspace()])
      setConnection(found)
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
      <div className="flex w-full max-w-4xl flex-1 flex-col gap-10 p-6 sm:px-8 sm:pt-12 sm:pb-8">
        <PageHeader
          title="Testing"
          description="Checks the connector, capture and your Bobbin’s answers. Only in npm run dev."
          actions={
            <Button variant="outline" onClick={() => void refresh()} disabled={busy}>
              <RefreshCw className={busy ? 'animate-spin' : undefined} />
              Refresh
            </Button>
          }
        />
        <Connection found={connection} />
        <WeekCounts now={now} />
        <section className="max-w-2xl">
          <StandingInstructions />
        </section>
        <section className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="type-heading">Decisions logged</h2>
            <ToggleGroup
              variant="outline"
              size="sm"
              value={[from]}
              onValueChange={([v]) => v && setFrom(v as 'tools' | 'all')}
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
                  <a href="#/settings/connectors">Settings › Connectors</a>, paste the line in its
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
        <DuetQuestions />
        <ReplyChats />
        <LogChats />
        <MeetingTests />
        <ClashPairs />
        <ContextChecks />
        <DocChecks />
      </div>
    </AppShell>
  )
}

// What has to be in place before a tool can log anything: the connector, Supabase's sign-in for AI
// tools (a switch in its dashboard, read from its own public page) and a tool you connected.
const SIGN_IN: Record<ToolSignIn, { state: string; note: string }> = {
  on: { state: 'On', note: 'AI tools can sign people in and add themselves.' },
  'no-registration': {
    state: 'Needs a step',
    note: 'It’s on, but tools can’t add themselves. In Supabase, open Authentication › OAuth Server and allow dynamic client registration.'
  },
  off: {
    state: 'Off',
    note: 'In Supabase, open Authentication › OAuth Server. Turn on the OAuth 2.1 server, set the Authorization Path to /oauth/consent and allow dynamic client registration.'
  },
  unknown: { state: 'Couldn’t check', note: 'Supabase didn’t answer. Refresh to check again.' }
}

// What the page found. `tools` is the sentence that says why they didn't load when they didn't.
type Found = { signIn: ToolSignIn; tools: ConnectedTool[] | string }
async function readConnection(): Promise<Found> {
  const [tools, signIn] = await Promise.all([
    connectedTools().catch((e: unknown) => errorText(e)),
    toolSignIn()
  ])
  return { signIn, tools }
}

function Connection({ found }: { found: Found | null }) {
  const said = found ? SIGN_IN[found.signIn] : { state: 'Checking…', note: 'Asking Supabase.' }
  const tools = found?.tools ?? null
  return (
    <section className="flex flex-col gap-4">
      <h2 className="type-heading">Connection</h2>
      <ul className="flex flex-col divide-y rounded-lg border">
        <Checked
          label="Connector"
          note={
            <>
              AI tools reach Whyspace at <code className="font-mono text-xs">{CONNECTOR_URL}</code>.
            </>
          }
        >
          <Button size="xs" variant="outline" onClick={() => platform.openExternal(CONNECTOR_URL)}>
            Open
          </Button>
        </Checked>
        <Checked label="Sign-in for AI tools" note={said.note}>
          {said.state}
        </Checked>
        <Checked
          label="Your connected tools"
          note={
            tools === null ? (
              'Loading…'
            ) : typeof tools === 'string' ? (
              tools
            ) : tools.length === 0 ? (
              <>
                None yet. Connect Claude or ChatGPT in{' '}
                <a href="#/settings/connectors" className="underline underline-offset-4">
                  Settings › Connectors
                </a>
                .
              </>
            ) : (
              tools.map((t) => `${t.name}, connected ${formatDate(t.connected_at)}`).join('. ') +
              '.'
            )
          }
        >
          {Array.isArray(tools) ? tools.length : ''}
        </Checked>
      </ul>
    </section>
  )
}

// One thing the connection needs: what it is, what the page found, and its state on the right.
function Checked({
  label,
  note,
  children
}: {
  label: string
  note: ReactNode
  children?: ReactNode
}) {
  return (
    <li className="flex items-start gap-4 px-4 py-3">
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="text-sm font-medium">{label}</span>
        <p className="text-sm leading-relaxed text-muted-foreground">{note}</p>
      </div>
      <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{children}</span>
    </li>
  )
}

// Counts for the week-one test: decisions logged per tool, how many came with a why, how many someone
// edited since (a second version), and possible clashes.
function WeekCounts({ now }: { now: number }) {
  const since = new Date(now - WEEK_MS).toISOString()
  const week = DECISIONS.filter((d) => d.loggedAt >= since)
  const edited = (d: Decision) => d.version > 1
  const tools = [...new Set(week.map((d) => d.loggedByTool ?? IN_WHYSPACE))].sort(
    (a, b) => Number(a === IN_WHYSPACE) - Number(b === IN_WHYSPACE) || a.localeCompare(b)
  )
  const count = (list: Decision[]) => ({
    logged: list.length,
    withWhy: list.filter((d) => !!d.why).length,
    edited: list.filter(edited).length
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
              <TableHead className="text-right">With a why</TableHead>
              <TableHead className="text-right">Edited</TableHead>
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
                  <TableCell className="text-right tabular-nums">{c.withWhy}</TableCell>
                  <TableCell className="text-right tabular-nums">{c.edited}</TableCell>
                </TableRow>
              )
            })}
          </TableBody>
          {tools.length > 1 && (
            <TableFooter>
              <TableRow>
                <TableCell>All</TableCell>
                <TableCell className="text-right tabular-nums">{total.logged}</TableCell>
                <TableCell className="text-right tabular-nums">{total.withWhy}</TableCell>
                <TableCell className="text-right tabular-nums">{total.edited}</TableCell>
              </TableRow>
            </TableFooter>
          )}
        </Table>
      )}
    </section>
  )
}

// One logged decision: its mark, where it lives, the tool and the chat that logged it, its why, and
// who decided it, with its version once someone edited it. Editing happens in the decision's window,
// which the title opens.
function LoggedRow({ decision: d, now }: { decision: Decision; now: number }) {
  const { openDecision } = useStore()
  const status = d.status
  const thread = threadById(d.part)?.name
  // Only your own chats load, so a teammate's decision shows its tool alone.
  const chat = d.chat ? TOOL_CHATS.find((c) => c.id === d.chat)?.title : undefined
  const by = [
    d.status === 'open'
      ? `Asked by ${firstName(d.owner)}`
      : `Decided by ${firstName(d.decidedBy ?? d.owner)}`,
    d.version > 1 ? `V${d.version}` : ''
  ]
    .filter(Boolean)
    .join(' · ')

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
              {chat && ` · ${chat}`}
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
        {d.why && <p className="text-sm leading-relaxed text-muted-foreground">{d.why}</p>}
      </div>
      <span className="shrink-0 text-xs text-muted-foreground">{by}</span>
    </li>
  )
}
