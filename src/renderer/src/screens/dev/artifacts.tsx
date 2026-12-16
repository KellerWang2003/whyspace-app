import { useEffect, useRef, useState, type ReactNode } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import {
  ArtifactBadge,
  ArtifactChip,
  ArtifactPreview,
  ArtifactRow,
  ArtifactThumb,
  ArtifactTile
} from '@/components/app/artifact-card'
import { DocBody, DocReader } from '@/components/app/artifact-doc'
import { OutsidePicture, StoredPicture } from '@/components/app/doc-picture'
import { PaintedWash } from '@/components/brand/bloom'
import { CATEGORY_LABEL, categoryOf } from '@/components/app/artifact-category'
import { ArtifactDrawer, NewerBanner } from '@/components/app/artifact-drawer'
import { BuiltFromLine } from '@/components/app/built-from'
import { OutOfDateCardView } from '@/components/app/out-of-date-card'
import { PersonAvatar } from '@/components/app/person'
import { Face, Faces, TypingDots } from '@/components/app/presence'
import { PersonCard, ProjectCard } from '@/app/people-cards'
import { SIDE_CARD } from '@/app/project-side'
import { SOURCES, SourceLogo, SourceLogos } from '@/components/app/source-logo'
import { StatusIcon } from '@/components/app/status-badge'
import { KIND_OF_SOURCE } from '@/lib/artifact-sources'
import { cn } from '@/lib/utils'
import {
  ME,
  MY_PROJECTS,
  PEOPLE,
  firstName,
  type Activity,
  type ArtifactSource,
  type Decision,
  type DocVersion
} from '@/lib/workspace'
import { AddTile, DropFile, PasteLink, RepoRow, ShelfAdd } from '@/app/add-menu'
import { ArchivedFoldView } from '@/app/archived-artifacts'
import { logosOf } from '@/app/artifact-doc'
import { lastChangeOf, type ArtifactStatus } from '@/app/artifact-model'
import { useArtifactsOf, type Item } from '@/app/work'
import { endUpload, startUpload, uploadMoved } from '@/app/uploads'
import { VideoPlayer } from '@/components/app/video-frame'
import { Group, NoData, Row, Specimen } from './kit'
import { pilotProject } from './pilot'

// The artifact card on the Components page (Keller, Nov 23): every source's logo, then the tile, the row and the chip
// in each state, and the drawer for a Figma file and a GitHub repo. The states are set here, so they read the same
// on every visit; the cards elsewhere work theirs out from the activity, your last visit and the knots.

// When the made-up cards changed and were added, fixed when the page loads.
const DAY = 86_400_000
const ago = (ms: number) => new Date(Date.now() - ms).toISOString()
const EDITED = ago(5 * DAY)
const ADDED = ago(20 * DAY)

// A doc an AI tool saved, as Markdown: what the card, the drawer and the reader lay out.
const BRIEF = `# Whiskr launch brief

Whiskr launches to indoor cat owners in Portland on **December 4**. This brief holds what we promise and who ships what.

## Who it’s for

- Indoor cat owners who work long days
- First-time owners who want playdates nearby

## What we promise

1. A playdate match within a week
2. A vet on call through the app

## Launch plan

| Date | What ships | Owner |
| --- | --- | --- |
| Nov 30 | Waitlist email | Trevor |
| Dec 4 | App Store release | Kelly |
| Dec 7 | First playdate meetup | Christine |

## Still to settle

- [x] Pick the brand color (blue)
- [ ] Confirm the vet partner
- [ ] Write the \`/playdates\` landing page

> Keep the promise small. One good match beats ten maybes.

Research behind this is in [Playdate interview notes](https://www.notion.so/playdate-interview-notes).
`
// The brief's two earlier versions: launch on December 7 with no plan yet, and before that a first draft.
const BRIEF_V2 = BRIEF.replace('**December 4**', '**December 7**').replace(
  /## Launch plan[\s\S]*?(?=## Still to settle)/,
  ''
)
const BRIEF_V1 = `# Whiskr launch brief

Whiskr launches to indoor cat owners in Portland in December.

## Who it’s for

- Indoor cat owners who work long days

## What we promise

1. A playdate match within a week
`
const SHORTLIST = `# Vet partner shortlist

Three clinics can take calls through the app by December.

## Ranked

1. **Hawthorne Cat Clinic**, 24-hour line
2. Pearl Vet Collective
3. Alberta Animal Hospital
`

// A reader specimen: a short page of the overlay's column, to scroll.
function Page({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn('h-80 w-96 overflow-y-auto rounded-card border bg-paper px-6', className)}>
      {children}
    </div>
  )
}

// A made-up decision for the out-of-date card's specimens: changed today when it has a second version.
const specDecision = (title: string, version: number): Decision => ({
  id: `spec-${title}`,
  project: '',
  title,
  part: '',
  status: 'decided',
  owner: ME.id,
  at: new Date().toISOString(),
  loggedAt: new Date().toISOString(),
  version
})
export function ArtifactsSection() {
  const project = pilotProject()
  const other = MY_PROJECTS.find((p) => p.id !== project?.id)
  const all = useArtifactsOf(MY_PROJECTS.map((p) => p.id))
  const others = Object.values(PEOPLE).filter((p) => p.id !== ME.id && !p.left)
  const teammate = others[0]?.id ?? ME.id
  const another = others[1]?.id ?? teammate
  const name = firstName(teammate) || 'Kelly'
  const [open, setOpen] = useState<Item | undefined>()

  // A card for a source, made up here so every source shows, or a real one from the pilot workspace when there is one.
  const make = (source: ArtifactSource, over: Partial<Item> = {}): Item => ({
    id: `sample-${source}`,
    project: project?.id ?? '',
    part: '',
    name: 'App design',
    kind: KIND_OF_SOURCE[source],
    owner: teammate,
    updated: '',
    decisions: 0,
    meta: '',
    source,
    where: 'Whiskr / App',
    url: 'https://figma.com',
    at: EDITED,
    added: ADDED,
    ...over
  })
  const figma = all.find((a) => a.source === 'Figma' && a.part) ?? make('Figma')
  // One made-up artifact per category, each with its slot filled in.
  const pictures: Item[] = [
    make('Whyspace', {
      id: 'sample-doc-picture',
      name: 'Launch brief',
      text: '# Why cats ignore the bowl\n\nWhat we heard in research.'
    }),
    make('Figma', { id: 'sample-design', name: 'App screens' }),
    make('Vercel', {
      id: 'sample-site',
      name: 'Onboarding prototype',
      url: 'https://whiskr-onboarding.vercel.app'
    }),
    make('GitHub', {
      id: 'sample-code',
      name: 'Feeder firmware',
      where: 'litterbox/feeder',
      url: 'https://github.com'
    }),
    make('Loom', { id: 'sample-video', name: 'Walkthrough', url: 'https://loom.com' }),
    make('Google Sheets', {
      id: 'sample-sheet',
      name: 'Survey results',
      url: 'https://docs.google.com'
    }),
    make('Link', {
      id: 'sample-link',
      name: 'Competitor teardown',
      url: 'https://www.petcube.com/blog'
    })
  ]
  const docPicture = { ...pictures[0], part: figma.part }
  const sameName = make('Whyspace', {
    id: 'sample-doc-same',
    name: 'Launch brief.md',
    text: '# Launch brief\n\nWhat we heard in research.'
  })
  // A doc's page past its heading: without one, with the heading repeating its name, and locked.
  const docStates: [string, Item, boolean][] = [
    ['No heading', make('Google Docs', { id: 'sample-doc-linked', name: 'Launch brief' }), false],
    ['Slot repeats the name', sameName, false],
    ['Locked', docPicture, true]
  ]
  // Two of the pilot project's artifacts, for Built from.
  const sources = all
    .filter((a) => a.project === project?.id)
    .slice(0, 2)
    .map((a) => a.id)
  const github =
    all.find((a) => a.source === 'GitHub') ??
    make('GitHub', { name: 'whiskr/app', where: 'main', url: 'https://github.com' })

  // Every version a made-up doc kept, newest first. The older ones carry their text, so they open without loading.
  const version = (
    number: number,
    by: string,
    tool: string | undefined,
    note: string,
    at: string,
    text?: string
  ): DocVersion => ({ id: `sample-v${number}`, number, by, tool, note, at, text })

  // A doc Claude and ChatGPT both wrote in, over three versions: a card below, and the reader's specimens.
  const both = make('Claude', {
    id: 'sample-doc-both',
    name: 'Whiskr launch brief',
    kind: 'Doc',
    where: 'From Claude and ChatGPT',
    url: undefined,
    text: BRIEF,
    at: ago(2 * 3_600_000),
    versions: [
      version(
        3,
        teammate,
        'Claude',
        'Added the launch plan and moved launch to Dec 4.',
        ago(2 * 3_600_000)
      ),
      version(
        2,
        ME.id,
        'ChatGPT',
        'Rewrote what we promise after the vet call.',
        ago(3 * DAY),
        BRIEF_V2
      ),
      version(
        1,
        another,
        'ChatGPT',
        'First draft from the playdate interviews.',
        ago(5 * DAY),
        BRIEF_V1
      )
    ]
  })
  // Docs kept in Whyspace: one Claude saved, the one both wrote in, one from ChatGPT, and a .md upload whose file
  // won't load (made up here, so its card keeps the drawing and its drawer says why).
  const docs: { label: string; artifact: Item }[] = [
    {
      label: 'Doc from Claude',
      artifact: make('Claude', {
        id: 'sample-doc-claude',
        name: 'Whiskr launch brief',
        kind: 'Doc',
        where: 'From Claude',
        url: undefined,
        text: BRIEF,
        versions: [version(1, teammate, 'Claude', 'First version.', EDITED)]
      })
    },
    { label: 'Doc from Claude and ChatGPT', artifact: both },
    {
      label: 'Doc from ChatGPT',
      artifact: make('ChatGPT', {
        id: 'sample-doc-chatgpt',
        name: 'Vet partner shortlist',
        kind: 'Doc',
        where: 'From ChatGPT',
        url: undefined,
        text: SHORTLIST,
        versions: [version(1, teammate, 'ChatGPT', 'First version.', EDITED)]
      })
    },
    {
      label: 'Doc that didn’t load',
      artifact: make('Markdown', {
        id: 'sample-doc-missing',
        name: 'Swipe card spec.md',
        kind: 'Doc',
        where: 'Uploaded · swipe-card-spec.md',
        url: undefined,
        file: 'sample/swipe-card-spec.md'
      })
    }
  ]

  const states: [string, ArtifactStatus][] = [
    ['Quiet', { kind: 'quiet', text: `Edited Nov 18 by ${name}` }],
    ['On it now', { kind: 'on', who: [teammate], tool: 'Claude Code', for: '40 min' }],
    ['Changed since you looked', { kind: 'changed', text: `Edited today by ${name}` }],
    ['Needs an update', { kind: 'update', reason: 'Change the brand color from red to blue' }]
  ]
  // Added since you looked and never changed: its status says New.
  const added = {
    ...figma,
    id: 'sample-new',
    name: 'Onboarding screens',
    at: ADDED,
    added: ADDED,
    versions: undefined
  }
  // Who is on an artifact: one person, two, and five (two faces and +3).
  const crowd = [teammate, another, ...others.slice(2).map((p) => p.id), ME.id]
  // Someone working right now, made up here.
  const activity = (who: string, artifact?: string, tool?: string): Activity => ({
    project: project?.id ?? '',
    who,
    tool,
    doing: 'Working',
    part: '',
    since: '40 min',
    state: 'active',
    artifact
  })
  // Someone on six things at once, newest first.
  const busy: Activity[] = (
    [
      ['Claude Code', '5 min'],
      ['Figma', '20 min'],
      ['Cursor', '40 min'],
      ['Claude Code', '1 h'],
      ['ChatGPT', '2 h'],
      ['Claude', '3 h']
    ] as const
  ).map(([tool, since], i) => ({ ...activity(teammate, pictures[i].id, tool), since }))
  const piles: [string, ArtifactStatus][] = [
    ['One person on it', { kind: 'on', who: [teammate], tool: 'Claude Code', for: '40 min' }],
    ['Two', { kind: 'on', who: [teammate, another], tool: 'Figma', for: '2h' }],
    ['Five', { kind: 'on', who: crowd.slice(0, 5), tool: 'Claude Code', for: '1h' }]
  ]
  const kinds: [string, Item, ArtifactStatus][] = [
    ['Connected', figma, { kind: 'quiet', text: `Edited Nov 18 by ${name}` }],
    [
      'Connected, no picture of its own',
      github,
      { kind: 'changed', text: `Pushed yesterday by ${name}` }
    ],
    [
      'Linked',
      make('Loom', {
        name: 'Swipe card walkthrough',
        kind: 'Video',
        where: '',
        url: 'https://loom.com/share/swipe-card'
      }),
      { kind: 'quiet', text: `Added Nov 15 by ${name}` }
    ],
    [
      'Linked site',
      make('Vercel', {
        name: 'Whiskr prototype',
        kind: 'Prototype',
        where: 'whiskr-proto.vercel.app',
        url: 'https://whiskr-proto.vercel.app'
      }),
      { kind: 'quiet', text: `Added Nov 15 by ${name}` }
    ],
    [
      'Hosted file',
      make('PDF', {
        name: 'Vet call notes.pdf',
        where: 'Uploaded · vet-call-notes.pdf',
        url: undefined,
        file: 'sample/vet-call-notes.pdf'
      }),
      { kind: 'quiet', text: `Added Nov 19 by ${name}` }
    ],
    // A doc says who saved its newest version, through which AI tool.
    ...docs.map((d): [string, Item, ArtifactStatus] => [
      d.label,
      d.artifact,
      {
        kind: 'quiet',
        text: d.artifact.versions ? lastChangeOf(d.artifact) : `Edited Nov 21 by ${name}`,
        tool: d.artifact.versions?.[0].tool
      }
    ])
  ]
  // Archived ones, made up here: a file one of the team archived, and a doc you did.
  const archived: Item[] = [
    {
      ...figma,
      id: 'sample-archived',
      name: 'Old onboarding flow',
      archivedAt: ago(2 * DAY),
      archivedBy: teammate
    },
    make('Whyspace', {
      id: 'sample-doc-archived',
      name: 'First pricing draft',
      kind: 'Doc',
      where: 'From Claude',
      url: undefined,
      text: '# First pricing draft\n\nThree plans, with a free one for small teams.',
      archivedAt: ago(9 * DAY),
      archivedBy: ME.id
    })
  ]
  const opened = (a: Item) => () =>
    a.id.startsWith('sample-') && !a.id.startsWith('sample-doc')
      ? toast(`Opens ${a.name}`)
      : setOpen(a)

  return (
    <>
      <Group
        title="Source logos"
        note="Each tool's own mark in its own colors. A plain link and a file kept in Whyspace get an icon."
      >
        <Row className="gap-x-8">
          {SOURCES.map((s) => (
            <Specimen key={s} name={s}>
              <span className="flex items-center gap-3">
                <SourceLogo source={s} className="size-6" />
                <span className="rounded-picture bg-tray p-1.5">
                  <ArtifactBadge source={s} />
                </span>
              </span>
            </Specimen>
          ))}
        </Row>
      </Group>
      <Group
        title="Picture"
        note="One paper page per category, at two sizes: a tile and a row. Only the slot follows the artifact, and it's left out when it would repeat the name. Locked looks the same for every category."
      >
        <div className="flex flex-col gap-6">
          <div className="flex items-end gap-6 font-mono type-caption text-muted-foreground">
            <span className="w-24 shrink-0" />
            <span className="w-50">Tile</span>
            <span className="w-14">Row</span>
          </div>
          {[
            ...pictures.map((a): [string, Item, boolean] => [
              CATEGORY_LABEL[categoryOf(a)],
              a,
              false
            ]),
            ...docStates
          ].map(([label, a, locked]) => (
            <div key={label} className="flex items-end gap-6">
              <span className="w-24 shrink-0 self-center font-mono type-caption text-muted-foreground">
                {label}
              </span>
              <ArtifactPreview
                artifact={a}
                size="md"
                locked={locked}
                className="h-(--artifact-preview-h-small) w-50"
              />
              <ArtifactThumb artifact={a} locked={locked} />
            </div>
          ))}
        </div>
      </Group>
      <Group
        title="Tile"
        note="The Artifacts pages, Decisions and artifacts expanded and Done for you: 216 wide, a 96 tall picture. In the Decisions and artifacts panel, the same size on a shelf per thread that scrolls sideways. The picture's background is its thread's color, or the plain tray for the project's own. Its status sits on the picture's top left: New, Changed or Needs an update. One line under it: the tool's logo for one that lives in another tool, the name, and when it changed, or the faces of whoever is on it now in the time's place. Hover shows ⋯: open it in its tool, copy its link, archive it, who changed it last and where it lives. In a thread's row the star sits on the top right, ⋯ just left of it; a starred one comes first in its thread, for you alone."
      >
        <div className="flex flex-col gap-8">
          <Row className="gap-x-4">
            {states.map(([label, status]) => (
              <Specimen key={label} name={label}>
                <ArtifactTile artifact={figma} status={status} onOpen={opened(figma)} />
              </Specimen>
            ))}
            <Specimen name="New since you looked">
              <ArtifactTile
                artifact={added}
                status={{ kind: 'changed', text: `Added today by ${name}` }}
                onOpen={opened(added)}
              />
            </Specimen>
          </Row>
          <Row className="gap-x-4">
            <Specimen name="In a thread's row: the star shows on hover">
              <StarSpecimen artifact={figma} onOpen={opened(figma)} />
            </Specimen>
            <Specimen name="Starred: first in its thread, star stays">
              <StarSpecimen artifact={figma} starred onOpen={opened(figma)} />
            </Specimen>
            <Specimen name="A thread with nothing yet: the + tile">
              <AddTile onClick={() => toast('Opens Add artifact')} />
            </Specimen>
            <Specimen name="A shelf's + beside its name">
              <ShelfAdd name="Marketing" onClick={() => toast('Opens Add artifact')} />
            </Specimen>
          </Row>
          <Row className="gap-x-4">
            <Specimen name="Add artifact: drop a file" className="w-96 [&>*]:w-full">
              <DropFile onFile={(f) => toast(`Adds ${f.name}`)} />
            </Specimen>
            <Specimen
              name="A GitHub repo, before GitHub is connected"
              className="w-96 [&>*]:w-full"
            >
              <RepoRow
                connected={false}
                onPick={() => undefined}
                onConnect={() => toast('Opens Settings › Connectors')}
              />
            </Specimen>
            <Specimen name="A GitHub repo, once it is" className="w-96 [&>*]:w-full">
              <RepoRow
                connected
                onPick={() => toast('Opens Connect a repo')}
                onConnect={() => undefined}
              />
            </Specimen>
            <Specimen name="Paste a link" className="w-96 [&>*]:w-full">
              <PasteLink onAdd={(url) => toast(`Adds ${url}`)} />
            </Specimen>
          </Row>
          <Row className="gap-x-4">
            {piles.map(([label, status]) => (
              <Specimen key={label} name={label}>
                <ArtifactTile artifact={figma} status={status} onOpen={opened(figma)} />
              </Specimen>
            ))}
          </Row>
          <Row className="gap-x-4">
            {kinds.map(([label, a, status]) => (
              <Specimen key={label} name={label}>
                <ArtifactTile artifact={a} status={status} onOpen={opened(a)} />
              </Specimen>
            ))}
          </Row>
        </div>
      </Group>
      <Group
        title="Row"
        note="Chats › Context and the decision window. Every row sits in its own bordered card, like a repo, so they're all on one level. The tool's logo goes in front of the name, its place kept when there's none; faces end the name's line. The line under it says what happened, with when at its right; ⋯ takes its place on hover. A list can add what it needs updating for."
      >
        <div className="flex flex-col gap-6">
          <div className="grid max-w-3xl gap-2">
            {states.map(([label, status]) => (
              <ArtifactRow
                key={label}
                artifact={figma}
                status={status}
                reason
                onOpen={opened(figma)}
              />
            ))}
            <ArtifactRow
              artifact={added}
              status={{ kind: 'changed', text: `Added today by ${name}` }}
              onOpen={opened(added)}
            />
            {piles.slice(1).map(([label, status]) => (
              <ArtifactRow key={label} artifact={figma} status={status} onOpen={opened(figma)} />
            ))}
          </div>
          <div className="grid max-w-3xl gap-2">
            {kinds.map(([label, a, status]) => (
              <ArtifactRow key={label} artifact={a} status={status} onOpen={opened(a)} />
            ))}
          </div>
          <Specimen name="In a side panel" className="block w-80">
            <ul className="flex w-80 flex-col gap-2">
              {states.map(([label, status]) => (
                <li key={label}>
                  <ArtifactRow artifact={figma} status={status} reason onOpen={opened(figma)} />
                </li>
              ))}
            </ul>
          </Specimen>
        </div>
      </Group>
      <Group
        title="Chip"
        note="Inside a decision or a message, and Latest updates' changed artifacts: the logo and the name."
      >
        <div className="flex max-w-2xl flex-col gap-3 text-sm">
          <p className="flex flex-wrap items-center gap-2">
            <StatusIcon status="decided" className="size-3.5" />
            Lead the swipe with the moving dot
            <ArtifactChip artifact={figma} onOpen={opened(figma)} />
          </p>
          <p className="flex flex-wrap items-center gap-1.5">
            <PersonAvatar id={teammate} className="size-6" />
            Can you check the end card in
            <ArtifactChip
              artifact={make('Runway', {
                name: 'Promo video',
                kind: 'Video',
                where: 'Whiskr promo'
              })}
              onOpen={() => toast('Opens Promo video')}
            />
            before
            <ArtifactChip
              artifact={make('Google Slides', { name: 'Launch review', where: 'Whiskr' })}
              onOpen={() => toast('Opens Launch review')}
            />
            ?
          </p>
        </div>
      </Group>
      <Group
        title="Who’s on what"
        note="Home, a thread and Today, on a side card like Events. Projects first (Keller, Dec 10): one card per project on a light wash of its color with its mark and name, and in it one paper card per person working there right now: their face, name and three dots (still when motion is reduced), then what they're on, one artifact row each under their name: its thumbnail, its tool's logo (none for a doc kept in Whyspace, with no gap) and name, or for work that isn't in an artifact its AI tool's logo on the thread's wash and the sentence, each row with its thread and, when they're in more than one, the AI tool, with no time. The AI tools they're in sit once as logos at the right of their name, and every row is one line: a sentence too long for it fades out at its end and slides into view on hover. Three show, then Show N more. Nobody working: “No one is working on anything yet.”"
      >
        <div className="flex flex-wrap items-start gap-x-6 gap-y-8">
          <Specimen name="Two people" className="block w-80">
            <div
              className={cn(
                'flex flex-col gap-(--side-inner-pad)',
                SIDE_CARD,
                'p-(--side-inner-pad)'
              )}
            >
              <PersonCard
                id={teammate}
                doing={[
                  activity(teammate, pictures[2].id, 'Claude Code'),
                  activity(teammate, pictures[1].id)
                ]}
                artifacts={pictures}
              />
              <PersonCard
                id={another}
                doing={pictures
                  .slice(0, 5)
                  .map((a, i) => activity(another, a.id, i % 2 ? undefined : 'ChatGPT'))}
                artifacts={pictures}
              />
            </div>
          </Specimen>
          <Specimen name="Not in an artifact" className="block w-80">
            <div className={cn(SIDE_CARD, 'p-(--side-inner-pad)')}>
              <PersonCard
                id={teammate}
                doing={[
                  {
                    ...activity(teammate, undefined, 'Claude Code'),
                    aiDoing: 'Adding Sign in with Google'
                  },
                  activity(teammate, pictures[0].id, 'Claude Code')
                ]}
                artifacts={pictures}
              />
            </div>
          </Specimen>
          {['Busy', 'Busy, opened'].map((label) => (
            <Specimen key={label} name={label} className="block w-74">
              <div className={cn(SIDE_CARD, 'p-(--side-inner-pad)')}>
                <PersonCard id={teammate} doing={busy} artifacts={pictures} />
              </div>
            </Specimen>
          ))}
          <Specimen name="Two projects, two people" className="block w-75">
            <div
              className={cn(
                'flex flex-col gap-(--side-inner-pad)',
                SIDE_CARD,
                'p-(--side-inner-pad)'
              )}
            >
              <ProjectCard
                project={project?.id ?? ''}
                doing={[
                  {
                    ...activity(teammate, undefined, 'Claude'),
                    aiDoing: 'Open the launch video with the calendar shot, then the logo'
                  },
                  {
                    ...activity(teammate, undefined, 'ChatGPT'),
                    aiDoing: 'Sum up last week’s customer interviews'
                  },
                  {
                    ...activity(ME.id, undefined, 'Claude'),
                    aiDoing: 'Headings use the softer serif at weight 500 everywhere'
                  }
                ]}
                artifacts={pictures}
                where={(a) => (a.tool === 'ChatGPT' ? 'Research' : 'Launch')}
              />
              {other && (
                <ProjectCard
                  project={other.id}
                  doing={[
                    {
                      ...activity(another, undefined, 'Claude'),
                      project: other.id,
                      aiDoing: 'Draft the pricing FAQ for the plans page'
                    }
                  ]}
                  artifacts={pictures}
                />
              )}
            </div>
          </Specimen>
          <Specimen name="No artifact" className="block w-80">
            <div className={cn(SIDE_CARD, 'p-(--side-inner-pad)')}>
              <PersonCard
                id={ME.id}
                doing={[{ ...activity(ME.id, undefined), doing: 'Reading the week’s decisions' }]}
                artifacts={pictures}
              />
            </div>
          </Specimen>
        </div>
        <Row className="gap-x-8">
          <Specimen name="Face">
            <Face id={teammate} />
          </Specimen>
          <Specimen name="Faces: one, two, five">
            <span className="flex items-center gap-4">
              <Faces people={[activity(teammate, undefined, 'Claude Code')]} />
              <Faces people={[teammate, another].map((id) => activity(id, undefined, 'Figma'))} />
              <Faces
                people={crowd.slice(0, 5).map((id) => activity(id, undefined, 'Claude Code'))}
              />
            </span>
          </Specimen>
          <Specimen name="Working now">
            <TypingDots />
          </Specimen>
        </Row>
      </Group>
      <Group
        title="Video"
        note="A video kept in Whyspace (mp4, mov or webm, up to 50 MB). Its tile shows a frame from half a second in, a play disc and its length; gray with the disc while it loads or when it can't. While it uploads it shows on its shelf at once from the file on this computer, with a bar across the frame and how far it is in the time's place. Its overlay gives it the whole column at its own shape, no taller than 70% of the window, with the browser's controls, and Download in place of Open. Pick one from your computer to see it with a real frame: it never leaves this page."
      >
        <VideoSpecimens make={make} onOpen={(a) => setOpen(a)} />
      </Group>
      <Group
        title="Overlay"
        note="An artifact always opens as an overlay, or full screen over the page beside the nav. The top row has its breadcrumbs, then ⋯ (Copy link, Download, Move to thread, Built from, Edit link, Archive), the versions panel, full screen and the X. A doc kept in Whyspace is typed in right there, and each sitting saves as one new version. The panel lists every version by day, with a dot on the ones since you looked, and the decisions behind it as its second tab. Anything else shows its picture, the way into its tool, who is on it and what changed, with its decisions folded at the foot."
      >
        <Row className="gap-x-3">
          {docs.map((d) => (
            <Button key={d.label} size="sm" variant="outline" onClick={() => setOpen(d.artifact)}>
              <SourceLogos sources={logosOf(d.artifact)} className="size-3.5" />
              {d.label}
            </Button>
          ))}
          <Button size="sm" variant="outline" onClick={() => setOpen(figma)}>
            <SourceLogo source="Figma" className="size-3.5" />
            {figma.name}
          </Button>
          <Button size="sm" variant="outline" onClick={() => setOpen(github)}>
            <SourceLogo source="GitHub" className="size-3.5" />
            {github.name}
          </Button>
        </Row>
      </Group>
      <Group
        title="Archived"
        note="⋯ › Archive on a tile, a row or the overlay takes an artifact out of every list, with Undo in the toast. Archived ones sit folded at the end of the shelves, newest first, in gray with no star, time or badge. One opens read only, with who archived it and Restore."
      >
        <Row className="items-start gap-x-8">
          <Specimen name="Tile">
            <ArtifactTile artifact={archived[0]} onOpen={opened(archived[0])} />
          </Specimen>
          <Specimen name="Folded" className="block w-96">
            <ArchivedFoldView items={archived} onOpenArtifact={(a) => opened(a)()} />
          </Specimen>
          <Specimen name="Open" className="block w-96">
            <ArchivedFoldView items={archived} defaultOpen onOpenArtifact={(a) => opened(a)()} />
          </Specimen>
          <Specimen name="Overlay">
            <Button size="sm" variant="outline" onClick={() => setOpen(archived[1])}>
              <SourceLogos sources={logosOf(archived[1])} className="size-3.5" />
              {archived[1].name}
            </Button>
          </Specimen>
        </Row>
      </Group>
      <Group
        title="Reader"
        note="A doc opened in the overlay, at its newest version or an older one, which says so above it. Its words load the first time it opens: lines while they do, the reason and Try again when they won't."
      >
        <Row>
          <Specimen name="Newest">
            <Page>
              <DocReader artifact={both} />
            </Page>
          </Specimen>
          <Specimen name="An older version">
            <Page>
              <DocReader
                artifact={both}
                version={both.versions?.[1]}
                onNewest={() => toast('Opens the newest')}
                onRestore={() => toast('Saves it as the newest')}
              />
            </Page>
          </Specimen>
          <Specimen name="Saved over while typing">
            <Page className="h-48 w-96">
              <div className="pt-4">
                <NewerBanner
                  version={both.versions?.[0]}
                  number={both.versions?.[0]?.number ?? 3}
                  onTheirs={() => toast('Drops what you typed')}
                  onMine={() => toast('Saves yours on top')}
                />
              </div>
            </Page>
          </Specimen>
          <Specimen name="Out of date">
            <Page className="w-120 px-5 pt-4">
              <OutOfDateCardView
                behind={[
                  {
                    decision: specDecision('Charge $15 a month, with no free plan', 2),
                    says: 'Still says $12 a month'
                  }
                ]}
                onFix={() => toast('Bobbin updates the doc')}
                onOpen={() => toast('Opens the decision')}
              />
            </Page>
          </Specimen>
          <Specimen name="Out of date, Bobbin updating">
            <Page className="w-120 px-5 pt-4">
              <OutOfDateCardView
                behind={[
                  {
                    decision: specDecision('Charge $15 a month, with no free plan', 2),
                    says: 'Still says $12 a month'
                  }
                ]}
                working
                onFix={() => undefined}
              />
            </Page>
          </Specimen>
          <Specimen name="Out of date with two decisions, AI off">
            <Page className="w-120 px-5 pt-4">
              <OutOfDateCardView
                behind={[
                  {
                    decision: specDecision('Send invoices on the 1st of each month', 2),
                    says: 'Still says invoices go out by hand'
                  },
                  {
                    decision: specDecision('Refund anyone who asks within 14 days', 1),
                    says: 'Still says refunds are decided case by case'
                  }
                ]}
                onOpen={() => toast('Opens the decision')}
              />
            </Page>
          </Specimen>
          <Specimen name="Loading">
            <Page className="h-48 w-80">
              <DocBody doc={{ state: 'loading' }} className="pt-6" />
            </Page>
          </Specimen>
          <Specimen name="Won’t load">
            <Page className="h-48 w-80">
              <DocBody
                doc={{
                  state: 'error',
                  reason: 'That version didn’t load.',
                  retry: () => toast('Tries again')
                }}
              />
            </Page>
          </Specimen>
          <Specimen name="Empty">
            <Page className="h-48 w-80">
              <div className="pt-6">
                <DocBody doc={{ state: 'ready', text: '' }} />
              </div>
            </Page>
          </Specimen>
        </Row>
      </Group>
      <Group
        title="Pictures in a doc"
        note="A doc keeps its pictures in Whyspace (pictures/<project>/<file> in its text), shown only to people in the project: a painted wash while one comes, then it blooms in. A picture from another site is never loaded: a line opens it in the browser."
      >
        <Row>
          <Specimen name="Loading">
            <Page className="h-48 w-80">
              <div className="pt-6">
                <PaintedWash className="my-2 h-28 w-full overflow-hidden rounded-card-inner" />
              </div>
            </Page>
          </Specimen>
          <Specimen name="Won’t load">
            <Page className="h-48 w-80">
              <div className="pt-6">
                <StoredPicture
                  path={`${'0'.repeat(8)}-0000-4000-8000-${'0'.repeat(12)}/${'0'.repeat(64)}.png`}
                  alt="Positioning map"
                />
              </div>
            </Page>
          </Specimen>
          <Specimen name="On another site">
            <Page className="h-48 w-80">
              <div className="pt-6">
                <OutsidePicture src="https://example.com/map.png" alt="Positioning map" />
              </div>
            </Page>
          </Specimen>
        </Row>
      </Group>
      <Group
        title="Built from"
        note="Under an artifact's name in its overlay: what it was built from, each a link that opens that artifact in its own thread. ⋯ › Built from ticks them, from the project's other artifacts. Nothing shows when it names none."
      >
        {sources.length ? (
          <Row>
            <Specimen name="One">
              <BuiltFromLine artifact={make('Link', { builtFrom: sources.slice(0, 1) })} />
            </Specimen>
            {sources.length > 1 && (
              <Specimen name="Two">
                <BuiltFromLine artifact={make('Link', { builtFrom: sources })} />
              </Specimen>
            )}
          </Row>
        ) : (
          <NoData />
        )}
      </Group>
      <ArtifactDrawer artifact={open} onClose={() => setOpen(undefined)} />
    </>
  )
}

// A tile with its star, which toggles here.
function StarSpecimen({
  artifact,
  starred = false,
  onOpen
}: {
  artifact: Item
  starred?: boolean
  onOpen: () => void
}) {
  const [on, setOn] = useState(starred)
  return <ArtifactTile artifact={artifact} starred={on} onStar={() => setOn(!on)} onOpen={onOpen} />
}

// The video's states. Picking a file plays out an upload on this page only: nothing is stored.
function VideoSpecimens({
  make,
  onOpen
}: {
  make: (source: ArtifactSource, over?: Partial<Item>) => Item
  onOpen: (a: Item) => void
}) {
  const video = (id: string, name: string): Item =>
    make('Whyspace', {
      id,
      kind: 'Video',
      name,
      url: undefined,
      where: 'Uploaded · launch.mp4',
      file: `dev/${id}/launch.mp4`
    })
  const loading = video('sample-video-file', 'Launch video')
  const uploading = video('sample-video-uploading', 'Launch video')
  const [picked, setPicked] = useState<Item>()
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => {
    startUpload(uploading.id, new File([''], 'launch.mp4', { type: 'video/mp4' }))
    uploadMoved(uploading.id, 0.62)
    return () => endUpload(uploading.id, true)
  }, [uploading.id])
  const pick = (file?: File) => {
    if (!file) return
    const id = `sample-video-${Date.now()}`
    startUpload(id, file)
    setPicked(video(id, file.name.replace(/\.[a-z0-9]+$/i, '')))
    let share = 0
    const step = setInterval(() => {
      share += 0.2
      if (share < 1) return uploadMoved(id, share)
      clearInterval(step)
      endUpload(id)
    }, 400)
  }
  return (
    <div className="flex flex-col gap-8">
      <Row className="items-start gap-x-4">
        <Specimen name="Loading, or won't load">
          <ArtifactTile artifact={loading} onOpen={() => onOpen(loading)} />
        </Specimen>
        <Specimen name="Uploading">
          <ArtifactTile artifact={uploading} onOpen={() => onOpen(uploading)} />
        </Specimen>
        <Specimen name={picked ? 'Yours' : 'Pick a video to see a frame'}>
          {picked ? (
            <ArtifactTile artifact={picked} onOpen={() => onOpen(picked)} />
          ) : (
            <Button size="sm" variant="outline" onClick={() => input.current?.click()}>
              Pick a video
            </Button>
          )}
          <input
            ref={input}
            type="file"
            accept="video/mp4,video/quicktime,video/webm,.mov,.mp4,.webm"
            className="sr-only"
            tabIndex={-1}
            aria-hidden
            onChange={(e) => pick(e.target.files?.[0])}
          />
        </Specimen>
      </Row>
      <Row className="items-start gap-x-4">
        <Specimen name="Player: won't load" className="block w-96">
          <VideoPlayer artifact={loading} />
        </Specimen>
        {picked && (
          <Specimen name="Player: yours" className="block w-96">
            <VideoPlayer artifact={picked} />
          </Specimen>
        )}
      </Row>
    </div>
  )
}
