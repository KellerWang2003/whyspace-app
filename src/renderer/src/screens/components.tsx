import { useEffect, useRef, useState, type MouseEvent, type ReactNode, type RefObject } from 'react'
import { ArrowLeft } from 'lucide-react'
import { useRoute } from '@/lib/router'
import { useDataVersion } from '@/lib/workspace'
import { cn } from '@/lib/utils'
import { ArtifactsSection } from './dev/artifacts'
import { ClashesSection } from './dev/clashes'
import { ContextSection } from './dev/context'
import { IllustrationsSection, LogoSection } from './dev/brand'
import {
  ColorSection,
  ElevationSection,
  IconsSection,
  MarksSection,
  RadiusSection,
  SpacingSection,
  TypeSection
} from './dev/foundations'
import { Section } from './dev/kit'
import { PressedSection } from './dev/pressed'
import { LoadingSection } from './dev/loading'
import {
  BadgesSection,
  BoardSection,
  ButtonsSection,
  CardSection,
  DecisionsSection,
  ChoicesSection,
  EmptySection,
  InputsSection,
  MessagesSection,
  NeedsSection,
  OverlaySection,
  OverlaysSection,
  PeopleSection,
  PlacesSection,
  RowsSection,
  TableSection,
  TabsSection
} from './dev/specimens'
import { ToolsSection } from './dev/tools'
import { GranolaSection } from './dev/granola'
import { GitHubSection } from './dev/github'

// The Components screen (#/dev, #/dev/<section>), only in `npm run dev`: every component in every
// state, with the pilot workspace's data. It follows the wireframe's design system page section by
// section, so the two can be checked side by side. When you add or change a component, add its
// states here.

type Part = {
  id: string
  label: string
  group: 'Foundations' | 'Components'
  render: () => ReactNode
}

const PARTS: Part[] = [
  { id: 'logo', label: 'Logo', group: 'Foundations', render: () => <LogoSection /> },
  { id: 'type', label: 'Type', group: 'Foundations', render: () => <TypeSection /> },
  { id: 'color', label: 'Color', group: 'Foundations', render: () => <ColorSection /> },
  { id: 'marks', label: 'Marks', group: 'Foundations', render: () => <MarksSection /> },
  { id: 'icons', label: 'Icons', group: 'Foundations', render: () => <IconsSection /> },
  {
    id: 'illustrations',
    label: 'Illustrations',
    group: 'Foundations',
    render: () => <IllustrationsSection />
  },
  { id: 'spacing', label: 'Spacing', group: 'Foundations', render: () => <SpacingSection /> },
  { id: 'radius', label: 'Radius', group: 'Foundations', render: () => <RadiusSection /> },
  { id: 'elevation', label: 'Elevation', group: 'Foundations', render: () => <ElevationSection /> },
  { id: 'buttons', label: 'Buttons', group: 'Components', render: () => <ButtonsSection /> },
  { id: 'pressed', label: 'Pressed', group: 'Components', render: () => <PressedSection /> },
  { id: 'badges', label: 'Badges', group: 'Components', render: () => <BadgesSection /> },
  { id: 'inputs', label: 'Inputs', group: 'Components', render: () => <InputsSection /> },
  { id: 'choices', label: 'Choices', group: 'Components', render: () => <ChoicesSection /> },
  { id: 'tabs', label: 'Tabs', group: 'Components', render: () => <TabsSection /> },
  {
    id: 'overlays',
    label: 'Menus and dialogs',
    group: 'Components',
    render: () => <OverlaysSection />
  },
  { id: 'people', label: 'People', group: 'Components', render: () => <PeopleSection /> },
  {
    id: 'places',
    label: 'Projects and threads',
    group: 'Components',
    render: () => <PlacesSection />
  },
  { id: 'rows', label: 'Rows', group: 'Components', render: () => <RowsSection /> },
  { id: 'decisions', label: 'Decisions', group: 'Components', render: () => <DecisionsSection /> },
  { id: 'card', label: 'Decision card', group: 'Components', render: () => <CardSection /> },
  { id: 'artifacts', label: 'Artifacts', group: 'Components', render: () => <ArtifactsSection /> },
  { id: 'context', label: 'Context doc', group: 'Components', render: () => <ContextSection /> },
  { id: 'needs', label: 'Needs you', group: 'Components', render: () => <NeedsSection /> },
  { id: 'tools', label: 'AI tools', group: 'Components', render: () => <ToolsSection /> },
  { id: 'github', label: 'GitHub', group: 'Components', render: () => <GitHubSection /> },
  { id: 'granola', label: 'Granola', group: 'Components', render: () => <GranolaSection /> },
  { id: 'clashes', label: 'Clashes', group: 'Components', render: () => <ClashesSection /> },
  { id: 'messages', label: 'Messages', group: 'Components', render: () => <MessagesSection /> },
  { id: 'overlay', label: 'Overlay', group: 'Components', render: () => <OverlaySection /> },
  { id: 'table', label: 'Task table', group: 'Components', render: () => <TableSection /> },
  { id: 'board', label: 'Task board', group: 'Components', render: () => <BoardSection /> },
  { id: 'empty', label: 'Empty states', group: 'Components', render: () => <EmptySection /> },
  { id: 'loading', label: 'Loading', group: 'Components', render: () => <LoadingSection /> }
]
const GROUPS = ['Foundations', 'Components'] as const
const IDS = PARTS.map((p) => p.id)

const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

// The section whose top has passed the upper quarter of the page.
function useCurrent(root: RefObject<HTMLElement | null>) {
  const [current, setCurrent] = useState(IDS[0])
  useEffect(() => {
    const el = root.current
    if (!el) return
    const inView = new Map<string, boolean>()
    const watch = new IntersectionObserver(
      (entries) => {
        for (const e of entries) inView.set(e.target.id, e.isIntersecting)
        // The lowest section in the band: the one whose top just came up, not the tail of the one before.
        const top = IDS.findLast((id) => inView.get(id))
        if (top) setCurrent(top)
      },
      { root: el, rootMargin: '0px 0px -75% 0px' }
    )
    for (const id of IDS) {
      const s = document.getElementById(id)
      if (s) watch.observe(s)
    }
    return () => watch.disconnect()
  }, [root])
  return current
}

export default function Components() {
  useDataVersion()
  const [, section] = useRoute()
  const scroller = useRef<HTMLDivElement>(null)
  const current = useCurrent(scroller)

  useEffect(() => {
    document.title = 'Components · Whyspace'
  }, [])

  // A link that names a section opens on it.
  useEffect(() => {
    if (section) document.getElementById(section)?.scrollIntoView()
  }, [section])

  const go = (e: MouseEvent<HTMLAnchorElement>, id: string) => {
    e.preventDefault()
    document.getElementById(id)?.scrollIntoView({ behavior: reduced() ? 'auto' : 'smooth' })
    history.replaceState(null, '', `#/dev/${id}`)
  }

  const nav = (className: string) => (
    <nav aria-label="Components" className={className}>
      {GROUPS.map((g) => (
        <div key={g} className="flex flex-col gap-1">
          <h2 className="mb-1 type-label text-muted-foreground">{g}</h2>
          <ul className="flex flex-col">
            {PARTS.filter((p) => p.group === g).map((p) => (
              <li key={p.id}>
                <a
                  href={`#/dev/${p.id}`}
                  onClick={(e) => go(e, p.id)}
                  aria-current={current === p.id ? 'location' : undefined}
                  className={cn(
                    'flex items-center rounded-sm py-1 type-body whitespace-nowrap transition-colors hover:text-foreground',
                    current === p.id ? 'text-foreground' : 'text-muted-foreground'
                  )}
                >
                  {p.label}
                </a>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </nav>
  )

  return (
    <div ref={scroller} className="h-svh overflow-y-auto bg-background text-foreground">
      <div className="mx-auto grid max-w-310 gap-x-14 px-5 sm:px-8 md:grid-cols-[176px_minmax(0,1fr)] lg:px-12">
        <aside className="sticky top-0 hidden h-svh overflow-y-auto pt-14 pb-10 md:block">
          {nav('flex flex-col gap-7')}
        </aside>
        <main className="min-w-0 pt-14 pb-32">
          <header className="flex flex-col gap-4 pb-16">
            <a
              href="#/"
              className="flex w-fit items-center gap-1.5 type-caption text-muted-foreground hover:text-foreground"
            >
              <ArrowLeft className="size-3.5" />
              Back to Whyspace
            </a>
            <h1 className="type-display">Components</h1>
            <p className="max-w-xl type-body text-muted-foreground">
              Every component in every state, with the pilot workspace’s data. It follows the
              wireframe’s design system page, so check the two side by side. Only in npm run dev.
            </p>
          </header>
          {nav('mb-12 flex gap-8 overflow-x-auto pb-2 md:hidden [scrollbar-width:none]')}
          {PARTS.map((p) => (
            <Section key={p.id} id={p.id} title={p.label}>
              {p.render()}
            </Section>
          ))}
        </main>
      </div>
    </div>
  )
}
