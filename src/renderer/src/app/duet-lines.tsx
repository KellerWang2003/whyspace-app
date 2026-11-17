import { useState } from 'react'
import { ChevronRight } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { PersonAvatar } from '@/components/app/person'
import { Illo } from '@/components/brand/illo/pieces'
import { ME, decisionById, projectName } from '@/lib/workspace'
import { useStore } from '@/lib/store'
import { cn } from '@/lib/utils'
import { Item } from './caught'
import { whenOf } from './caught-model'
import { SURE_LABEL, SURE_LEVELS, type Sure } from './duet'
import { PIGMENT_HEX, useDuetFace } from './duet-face'
import { useDuetActivity, type Handled } from './duet-state'
import { SureMark } from './sure-mark'

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
const shortName = (project: string) => projectName(project).replace(/\s*\(.*\)$/, '')

// Decided for you, pinned on top of your Duet chats: everything your Duet answered or decided for
// you, latest first, each with how sure it was. The levels on top are the key and a filter.
export function DuetDecided({ className }: { className?: string }) {
  const { handled } = useDuetActivity()
  const face = useDuetFace(ME.id)
  const [only, setOnly] = useState<Sure | null>(null)
  const decided = handled.filter((h): h is Handled & { sure: Sure } => !h.byYou && !!h.sure)
  const shown = only ? decided.filter((h) => h.sure === only) : decided
  const recent = shown.filter((h) => h.day !== 'earlier')
  const earlier = shown.filter((h) => h.day === 'earlier')
  const count = (s: Sure | null) => (s ? decided.filter((h) => h.sure === s) : decided).length
  return (
    <div className={cn('mx-auto flex w-full max-w-3xl flex-col gap-6 p-6 sm:p-8', className)}>
      <h1 className="type-title">Decided for you</h1>
      {decided.length > 0 ? (
        <>
          <div
            role="tablist"
            aria-label="How sure"
            className="-my-2 flex flex-wrap items-center gap-1"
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
                  'h-7 gap-1.5 rounded-full px-3 text-[13px]',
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
          {recent.length > 0 && (
            <ul
              data-rows
              aria-label="Decided for you"
              className="flex flex-col divide-y rounded-lg border"
            >
              {recent.map((h) => (
                <DecidedItem key={h.id} h={h} />
              ))}
            </ul>
          )}
          {earlier.length > 0 && (
            // With nothing recent, Earlier is all there is, so it starts open.
            <Collapsible key={recent.length ? 'folded' : 'open'} defaultOpen={!recent.length}>
              <CollapsibleTrigger className="group flex items-center gap-1 px-3 py-1.5 text-xs text-muted-foreground hover:text-foreground">
                <ChevronRight className="size-3.5 transition-transform group-data-panel-open:rotate-90" />
                Earlier<span className="tabular-nums">{earlier.length}</span>
              </CollapsibleTrigger>
              <CollapsibleContent>
                <ul data-rows className="mt-1.5 flex flex-col divide-y rounded-lg border">
                  {earlier.map((h) => (
                    <DecidedItem key={h.id} h={h} />
                  ))}
                </ul>
              </CollapsibleContent>
            </Collapsible>
          )}
        </>
      ) : (
        <div className="flex flex-col items-center gap-3 py-16 text-center">
          <Illo name="meet-duet" duet={PIGMENT_HEX[face.pigment]} className="h-32" />
          <p className="type-body text-muted-foreground">Nothing decided for you yet</p>
        </div>
      )}
    </div>
  )
}

// One thing your Duet did: the teammate it told (or your Duet, for what it took into your own work),
// what it said, and how sure it was. Opens the decision it came from.
function DecidedItem({ h }: { h: Handled & { sure: Sure } }) {
  const { openDecision } = useStore()
  const d = decisionById(h.decision)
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
      sub={[...(h.where ? [h.where] : []), whenOf(h), shortName(h.project)]}
      onOpen={d ? () => openDecision(d.id) : undefined}
      action={<SureMark sure={h.sure} />}
    />
  )
}
