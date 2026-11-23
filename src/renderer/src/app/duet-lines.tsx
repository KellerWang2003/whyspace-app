import { useState } from 'react'
import { MessageCircleCheck, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { PersonAvatar } from '@/components/app/person'
import { Illo } from '@/components/brand/illo/pieces'
import { ME, decisionById, projectName } from '@/lib/workspace'
import { useStore } from '@/lib/store'
import { cn } from '@/lib/utils'
import { Item } from './caught'
import { whenOf } from './caught-model'
import { SURE_LABEL, SURE_LEVELS, type Sure } from './duet'
import { PIGMENT_HEX, useDuetFace } from './duet-face'
import { chatById, chatFor, chatOfLine } from './chats-model'
import { first, useDuetActivity, type Handled } from './duet-state'
import { TeammatesAsk } from './duet-settings'
import { SureMark } from './sure-mark'
import { setDecidedOpen, useDecidedOpen } from './decided-state'

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
const shortName = (project: string) => projectName(project).replace(/\s*\(.*\)$/, '')

// Decided for you, docked at the right of your Duet chats like the Library (Keller, Nov 23): everything your Duet did
// for you, grouped by what happened: teammates it answered (from a confirmed decision, or passing on your answer once
// you confirmed it), and earlier decisions it took into your work. Not sure comes first in each group, since those
// are worth a look, then the latest. The levels on top are the key and a filter. Above them: what your Duet does when
// teammates ask. The Decided for you button in the page's top bar opens and closes it, and it stays as you left it.
const GROUPS: { title: string; has: (h: Handled) => boolean }[] = [
  { title: 'Answered teammates', has: (h) => h.kind !== 'precedent' },
  { title: 'Took into your work', has: (h) => h.kind === 'precedent' }
]
const FIRST: Record<Sure, number> = { unsure: 0, fairly: 1, sure: 2 }

export function DecidedPanel() {
  return (
    <aside
      aria-label="Decided for you"
      className="flex w-(--library-w) shrink-0 flex-col border-l border-border"
    >
      <header
        data-title-bar
        className="flex h-(--content-bar-h) shrink-0 items-center gap-2 border-b pr-1 pl-4"
      >
        <h2 className="min-w-0 flex-1 truncate text-sm font-medium">Decided for you</h2>
        <Button
          variant="ghost"
          size="icon-sm"
          className="text-muted-foreground"
          aria-label="Close Decided for you"
          onClick={() => setDecidedOpen(false)}
        >
          <X />
        </Button>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <DuetDecided />
      </div>
    </aside>
  )
}

// The button in the Duet page's top bar: secondary like Library's, and pressed while the panel is open.
export function DecidedButton() {
  const open = useDecidedOpen()
  return (
    <Button
      variant="secondary"
      size="sm"
      aria-pressed={open}
      onClick={() => setDecidedOpen(!open)}
      className={cn(open && 'ring-1 ring-foreground/20 ring-inset')}
    >
      <MessageCircleCheck />
      Decided for you
    </Button>
  )
}

function DuetDecided() {
  const { handled } = useDuetActivity()
  const face = useDuetFace(ME.id)
  const [only, setOnly] = useState<Sure | null>(null)
  const decided = handled.filter((h): h is Handled & { sure: Sure } => !h.byYou && !!h.sure)
  const shown = only ? decided.filter((h) => h.sure === only) : decided
  const count = (s: Sure | null) => (s ? decided.filter((h) => h.sure === s) : decided).length
  return (
    <div className="flex flex-col gap-5 p-4">
      <div className="-ml-2.5 flex min-w-0">
        <TeammatesAsk align="start" />
      </div>
      {decided.length > 0 ? (
        <>
          <div
            role="tablist"
            aria-label="How sure"
            className="-mx-1.5 -my-2 flex flex-wrap items-center"
          >
            {[null, ...SURE_LEVELS].map((s) => (
              <Button
                key={s ?? 'all'}
                variant="ghost"
                size="sm"
                role="tab"
                aria-selected={only === s}
                onClick={() => setOnly(s)}
                className={cn(
                  'h-7 gap-1 rounded-full px-1.5 text-[13px]',
                  only === s
                    ? 'bg-secondary hover:bg-secondary'
                    : 'text-muted-foreground hover:bg-transparent hover:text-foreground'
                )}
              >
                {s && <SureMark sure={s} />}
                {s ? SURE_LABEL[s] : 'All'}
                <span className="text-muted-foreground tabular-nums">{count(s)}</span>
              </Button>
            ))}
          </div>
          {GROUPS.map(({ title, has }) => {
            const list = shown
              .filter(has)
              .sort((a, b) => FIRST[a.sure] - FIRST[b.sure] || b.at.localeCompare(a.at))
            if (!list.length) return null
            return (
              <section key={title} aria-label={title} className="flex flex-col gap-2">
                <h3 className="flex items-center gap-2 text-sm font-medium">
                  {title}
                  <span className="font-normal text-muted-foreground tabular-nums">
                    {list.length}
                  </span>
                </h3>
                <ul data-rows className="flex flex-col divide-y rounded-lg border">
                  {list.map((h) => (
                    <DecidedItem key={h.id} h={h} />
                  ))}
                </ul>
              </section>
            )
          })}
        </>
      ) : (
        <div className="flex flex-col items-center gap-3 py-12 text-center">
          <Illo name="meet-duet" duet={PIGMENT_HEX[face.pigment]} className="h-24" />
          <p className="text-sm text-muted-foreground">Nothing decided for you yet</p>
        </div>
      )}
    </div>
  )
}

// Where your Duet answered: the chat in Whyspace, or the place outside it (Slack · DM).
function whereOf(h: Handled): { where?: string; chat?: string } {
  if (h.kind === 'precedent') return {}
  const chat = chatById(chatOfLine(h))
  if (chat)
    return {
      chat: chat.id,
      where: chat.kind === 'dm' ? `In your chat with ${first(h.who)}` : `In ${chat.name}`
    }
  return { where: h.where }
}

// One thing your Duet did: the teammate it told (or your Duet, for what it took into your own work),
// what it said, and how sure it was. It opens where it happened: the chat it answered in, with the
// decision beside it, or the decision itself.
function DecidedItem({ h }: { h: Handled & { sure: Sure } }) {
  const { openDecision } = useStore()
  const d = decisionById(h.decision)
  const { where, chat } = whereOf(h)
  const face =
    h.kind === 'precedent' ? (
      <PersonAvatar id={ME.id} agent className="size-6" />
    ) : (
      <PersonAvatar id={h.who} className="size-6" />
    )
  return (
    <Item
      face={face}
      text={cap(h.text)}
      wrap
      sub={[...(where ? [where] : []), whenOf(h), shortName(h.project)]}
      onOpen={
        chat ? () => void chatFor(chat, h.who, d?.id) : d ? () => openDecision(d.id) : undefined
      }
      action={<SureMark sure={h.sure} />}
    />
  )
}
