import { useRef, useState } from 'react'
import { Check, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { dryClash, errorText } from '@/lib/data'
import { WORKSPACE } from '@/lib/workspace'
import { CASES, CONFIRMED, KINDS, type Case } from './test-clash-pairs'

// The clash check's test pairs, on the testing page (#/test). Each made-up decision is read
// against the same made-up record by the real check, as a dry run: the same two reads on the real
// models, with nothing saved but what it cost. It runs as you, on your workspace's AI, so it needs
// the duet function deployed and AI switched on.

// What a case came back as. right: it said what it should. missed: it should clash and came back
// clear. other: it clashed, with the wrong decision. alarm: it should be clear and clashed.
type Outcome =
  | {
      state: 'right' | 'missed' | 'other' | 'alarm'
      // The confirmed decision it said, counted from 1 in CONFIRMED. 0 when it said clear.
      said: number
      why?: string
      // The short question its card asks (Keller, Dec 9).
      question?: string
      // The ones the first read passed on to the judge.
      listed: number[]
      // What the judge made of them before it decided, in its own words.
      basis?: string
    }
  | { state: 'failed'; reason: string }

const SAID: Record<Outcome['state'], string> = {
  right: 'Right',
  missed: 'Missed',
  other: 'Wrong decision',
  alarm: 'Wrong alarm',
  failed: 'Failed'
}
const AI_OFF = 'AI is switched off for this workspace, so the check doesn’t run.'
// How many run at once.
const AT_ONCE = 3
// The longest the one sentence may run.
const MOST_WORDS = 25

const titleOf = (n: number): string => CONFIRMED[n - 1]?.title ?? ''
const wordsIn = (s: string): number => s.trim().split(/\s+/).length

// Runs one case. A real check reads the decision's own thread first, then the rest, and never
// the decision it replaces, so the dry run gets them in that order.
async function read(c: Case): Promise<Outcome | 'off'> {
  const order = CONFIRMED.map((_, i) => i + 1)
    .filter((n) => n !== c.replaces)
    .sort(
      (a, b) =>
        Number(CONFIRMED[b - 1].thread === c.thread) - Number(CONFIRMED[a - 1].thread === c.thread)
    )
  const replaced = c.replaces ? CONFIRMED[c.replaces - 1] : undefined
  const found = await dryClash({
    workspaceId: WORKSPACE.id,
    decision: {
      title: c.title,
      why: c.why,
      thread: c.thread,
      ...(replaced && { replaces: { title: replaced.title, why: replaced.why } })
    },
    standing: order.map((n) => CONFIRMED[n - 1])
  })
  if (found.check === 'off') return 'off'
  if (found.check === 'failed')
    return { state: 'failed', reason: found.reason ?? 'The check didn’t finish.' }
  const said = found.check === 'clash' && found.with ? (order[found.with - 1] ?? 0) : 0
  return {
    state: said === c.against ? 'right' : !said ? 'missed' : c.against ? 'other' : 'alarm',
    said,
    why: found.why,
    question: found.question,
    listed: found.listed.map((n) => order[n - 1]).filter(Boolean),
    basis: found.basis
  }
}

export function ClashPairs() {
  const [results, setResults] = useState<Record<string, Outcome | 'reading'>>({})
  const [running, setRunning] = useState(false)
  // Why the run stopped: AI is off, the function isn't there, or Whyspace can't be reached.
  const [error, setError] = useState<string | null>(null)
  const stopped = useRef(false)

  const forget = (id: string): void =>
    setResults((all) => Object.fromEntries(Object.entries(all).filter(([k]) => k !== id)))
  const one = async (c: Case): Promise<void> => {
    setResults((all) => ({ ...all, [c.id]: 'reading' }))
    try {
      const out = await read(c)
      if (out !== 'off') return setResults((all) => ({ ...all, [c.id]: out }))
      setError(AI_OFF)
    } catch (e) {
      setError(errorText(e))
    }
    // Nothing more runs once one couldn't be asked: the rest would say the same.
    stopped.current = true
    forget(c.id)
  }
  const run = async (cases: Case[]): Promise<void> => {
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
  const parts = [
    `${count('right')} of ${done.length} right`,
    count('missed') && `${count('missed')} missed`,
    count('other') && `${count('other')} with the wrong decision`,
    count('alarm') && `${count('alarm')} wrong ${count('alarm') === 1 ? 'alarm' : 'alarms'}`,
    count('failed') && `${count('failed')} failed`
  ].filter(Boolean)

  return (
    <section className="flex flex-col gap-4" aria-label="Clash check">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="space-y-1">
          <h2 className="type-heading">Clash check</h2>
          <p className="text-sm text-muted-foreground" role="status">
            {done.length
              ? `${parts.join(', ')}.`
              : `${CASES.length} made-up decisions, each read against the same ${CONFIRMED.length} decided ones. Nothing is saved.`}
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

// One case: the new decision, what it should come back as, and what Whyspace said.
function CaseRow({
  case_: c,
  result,
  onRun
}: {
  case_: Case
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
        <p className="text-sm leading-relaxed text-muted-foreground">
          {c.against ? `Should clash with “${titleOf(c.against)}”.` : 'Should be clear.'}
        </p>
        {out && <Said case_={c} out={out} />}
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

// What Whyspace said, and which of the two reads to look at when it's wrong. When the judge got
// it wrong, its own reason follows.
function Said({ case_: c, out }: { case_: Case; out: Outcome }) {
  if (out.state === 'failed')
    return <p className="text-sm leading-relaxed">It couldn’t finish: {out.reason}.</p>
  const long = out.why && wordsIn(out.why) > MOST_WORDS ? ` (${wordsIn(out.why)} words)` : ''
  // A miss the first read never passed on isn't the judge's.
  const judged = out.state !== 'right' && (!!out.said || out.listed.includes(c.against))
  return (
    <>
      <p className="text-sm leading-relaxed">
        {out.said
          ? `Clashes with “${titleOf(out.said)}”: ${out.why ?? ''}${long}${out.question ? ` Asks: ${out.question}` : ''}`
          : out.state === 'right'
            ? 'Clear.'
            : out.listed.includes(c.against)
              ? 'Clear. The first read passed it on, and the judge said no.'
              : 'Clear. The first read didn’t pass it on.'}
      </p>
      {judged && out.basis && (
        <p className="text-sm leading-relaxed text-muted-foreground">The judge: {out.basis}</p>
      )}
    </>
  )
}
