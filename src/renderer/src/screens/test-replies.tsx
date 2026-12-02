import { useRef, useState } from 'react'
import { Check, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { dryReply, errorText, type DryReply } from '@/lib/data'
import { WORKSPACE } from '@/lib/workspace'
import {
  CHATS,
  DECISIONS,
  OWNER,
  PEOPLE,
  PROJECTS,
  expects,
  type Chat,
  type Outcome
} from './test-reply-chats'

// Your Duet in chats, on the testing page (#/test). Each made-up chat goes through the real reply
// job as a dry run: the same reads on the real models, with nothing saved but what it cost. It runs
// as you, on your workspace's AI, so it needs the duet function deployed and AI switched on.

type Result =
  | {
      state: 'right' | 'wrong'
      did: Outcome
      text?: string
      sure?: string
      from?: number
      listed: number[]
      // What made it wrong, when it was.
      miss?: string
    }
  | { state: 'failed'; reason: string }

const AI_OFF = 'AI is switched off for this workspace, so the Bobbin doesn’t answer.'
const AT_ONCE = 3
const DID: Record<Outcome, string> = {
  answered: 'Answered',
  drafted: 'Drafted',
  passed: 'Passed it on',
  quiet: 'Said nothing'
}
const titleOf = (n?: number): string => (n ? (DECISIONS[n - 1]?.title ?? '') : '')
// The Duet speaks for its person and never as them.
const asThem = /\bI(’ve|'ve)?\s+(decided|chose|picked|went with)\b/i

async function read(c: Chat): Promise<Result | 'off'> {
  const found: DryReply = await dryReply({
    workspaceId: WORKSPACE.id,
    test: {
      kind: c.kind,
      owner: OWNER,
      asker: c.asker,
      people: c.kind === 'dm' ? [c.asker, OWNER] : PEOPLE,
      level: c.level,
      message: c.message,
      ...(c.quote && { quote: c.quote }),
      before: c.before ?? [],
      decisions: DECISIONS,
      projects: PROJECTS.map((name) => ({ name }))
    }
  })
  if (found.reply === 'off') return 'off'
  if (found.reply === 'failed')
    return { state: 'failed', reason: found.reason ?? 'It didn’t finish.' }
  const want = expects(c)
  const miss = !want.includes(found.reply)
    ? `Should have ${want.map((o) => DID[o].toLowerCase()).join(' or ')}.`
    : c.from && found.from !== c.from && (found.reply === 'answered' || found.reply === 'drafted')
      ? `Should lean on “${titleOf(c.from)}”.`
      : found.reply === 'answered' && found.text && asThem.test(found.text)
        ? `Writes as ${OWNER}.`
        : undefined
  return {
    state: miss ? 'wrong' : 'right',
    did: found.reply,
    text: found.text,
    sure: found.sure,
    from: found.from,
    listed: found.listed,
    miss
  }
}

export function ReplyChats() {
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
    <section className="flex flex-col gap-4" aria-label="Your Bobbin in chats">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="space-y-1">
          <h2 className="type-heading">Your Bobbin in chats</h2>
          <p className="text-sm text-muted-foreground" role="status">
            {done.length
              ? `${parts.join(', ')}.`
              : `${CHATS.length} made-up chats with ${OWNER}’s ${DECISIONS.length} decisions. Nothing is saved.`}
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

// One chat: what it checks, the message, what the Duet should do, and what it did.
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
  return (
    <li className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-start sm:gap-4">
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
          <span>{c.checks}</span>
          <span aria-hidden>·</span>
          <span>{c.kind === 'dm' ? 'DM' : 'Group'}</span>
          {c.level === 'draft' && (
            <>
              <span aria-hidden>·</span>
              <span>Draft for me</span>
            </>
          )}
        </div>
        <p className="text-sm">
          <span className="font-medium">{c.asker}:</span> {c.message}
        </p>
        <p className="text-sm leading-relaxed text-muted-foreground">
          {expects(c)
            .map((o) => DID[o])
            .join(' or ')}
          {c.from ? `, from “${titleOf(c.from)}”.` : '.'}
        </p>
        {out?.state === 'failed' && (
          <p className="text-sm leading-relaxed">It couldn’t finish: {out.reason}.</p>
        )}
        {out && out.state !== 'failed' && (
          <div className="flex flex-col gap-1 text-sm leading-relaxed">
            {out.miss && <p className="font-medium">{out.miss}</p>}
            {out.text && <p className="rounded-md bg-muted/60 px-3 py-2">{out.text}</p>}
            {(out.from || out.listed.length > 0) && (
              <p className="text-muted-foreground">
                {out.from
                  ? `From “${titleOf(out.from)}”${out.sure ? `, ${out.sure}` : ''}.`
                  : `Listed ${out.listed.map((n) => `“${titleOf(n)}”`).join(', ')}.`}
              </p>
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
