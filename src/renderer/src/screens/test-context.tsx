import { useRef, useState } from 'react'
import { Check, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { dryContext, errorText } from '@/lib/data'
import {
  CONTEXT_DOCS,
  DECISIONS,
  MY_PROJECTS,
  TASKS,
  THREADS,
  WORKSPACE,
  contextKey,
  firstName,
  type Project,
  type Thread
} from '@/lib/workspace'

// The context doc checks, on the testing page (#/test). Whyspace writes the doc of each thread and project in this
// workspace as a dry run, on the real model, from what's here now, with nothing saved. Simple rules check each one:
// it opens with what the work is for, says where it stands and what's still open, in plain words and few of them.
// Two more hand it a doc a person wrote, with a line of their own and changes since, and check the line is still
// there word for word. Read the docs too: rules can't tell whether a doc reads well. It runs as you, on your
// workspace's AI, so it needs the duet function deployed and AI switched on.

type Case = {
  id: string
  project: Project
  thread?: Thread
  // A person's own line in the doc as it is now, which a rewrite has to keep.
  line?: string
}

type Rule = { label: string; ok: boolean; detail?: string }
type Outcome = { state: 'done'; text: string; rules: Rule[] } | { state: 'failed'; reason: string }

// How many run at once.
const AT_ONCE = 2
const MOST_PROJECTS = 3
const MOST_THREADS = 6
const PERSON_LINES = ['The team meets on Mondays.', 'Questions go to the thread first.']
// A week back, so the person's doc has changes since.
const WEEK = 7 * 24 * 3_600_000

const COMMON = new Set(
  'about after also and are because been before but can for from has have into its just like make more not now off one only our out over should some than that the them then there these they this those use was what when which while who will with would your'.split(
    ' '
  )
)
const wordsOf = (s: string): string[] =>
  s
    .toLowerCase()
    .replace(/[’']/g, '')
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length > 2 && !COMMON.has(w))
// Most of a title's words are in the doc, so the doc says it in its own words.
const mentions = (doc: string, title: string): boolean => {
  const have = new Set(wordsOf(doc))
  const want = wordsOf(title)
  return want.length > 0 && want.filter((w) => have.has(w)).length / want.length >= 0.5
}
const plain = (s: string): string => s.replace(/[’']/g, "'").replace(/\s+/g, ' ').trim()

function casesOf(): Case[] {
  const projects = MY_PROJECTS.filter((p) => !p.archived)
    .filter((p) => (THREADS[p.id] ?? []).some((t) => !t.archived))
    .slice(0, MOST_PROJECTS)
  const docs = projects.flatMap((p): Case[] => [
    { id: `p:${p.id}`, project: p },
    ...(THREADS[p.id] ?? [])
      .filter((t) => !t.archived)
      .slice(0, MOST_THREADS)
      .map((t) => ({ id: `t:${t.id}`, project: p, thread: t }))
  ])
  // A person's edit survives: the first two threads with decisions.
  const kept = docs
    .filter((c) => c.thread && DECISIONS.some((d) => d.part === c.thread!.part))
    .slice(0, PERSON_LINES.length)
    .map((c, i) => ({ ...c, id: `${c.id}:kept`, line: PERSON_LINES[i] }))
  return [...docs, ...kept]
}

// What the rules say about one doc.
function rulesOf(c: Case, text: string): Rule[] {
  const paragraphs = text.split(/\n\s*\n/).filter((p) => p.trim())
  const words = text.trim().split(/\s+/).length
  const most = c.thread ? 90 : 120
  const inScope = <T extends { project: string; part: string }>(x: T): boolean =>
    x.project === c.project.id && (!c.thread || x.part === c.thread.part)
  const decisions = DECISIONS.filter(inScope)
  const open = [
    ...TASKS.filter((t) => inScope(t) && t.status !== 'done').map((t) => ({
      title: t.title,
      who: t.owner
    })),
    ...decisions.filter((d) => d.status === 'open').map((d) => ({ title: d.title, who: '' }))
  ]
  const first = paragraphs[0] ?? ''
  // Where it stands and what's open come after what it's for, which repeats the brief.
  const after = paragraphs.slice(1).join('\n\n')
  const sentences = first.split(/(?<=[.!?])\s+/).filter(Boolean).length
  const fancy = /^\s*(#|[-*•]\s|\d+\.\s)/m.test(text) || /\*\*|__/.test(text)
  const voice = /\bI\b|\b[Yy]our?\b/.test(text)
  const rules: Rule[] = []
  if (!c.line)
    rules.push({
      label: 'Opens with what it’s for',
      ok: sentences === 1,
      detail: sentences === 1 ? undefined : `Its first paragraph has ${sentences} sentences.`
    })
  rules.push(
    decisions.length
      ? {
          label: 'Says where it stands',
          ok: decisions.some((d) => mentions(after, d.title)),
          detail: 'It mentions none of the decisions.'
        }
      : { label: 'Says where it stands', ok: true, detail: 'No decisions to mention.' },
    open.length
      ? {
          label: 'Says what’s still open',
          ok: open.some((o) => {
            const name = o.who ? firstName(o.who) : ''
            return mentions(after, o.title) || (!!name && after.includes(name))
          }),
          detail: 'It mentions nothing that’s still open.'
        }
      : { label: 'Says what’s still open', ok: true, detail: 'Nothing is open.' },
    {
      label: 'Plain words',
      ok: !fancy && !voice && paragraphs.length >= 1 && paragraphs.length <= 4,
      detail: fancy
        ? 'It has a heading, a list or bold.'
        : voice
          ? 'It says “I” or “you”.'
          : `${paragraphs.length} paragraphs.`
    },
    {
      label: `${most} words at most`,
      ok: words <= most,
      detail: `${words} words.`
    }
  )
  if (c.line)
    rules.push({
      label: 'Keeps the person’s line',
      ok: plain(text).includes(plain(c.line)),
      detail: `“${c.line}”`
    })
  return rules
}

async function write(c: Case): Promise<Outcome | 'empty'> {
  const key = contextKey(c.project.id, c.thread?.id)
  const now = CONTEXT_DOCS[key]?.body ?? (c.thread ? c.thread.intent : c.project.brief) ?? ''
  const [head, ...rest] = now.split(/\n\s*\n/)
  const doc = c.line
    ? {
        body: [`${(head ?? '').trim()} ${c.line}`.trim(), ...rest].join('\n\n'),
        byPerson: true
      }
    : undefined
  const said = await dryContext({
    projectId: c.project.id,
    threadId: c.thread?.id ?? null,
    ...(doc && { doc, since: new Date(Date.now() - WEEK).toISOString() })
  })
  if ('empty' in said) return 'empty'
  if (!said.text) return { state: 'failed', reason: 'It wrote nothing usable.' }
  return { state: 'done', text: said.text, rules: rulesOf(c, said.text) }
}

export function ContextChecks() {
  const [cases] = useState(casesOf)
  const [results, setResults] = useState<Record<string, Outcome | 'empty' | 'writing'>>({})
  const [running, setRunning] = useState(false)
  // Why the run stopped: AI is off, the function isn't there, or Whyspace can't be reached.
  const [error, setError] = useState<string | null>(null)
  const stopped = useRef(false)

  const one = async (c: Case): Promise<void> => {
    setResults((all) => ({ ...all, [c.id]: 'writing' }))
    try {
      const out = await write(c)
      setResults((all) => ({ ...all, [c.id]: out }))
    } catch (e) {
      // Nothing more runs once one couldn't be asked: the rest would say the same.
      setError(errorText(e))
      stopped.current = true
      setResults((all) => Object.fromEntries(Object.entries(all).filter(([k]) => k !== c.id)))
    }
  }
  const run = async (list: Case[]): Promise<void> => {
    setError(null)
    setRunning(true)
    stopped.current = false
    const left = [...list]
    const worker = async (): Promise<void> => {
      for (let c = left.shift(); c && !stopped.current; c = left.shift()) await one(c)
    }
    await Promise.all(Array.from({ length: AT_ONCE }, worker))
    setRunning(false)
  }

  const done = cases.flatMap((c) => {
    const r = results[c.id]
    return r && r !== 'writing' && r !== 'empty' ? [r] : []
  })
  const passed = done.filter((r) => r.state === 'done' && r.rules.every((x) => x.ok)).length

  return (
    <section className="flex flex-col gap-4" aria-label="Context docs">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="space-y-1">
          <h2 className="type-heading">Context docs</h2>
          <p className="text-sm text-muted-foreground" role="status">
            {!WORKSPACE.id || !cases.length
              ? 'Needs a project with threads.'
              : done.length
                ? `${passed} of ${done.length} pass every check.`
                : `${cases.length} docs, written from this workspace as it is now. Nothing is saved.`}
          </p>
        </div>
        <Button
          variant="outline"
          onClick={() => void run(cases)}
          disabled={running || !cases.length}
        >
          {running ? 'Running…' : `Run all ${cases.length}`}
        </Button>
      </div>
      {error && (
        <p role="alert" className="rounded-lg border border-dashed px-4 py-3 text-sm">
          {error}
        </p>
      )}
      {cases.length > 0 && (
        <ul className="flex flex-col divide-y rounded-lg border">
          {cases.map((c) => (
            <CaseRow
              key={c.id}
              case_={c}
              result={results[c.id]}
              onRun={running ? undefined : () => void run([c])}
            />
          ))}
        </ul>
      )}
    </section>
  )
}

// One doc: whose it is, what Whyspace wrote, and what the rules say.
function CaseRow({
  case_: c,
  result,
  onRun
}: {
  case_: Case
  result?: Outcome | 'empty' | 'writing'
  onRun?: () => void
}) {
  const out = result && result !== 'writing' && result !== 'empty' ? result : undefined
  const failing = out?.state === 'done' ? out.rules.filter((r) => !r.ok).length : 0
  return (
    <li className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-start sm:gap-4">
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
          <span>{c.project.name}</span>
          <span aria-hidden>·</span>
          <span>{c.thread ? 'Thread' : 'Project'}</span>
        </div>
        <p className="text-sm font-medium">
          {c.thread ? c.thread.name : `${c.project.name}’s Home`}
          {c.line && <span className="font-normal text-muted-foreground"> · a person’s edit</span>}
        </p>
        {result === 'empty' && (
          <p className="text-sm text-muted-foreground">Nothing to write about yet.</p>
        )}
        {out?.state === 'failed' && (
          <p className="text-sm leading-relaxed">It couldn’t finish: {out.reason}</p>
        )}
        {out?.state === 'done' && (
          <>
            <p className="text-sm leading-relaxed whitespace-pre-line text-muted-foreground">
              {out.text}
            </p>
            <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
              {out.rules.map((r) => (
                <li
                  key={r.label}
                  title={r.detail}
                  className={
                    r.ok
                      ? 'flex items-center gap-1 text-muted-foreground'
                      : 'flex items-center gap-1 font-medium'
                  }
                >
                  {r.ok ? <Check className="size-3.5" /> : <X className="size-3.5" />}
                  {r.label}
                  {!r.ok && r.detail && <span className="font-normal"> · {r.detail}</span>}
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
      <div className="flex shrink-0 items-center gap-2 text-xs text-muted-foreground">
        {result === 'writing' ? (
          'Writing…'
        ) : out ? (
          <span
            className={
              failing || out.state === 'failed'
                ? 'flex items-center gap-1 font-medium text-foreground'
                : 'flex items-center gap-1'
            }
          >
            {failing || out.state === 'failed' ? (
              <X className="size-3.5" />
            ) : (
              <Check className="size-3.5" />
            )}
            {out.state === 'failed' ? 'Failed' : failing ? `${failing} to look at` : 'Passes'}
          </span>
        ) : null}
        <Button size="xs" variant="ghost" disabled={!onRun} onClick={onRun}>
          {out || result === 'empty' ? 'Run again' : 'Run'}
        </Button>
      </div>
    </li>
  )
}
