import { useRef, useState } from 'react'
import { Check, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { dryLog, errorText, type DryLog } from '@/lib/data'
import { WORKSPACE } from '@/lib/workspace'
import { CHATS, PERSON, PROJECTS, expects, type Chat, type Outcome } from './test-log-chats'

// Your Bobbin logging decisions from chats, on the testing page (#/test). Each made-up chat goes
// through the real log job as a dry run: the same reads on the real models, with nothing saved but
// what it cost. It runs as you, on your workspace's AI, so it needs the duet function deployed and AI
// switched on.

type Found = Exclude<DryLog, { log: 'off' }>
type Result =
  | {
      state: 'right' | 'wrong'
      did: Outcome
      found: Found
      // What made it wrong, when it was.
      miss?: string
    }
  | { state: 'failed'; reason: string }

const AI_OFF = 'AI is switched off for this workspace, so the Bobbin doesn’t log.'
const AT_ONCE = 3
const DID: Record<Outcome, string> = {
  found: 'Found it',
  quiet: 'Said nothing',
  nothing: 'Nothing to log'
}
const placeOf = (project?: number, thread?: number): string => {
  const p = project ? PROJECTS[project - 1] : undefined
  if (!p) return 'no project'
  const t = thread ? p.threads[thread - 1] : undefined
  return t ? `${p.name} › ${t}` : p.name
}

// What a found decision got wrong, against what the chat expects. Nothing when it's right.
function missOf(c: Chat, f: Found): string | undefined {
  const want = expects(c)
  if (!want.includes(f.log as Outcome))
    return `Should have ${want.map((o) => DID[o].toLowerCase()).join(' or ')}.`
  if (f.log !== 'found') return undefined
  if (c.decided !== undefined && f.decided !== c.decided)
    return c.decided ? 'Should be a decision.' : 'Should be an open question.'
  if (c.project !== undefined && (f.project ?? 0) !== c.project)
    return c.project ? `Should go in ${placeOf(c.project)}.` : 'Should ask which project.'
  if (c.thread !== undefined && (f.thread ?? 0) !== c.thread)
    return `Should go in ${placeOf(c.project, c.thread)}.`
  if (c.why === true && !f.why) return 'Should keep the why that was said.'
  if (c.why === false && f.why) return 'Nobody said why, so it should have none.'
  if (c.by && [...(f.by ?? [])].sort().join() !== [...c.by].sort().join())
    return `Should say ${c.by.map((n) => c.people[n - 1]).join(' and ')} decided it too.`
  return undefined
}

async function read(c: Chat): Promise<Result | 'off'> {
  const found = await dryLog({
    workspaceId: WORKSPACE.id,
    test: {
      mode: c.mode,
      kind: c.mode === 'told' ? 'own' : c.people.length === 1 ? 'dm' : 'group',
      person: PERSON,
      people: c.people,
      message: c.message,
      before: c.before ?? [],
      projects: PROJECTS.map((p, i) => ({
        name: p.name,
        linked: c.linked?.project === i + 1,
        threads: p.threads.map((name, j) => ({
          name,
          linked: c.linked?.project === i + 1 && c.linked.thread === j + 1
        }))
      }))
    }
  })
  if (found.log === 'off') return 'off'
  if (found.log === 'failed')
    return { state: 'failed', reason: found.reason ?? 'It didn’t finish.' }
  const miss = missOf(c, found)
  return { state: miss ? 'wrong' : 'right', did: found.log, found, miss }
}

export function LogChats() {
  const [results, setResults] = useState<Record<string, Result | 'reading'>>({})
  const [running, setRunning] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const stopped = useRef(false)

  const one = async (c: Chat): Promise<void> => {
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
    setResults((all) => Object.fromEntries(Object.entries(all).filter(([k]) => k !== c.id)))
  }
  const run = async (chats: Chat[]): Promise<void> => {
    setError(null)
    setRunning(true)
    stopped.current = false
    const left = [...chats]
    const worker = async (): Promise<void> => {
      for (let c = left.shift(); c && !stopped.current; c = left.shift()) await one(c)
    }
    await Promise.all(Array.from({ length: AT_ONCE }, worker))
    setRunning(false)
  }

  const done = CHATS.flatMap((c) => {
    const r = results[c.id]
    return r && r !== 'reading' ? [r] : []
  })
  const count = (state: Result['state']): number => done.filter((r) => r.state === state).length
  const parts = [
    `${count('right')} of ${done.length} right`,
    count('wrong') && `${count('wrong')} wrong`,
    count('failed') && `${count('failed')} failed`
  ].filter(Boolean)

  return (
    <section className="flex flex-col gap-4" aria-label="Your Bobbin logs decisions">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="space-y-1">
          <h2 className="type-heading">Your Bobbin logs decisions</h2>
          <p className="text-sm text-muted-foreground" role="status">
            {done.length
              ? `${parts.join(', ')}.`
              : `${CHATS.length} made-up chats where ${PERSON} wrote last. Nothing is saved.`}
          </p>
        </div>
        <Button variant="outline" onClick={() => void run(CHATS)} disabled={running}>
          {running ? 'Running…' : `Run all ${CHATS.length}`}
        </Button>
      </div>
      {error && (
        <p role="alert" className="rounded-lg border border-dashed px-4 py-3 text-sm">
          {error}
        </p>
      )}
      <ul className="flex flex-col divide-y rounded-lg border">
        {CHATS.map((c) => (
          <ChatRow
            key={c.id}
            chat={c}
            result={results[c.id]}
            onRun={running ? undefined : () => void run([c])}
          />
        ))}
      </ul>
    </section>
  )
}

// What the chat expects, in a line: "Found it: a decision in Sprout app › Reminders, with a why."
function expected(c: Chat): string {
  const outcomes = expects(c)
    .map((o) => DID[o])
    .join(' or ')
  if (!expects(c).includes('found') || c.decided === undefined) return `${outcomes}.`
  const what = c.decided ? 'a decision' : 'an open question'
  const where =
    c.project === undefined
      ? ''
      : c.project
        ? ` in ${placeOf(c.project, c.thread)}`
        : ', asking which project'
  const why = c.why === undefined ? '' : c.why ? ', with a why' : ', with no why'
  const by = c.by ? `, decided with ${c.by.map((n) => c.people[n - 1]).join(' and ')}` : ''
  return `${outcomes}: ${what}${where}${why}${by}.`
}

// One chat: what it checks, what was said, what the Bobbin should find, and what it found.
function ChatRow({
  chat: c,
  result,
  onRun
}: {
  chat: Chat
  result?: Result | 'reading'
  onRun?: () => void
}) {
  const out = result && result !== 'reading' ? result : undefined
  const wrong = out && out.state !== 'right'
  const f = out && out.state !== 'failed' ? out.found : undefined
  return (
    <li className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-start sm:gap-4">
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
          <span>{c.checks}</span>
          <span aria-hidden>·</span>
          <span>{c.mode === 'told' ? 'Bobbin' : c.people.length === 1 ? 'DM' : 'Group'}</span>
          <span aria-hidden>·</span>
          <span>{c.mode === 'asked' ? 'Asked' : c.mode === 'told' ? 'Told' : 'Noticed'}</span>
        </div>
        <div className="flex flex-col gap-0.5 text-sm">
          {(c.before ?? []).map((b, i) => (
            <p key={i} className="text-muted-foreground">
              <span className="font-medium">{b.duet ? 'Bobbin' : b.who}:</span> {b.body}
            </p>
          ))}
          <p>
            <span className="font-medium">{PERSON}:</span> {c.message}
          </p>
        </div>
        <p className="text-sm leading-relaxed text-muted-foreground">{expected(c)}</p>
        {out?.state === 'failed' && (
          <p className="text-sm leading-relaxed">It couldn’t finish: {out.reason}.</p>
        )}
        {out && out.state !== 'failed' && (
          <div className="flex flex-col gap-1 text-sm leading-relaxed">
            {out.miss && <p className="font-medium">{out.miss}</p>}
            {f?.log === 'found' && (
              <div className="rounded-md bg-muted/60 px-3 py-2">
                <p className="font-medium">{f.title}</p>
                {f.why && <p className="text-muted-foreground">{f.why}</p>}
                <p className="text-xs text-muted-foreground">
                  {f.decided ? 'Decided' : 'Open'} · {placeOf(f.project, f.thread)}
                  {f.by?.length ? ` · with ${f.by.map((n) => c.people[n - 1]).join(' and ')}` : ''}
                </p>
              </div>
            )}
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
            {out.state === 'failed' ? 'Failed' : DID[out.did]}
          </span>
        ) : null}
        <Button size="xs" variant="ghost" disabled={!onRun} onClick={onRun}>
          {out ? 'Run again' : 'Run'}
        </Button>
      </div>
    </li>
  )
}
