import { useRef, useState } from 'react'
import { Check, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { dryDocs, dryFixDoc } from '@/lib/data'
import { WORKSPACE } from '@/lib/workspace'
import { DOC_CASES, FIX_CASES, type DocCase, type FixCase } from './test-docs-list'

// Docs follow decisions, on the testing page (#/test). Each made-up decision is read against its made-up docs through
// the real docs job, and each made-up doc is updated through Update with Bobbin's job, as dry runs: the same reads on
// the real model, with nothing saved but what they cost. They run as you, on your workspace's AI, so they need the duet
// function deployed and AI switched on.

type Result =
  { state: 'right' | 'wrong'; lines: string[]; miss?: string } | { state: 'failed'; reason: string }

const AT_ONCE = 3

// What a read got wrong, against what each doc expects. Nothing when it's right.
async function read(c: DocCase): Promise<Result> {
  const out = await dryDocs({
    workspaceId: WORKSPACE.id,
    test: { decision: c.decision, docs: c.docs.map(({ name, body }) => ({ name, body })) }
  })
  if ('failed' in out) return { state: 'failed', reason: out.failed }
  const misses: string[] = []
  const lines = c.docs.map((doc, i) => {
    const f = out.found.find((x) => x.doc === i + 1)
    const behind = !!f?.stillSays
    if (!f || f.reaches !== doc.reaches)
      misses.push(`${doc.name} should ${doc.reaches ? '' : 'not '}reach it.`)
    else if (doc.reaches && behind !== !!doc.behind)
      misses.push(`${doc.name} should ${doc.behind ? 'be out of date' : 'follow it'}.`)
    else if (behind && doc.word && !f.stillSays.toLowerCase().includes(doc.word.toLowerCase()))
      misses.push(`What ${doc.name} still says should name “${doc.word}”.`)
    return `${doc.name}: ${!f?.reaches ? 'doesn’t reach it' : behind ? f.stillSays : 'follows it'}`
  })
  return { state: misses.length ? 'wrong' : 'right', lines, miss: misses[0] }
}

async function fix(c: FixCase): Promise<Result> {
  const out = await dryFixDoc({
    workspaceId: WORKSPACE.id,
    test: { name: c.name, body: c.body, decisions: c.decisions }
  })
  if ('failed' in out) return { state: 'failed', reason: out.failed }
  if (out.text == null) return { state: 'wrong', lines: [], miss: 'Its edits didn’t fit the doc.' }
  const text = out.text
  const miss =
    c.gone.map((w) => (text.includes(w) ? `It still says “${w}”.` : '')).find(Boolean) ||
    c.now.map((w) => (text.includes(w) ? '' : `It should say “${w}”.`)).find(Boolean) ||
    c.keep.map((w) => (text.includes(w) ? '' : `It should keep “${w}” as it was.`)).find(Boolean) ||
    undefined
  return { state: miss ? 'wrong' : 'right', lines: [text], miss }
}

// Runs a list a few at a time, and stops once one couldn't be asked at all: the rest would say the same.
function useRuns<T extends { id: string }>(go: (t: T) => Promise<Result>) {
  const [results, setResults] = useState<Record<string, Result | 'reading'>>({})
  const [running, setRunning] = useState(false)
  const stopped = useRef(false)
  const run = async (items: T[]): Promise<void> => {
    setRunning(true)
    stopped.current = false
    const left = [...items]
    const worker = async (): Promise<void> => {
      for (let t = left.shift(); t && !stopped.current; t = left.shift()) {
        setResults((all) => ({ ...all, [t.id]: 'reading' }))
        const out = await go(t).catch((e: unknown): Result => ({
          state: 'failed',
          reason: String(e)
        }))
        if (out.state === 'failed' && /switched off|deployed|credits/i.test(out.reason))
          stopped.current = true
        setResults((all) => ({ ...all, [t.id]: out }))
      }
    }
    await Promise.all(Array.from({ length: AT_ONCE }, worker))
    setRunning(false)
  }
  return { results, running, run }
}

function summary(results: Record<string, Result | 'reading'>, total: number, idle: string) {
  const done = Object.values(results).filter((r): r is Result => r !== 'reading')
  if (!done.length) return idle
  const count = (s: Result['state']): number => done.filter((r) => r.state === s).length
  return `${[
    `${count('right')} of ${done.length} right`,
    count('wrong') && `${count('wrong')} wrong`,
    count('failed') && `${count('failed')} failed`
  ]
    .filter(Boolean)
    .join(', ')}${done.length < total ? ` (${total - done.length} not run)` : ''}.`
}

export function DocChecks() {
  const reads = useRuns(read)
  const fixes = useRuns(fix)
  return (
    <section className="flex flex-col gap-4" aria-label="Docs follow decisions">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="space-y-1">
          <h2 className="type-heading">Docs follow decisions</h2>
          <p className="text-sm text-muted-foreground" role="status">
            {summary(
              reads.results,
              DOC_CASES.length,
              `${DOC_CASES.length} made-up decisions read against their docs. Nothing is saved.`
            )}
          </p>
        </div>
        <Button
          variant="outline"
          onClick={() => void reads.run(DOC_CASES)}
          disabled={reads.running}
        >
          {reads.running ? 'Running…' : `Run all ${DOC_CASES.length}`}
        </Button>
      </div>
      <ul className="flex flex-col divide-y rounded-lg border">
        {DOC_CASES.map((c) => (
          <CaseRow
            key={c.id}
            checks={c.checks}
            title={c.decision.title}
            expected={c.docs
              .map(
                (d) =>
                  `${d.name}: ${!d.reaches ? 'doesn’t reach it' : d.behind ? 'out of date' : 'follows it'}`
              )
              .join(' · ')}
            result={reads.results[c.id]}
            onRun={reads.running ? undefined : () => void reads.run([c])}
          />
        ))}
      </ul>

      <div className="flex flex-wrap items-end justify-between gap-3 pt-2">
        <div className="space-y-1">
          <h3 className="type-heading">Update with Bobbin</h3>
          <p className="text-sm text-muted-foreground" role="status">
            {summary(
              fixes.results,
              FIX_CASES.length,
              `${FIX_CASES.length} made-up docs brought up to date. Nothing is saved.`
            )}
          </p>
        </div>
        <Button
          variant="outline"
          onClick={() => void fixes.run(FIX_CASES)}
          disabled={fixes.running}
        >
          {fixes.running ? 'Running…' : `Run all ${FIX_CASES.length}`}
        </Button>
      </div>
      <ul className="flex flex-col divide-y rounded-lg border">
        {FIX_CASES.map((c) => (
          <CaseRow
            key={c.id}
            checks={c.checks}
            title={c.name}
            expected={c.decisions.map((d) => d.title).join(' · ')}
            result={fixes.results[c.id]}
            onRun={fixes.running ? undefined : () => void fixes.run([c])}
            pre
          />
        ))}
      </ul>
    </section>
  )
}

function CaseRow({
  checks,
  title,
  expected,
  result,
  onRun,
  pre = false
}: {
  checks: string
  title: string
  expected: string
  result?: Result | 'reading'
  onRun?: () => void
  pre?: boolean
}) {
  const out = result && result !== 'reading' ? result : undefined
  const wrong = out && out.state !== 'right'
  return (
    <li className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-start sm:gap-4">
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <span className="text-xs text-muted-foreground">{checks}</span>
        <p className="text-sm font-medium">{title}</p>
        <p className="text-sm leading-relaxed text-muted-foreground">{expected}</p>
        {out?.state === 'failed' && (
          <p className="text-sm leading-relaxed">It couldn’t finish: {out.reason}</p>
        )}
        {out && out.state !== 'failed' && (
          <div className="flex flex-col gap-1 text-sm leading-relaxed">
            {out.miss && <p className="font-medium">{out.miss}</p>}
            {out.lines.map((line, i) => (
              <p
                key={i}
                className={
                  pre
                    ? 'rounded-md bg-muted/60 px-3 py-2 whitespace-pre-wrap'
                    : 'text-muted-foreground'
                }
              >
                {line}
              </p>
            ))}
          </div>
        )}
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
            {out.state === 'failed' ? 'Failed' : out.state === 'wrong' ? 'Wrong' : 'Right'}
          </span>
        ) : null}
        <Button size="xs" variant="ghost" disabled={!onRun} onClick={onRun}>
          {out ? 'Run again' : 'Run'}
        </Button>
      </div>
    </li>
  )
}
