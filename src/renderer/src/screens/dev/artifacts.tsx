import { useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import {
  ArtifactBadge,
  ArtifactChip,
  ArtifactRow,
  ArtifactTile
} from '@/components/app/artifact-card'
import { ArtifactDrawer } from '@/components/app/artifact-drawer'
import { PersonAvatar } from '@/components/app/person'
import { SOURCES, SourceLogo } from '@/components/app/source-logo'
import { StatusIcon } from '@/components/app/status-badge'
import { KIND_OF_SOURCE } from '@/lib/artifact-sources'
import { ME, MY_PROJECTS, PEOPLE, firstName, type ArtifactSource } from '@/lib/workspace'
import type { ArtifactStatus } from '@/app/artifact-model'
import { useArtifactsOf, type Item } from '@/app/work'
import { Group, Row, Specimen } from './kit'
import { pilotProject } from './pilot'

// The artifact card on the Components page (Keller, Nov 23): every source's logo, then the tile, the row and the chip
// in each state, and the drawer for a Figma file and a GitHub repo. The states are set here, so they read the same
// on every visit; the cards elsewhere work theirs out from the activity, your last visit and the knots.

// When the made-up cards changed and were added, fixed when the page loads.
const DAY = 86_400_000
const EDITED = new Date(Date.now() - 5 * DAY).toISOString()
const ADDED = new Date(Date.now() - 20 * DAY).toISOString()

export function ArtifactsSection() {
  const project = pilotProject()
  const all = useArtifactsOf(MY_PROJECTS.map((p) => p.id))
  const teammate = Object.values(PEOPLE).find((p) => p.id !== ME.id && !p.left)?.id ?? ME.id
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
  const github =
    all.find((a) => a.source === 'GitHub') ??
    make('GitHub', { name: 'whiskr/app', where: 'main', url: 'https://github.com' })

  const states: [string, ArtifactStatus][] = [
    ['Quiet', { kind: 'quiet', text: `Edited Nov 18 by ${name}` }],
    ['On it now', { kind: 'on', who: [teammate], tool: 'Claude Code', for: '40 min' }],
    ['Changed since you looked', { kind: 'changed', text: `Edited today by ${name}` }],
    ['Needs an update', { kind: 'update', reason: 'Change the brand color from red to blue' }]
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
    [
      'Hosted text',
      make('Markdown', {
        name: 'Launch brief',
        where: 'Uploaded · launch-brief.md',
        url: undefined,
        content: {
          heading: 'Launch brief',
          paragraphs: [
            'Whiskr launches to cat owners first. The swipe card leads, with the moving dot.',
            'The posters move to blue before the store pictures.'
          ]
        }
      }),
      { kind: 'quiet', text: `Added Nov 19 by ${name}` }
    ]
  ]
  const opened = (a: Item) => () =>
    a.id.startsWith('sample-') ? toast(`Opens ${a.name}`) : setOpen(a)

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
        title="Tile"
        note="Home, a thread and Library. One status line, in this order: on it now, changed since you looked, needs an update, last edited. Hover shows Copy link and Open in its tool."
      >
        <div className="flex flex-col gap-8">
          <Row className="gap-x-4">
            {states.map(([label, status]) => (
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
        note="Lists and side panels. Wide, it's one line; in a narrow column the status goes under the name. A list can add what it needs updating for."
      >
        <div className="flex flex-col gap-6">
          <div className="grid max-w-3xl gap-2">
            {states.map(([label, status]) => (
              <ArtifactRow
                key={label}
                artifact={figma}
                status={status}
                reason
                framed
                onOpen={opened(figma)}
              />
            ))}
          </div>
          <div className="grid max-w-3xl gap-2">
            {kinds.map(([label, a, status]) => (
              <ArtifactRow key={label} artifact={a} status={status} framed onOpen={opened(a)} />
            ))}
          </div>
          <Specimen name="In a side panel" className="block w-80">
            <ul className="flex w-80 flex-col gap-0.5 rounded-card border p-2">
              {states.map(([label, status]) => (
                <li key={label}>
                  <ArtifactRow artifact={figma} status={status} reason onOpen={opened(figma)} />
                </li>
              ))}
            </ul>
          </Specimen>
        </div>
      </Group>
      <Group title="Chip" note="Inside a decision or a message: the logo and the name.">
        <div className="flex max-w-2xl flex-col gap-3 text-sm">
          <p className="flex flex-wrap items-center gap-2">
            <StatusIcon status="conf" className="size-3.5" />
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
        title="Drawer"
        note="From the right, with the overlay switch beside its X. The tray says who is on it and what changed since you looked; the decisions behind it wait at the foot."
      >
        <Row className="gap-x-3">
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
      <ArtifactDrawer artifact={open} onClose={() => setOpen(undefined)} />
    </>
  )
}
