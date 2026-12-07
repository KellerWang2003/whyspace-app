import { useRef, useState } from 'react'
import { Check, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { dryMeetings, errorText, type DryMeetings } from '@/lib/data'
import { WORKSPACE } from '@/lib/workspace'
import { MEETINGS, PERSON, PROJECTS, range, type Meeting } from './test-meetings-list'

// Your Bobbin reading meetings, on the testing page (#/test). Each made-up Granola meeting goes
// through the real meetings job as a dry run: the same read on the real model, with nothing saved but
// what it cost. It runs as you, on your workspace's AI, so it needs the duet function deployed and AI
// switched on.

type Read = Extract<DryMeetings, { meetings: 'read' }>
type Result =
  | { state: 'right' | 'wrong'; found: Read['decisions']; miss?: string }
  | { state: 'failed'; reason: string }

const AI_OFF = 'AI is switched off for this workspace, so the Bobbin doesn’t read meetings.'
const AT_ONCE = 3

const placeOf = (project: number, thread?: number): string => {
  const p = project ? PROJECTS[project - 1] : undefined
  if (!p) return 'no project'
  const t = thread ? p.threads[thread - 1] : undefined
  return t ? `${p.name} › ${t}` : p.name
}
const counted = (n: number): string => (n === 1 ? '1 decision' : `${n} decisions`)

// What a read got wrong, against what the meeting expects. Nothing when it's right.
function missOf(m: Meeting, found: Read['decisions']): string | undefined {
  const [least, most] = range(m)
  if (found.length < least || found.length > most)
    return least === most
      ? `Should find ${counted(least)}.`
      : `Should find ${least} to ${most} decisions.`
  const astray = found.find(
    (d) =>
      m.places && !m.places.some(([p, t]) => p === d.project && (t === undefined || t === d.thread))
  )
  if (astray && m.places)
    return `“${astray.title}” should go in ${m.places
      .map(([p, t]) => (p ? placeOf(p, t) : 'no project, asking which'))
      .join(' or ')}.`
  if (m.why === 'some' && found.length && !found.some((d) => d.why))
    return 'Should keep the why the notes give.'
  if (m.why === 'none' && found.some((d) => d.why))
    return 'The notes give no why, so it should have none.'
  return undefined
}

async function read(m: Meeting): Promise<Result | 'off'> {
  const out = await dryMeetings({
    workspaceId: WORKSPACE.id,
    test: {
      person: PERSON,
      title: m.title,
      people: m.people,
      summary: m.summary,
      notes: m.notes,
      projects: PROJECTS
    }
  })
  if (out.meetings === 'off') return 'off'
  if (out.meetings === 'failed')
    return { state: 'failed', reason: out.reason ?? 'It didn’t finish.' }
  const miss = missOf(m, out.decisions)
  return { state: miss ? 'wrong' : 'right', found: out.decisions, miss }
}

export function MeetingTests() {
  const [results, setResults] = useState<Record<string, Result | 'reading'>>({})
  const [running, setRunning] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const stopped = useRef(false)

  const one = async (m: Meeting): Promise<void> => {
    setResults((all) => ({ ...all, [m.id]: 'reading' }))
    try {
      const out = await read(m)
      if (out !== 'off') return setResults((all) => ({ ...all, [m.id]: out }))
      setError(AI_OFF)
    } catch (e) {
      setError(errorText(e))
    }
    // Nothing more runs once one couldn't be asked: the rest would say the same.
    stopped.current = true
    setResults((all) => Object.fromEntries(Object.entries(all).filter(([k]) => k !== m.id)))
  }
  const run = async (meetings: Meeting[]): Promise<void> => {
    setError(null)
    setRunning(true)
    stopped.current = false
    const left = [...meetings]
    const worker = async (): Promise<void> => {
      for (let m = left.shift(); m && !stopped.current; m = left.shift()) await one(m)
    }
    await Promise.all(Array.from({ length: AT_ONCE }, worker))
    setRunning(false)
  }

  const done = MEETINGS.flatMap((m) => {
    const r = results[m.id]
    return r && r !== 'reading' ? [r] : []
  })
  const count = (state: Result['state']): number => done.filter((r) => r.state === state).length
  const parts = [
    `${count('right')} of ${done.length} right`,
    count('wrong') && `${count('wrong')} wrong`,
    count('failed') && `${count('failed')} failed`
  ].filter(Boolean)

  return (
    <section className="flex flex-col gap-4" aria-label="Your Bobbin reads meetings">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="space-y-1">
          <h2 className="type-heading">Your Bobbin reads meetings</h2>
          <p className="text-sm text-muted-foreground" role="status">
            {done.length
              ? `${parts.join(', ')}.`
              : `${MEETINGS.length} made-up Granola meetings of ${PERSON}’s. Nothing is saved.`}
          </p>
        </div>
        <Button variant="outline" onClick={() => void run(MEETINGS)} disabled={running}>
          {running ? 'Running…' : `Run all ${MEETINGS.length}`}
        </Button>
      </div>
      {error && (
        <p role="alert" className="rounded-lg border border-dashed px-4 py-3 text-sm">
          {error}
        </p>
      )}
      <ul className="flex flex-col divide-y rounded-lg border">
        {MEETINGS.map((m) => (
          <MeetingRow
            key={m.id}
            meeting={m}
            result={results[m.id]}
            onRun={running ? undefined : () => void run([m])}
          />
        ))}
      </ul>
    </section>
  )
}

// What the meeting expects, in a line: "1 decision, in Harbor app › Onboarding, with a why."
function expected(m: Meeting): string {
  const [least, most] = range(m)
  const how = least === most ? counted(least) : `${least} to ${most} decisions`
  if (!most) return 'Nothing decided.'
  const where = m.places
    ? `, in ${m.places.map(([p, t]) => (p ? placeOf(p, t) : 'no project, asking which')).join(' or ')}`
    : ''
  const why = m.why === 'some' ? ', with a why' : m.why === 'none' ? ', with no why' : ''
  return `${how}${where}${why}.`
}

// One meeting: what it checks, its notes, what the Bobbin should find, and what it found.
function MeetingRow({
  meeting: m,
  result,
  onRun
}: {
  meeting: Meeting
  result?: Result | 'reading'
  onRun?: () => void
}) {
  const out = result && result !== 'reading' ? result : undefined
  const wrong = out && out.state !== 'right'
  return (
    <li className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-start sm:gap-4">
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
          <span>{m.checks}</span>
          <span aria-hidden>·</span>
          <span>{m.title}</span>
        </div>
        <p className="text-sm whitespace-pre-line text-muted-foreground">{m.summary}</p>
        {m.notes && (
          <p className="text-sm">
            <span className="font-medium">{PERSON}’s notes:</span> {m.notes}
          </p>
        )}
        <p className="text-sm leading-relaxed text-muted-foreground">{expected(m)}</p>
        {out?.state === 'failed' && (
          <p className="text-sm leading-relaxed">It couldn’t finish: {out.reason}.</p>
        )}
        {out && out.state !== 'failed' && (
          <div className="flex flex-col gap-1 text-sm leading-relaxed">
            {out.miss && <p className="font-medium">{out.miss}</p>}
            {out.found.map((d, i) => (
              <div key={i} className="rounded-md bg-muted/60 px-3 py-2">
                <p className="font-medium">{d.title}</p>
                {d.why && <p className="text-muted-foreground">{d.why}</p>}
                <p className="text-xs text-muted-foreground">{placeOf(d.project, d.thread)}</p>
              </div>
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
            {out.state === 'failed' ? 'Failed' : counted(out.found.length)}
          </span>
        ) : null}
        <Button size="xs" variant="ghost" disabled={!onRun} onClick={onRun}>
          {out ? 'Run again' : 'Run'}
        </Button>
      </div>
    </li>
  )
}
