import { useRef, useState, type ReactNode } from 'react'
import { Check, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { CASES, CONFIRMED, KINDS, type Case } from './test-clash-pairs'
import { CHATS, PERSON, PROJECTS, expects, type Chat, type Outcome } from './test-log-chats'

// Jev on the testing page (#/test), only in `npm run dev`. Jev is TypeSafe's decision model: it
// answers yes-or-no (noul), pick-one (choice) and rate-it (score) questions with probabilities, and
// writes no text. This tries it as the first read of two of Bobbin's checks, on the same made-up
// cases the real checks run on, and scores it against the same expected answers:
// - the clash check: which decided decision a new one goes against, if any, and which ones a first
//   check would pass on to the judge;
// - logging from chats: whether there's something to log, and where it goes. Claude would still
//   write the title and the why, so those aren't scored here.
// It calls the dev server's /__dev/jev (scripts/jev-dev-proxy.ts), which adds the key from
// .env.local. Nothing goes to Whyspace's database, and nothing is saved.

// Which words Jev was asked with. Bump one whenever its question's wording or shape changes, so a
// score always says which words got it.
export const JEV_CLASH_VERSION = 'jev-clash-2'
export const JEV_LOG_VERSION = 'jev-log-2'

type JevAnswer =
  | { type: 'noul'; noul: number }
  | {
      type: 'choice'
      choice: string
      confidence: number
      probabilities: Record<string, number>
    }
type JevReply = { model?: string; answers: Record<string, JevAnswer> }
type Question =
  | { type: 'noul'; instructions: string; criteria?: { true: string; false: string } }
  | { type: 'choice'; instructions: string; criteria: Record<string, string> }

async function askJev(state: unknown, questions: Record<string, Question>): Promise<JevReply> {
  const res = await fetch('/__dev/jev', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ state, questions })
  })
  const body = (await res.json().catch(() => ({}))) as Partial<JevReply> & {
    error?: string | { message?: string }
    message?: string
  }
  if (!res.ok || !body.answers) {
    const said = typeof body.error === 'string' ? body.error : body.error?.message
    throw new Error(said ?? body.message ?? `Jev answered ${res.status}.`)
  }
  return body as JevReply
}

const choiceOf = (a?: JevAnswer): { choice: string; confidence: number } | undefined =>
  a?.type === 'choice' ? a : undefined
const noulOf = (a?: JevAnswer): number => (a?.type === 'noul' ? a.noul : 0)
const pct = (p: number): string => `${Math.round(p * 100)}%`
// Jev settles a case on its own only when it is clearly sure: a yes-or-no past SURE either way, or a
// pick with at least SURE confidence. Everything in between would go to Claude, as today.
const SURE = 0.7
const settled = (p: number): boolean => p > SURE || p < 1 - SURE
// What a run would save: how many cases Jev settles alone, and whether it got those right.
const settledLine = (outs: { state: string; sure: boolean }[]): string => {
  const alone = outs.filter((o) => o.sure)
  const wrong = alone.filter((o) => o.state !== 'right').length
  return ` Jev settles ${alone.length} of ${outs.length} alone, ${wrong ? `${wrong} wrong` : 'all right'}; ${outs.length - alone.length} would go to Claude.`
}
const AT_ONCE = 4

// Runs cases a few at a time, and stops them all once one can't reach Jev.
function useRuns<C extends { id: string }, R>(read: (c: C) => Promise<R>) {
  const [results, setResults] = useState<Record<string, R | 'reading'>>({})
  const [running, setRunning] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const stopped = useRef(false)
  const one = async (c: C): Promise<void> => {
    setResults((all) => ({ ...all, [c.id]: 'reading' }))
    try {
      const out = await read(c)
      setResults((all) => ({ ...all, [c.id]: out }))
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Jev couldn’t be reached.')
      stopped.current = true
      setResults((all) => Object.fromEntries(Object.entries(all).filter(([k]) => k !== c.id)))
    }
  }
  const run = async (cases: C[]): Promise<void> => {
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
  const done = (cases: C[]): R[] =>
    cases.flatMap((c) => {
      const r = results[c.id]
      return r && r !== 'reading' ? [r] : []
    })
  return { results, running, error, run, done }
}

// The clash check -----------------------------------------------------------------------------

// What two decisions clashing means, in Jev's instructions. The same idea as the real check's
// prompts (supabase/functions/duet/clash/prompt.ts), in fewer words, and none of the test pairs.
const CLASH_RULE =
  'Two decisions clash when the team can’t follow both as written: doing what the new decision says would break, undo or contradict what a decided one settled. They often share no words and sit in different threads, because a decided one covers more than it names: a rule about the brand covers every screen, video and email; a date covers what depends on it; who the product is for covers every feature. It is not a clash when the new decision builds on the decided one, repeats it, narrows it or adds detail, is about something the decided one doesn’t cover, or replaces it on purpose.'
// A decided decision whose own yes-or-no reaches this goes on to the judge.
const PASS_ON = 0.5

type ClashOut = {
  state: 'right' | 'missed' | 'other' | 'alarm'
  // The decided decision it picked, counted from 1 in CONFIRMED. 0 for none.
  said: number
  confidence: number
  // The decided decisions a first check would pass on to the judge, most likely first.
  passed: { n: number; p: number }[]
  // Whether Jev is sure enough to settle it without the judge: its likeliest yes is clearly a yes
  // or clearly a no.
  sure: boolean
}

async function readClash(c: Case): Promise<ClashOut> {
  // The same order as the real dry run: the decision's own thread first, never the one it replaces.
  const order = CONFIRMED.map((_, i) => i + 1)
    .filter((n) => n !== c.replaces)
    .sort(
      (a, b) =>
        Number(CONFIRMED[b - 1].thread === c.thread) - Number(CONFIRMED[a - 1].thread === c.thread)
    )
  const replaced = c.replaces ? CONFIRMED[c.replaces - 1] : undefined
  const state = {
    new_decision: {
      title: c.title,
      why: c.why ?? '',
      thread: c.thread,
      ...(replaced && { replaces_on_purpose: replaced.title })
    },
    decided: order.map((n, i) => ({ number: i + 1, ...CONFIRMED[n - 1] })),
    // Once here, not in every question: Jev reads the state once, and bills for every token.
    what_a_clash_is: CLASH_RULE
  }
  // One yes-or-no per decided decision. The pick is the likeliest one past PASS_ON, so the pick and
  // what a first check passes on never disagree. A Choice with a "none" option used to pick here,
  // and "none" competed with the decisions (TypeSafe's docs: use a companion Noul instead).
  const questions: Record<string, Question> = {
    ...Object.fromEntries(
      order.map((n, i) => [
        `d${i + 1}`,
        {
          type: 'noul',
          instructions: `Going by \`what_a_clash_is\`, does \`new_decision\` go against the decided decision “${CONFIRMED[n - 1].title}”?`,
          criteria: {
            true: 'The team can’t follow both as written.',
            false:
              'It keeps to it, builds on it, is about something else, or replaces it on purpose.'
          }
        } satisfies Question
      ])
    )
  }
  const reply = await askJev(state, questions)
  const passed = order
    .map((n, i) => ({ n, p: noulOf(reply.answers[`d${i + 1}`]) }))
    .filter((x) => x.p >= PASS_ON)
    .sort((a, b) => b.p - a.p)
  const said = passed[0]?.n ?? 0
  const top = Math.max(0, ...order.map((_, i) => noulOf(reply.answers[`d${i + 1}`])))
  return {
    sure: settled(top),
    state: said === c.against ? 'right' : !said ? 'missed' : c.against ? 'other' : 'alarm',
    said,
    confidence: passed[0]?.p ?? 0,
    passed
  }
}

const CLASH_SAID: Record<ClashOut['state'], string> = {
  right: 'Right',
  missed: 'Missed',
  other: 'Wrong decision',
  alarm: 'Wrong alarm'
}
const titleOf = (n: number): string => CONFIRMED[n - 1]?.title ?? ''
// Whether a first check did its job: kept the right one for a clash, passed nothing on when clear.
const keptRight = (c: Case, o: ClashOut): boolean =>
  c.against ? o.passed.some((x) => x.n === c.against) : o.passed.length === 0

function JevClashes() {
  const { results, running, error, run, done } = useRuns(readClash)
  const finished = CASES.flatMap((c) => {
    const r = results[c.id]
    return r && r !== 'reading' ? [[c, r] as const] : []
  })
  const out = done(CASES)
  const count = (s: ClashOut['state']): number => out.filter((r) => r.state === s).length
  const clashes = finished.filter(([c]) => c.against)
  const clear = finished.filter(([c]) => !c.against)
  const passedOn = finished.reduce((sum, [, r]) => sum + r.passed.length, 0)
  const summary = out.length
    ? [
        `Pick: ${count('right')} of ${out.length} right`,
        count('missed') && `${count('missed')} missed`,
        count('other') && `${count('other')} with the wrong decision`,
        count('alarm') && `${count('alarm')} wrong ${count('alarm') === 1 ? 'alarm' : 'alarms'}`
      ]
        .filter(Boolean)
        .join(', ') +
      `.${settledLine(out)} First check: kept the right one for ${clashes.filter(([c, r]) => keptRight(c, r)).length} of ${clashes.length} clashes, passed on nothing for ${clear.filter(([c, r]) => keptRight(c, r)).length} of ${clear.length} clear ones, ${(passedOn / finished.length).toFixed(1)} passed on each time.`
    : `${CASES.length} made-up decisions, each read against the same ${CONFIRMED.length} decided ones.`

  return (
    <JevBlock
      title="Clash check with Jev"
      summary={summary}
      error={error}
      runLabel={running ? 'Running…' : `Run all ${CASES.length}`}
      onRunAll={running ? undefined : () => void run(CASES)}
    >
      {CASES.map((c) => {
        const r = results[c.id]
        const o = r && r !== 'reading' ? r : undefined
        return (
          <Row
            key={c.id}
            meta={[c.thread, KINDS[c.kind]]}
            title={c.title}
            expected={c.against ? `Should clash with “${titleOf(c.against)}”.` : 'Should be clear.'}
            reading={r === 'reading'}
            mark={o && { ok: o.state === 'right', label: CLASH_SAID[o.state] }}
            onRun={running ? undefined : () => void run([c])}
          >
            {o && (
              <>
                <p className="text-sm leading-relaxed">
                  {o.said ? `Picked “${titleOf(o.said)}”` : 'Picked none'} ({pct(o.confidence)}).
                </p>
                <p className="text-sm leading-relaxed text-muted-foreground">
                  {o.passed.length
                    ? `Would pass on: ${o.passed.map((x) => `“${titleOf(x.n)}” ${pct(x.p)}`).join(', ')}.`
                    : 'Would pass nothing on.'}
                  {keptRight(c, o) ? '' : ' The first check misses here.'}
                </p>
              </>
            )}
          </Row>
        )
      })}
    </JevBlock>
  )
}

// Logging from chats -------------------------------------------------------------------------

type LogOut = {
  state: 'right' | 'wrong'
  did: Outcome
  miss?: string
  line: string
  // Whether Jev is sure enough about what there is to log to skip Claude's first read.
  sure: boolean
}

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

const NOTICED_TEAM_WORK = {
  true: 'It is about what the team makes, ships or runs, or how they work on it: a product, a page, a campaign, a plan, a price, a process.',
  false: `It is about ${PERSON} herself or the people around the work rather than the work: when or where she is free to meet, travel, her own errands, food, a hello or thanks.`
}
const NOTICED_SETTLES = {
  true: `${PERSON} settles it, alone or with others: she chooses between options, settles an open question, or changes an earlier decision. A short answer to a question that asked for a choice counts.`,
  false: `Nothing is settled: a question, an idea or suggestion still open, something she will do, news, an opinion, or a decision someone else made that she only passes on.`
}
const ASKED_KINDS = {
  decided: `${PERSON} asks her Bobbin to log something, and someone in the chat settled it, in the newest message or just before it.`,
  open: `${PERSON} asks her Bobbin to log something, but nothing is settled yet: a question the chat wants kept open.`,
  none: `${PERSON} asks her Bobbin to log something, but there is nothing in the chat to log.`,
  other: `${PERSON} asks her Bobbin something else, like a question or a favor, not to log anything.`
}

async function readLog(c: Chat): Promise<LogOut> {
  const linkedProject = c.linked ? PROJECTS[c.linked.project - 1] : undefined
  const state = {
    chat: c.people.length === 1 ? 'direct message' : 'group',
    people: [PERSON, ...c.people],
    talks_about: linkedProject
      ? placeOf(c.linked?.project, c.linked?.thread)
      : 'no project or thread',
    earlier: c.before ?? [],
    newest: { who: PERSON, body: c.message },
    projects: PROJECTS.map((p) => ({ name: p.name, threads: p.threads }))
  }
  // Noticed: two yes-or-nos in place of one "decided or not" Choice, since a decision needs both
  // (TypeSafe's docs: one condition per Noul, combined in code).
  const kindQuestions: Record<string, Question> =
    c.mode === 'asked'
      ? {
          kind: {
            type: 'choice',
            instructions: `${PERSON} named her Bobbin in the newest message with @Bobbin. What does she ask it?`,
            criteria: ASKED_KINDS
          }
        }
      : {
          team_work: {
            type: 'noul',
            instructions: `Is ${PERSON}’s newest message about the team’s shared work?`,
            criteria: NOTICED_TEAM_WORK
          },
          settles: {
            type: 'noul',
            instructions: `Does ${PERSON}’s newest message settle something?`,
            criteria: NOTICED_SETTLES
          }
        }
  const questions: Record<string, Question> = {
    ...kindQuestions,
    project: {
      type: 'choice',
      instructions:
        'If something was settled or kept open in this chat, which project does it belong to? Go by which project’s threads do that kind of work, and by the project the chat talks about.',
      criteria: {
        unsure:
          'Nothing points to one project, or more than one fits equally, so choosing would be a guess.',
        ...Object.fromEntries(
          PROJECTS.map((p, i) => [`p${i + 1}`, `${p.name}, with threads ${p.threads.join(', ')}.`])
        )
      }
    },
    thread: {
      type: 'choice',
      instructions:
        'Which thread is for the kind of work it settles? Go by the work it changes, not by what it is for: how something looks is design work even when it is for a launch, and a date is planning work even when it is for a design. A word that only describes it doesn’t decide the thread.',
      criteria: {
        none: 'No thread fits.',
        ...Object.fromEntries(
          PROJECTS.flatMap((p, i) =>
            p.threads.map((t, j) => [`p${i + 1}t${j + 1}`, `${p.name} › ${t}`])
          )
        )
      }
    }
  }
  const reply = await askJev(state, questions)
  const asked = choiceOf(reply.answers.kind)
  const noticed = Math.min(noulOf(reply.answers.team_work), noulOf(reply.answers.settles))
  const kind =
    c.mode === 'asked'
      ? asked
      : {
          choice: noticed >= 0.5 ? 'decided' : 'none',
          confidence: noticed >= 0.5 ? noticed : 1 - noticed
        }
  const proj = choiceOf(reply.answers.project)
  const thr = choiceOf(reply.answers.thread)
  const k = kind?.choice ?? 'none'
  const did: Outcome =
    k === 'decided' || k === 'open'
      ? 'found'
      : k === 'other' || c.mode === 'noticed'
        ? 'quiet'
        : 'nothing'
  const decided = k === 'decided'
  const project = proj && proj.choice !== 'unsure' ? Number(proj.choice.slice(1)) : 0
  const m = thr?.choice.match(/^p(\d+)t(\d+)$/)
  const thread = m && Number(m[1]) === project ? Number(m[2]) : 0

  const want = expects(c)
  let miss: string | undefined
  if (!want.includes(did))
    miss = `Should have ${want.map((o) => DID[o].toLowerCase()).join(' or ')}.`
  else if (did === 'found' && c.decided !== undefined && decided !== c.decided)
    miss = c.decided ? 'Should be a decision.' : 'Should be an open question.'
  else if (did === 'found' && c.project !== undefined && project !== c.project)
    miss = c.project ? `Should go in ${placeOf(c.project)}.` : 'Should ask which project.'
  else if (did === 'found' && c.thread !== undefined && thread !== c.thread)
    miss = `Should go in ${placeOf(c.project, c.thread)}.`

  const line =
    `${DID[did]} (${pct(kind?.confidence ?? 0)})` +
    (did === 'found'
      ? `: ${decided ? 'a decision' : 'an open question'} in ${placeOf(project, thread)} (project ${pct(proj?.confidence ?? 0)}, thread ${pct(thr?.confidence ?? 0)}).`
      : '.')
  return {
    state: miss ? 'wrong' : 'right',
    did,
    miss,
    line,
    sure: (kind?.confidence ?? 0) >= SURE
  }
}

function expectedLog(c: Chat): string {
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
  return `${outcomes}: ${what}${where}.`
}

function JevLogs() {
  const { results, running, error, run, done } = useRuns(readLog)
  const out = done(CHATS)
  const right = out.filter((r) => r.state === 'right').length
  const summary = out.length
    ? `${right} of ${out.length} right${out.length - right ? `, ${out.length - right} wrong` : ''}.${settledLine(out)}`
    : `${CHATS.length} made-up chats where ${PERSON} wrote last. Only the first read is scored: Claude would still write the title and the why.`
  return (
    <JevBlock
      title="Logging from chats with Jev"
      summary={summary}
      error={error}
      runLabel={running ? 'Running…' : `Run all ${CHATS.length}`}
      onRunAll={running ? undefined : () => void run(CHATS)}
    >
      {CHATS.map((c) => {
        const r = results[c.id]
        const o = r && r !== 'reading' ? r : undefined
        return (
          <Row
            key={c.id}
            meta={[
              c.checks,
              c.people.length === 1 ? 'DM' : 'Group',
              c.mode === 'asked' ? 'Asked' : 'Noticed'
            ]}
            title={
              <span className="flex flex-col gap-0.5 font-normal">
                {(c.before ?? []).map((b, i) => (
                  <span key={i} className="text-muted-foreground">
                    <span className="font-medium">{b.who}:</span> {b.body}
                  </span>
                ))}
                <span>
                  <span className="font-medium">{PERSON}:</span> {c.message}
                </span>
              </span>
            }
            expected={expectedLog(c)}
            reading={r === 'reading'}
            mark={o && { ok: o.state === 'right', label: DID[o.did] }}
            onRun={running ? undefined : () => void run([c])}
          >
            {o && (
              <>
                {o.miss && <p className="text-sm font-medium leading-relaxed">{o.miss}</p>}
                <p className="text-sm leading-relaxed">{o.line}</p>
              </>
            )}
          </Row>
        )
      })}
    </JevBlock>
  )
}

// Layout ------------------------------------------------------------------------------------

function JevBlock({
  title,
  summary,
  error,
  runLabel,
  onRunAll,
  children
}: {
  title: string
  summary: string
  error: string | null
  runLabel: string
  onRunAll?: () => void
  children: ReactNode
}) {
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="space-y-1">
          <h3 className="type-label">{title}</h3>
          <p className="text-sm text-muted-foreground" role="status">
            {summary}
          </p>
        </div>
        <Button variant="outline" onClick={onRunAll} disabled={!onRunAll}>
          {runLabel}
        </Button>
      </div>
      {error && (
        <p role="alert" className="rounded-lg border border-dashed px-4 py-3 text-sm">
          {error}
        </p>
      )}
      <ul className="flex flex-col divide-y rounded-lg border">{children}</ul>
    </div>
  )
}

function Row({
  meta,
  title,
  expected,
  reading,
  mark,
  onRun,
  children
}: {
  meta: string[]
  title: ReactNode
  expected: string
  reading: boolean
  mark?: { ok: boolean; label: string }
  onRun?: () => void
  children?: ReactNode
}) {
  return (
    <li className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-start sm:gap-4">
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
          {meta.map((m, i) => (
            <span key={i} className="flex items-center gap-x-2">
              {i > 0 && <span aria-hidden>·</span>}
              {m}
            </span>
          ))}
        </div>
        <div className="text-sm font-medium">{title}</div>
        <p className="text-sm leading-relaxed text-muted-foreground">{expected}</p>
        {children}
      </div>
      <div className="flex shrink-0 items-center gap-2 text-xs text-muted-foreground">
        {reading ? (
          'Reading…'
        ) : mark ? (
          <span
            className={
              mark.ok
                ? 'flex items-center gap-1'
                : 'flex items-center gap-1 font-medium text-foreground'
            }
          >
            {mark.ok ? <Check className="size-3.5" /> : <X className="size-3.5" />}
            {mark.label}
          </span>
        ) : null}
        <Button size="xs" variant="ghost" disabled={!onRun} onClick={onRun}>
          {mark ? 'Run again' : 'Run'}
        </Button>
      </div>
    </li>
  )
}

export function JevChecks() {
  return (
    <section className="flex flex-col gap-6" aria-label="Jev">
      <div className="space-y-1">
        <h2 className="type-heading">Jev</h2>
        <p className="text-sm text-muted-foreground">
          TypeSafe’s decision model as the first read of two checks. It uses TYPESAFE_API_KEY from
          .env.local. Nothing is saved.
        </p>
      </div>
      <JevClashes />
      <JevLogs />
    </section>
  )
}
