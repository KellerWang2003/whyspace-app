import { useRef, useState } from 'react'
import { Check, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { dryClash, errorText } from '@/lib/data'
import { WORKSPACE } from '@/lib/workspace'
import {
  appDoes,
  BOARD,
  CASES,
  KINDS,
  type AppDoes,
  type Relation,
  type VersionCase
} from './test-version-cases'

// The new-version cases, on the testing page (#/test), beside the clash pairs. Each made-up
// decision is read against the same made-up record by the real check, as a dry run: the same two
// reads on the real models, with nothing saved but what it cost. The judge never learns who made
// either decision; the page works out what the app would do with its answer from the case's
// people, the way the database does.

// right: the judge said what it should, about the right decision. quiet: it should have said
// something and came back clear. wrong: it said another thing. A wrong answer that would fold a
// decision into another one without asking is the one that costs most, so it's called out.
type Outcome =
  | {
      state: 'right' | 'quiet' | 'wrong'
      rel: Relation
      // The earlier decision it named, counted from 1 in BOARD. 0 when it said none.
      said: number
      does: AppDoes
      // It would turn the decision into a version of another one, without asking, and shouldn't.
      silent: boolean
      why?: string
      listed: number[]
      basis?: string
    }
  | { state: 'failed'; reason: string }

const SAID: Record<Outcome['state'], string> = {
  right: 'Right',
  quiet: 'Missed',
  wrong: 'Wrong',
  failed: 'Failed'
}
const DOES: Record<AppDoes, string> = {
  version: 'saves it as the next version',
  ask: 'asks “Update their decision?”',
  clash: 'shows a clash',
  clear: 'does nothing'
}
const AI_OFF = 'AI is switched off for this workspace, so the check doesn’t run.'
const AT_ONCE = 3

const titleOf = (n: number): string => BOARD[n - 1]?.title ?? ''

// Runs one case, the decision's own thread first, like a real check.
async function read(c: VersionCase): Promise<Outcome | 'off'> {
  const order = BOARD.map((_, i) => i + 1).sort(
    (a, b) => Number(BOARD[b - 1].thread === c.thread) - Number(BOARD[a - 1].thread === c.thread)
  )
  const found = await dryClash({
    workspaceId: WORKSPACE.id,
    decision: { title: c.title, why: c.why, thread: c.thread },
    standing: order.map((n) => {
      const { title, why, thread, on, open } = BOARD[n - 1]
      return { title, why, thread, on, open }
    })
  })
  if (found.check === 'off') return 'off'
  if (found.check === 'failed')
    return { state: 'failed', reason: found.reason ?? 'The check didn’t finish.' }
  const rel: Relation =
    found.check === 'update' ? 'update' : found.check === 'clash' ? 'clash' : 'none'
  const said = rel !== 'none' && found.with ? (order[found.with - 1] ?? 0) : 0
  const does = appDoes(rel, said, c.by)
  const right = rel === c.rel && said === c.with
  return {
    state: right ? 'right' : rel === 'none' ? 'quiet' : 'wrong',
    rel,
    said,
    does,
    silent: !right && does === 'version',
    why: found.why,
    listed: found.listed.map((n) => order[n - 1]).filter(Boolean),
    basis: found.basis
  }
}

export function VersionCases() {
  const [results, setResults] = useState<Record<string, Outcome | 'reading'>>({})
  const [running, setRunning] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const stopped = useRef(false)

  const forget = (id: string): void =>
    setResults((all) => Object.fromEntries(Object.entries(all).filter(([k]) => k !== id)))
  const one = async (c: VersionCase): Promise<void> => {
    setResults((all) => ({ ...all, [c.id]: 'reading' }))
    try {
      const out = await read(c)
      if (out !== 'off') return setResults((all) => ({ ...all, [c.id]: out }))
      setError(AI_OFF)
    } catch (e) {
      setError(errorText(e))
    }
    stopped.current = true
    forget(c.id)
  }
  const run = async (cases: VersionCase[]): Promise<void> => {
    setError(null)
    setRunning(true)
    stopped.current = false
    const left = [...cases]
    const worker = async (): Promise<void> => {
      for (let c = left.shift(); c && !stopped.current; c = left.shift()) await one(c)
    }
    await Promise.all(Array.from({ length: AT_ONCE }, worker))
    setRunning(false)
  }

  const done = CASES.flatMap((c) => {
    const r = results[c.id]
    return r && r !== 'reading' ? [r] : []
  })
  const count = (state: Outcome['state']): number => done.filter((r) => r.state === state).length
  const silent = done.filter((r) => r.state !== 'failed' && r.silent).length
  const parts = [
    `${count('right')} of ${done.length} right`,
    count('quiet') && `${count('quiet')} missed`,
    count('wrong') && `${count('wrong')} wrong`,
    silent && `${silent} would become a version without asking`,
    count('failed') && `${count('failed')} failed`
  ].filter(Boolean)

  return (
    <section className="flex flex-col gap-4" aria-label="New versions">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="space-y-1">
          <h2 className="type-heading">New versions</h2>
          <p className="text-sm text-muted-foreground" role="status">
            {done.length
              ? `${parts.join(', ')}.`
              : `${CASES.length} made-up decisions, each read against the same ${BOARD.length} earlier ones. Nothing is saved.`}
          </p>
        </div>
        <Button variant="outline" onClick={() => void run(CASES)} disabled={running}>
          {running ? 'Running…' : `Run all ${CASES.length}`}
        </Button>
      </div>
      {error && (
        <p role="alert" className="rounded-lg border border-dashed px-4 py-3 text-sm">
          {error}
        </p>
      )}
      <ul className="flex flex-col divide-y rounded-lg border">
        {CASES.map((c) => (
          <CaseRow
            key={c.id}
            case_={c}
            result={results[c.id]}
            onRun={running ? undefined : () => void run([c])}
          />
        ))}
      </ul>
    </section>
  )
}

const should = (c: VersionCase): string => {
  const does = DOES[appDoes(c.rel, c.with, c.by)]
  if (c.rel === 'update') return `Should update “${titleOf(c.with)}”, so Whyspace ${does}.`
  if (c.rel === 'clash') return `Should clash with “${titleOf(c.with)}”.`
  return 'Should be clear.'
}

function CaseRow({
  case_: c,
  result,
  onRun
}: {
  case_: VersionCase
  result?: Outcome | 'reading'
  onRun?: () => void
}) {
  const out = result && result !== 'reading' ? result : undefined
  const wrong = out && out.state !== 'right'
  return (
    <li className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-start sm:gap-4">
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
          <span>{c.thread}</span>
          <span aria-hidden>·</span>
          <span>{KINDS[c.kind]}</span>
        </div>
        <p className="text-sm font-medium">{c.title}</p>
        <p className="text-sm leading-relaxed text-muted-foreground">{should(c)}</p>
        {out && <Said out={out} />}
      </div>
      <div className="flex shrink-0 items-center gap-2 text-xs text-muted-foreground">
        {result === 'reading' ? (
          'Reading…'
        ) : out ? (
          <span
            className={
              wrong
                ? 'flex items-center gap-1 font-medium text-foreground'
                : 'flex items-center gap-1'
            }
          >
            {wrong ? <X className="size-3.5" /> : <Check className="size-3.5" />}
            {SAID[out.state]}
          </span>
        ) : null}
        <Button size="xs" variant="ghost" disabled={!onRun} onClick={onRun}>
          {out ? 'Run again' : 'Run'}
        </Button>
      </div>
    </li>
  )
}

function Said({ out }: { out: Outcome }) {
  if (out.state === 'failed')
    return <p className="text-sm leading-relaxed">It couldn’t finish: {out.reason}.</p>
  const named = titleOf(out.said)
  const said =
    out.rel === 'update'
      ? `Updates “${named}”: ${out.why ?? ''}`
      : out.rel === 'clash'
        ? `Clashes with “${named}”: ${out.why ?? ''}`
        : 'Clear.'
  return (
    <>
      <p className="text-sm leading-relaxed">
        {said}
        {out.state !== 'right' && ` Whyspace ${DOES[out.does]}.`}
        {out.silent && ' It wouldn’t ask first.'}
      </p>
      {out.state !== 'right' && out.basis && (
        <p className="text-sm leading-relaxed text-muted-foreground">The judge: {out.basis}</p>
      )}
    </>
  )
}
