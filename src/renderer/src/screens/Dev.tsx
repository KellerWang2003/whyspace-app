import { useCallback, useId, useState, type ReactNode } from 'react'
import { Check, Kanban, LayoutList, MessageCircle, Plus, Spline, Split, Trash2 } from 'lucide-react'
import '../styles/dev.css'
import Badge from '../components/Badge'
import Button, { type ButtonSize, type ButtonVariant } from '../components/Button'
import DecisionSheet from '../components/DecisionSheet'
import Dialog, { DialogFooter, DialogHeader, DialogTitle } from '../components/Dialog'
import EmptyStart from '../components/EmptyStart'
import Field, { FieldDescription, FieldError, FieldLabel } from '../components/Field'
import Input from '../components/Input'
import Item, { Rows } from '../components/Item'
import Select from '../components/Select'
import StatusBadge, { MarkIcon } from '../components/StatusBadge'
import Tabs, { TabsList, TabsTrigger } from '../components/Tabs'
import Textarea from '../components/Textarea'
import type { ProjectData, StoredFile } from '../lib/data'
import { STATUSES } from '../lib/marks'

// The Components screen: every component in components/, in every state, with its name. Open it
// at #/dev while running `npm run dev`. It never ships: a build leaves it out (see App.tsx).
// Put it next to the prototype's design system page (#/design-system): every difference is a
// bug in one of them. Add a component's states here when you add or change one.

export default function Dev(): React.JSX.Element {
  return (
    <div className="dev">
      <header className="dev-header">
        <div className="stack-tight">
          <h1 className="t-display">Components</h1>
          <p className="muted">
            Every component in every state, with Whiskr&rsquo;s content. Only in npm run dev.
          </p>
        </div>
        <a className="dev-link" href="#">
          Back to the app
        </a>
      </header>
      <ButtonsSection />
      <BadgesSection />
      <InputsSection />
      <TabsSection />
      <DialogsSection />
      <RowsSection />
      <EmptySection />
    </div>
  )
}

/* ---------- The screen's own pieces ---------- */

function Section({ title, children }: { title: string; children: ReactNode }): React.JSX.Element {
  const id = useId()
  return (
    <section className="dev-section" aria-labelledby={id}>
      <h2 id={id} className="t-title">
        {title}
      </h2>
      <div className="dev-groups">{children}</div>
    </section>
  )
}

// One kind of thing in a section: its name in the margin, the specimens beside it.
function Group({
  title,
  note,
  children
}: {
  title: string
  note?: string
  children: ReactNode
}): React.JSX.Element {
  return (
    <div className="dev-group">
      <div className="dev-group-title">
        <h3 className="t-label">{title}</h3>
        {note && <p className="t-caption muted">{note}</p>}
      </div>
      <div className="dev-group-body">{children}</div>
    </div>
  )
}

function Specimens({ children }: { children: ReactNode }): React.JSX.Element {
  return <div className="dev-specimens">{children}</div>
}

// One specimen with its name under it, like the prop you'd type, and an optional note.
function Specimen({
  name,
  note,
  children
}: {
  name: string
  note?: ReactNode
  children: ReactNode
}): React.JSX.Element {
  return (
    <figure className="dev-specimen">
      <div className="dev-specimen-body">{children}</div>
      <figcaption className="dev-specimen-name">
        <code>{name}</code>
        {note && <span className="t-caption muted">{note}</span>}
      </figcaption>
    </figure>
  )
}

// A gray stage, like the dimmed page behind a dialog, so a dialog drawn in place shows its edges.
function Stage({ children }: { children: ReactNode }): React.JSX.Element {
  return <div className="dev-stage">{children}</div>
}

// A button's height, measured, so the specimen shows what the design draws.
function useHeight(): [(element: HTMLElement | null) => void, string | undefined] {
  const [height, setHeight] = useState<string>()
  const ref = useCallback((element: HTMLElement | null) => {
    if (element) setHeight(`${Math.round(element.getBoundingClientRect().height)}px`)
  }, [])
  return [ref, height]
}

/* ---------- Buttons ---------- */

const VARIANTS: { variant: ButtonVariant; label: string; icon?: ReactNode }[] = [
  { variant: 'default', label: 'Confirm', icon: <Check /> },
  { variant: 'outline', label: 'Talk it over' },
  { variant: 'secondary', label: 'Reply' },
  { variant: 'ghost', label: 'Open in Duet', icon: <MessageCircle /> },
  { variant: 'link', label: 'Copy as text' },
  { variant: 'destructive', label: 'Delete', icon: <Trash2 /> }
]

function SizedButton({ size }: { size: ButtonSize }): React.JSX.Element {
  const [ref, height] = useHeight()
  return (
    <Specimen name={size} note={height}>
      <Button ref={ref} size={size}>
        <Plus />
        New thread
      </Button>
    </Specimen>
  )
}

function IconButton({ size }: { size: ButtonSize }): React.JSX.Element {
  const [ref, height] = useHeight()
  return (
    <Specimen name={size} note={height}>
      <Button ref={ref} size={size} variant="outline" aria-label="New thread">
        <Plus />
      </Button>
    </Specimen>
  )
}

function ButtonsSection(): React.JSX.Element {
  return (
    <Section title="Buttons">
      <Group title="Variants">
        <Specimens>
          {VARIANTS.map(({ variant, label, icon }) => (
            <Specimen key={variant} name={variant}>
              <Button variant={variant}>
                {icon}
                {label}
              </Button>
            </Specimen>
          ))}
        </Specimens>
      </Group>
      <Group title="Primary" note="High-fi draws every labeled primary button at one size">
        <Specimens>
          <Specimen name="Page">
            <Button>
              <Plus />
              New project
            </Button>
          </Specimen>
          <Specimen name="Dialog">
            <Button>Create</Button>
          </Specimen>
          <Specimen name="Delete">
            <Button variant="destructive">
              <Trash2 />
              Delete
            </Button>
          </Specimen>
        </Specimens>
      </Group>
      <Group
        title="Sizes"
        note="Under High-fi, sm and lg match default; xs stays for actions inside rows"
      >
        <Specimens>
          {(['xs', 'sm', 'default', 'lg'] as const).map((size) => (
            <SizedButton key={size} size={size} />
          ))}
        </Specimens>
      </Group>
      <Group title="Icon only">
        <Specimens>
          {(['icon-xs', 'icon-sm', 'icon', 'icon-lg'] as const).map((size) => (
            <IconButton key={size} size={size} />
          ))}
        </Specimens>
      </Group>
      <Group title="Disabled" note="Also how a button looks while it works, like Logging…">
        <Specimens>
          <Specimen name="default">
            <Button disabled>
              <Check />
              Confirm
            </Button>
          </Specimen>
          <Specimen name="outline">
            <Button variant="outline" disabled>
              Talk it over
            </Button>
          </Specimen>
        </Specimens>
      </Group>
    </Section>
  )
}

/* ---------- Badges ---------- */

function BadgesSection(): React.JSX.Element {
  return (
    <Section title="Badges">
      <Group title="Variants">
        <Specimens>
          <Specimen name="default">
            <Badge>New</Badge>
          </Specimen>
          <Specimen name="secondary">
            <Badge variant="secondary">Pro</Badge>
          </Specimen>
          <Specimen name="outline">
            <Badge variant="outline">Archived</Badge>
          </Specimen>
        </Specimens>
      </Group>
      <Group title="Decision state" note="StatusBadge. An open question keeps its own word.">
        <Specimens>
          {STATUSES.map((status) => (
            <Specimen key={status} name={status}>
              <StatusBadge status={status} />
            </Specimen>
          ))}
        </Specimens>
      </Group>
    </Section>
  )
}

/* ---------- Inputs ---------- */

function InputsSection(): React.JSX.Element {
  const id = useId()
  const [status, setStatus] = useState('prog')
  return (
    <Section title="Inputs">
      <Group title="Text">
        <div className="dev-fields">
          <Field>
            <FieldLabel htmlFor={`${id}-name`}>Name</FieldLabel>
            <Input id={`${id}-name`} placeholder="Untitled thread" />
          </Field>
          <Field>
            <FieldLabel htmlFor={`${id}-intent`}>What is it for?</FieldLabel>
            <Textarea id={`${id}-intent`} placeholder="What is this thread for?" />
          </Field>
        </div>
      </Group>
      <Group title="States">
        <div className="dev-fields">
          <Field>
            <FieldLabel htmlFor={`${id}-filled`}>Filled</FieldLabel>
            <Input id={`${id}-filled`} defaultValue="Brand" />
          </Field>
          <Field>
            <FieldLabel htmlFor={`${id}-note`}>With a note</FieldLabel>
            <Input id={`${id}-note`} type="password" aria-describedby={`${id}-note-text`} />
            <FieldDescription id={`${id}-note-text`}>At least 8 characters.</FieldDescription>
          </Field>
          <Field>
            <FieldLabel htmlFor={`${id}-error`}>With an error</FieldLabel>
            <Input id={`${id}-error`} type="email" defaultValue="trevor@whiskr" />
            <FieldError>That email and password don&rsquo;t match.</FieldError>
          </Field>
          <Field>
            <FieldLabel htmlFor={`${id}-off`}>Disabled</FieldLabel>
            <Input id={`${id}-off`} disabled placeholder="Untitled thread" />
          </Field>
        </div>
      </Group>
      <Group title="Select">
        <Specimens>
          <Specimen name="Select">
            <Select
              className="dev-select"
              aria-label="Status"
              value={status}
              onValueChange={setStatus}
            >
              <option value="todo">Open</option>
              <option value="prog">In progress</option>
              <option value="review">In review</option>
              <option value="done">Tied</option>
            </Select>
          </Specimen>
          <Specimen name="disabled">
            <Select className="dev-select" aria-label="Thread" disabled defaultValue="">
              <option value="">No thread</option>
            </Select>
          </Specimen>
        </Specimens>
      </Group>
    </Section>
  )
}

/* ---------- Tabs ---------- */

function TabsSection(): React.JSX.Element {
  return (
    <Section title="Tabs">
      <Group title="Segmented">
        <Tabs defaultValue="list">
          <TabsList aria-label="Layout">
            <TabsTrigger value="list">
              <LayoutList />
              Table
            </TabsTrigger>
            <TabsTrigger value="board">
              <Kanban />
              Board
            </TabsTrigger>
          </TabsList>
        </Tabs>
      </Group>
      <Group title="Line">
        <Tabs defaultValue="knots">
          <TabsList variant="line" aria-label="In this thread">
            <TabsTrigger value="knots" count={3}>
              Knots
            </TabsTrigger>
            <TabsTrigger value="decisions" count={4}>
              Decisions
            </TabsTrigger>
            <TabsTrigger value="artifacts" count={3}>
              Artifacts
            </TabsTrigger>
          </TabsList>
        </Tabs>
      </Group>
      <Group title="Disabled tab">
        <Tabs defaultValue="confirmed">
          <TabsList aria-label="What are you logging?">
            <TabsTrigger value="confirmed">Decided</TabsTrigger>
            <TabsTrigger value="open" disabled>
              Open question
            </TabsTrigger>
          </TabsList>
        </Tabs>
      </Group>
    </Section>
  )
}

/* ---------- Dialogs ---------- */

// Whiskr's decisions, the same ones the prototype shows.
const PEOPLE = [
  { id: 'trevor', name: 'Trevor', title: null, email: 'trevor@whiskr.example' },
  { id: 'keller', name: 'Keller', title: null, email: 'keller@whiskr.example' }
]
const SAMPLE: ProjectData = {
  members: PEOPLE,
  threads: [
    { id: 'brand', name: 'Brand' },
    { id: 'marketing', name: 'Marketing' }
  ],
  decisions: [
    {
      id: 'nored',
      title: 'Change the brand color from red to blue',
      why: 'Research found that cats can’t see red. Blue is the color they see best.',
      state: 'confirmed',
      decided_at: '2026-10-23T15:00:00Z',
      author_id: 'trevor',
      thread_id: 'brand',
      replaces_id: 'red',
      sources: [
        {
          id: 's1',
          kind: 'research',
          label: 'Cat research',
          tool: null,
          quote: 'Cats see red as gray.',
          url: null
        }
      ]
    },
    {
      id: 'red',
      title: 'Use red as the brand color',
      why: 'It matches the posters.',
      state: 'confirmed',
      decided_at: '2026-10-08T15:00:00Z',
      author_id: 'trevor',
      thread_id: 'brand',
      replaces_id: null,
      sources: []
    },
    {
      id: 'redcard',
      title: 'Make the end card red, like the old logo',
      why: 'People know the red logo from the posters.',
      state: 'inferred',
      decided_at: '2026-11-12T15:00:00Z',
      author_id: 'keller',
      thread_id: 'marketing',
      replaces_id: null,
      sources: [
        {
          id: 's2',
          kind: 'chat',
          label: 'Keller’s chat with Claude',
          tool: 'Claude',
          quote: 'End on the red logo card people know.',
          url: null
        }
      ]
    },
    {
      id: 'length',
      title: 'How long should the promo video be?',
      why: '',
      state: 'open',
      decided_at: '2026-11-10T15:00:00Z',
      author_id: 'keller',
      thread_id: 'marketing',
      replaces_id: null,
      sources: []
    },
    {
      id: 'paw',
      title: 'Use the paw icon in the app header',
      why: '',
      state: 'confirmed',
      decided_at: '2026-10-30T15:00:00Z',
      author_id: 'trevor',
      thread_id: null,
      replaces_id: null,
      sources: []
    }
  ],
  clashes: [{ id: 'c1', decision_id: 'redcard', clashes_with_id: 'nored', note: '' }]
}
const FILES: StoredFile[] = [
  { name: 'cat-vision-notes.pdf', path: 'whiskr/nored/cat-vision-notes.pdf', size: 2_411_725 }
]
const WHISKR = { name: 'Whiskr' }
const OFFLINE = 'Can’t reach Whyspace. Check your internet connection.'

function SheetSpecimen({
  decisionId,
  files = null,
  fileError = null,
  gone = false
}: {
  decisionId: string
  files?: StoredFile[] | null
  fileError?: string | null
  gone?: boolean
}): React.JSX.Element {
  const nothing = (): void => {}
  return (
    <Stage>
      <DecisionSheet
        inline
        project={WHISKR}
        data={SAMPLE}
        decisionId={decisionId}
        files={files}
        fileError={fileError}
        gone={gone}
        onOpen={nothing}
        onOpenFile={nothing}
        onClose={nothing}
      />
    </Stage>
  )
}

function NewThread({ inline }: { inline?: boolean }): React.JSX.Element {
  const [open, setOpen] = useState(true)
  const id = useId()
  return (
    <Dialog
      open={inline ? true : open}
      onOpenChange={setOpen}
      size="md"
      inline={inline}
      aria-labelledby={`${id}-title`}
    >
      <DialogHeader>
        <DialogTitle id={`${id}-title`}>New thread</DialogTitle>
      </DialogHeader>
      <Field>
        <FieldLabel htmlFor={`${id}-name`}>Name</FieldLabel>
        <Input id={`${id}-name`} placeholder="Untitled thread" />
      </Field>
      <DialogFooter>
        <Button variant="outline" onClick={() => setOpen(false)}>
          Cancel
        </Button>
        <Button onClick={() => setOpen(false)}>Create</Button>
      </DialogFooter>
    </Dialog>
  )
}

function DialogsSection(): React.JSX.Element {
  const [dialog, setDialog] = useState(false)
  const [sheet, setSheet] = useState<string | null>(null)
  return (
    <Section title="Dialogs">
      <Group title="Dialog" note="Drawn in place here. The button opens it over the page.">
        <div className="dev-stack">
          <Stage>
            <NewThread inline />
          </Stage>
          <Button variant="outline" size="sm" onClick={() => setDialog(true)}>
            <Plus />
            New thread
          </Button>
          {dialog && <NewThreadOpen onClose={() => setDialog(false)} />}
        </div>
      </Group>
      <Group
        title="Decision sheet"
        note="Confirmed, with its why, a source, its history and a file"
      >
        <div className="dev-stack">
          <SheetSpecimen decisionId="nored" files={FILES} />
          <Button variant="outline" size="sm" onClick={() => setSheet('nored')}>
            Open a decision
          </Button>
          <DecisionSheet
            project={WHISKR}
            data={SAMPLE}
            decisionId={sheet}
            files={sheet === 'nored' ? FILES : []}
            fileError={null}
            gone={false}
            onOpen={setSheet}
            onOpenFile={() => {}}
            onClose={() => setSheet(null)}
          />
        </div>
      </Group>
      <Group title="Clash" note="Only the decision that clashes lists what it clashes with">
        <SheetSpecimen decisionId="redcard" files={[]} />
      </Group>
      <Group title="Open question" note="Not decided yet, so no why">
        <SheetSpecimen decisionId="length" files={[]} />
      </Group>
      <Group title="No why yet" note="Its files are still loading, so Files isn't there yet">
        <SheetSpecimen decisionId="paw" />
      </Group>
      <Group title="Files didn't load">
        <SheetSpecimen decisionId="paw" fileError={OFFLINE} />
      </Group>
      <Group title="Gone" note="Deleted after the list loaded">
        <SheetSpecimen decisionId="paw" gone />
      </Group>
    </Section>
  )
}

// The New thread dialog over the page, opened from the button.
function NewThreadOpen({ onClose }: { onClose: () => void }): React.JSX.Element {
  const id = useId()
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()} size="md" aria-labelledby={id}>
      <DialogHeader>
        <DialogTitle id={id}>New thread</DialogTitle>
      </DialogHeader>
      <Field>
        <FieldLabel htmlFor={`${id}-name`}>Name</FieldLabel>
        <Input id={`${id}-name`} placeholder="Untitled thread" />
      </Field>
      <DialogFooter>
        <Button variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button onClick={onClose}>Create</Button>
      </DialogFooter>
    </Dialog>
  )
}

/* ---------- Rows ---------- */

function RowsSection(): React.JSX.Element {
  const nothing = (): void => {}
  return (
    <Section title="Rows">
      <Group
        title="While you were away"
        note="The design's rows lead with faces; faces come with Person avatar"
      >
        <Rows className="dev-rows">
          <Item
            face={
              <span className="item-face">
                <MarkIcon mark="triangle" size={14} />
              </span>
            }
            text="Your “Make the end card red, like the old logo” clashes with Trevor’s decision"
            sub={['Trevor confirmed “Change the brand color from red to blue”']}
            onOpen={nothing}
            action={
              <Button size="xs" variant="outline">
                Talk it over
              </Button>
            }
          />
          <Item
            text={
              <>
                <span className="t-strong">Christine</span> asked whether the launch date moves
              </>
            }
            sub={['Nothing of yours covers it yet']}
            action={
              <Button size="xs" variant="outline">
                Reply
              </Button>
            }
          />
          <Item
            text="Add a purring sound to the dot"
            mark={
              <span className="muted">
                <MarkIcon mark="filled" size={12} />
              </span>
            }
            sub={['Trevor', 'Perplexity', 'Oct 22']}
            onOpen={nothing}
          />
        </Rows>
      </Group>
      <Group title="Decisions" note="A project's list: each decision's mark and word, newest first">
        <Rows className="dev-rows">
          <Item
            text="Make the end card red, like the old logo"
            mark={<StatusBadge status="flag" />}
            sub={['Keller', 'Marketing', 'Nov 12']}
            onOpen={nothing}
          />
          <Item
            text="How long should the promo video be?"
            mark={<StatusBadge status="open" />}
            sub={['Keller', 'Marketing', 'Nov 10']}
            onOpen={nothing}
          />
          <Item
            text="Change the brand color from red to blue"
            mark={<StatusBadge status="conf" />}
            sub={['Trevor', 'Brand', 'Oct 23']}
            onOpen={nothing}
          />
          <Item
            text={<s className="decision-replaced">Use red as the brand color</s>}
            mark={<StatusBadge status="conf" />}
            sub={['Trevor', 'Brand', 'Oct 8']}
            onOpen={nothing}
          />
        </Rows>
      </Group>
      <Group title="Long text" note="Cut at one line, or wrap to show it all">
        <Rows className="dev-rows">
          <Item
            text="Trevor and Kelly confirmed 5 decisions this week, like “Change the brand color from red to blue” and “Add a purring sound to the dot”"
            sub={['Cut at one line']}
          />
          <Item
            wrap
            text="Trevor and Kelly confirmed 5 decisions this week, like “Change the brand color from red to blue” and “Add a purring sound to the dot”"
            sub={['wrap']}
          />
        </Rows>
      </Group>
    </Section>
  )
}

/* ---------- Empty states ---------- */

function EmptySection(): React.JSX.Element {
  return (
    <Section title="Empty states">
      <Group title="No threads yet">
        <div className="dev-empty">
          <EmptyStart
            icon={Spline}
            title="Start with a thread"
            action={
              <Button size="sm">
                <Plus />
                New thread
              </Button>
            }
          />
        </div>
      </Group>
      <Group title="No decisions yet" note="A project's list before anyone logs a decision">
        <div className="dev-empty">
          <EmptyStart icon={Split} title="No decisions yet" />
        </div>
      </Group>
    </Section>
  )
}
