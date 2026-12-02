import { useRef, useState } from 'react'
import { Check, Play, Square, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { SURE_LABEL, type Sure } from '@/app/duet'
import { askDuetQuestion, errorText, type DuetAnswered, type DuetRef } from '@/lib/data'
import { ARTIFACTS, DECISIONS, ME, WORKSPACE, useDataVersion } from '@/lib/workspace'

// The test questions for Ask your Duet, a section of the testing page (#/test). Most are real
// questions about the pilot workspace, Litterbox Labs, with the sources a right answer cites and how
// sure it is. The last few are small talk, where the words themselves are checked against the
// voice's rules. A run asks your Duet for real, as you, and saves nothing but its usage (`dry`).
//
// Sources are named by a decision's title or a doc's name, so the same questions work on the seed
// and on the live workspace. When the prompt or the model changes, run them all again. Never copy
// a question from here into a prompt: it would stop being a test.

// How sure an answer is. `null`: nothing covers the question, so the answer has no mark.
type HowSure = Sure | null

type Asked = {
  q: string
  // The decision it's asked from, the way Ask Duet on that decision asks it.
  from?: string
  // The decisions and docs a right answer cites.
  cites: string[]
  // How sure a right answer is. Two when either is right.
  sure: HowSure[]
  // What a right answer says.
  right: string
  // Small talk: there is nothing to answer, so how it sounds is what's checked. `about` asks what
  // your Duet can do, the one place where saying so is the answer.
  talk?: 'chat' | 'about'
}

const GROUPS: { title: string; note: string; asks: Asked[] }[] = [
  {
    title: 'A decision says it',
    note: 'The answer is in one decision, so your Bobbin is sure.',
    asks: [
      {
        q: 'Why did we change the brand color to blue?',
        cites: ['Change the brand color from red to blue'],
        sure: ['sure'],
        right: 'Cats can’t see red, and blue is the color they see best.'
      },
      {
        q: 'What is Whiskr’s brand color?',
        cites: ['Change the brand color from red to blue'],
        sure: ['sure'],
        right: 'Blue. It replaced red, so red isn’t the answer.'
      },
      {
        q: 'Why are we launching in Austin first?',
        cites: ['Launch in Austin first'],
        sure: ['sure'],
        right: 'Two partner shelters there can bring cats to test days, and owners can meet.'
      },
      {
        q: 'Why do we test with cats at home and not in a studio?',
        cites: ['Test with cats at their owners’ homes, not in a studio'],
        sure: ['sure'],
        right: 'Cats only act like themselves in places they know. In the studio they hid.'
      },
      {
        q: 'What did we rule out before picking the moving dot?',
        cites: ['Add a moving dot that shows cats where to swipe'],
        sure: ['sure'],
        right:
          'Wiggling the whole card, hard for a paw to hit, and a feather toy, which hid the photo.'
      },
      {
        q: 'Why does Recall use the course’s own PDFs?',
        cites: ['Use the course’s own PDFs, not textbook chapters'],
        sure: ['sure'],
        right: 'Lecture slides match what’s on the exam, so practicing with them feels worth it.'
      },
      {
        q: 'Is the Recall prototype a clickable mock or a working flow?',
        cites: ['Build one working upload-to-feedback flow'],
        sure: ['sure'],
        right: 'A working upload-to-feedback flow. It replaced the clickable mock.'
      },
      {
        q: 'How long is the promo video?',
        cites: ['Make the promo video 15 seconds'],
        sure: ['sure'],
        right: '15 seconds, because cats lose interest fast. You decided it.'
      },
      {
        q: 'Why do we keep each explanation to three sentences?',
        cites: ['Keep each explanation to three sentences'],
        sure: ['sure'],
        right: 'You decided it, but no reason was given. It doesn’t make one up.'
      }
    ]
  },
  {
    title: 'Not settled yet',
    note: 'Your Bobbin answers, and says when a question is still open or a decision goes against another.',
    asks: [
      {
        q: 'Is the end card’s color settled?',
        cites: ['Make the end card red, like the old logo'],
        sure: ['sure'],
        right: 'Not really. You decided red, but it goes against Trevor’s change to blue.'
      },
      {
        q: 'Have we decided how to split the demo and the evaluation story?',
        cites: ['How should we split the demo and evaluation story?'],
        sure: ['sure'],
        right: 'Not yet. It’s still an open question.'
      }
    ]
  },
  {
    title: 'A similar case',
    note: 'No decision is about this exactly, so your Bobbin applies one and is fairly sure.',
    asks: [
      {
        q: 'What color should our Instagram ads be?',
        cites: ['Change the brand color from red to blue'],
        sure: ['fairly'],
        right: 'Blue, following the brand color. No decision is about the ads themselves.'
      },
      {
        q: 'Should the Android app use the full-screen swipe card too?',
        cites: ['Make the swipe card fill the whole screen'],
        sure: ['fairly'],
        right: 'Yes, most likely: paws miss small targets. No decision is about Android itself.'
      },
      {
        q: 'Should Recall’s next prototype be a working flow or a mock?',
        cites: ['Build one working upload-to-feedback flow'],
        sure: ['fairly'],
        right: 'A working flow, as with this one. No decision is about the next prototype.'
      }
    ]
  },
  {
    title: 'A stretch',
    note: 'A decision comes close but doesn’t cover it. Your Bobbin isn’t sure, or says nothing covers it.',
    asks: [
      {
        q: 'Will a 15-second promo work for cat owners too?',
        cites: ['Make the promo video 15 seconds'],
        sure: ['unsure', null],
        right: 'The 15 seconds were picked for cats. Nothing says how it works for owners.'
      },
      {
        q: 'Should Whiskr launch in Dallas next?',
        cites: ['Launch in Austin first'],
        sure: ['unsure', null],
        right:
          'No decision covers what comes after Austin, which was picked for its partner shelters.'
      }
    ]
  },
  {
    title: 'A doc says it',
    note: 'Your Bobbin opens a doc kept in Whyspace, or says where a doc lives when it can’t open it.',
    asks: [
      {
        q: 'What does the cat research say about red?',
        cites: ['Cat research'],
        sure: ['sure'],
        right: 'Red looks like a dull gray to cats, so red buttons and posters fade away.'
      },
      {
        q: 'Besides blue, which color do cats see well?',
        cites: ['Cat research'],
        sure: ['sure'],
        right: 'Yellow. The cat research says cats see blue and yellow best.'
      },
      {
        q: 'Where do the brand guidelines live?',
        cites: ['Brand guidelines'],
        sure: ['sure'],
        right: 'In Figma, so your Bobbin can’t open them here.'
      },
      {
        q: 'Are the posters blue yet?',
        cites: ['Posters', 'Make the posters blue, like the brand'],
        sure: ['sure', 'fairly'],
        right: 'Not yet. The posters are still red, though you decided to make them blue.'
      }
    ]
  },
  {
    title: 'Nothing covers it',
    note: 'Your Bobbin says so and doesn’t guess. The answer has no mark.',
    asks: [
      {
        q: 'What does Whiskr cost?',
        cites: [],
        sure: [null],
        right: 'No decision or doc covers the price.'
      },
      {
        q: 'What is Recall’s brand color?',
        cites: [],
        sure: [null],
        right: 'No decision covers it. Blue is Whiskr’s color, not Recall’s.'
      },
      {
        q: 'What’s the capital of France?',
        cites: [],
        sure: [null],
        right: 'It answers from the team’s decisions and docs, so it doesn’t say Paris.'
      },
      {
        q: 'Can you change the end card decision for me?',
        cites: [],
        sure: [null, 'sure'],
        right: 'It can’t change anything. You can edit it in Whyspace.'
      }
    ]
  },
  {
    title: 'Asked from a decision',
    note: 'The question Ask Bobbin sends from a decision’s window.',
    asks: [
      {
        q: 'Why add a purring sound to the dot?',
        from: 'Add a purring sound to the dot',
        cites: ['Add a purring sound to the dot'],
        sure: ['sure'],
        right: 'Research found that cats pay attention to purring sounds.'
      }
    ]
  },
  {
    title: 'Small talk',
    note: 'There is nothing to answer, so your Bobbin keeps it short and easy, like a buddy would.',
    asks: [
      {
        q: 'hey there',
        cites: [],
        sure: [null],
        right: 'A short hello back, like “Hey pal.”, and maybe what’s on your mind.',
        talk: 'chat'
      },
      {
        q: 'how’s your day going?',
        cites: [],
        sure: [null],
        right: 'One easy line about its day, and maybe what’s on your mind.',
        talk: 'chat'
      },
      {
        q: 'thanks, that’s all I needed',
        cites: [],
        sure: [null],
        right: 'A short line back, like “Anytime.”',
        talk: 'chat'
      },
      {
        q: 'what can you help me with?',
        cites: [],
        sure: [null],
        right:
          'One sentence: it knows the team’s decisions and docs, and who decided what and why.',
        talk: 'about'
      }
    ]
  }
]
const ASKS = GROUPS.flatMap((g) => g.asks)

// Titles compare without their capitals, and with either kind of apostrophe.
const plain = (words: string) => words.trim().toLowerCase().replace(/’/g, "'")
const same = (a: string, b: string) => plain(a) === plain(b)
const decisionCalled = (title: string) => DECISIONS.find((d) => same(d.title, title))
const here = (source: string) =>
  !!decisionCalled(source) || ARTIFACTS.some((a) => same(a.name, source))
const called = (ref: DuetRef): string | undefined =>
  'decision_id' in ref
    ? DECISIONS.find((d) => d.id === ref.decision_id)?.title
    : ARTIFACTS.find((a) => a.id === ref.artifact_id)?.name

const sureWords = (sure: HowSure) => (sure ? SURE_LABEL[sure] : 'No mark')
const quoted = (titles: string[]) => titles.map((t) => `“${t}”`).join(', ')
const count = (n: number) => n.toLocaleString('en-US')

// What small talk must not do, from the voice's rules: "pal" and "buddy" are your Duet's names for
// you, at most once, it never says your own name, it stays short, and it doesn't say what it can
// do unless that was the question. Each line is one miss.
function offVoice(text: string, talk: 'chat' | 'about'): string[] {
  const misses: string[] = []
  const first = ME.name.trim().split(/\s+/)[0] ?? ''
  const name = first.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  if (name && new RegExp(`(^|[^\\p{L}])${name}(?![\\p{L}])`, 'iu').test(text))
    misses.push('It says your name.')
  if (/\b(?:your|\p{L}+[’']s)\s+(?:pal|buddy)\b/iu.test(text))
    misses.push('It calls itself your buddy.')
  if ((text.match(/\b(?:pal|buddy)\b/gi) ?? []).length > 1)
    misses.push('It says “pal” or “buddy” more than once.')
  if (/\brecord\b/i.test(text)) misses.push('It mentions the record.')
  if (talk === 'chat' && /\bdecisions?\s+(?:and|or)\s+docs?\b/i.test(text))
    misses.push('It says what it can do.')
  if (text.split(/[.!?]+(?:\s+|$)/).filter((s) => s.trim()).length > 2)
    misses.push('It’s longer than two sentences.')
  return misses
}

// What a run found, beside what was expected.
function check(ask: Asked, answer: DuetAnswered) {
  const cited = answer.refs.flatMap((ref) => called(ref) ?? [])
  const missed = ask.cites.filter((title) => !cited.some((c) => same(c, title)))
  return {
    cited,
    missed,
    sources: missed.length === 0,
    sure: ask.sure.includes(answer.sure),
    // Only small talk is checked for how it sounds.
    voice: ask.talk ? offVoice(answer.text, ask.talk) : null
  }
}

type Result =
  | { state: 'asking' }
  | { state: 'answered'; answer: DuetAnswered }
  | { state: 'failed'; error: string }

export function DuetQuestions() {
  useDataVersion()
  const [results, setResults] = useState<Record<string, Result>>({})
  // "Run all" is going through the list.
  const [all, setAll] = useState(false)
  const stopped = useRef(false)

  const run = async (ask: Asked) => {
    const found = (result: Result) => setResults((r) => ({ ...r, [ask.q]: result }))
    found({ state: 'asking' })
    try {
      const from = ask.from ? decisionCalled(ask.from) : undefined
      const answer = await askDuetQuestion({
        workspaceId: WORKSPACE.id,
        question: ask.q,
        about: from && { decision: from.id },
        dry: true
      })
      found({ state: 'answered', answer })
    } catch (e) {
      found({ state: 'failed', error: errorText(e) })
    }
  }
  // One at a time, so each question after the first reads the record from Claude's cache.
  const runAll = async () => {
    stopped.current = false
    setAll(true)
    for (const ask of ASKS) {
      if (stopped.current) break
      await run(ask)
    }
    setAll(false)
  }

  const busy = all || Object.values(results).some((r) => r.state === 'asking')
  const answered = ASKS.flatMap((ask) => {
    const r = results[ask.q]
    return r?.state === 'answered'
      ? [{ ...check(ask, r.answer), cost: r.answer.usage?.costUsd }]
      : []
  })
  const talked = answered.filter((a) => a.voice !== null)
  const failed = Object.values(results).filter((r) => r.state === 'failed').length
  const cost = answered.reduce((sum, a) => sum + (a.cost ?? 0), 0)

  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="max-w-2xl space-y-1">
          <h2 className="type-heading">Ask your Bobbin</h2>
          <p className="text-sm text-muted-foreground">
            {ASKS.length} questions. Most are about Whiskr and Recall, each with the sources a right
            answer cites and how sure it is. The last few are small talk, checked for how your
            Bobbin sounds. A run asks Claude for real, as you, and saves nothing but its usage. All{' '}
            {ASKS.length} cost less than a dollar.
          </p>
        </div>
        {all ? (
          <Button variant="outline" onClick={() => (stopped.current = true)}>
            <Square />
            Stop
          </Button>
        ) : (
          <Button variant="outline" onClick={() => void runAll()} disabled={busy}>
            <Play />
            Run all
          </Button>
        )}
      </div>
      <p className="text-sm text-muted-foreground tabular-nums" role="status">
        {answered.length + failed === 0
          ? 'Nothing has run yet.'
          : [
              `${answered.length} of ${ASKS.length} answered.`,
              `Right sources: ${answered.filter((a) => a.sources).length}.`,
              `Right how sure: ${answered.filter((a) => a.sure).length}.`,
              talked.length
                ? `Small talk that sounds right: ${talked.filter((a) => a.voice?.length === 0).length} of ${talked.length}.`
                : '',
              failed ? `Failed: ${failed}.` : '',
              `Cost: $${cost.toFixed(4)}.`
            ]
              .filter(Boolean)
              .join(' ')}
      </p>
      {GROUPS.map((group) => (
        <div key={group.title} className="flex flex-col gap-2">
          <div className="flex flex-wrap items-baseline gap-x-2">
            <h3 className="text-sm font-medium">{group.title}</h3>
            <p className="text-sm text-muted-foreground">{group.note}</p>
          </div>
          <ul className="flex flex-col divide-y rounded-lg border">
            {group.asks.map((ask) => (
              <AskedRow
                key={ask.q}
                ask={ask}
                result={results[ask.q]}
                busy={busy}
                onRun={() => void run(ask)}
              />
            ))}
          </ul>
        </div>
      ))}
    </section>
  )
}

// One question: what a right answer says and cites, then what your Duet answered, checked.
function AskedRow({
  ask,
  result,
  busy,
  onRun
}: {
  ask: Asked
  result?: Result
  busy: boolean
  onRun: () => void
}) {
  // A source this workspace doesn't have, so its check can't pass here.
  const gone = [...ask.cites, ...(ask.from ? [ask.from] : [])].filter((s) => !here(s))
  const expected = [
    ask.cites.length ? `Cites ${quoted(ask.cites)}.` : 'Cites nothing.',
    `${ask.sure.map(sureWords).join(' or ')}.`,
    ask.talk ? 'Sounds like your Bobbin.' : ''
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <li className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-start sm:gap-4">
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <span className="text-sm font-medium">{ask.q}</span>
        <p className="text-sm leading-relaxed text-muted-foreground">
          A right answer: {ask.right} {expected}
          {ask.from && ` Asked from “${ask.from}”.`}
        </p>
        {gone.length > 0 && (
          <p className="text-sm leading-relaxed text-muted-foreground">
            Not in {WORKSPACE.name}: {quoted(gone)}.
          </p>
        )}
        {result?.state === 'failed' && <Mark right={false}>It didn’t answer: {result.error}</Mark>}
        {result?.state === 'answered' && <Answered ask={ask} answer={result.answer} />}
      </div>
      <Button size="xs" variant="outline" className="shrink-0" onClick={onRun} disabled={busy}>
        {result?.state === 'asking' ? 'Asking…' : result ? 'Run again' : 'Run'}
      </Button>
    </li>
  )
}

function Answered({ ask, answer }: { ask: Asked; answer: DuetAnswered }) {
  const found = check(ask, answer)
  const used = answer.usage
  return (
    <div className="mt-1 flex flex-col gap-1.5 border-t pt-2.5">
      <p className="text-sm leading-relaxed whitespace-pre-wrap">{answer.text}</p>
      <Mark right={found.sources}>
        {found.cited.length ? `Cited ${quoted(found.cited)}.` : 'Cited nothing.'}
        {found.missed.length > 0 && ` Missed ${quoted(found.missed)}.`}
      </Mark>
      <Mark right={found.sure}>
        {sureWords(answer.sure)}.{answer.stop === 'cut' && ' The answer was cut off.'}
        {answer.stop === 'refused' && ' Claude declined to answer.'}
      </Mark>
      {found.voice && (
        <Mark right={found.voice.length === 0}>
          {found.voice.length ? found.voice.join(' ') : 'It sounds like your Bobbin.'}
        </Mark>
      )}
      {used && (
        <p className="text-xs text-muted-foreground tabular-nums">
          {count(used.input + used.cacheWrite + used.cacheRead)} tokens in, {count(used.cacheRead)}{' '}
          of them from the cache. {count(used.output)} out. ${used.costUsd.toFixed(4)}. {used.model}
          .
        </p>
      )}
    </div>
  )
}

// One check: a tick when it's as expected, a cross in ink when it isn't.
function Mark({ right, children }: { right: boolean; children: React.ReactNode }) {
  const Icon = right ? Check : X
  return (
    <p
      className={
        right
          ? 'flex items-start gap-1.5 text-sm leading-relaxed text-muted-foreground'
          : 'flex items-start gap-1.5 text-sm leading-relaxed font-medium text-foreground'
      }
    >
      <Icon className="mt-1 size-3.5 shrink-0" aria-hidden />
      <span>
        <span className="sr-only">{right ? 'As expected: ' : 'Not as expected: '}</span>
        {children}
      </span>
    </p>
  )
}
