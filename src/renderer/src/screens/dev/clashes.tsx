import { NeedsList } from '@/app/needs-focus'
import {
  EXCEPTION_TITLE,
  NOT_A_CLASH,
  NOT_RELATED,
  useNeedsQueue,
  type NeedsItem
} from '@/app/needs-model'
import { OverlayStack, type OverlayItem } from '@/components/app/overlay-stack'
import { ClashBlock, ExceptionBlock, UpdateBlock } from '@/components/decisions/decision-sheet'
import { DECISIONS, ME, PEOPLE, type Clash, type Decision, type Project } from '@/lib/workspace'
import { Group, NoData, Row, Specimen } from './kit'
import { pilotProject } from './pilot'

// A clash, wherever it shows: its card in Needs you, its card in the overlay and its block in the
// decision window, each for the person whose decision clashes, for one person who made both, and
// for the person it goes against. Whyspace is the one judge of clashes (Nov 23), so these aren't on
// the wireframe's design system page yet. The clashes are made up: two of the pilot workspace's
// decisions stand in for the pair, with made-up words, so answering one here saves nothing.

const nothing = (): void => undefined
const first = (id: string): string => PEOPLE[id]?.name.split(' ')[0] ?? 'Someone'

const NEW = { title: 'Use teal for the end card', why: 'Teal reads calm at the end of a session.' }
const EARLIER = {
  title: 'Change the brand color from red to blue',
  why: 'Research found that cats can’t see red. Blue is the color they see best.'
}
const WHY = 'The end card would be teal, but the brand color changed from red to blue.'
// A decision that takes the place of a teammate's (Dec 8): theirs is V1, yours would be V2.
const EARLIER_LENGTH = { title: 'Make the launch video 30 seconds', why: undefined }
const NEW_LENGTH = { title: 'Make the launch video 45 seconds', why: undefined }
const CHANGES = 'The launch video runs 45 seconds instead of 30.'
const KEPT = 'Teal is only for the end card, so the brand stays blue everywhere else.'
// An exception to a rule of your own (Dec 12): Add it writes it into the rule, as the rule's next version.
const RULE = { title: 'Use the brand blue on every screen', why: undefined }
const RULE_WITH = 'Use the brand blue on every screen, except the end card, which is teal'

type Pair = { d: Decision; other: Decision; clash: Clash }
// A clash between two decisions: `d` clashes, `other` is the earlier one it goes against.
const pairOf = (d: Decision, other: Decision, more: Partial<Clash> = {}): Pair => ({
  d: {
    ...d,
    ...NEW,
    snippet: undefined,
    status: 'decided',
    clashes: other.id,
    clashId: 'specimen'
  },
  other: { ...other, ...EARLIER, snippet: undefined },
  clash: {
    id: 'specimen',
    project: d.project,
    decision: d.id,
    clashesWith: other.id,
    note: WHY,
    open: true,
    at: d.at,
    byWhyspace: true,
    held: false,
    asked: false,
    seen: true,
    done: false,
    ...more
  }
})

export function ClashesSection() {
  const project = pilotProject()
  const all = DECISIONS.filter((d) => d.project === project?.id && d.status === 'decided')
  const mine = all.filter((d) => d.owner === ME.id)
  const theirs = all.filter((d) => d.owner !== ME.id)
  const third = theirs.find((d) => d.owner !== theirs[0]?.owner)
  if (!project || mine.length < 2 || !theirs.length) return <NoData />
  return (
    <Cases
      project={project}
      yours={pairOf(mine[0], theirs[0])}
      both={pairOf(mine[0], mine[1])}
      against={pairOf(theirs[0], mine[0], { answer: 'kept_mine', answerNote: KEPT })}
      kept={pairOf(mine[0], theirs[0], { answer: 'kept_mine', answerNote: KEPT })}
      others={third && pairOf(theirs[0], third, { answer: 'kept_mine', answerNote: KEPT })}
    />
  )
}

function Cases({
  project,
  yours,
  both,
  against,
  kept,
  others
}: {
  project: Project
  yours: Pair
  both: Pair
  against: Pair
  kept: Pair
  others?: Pair
}) {
  const quiet = { label: NOT_A_CLASH, run: nothing }
  const name = first(yours.other.owner)
  const them = first(against.d.owner)

  const theirsV1 = { ...yours.other, ...EARLIER_LENGTH, snippet: undefined }
  const mineV2 = {
    ...yours.d,
    ...NEW_LENGTH,
    snippet: undefined,
    clashes: undefined,
    clashId: undefined,
    updates: theirsV1.id,
    updateId: 'specimen-update'
  }
  const updateAnswers: NeedsItem['answers'] = [
    { label: 'Update it', primary: true, icon: 'done', run: nothing },
    { label: 'Keep both', icon: 'no', run: nothing }
  ]

  const ruleV1 = { ...both.other, ...RULE, snippet: undefined }
  const exception = {
    ...both.d,
    ...NEW,
    snippet: undefined,
    clashes: undefined,
    clashId: undefined,
    exceptionTo: ruleV1.id,
    exceptionId: 'specimen-exception'
  }

  const card = (
    id: string,
    pair: Pair,
    ask: 'clash' | 'clashed' | 'update' | 'exception',
    more: Partial<NeedsItem>
  ) => ({
    id,
    row: { kind: 'decide' as const, id, project: project.id, decision: pair.d, ask },
    face: ME.id,
    source: { face: ME.id, agent: true, who: 'Your Bobbin', what: 'caught this' },
    title: pair.clash.note,
    sides: [],
    answers: [],
    quiet,
    ...more
  })
  const cards: { name: string; item: NeedsItem }[] = [
    {
      name: 'Yours, against a teammate’s',
      item: card('specimen-yours', yours, 'clash', {
        face: yours.other.owner,
        sides: [
          { label: 'Yours', text: yours.d.title, decision: yours.d },
          { label: `${name}’s`, text: yours.other.title, decision: yours.other }
        ],
        answers: [
          { label: `Use ${name}’s`, primary: true, icon: 'done', run: nothing },
          {
            label: 'Use mine',
            icon: 'write',
            input: {
              placeholder: `Why keep yours? ${name} will see it.`,
              save: 'Keep mine',
              run: nothing
            }
          },
          { label: 'Create a task', icon: 'task', run: nothing },
          { label: `Ask ${name} why`, icon: 'talk', run: nothing }
        ]
      })
    },
    {
      name: 'Both yours',
      item: card('specimen-both', both, 'clash', {
        sides: [
          { label: 'Yours', text: both.d.title, decision: both.d },
          { label: 'Yours', text: both.other.title, decision: both.other }
        ],
        answers: [
          { label: 'Use the new one', primary: true, icon: 'done', run: nothing },
          { label: 'Keep the earlier one', icon: 'no', run: nothing }
        ]
      })
    },
    {
      name: 'Yours may update a teammate’s: theirs V1, yours V2',
      item: card('specimen-update', { ...yours, d: mineV2, other: theirsV1 }, 'update', {
        face: theirsV1.owner,
        source: { face: ME.id, agent: true, who: 'Your Bobbin', what: 'noticed this' },
        title: `Update ${name}’s decision?`,
        sides: [
          { label: `V1 · ${name}`, text: theirsV1.title, decision: theirsV1 },
          { label: 'V2 · You · Today', text: mineV2.title, decision: mineV2 }
        ],
        answers: updateAnswers,
        quiet: { label: NOT_RELATED, run: nothing }
      })
    },
    {
      name: 'Yours makes an exception to a rule of yours: the rule V1, with it written in V2',
      item: card('specimen-exception', { ...both, d: exception, other: ruleV1 }, 'exception', {
        source: { face: ME.id, agent: true, who: 'Your Bobbin', what: 'noticed this' },
        title: EXCEPTION_TITLE,
        sides: [
          {
            label: `V${ruleV1.version} · Your rule`,
            text: ruleV1.title,
            decision: ruleV1
          },
          {
            label: `V${ruleV1.version + 1} · With your exception`,
            text: RULE_WITH,
            decision: exception
          }
        ],
        answers: [
          { label: 'Add it', primary: true, icon: 'done', run: nothing },
          { label: 'Keep both', icon: 'no', run: nothing }
        ],
        quiet: undefined
      })
    },
    {
      name: 'A teammate’s, against yours, kept with a reason',
      item: card('specimen-against', against, 'clashed', {
        face: against.d.owner,
        source: { face: against.d.owner, who: them, what: 'kept their decision' },
        sides: [
          {
            label: `${them}’s`,
            text: against.d.title,
            decision: against.d,
            under: `Why ${them} kept it: ${KEPT}`
          },
          { label: 'Yours', text: against.other.title, decision: against.other }
        ],
        answers: [
          { label: `Talk with ${them}`, primary: true, icon: 'talk', run: nothing },
          { label: 'Got it', icon: 'done', run: nothing }
        ]
      })
    }
  ]

  const overlay: { name: string; item: OverlayItem }[] = [
    {
      name: 'Yours, against a teammate’s',
      item: {
        id: 'specimen-yours',
        level: 'alert',
        title: WHY,
        sides: [
          { label: 'Yours · today', text: yours.d.title },
          { label: `${name}’s · ${yours.other.when ?? ''}`, text: yours.other.title }
        ],
        answers: [
          { label: `Use ${name}’s`, primary: true, icon: 'done', run: nothing },
          {
            label: 'Use mine',
            icon: 'write',
            input: {
              placeholder: `Why keep yours? ${name} will see it.`,
              save: 'Keep mine',
              run: nothing
            }
          },
          { label: 'Create a task', icon: 'task', run: nothing },
          { label: `Ask ${name} why`, icon: 'talk', run: nothing }
        ],
        quiet
      }
    },
    {
      name: 'Both yours',
      item: {
        id: 'specimen-both',
        level: 'alert',
        title: WHY,
        sides: [
          { label: 'New · today', text: both.d.title },
          { label: `Earlier · ${both.other.when ?? ''}`, text: both.other.title }
        ],
        answers: [
          { label: 'Use the new one', primary: true, icon: 'done', run: nothing },
          { label: 'Keep the earlier one', icon: 'no', run: nothing }
        ],
        quiet
      }
    },
    {
      name: 'Yours may update a teammate’s',
      item: {
        id: 'specimen-update',
        level: 'alert',
        title: `Update ${name}’s decision?`,
        sides: [
          { label: `V1 · ${name}`, text: theirsV1.title },
          { label: 'V2 · You · today', text: mineV2.title }
        ],
        answers: updateAnswers,
        quiet: { label: NOT_RELATED, run: nothing }
      }
    },
    {
      name: 'A teammate’s, against yours',
      item: {
        id: 'specimen-against',
        level: 'alert',
        title: WHY,
        sides: [
          {
            label: `${them}’s · today`,
            text: against.d.title,
            note: `Why ${them} kept it: ${KEPT}`
          },
          { label: `Yours · ${against.other.when ?? ''}`, text: against.other.title }
        ],
        answers: [
          { label: `Talk with ${them}`, primary: true, icon: 'talk', run: nothing },
          { label: 'Got it', icon: 'done', run: nothing }
        ],
        quiet
      }
    }
  ]

  const blocks: { name: string; note: string; pair: Pair }[] = [
    { name: 'Yours', note: 'Take theirs, keep yours with a reason, or ask them why', pair: yours },
    {
      name: 'Both yours',
      note: 'This one replaces the earlier one, or you keep that one',
      pair: both
    },
    { name: 'You kept yours', note: 'You can still take theirs', pair: kept },
    {
      name: 'A teammate’s, against yours',
      note: 'Theirs to settle, yours to talk over',
      pair: against
    },
    ...(others ? [{ name: 'Everyone else', note: 'Only reads how it stands', pair: others }] : [])
  ]

  return (
    <>
      <Group
        title="In Needs you"
        note="Titled with the one sentence of why the two clash. Not a clash sits beside Skip, for either of the two people"
      >
        <div className="flex max-w-3xl flex-col gap-10">
          {cards.map((c) => (
            <Specimen key={c.item.id} name="NeedsList" note={c.name} className="block w-full">
              <NeedsCard item={c.item} />
            </Specimen>
          ))}
        </div>
      </Group>
      <Group title="In the overlay" note="Once for each of the two people, until they’ve seen it">
        <Row>
          {overlay.map((o) => (
            <Specimen key={o.item.id} name="OverlayStack" note={o.name}>
              <section
                aria-label="Whyspace overlay"
                data-overlay="open"
                className="flex w-(--overlay-w) max-w-full flex-col overflow-hidden"
              >
                <OverlayStack items={[o.item]} log={[]} />
              </section>
            </Specimen>
          ))}
        </Row>
      </Group>
      <Group title="In the decision window" note="Where a clash is settled">
        <div className="grid max-w-3xl gap-x-10 gap-y-8 sm:grid-cols-[repeat(2,minmax(0,1fr))]">
          {blocks.map((b) => (
            <Specimen
              key={b.name}
              name="ClashBlock"
              note={`${b.name}: ${b.note}`}
              className="w-full"
            >
              <div className="w-full">
                <ClashBlock
                  decision={b.pair.d}
                  other={b.pair.other}
                  clash={b.pair.clash}
                  onOther={nothing}
                />
              </div>
            </Specimen>
          ))}
          <Specimen
            name="UpdateBlock"
            note="Yours may update a teammate’s: Update it, Keep both or Not related"
            className="w-full"
          >
            <div className="w-full">
              <UpdateBlock
                askId="specimen-update"
                other={theirsV1}
                note={CHANGES}
                onOther={nothing}
              />
            </div>
          </Specimen>
          <Specimen
            name="ExceptionBlock"
            note="Yours makes an exception to a rule of yours: Add it or Keep both"
            className="w-full"
          >
            <div className="w-full">
              <ExceptionBlock
                askId="specimen-exception"
                decision={exception}
                rule={ruleV1}
                together={RULE_WITH}
                onOther={nothing}
              />
            </div>
          </Specimen>
        </div>
      </Group>
    </>
  )
}

function NeedsCard({ item }: { item: NeedsItem }) {
  const queue = useNeedsQueue([item])
  return <NeedsList queue={queue} onOpen={nothing} />
}
