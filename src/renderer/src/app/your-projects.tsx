import type { ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { ProjectMark } from '@/components/app/project-mark'
import { navigate } from '@/lib/router'
import { useWithdrawn } from '@/lib/work'
import {
  CONTEXT_DOCS,
  DECISIONS,
  MY_PROJECTS,
  contextKey,
  useDataVersion,
  type Project
} from '@/lib/workspace'
import { isNewToMe, useSeen } from './caught-model'
import { useContextDoc } from './context-docs'
import { usePutAway } from './where-it-stands'

// Your projects on Today (Keller, Dec 8): someone who joins a team lands on the projects they haven't caught up on,
// stacked top to bottom, each with where it stands and what's still open from its context doc, and Catch up, which
// opens its Home on Where it stands. Only a project with a context doc to read shows, since that's what Catch up lands
// on. A project leaves once it isn't new to you (app/caught-model.ts) or you put its Where it stands away, the same
// rule as Start here's Catch up step; with none left the section goes.

/** The projects you haven't caught up on yet, that have something to catch up on. */
export function useToCatchUp(): Project[] {
  useDataVersion()
  useSeen()
  const away = usePutAway()
  return MY_PROJECTS.filter(
    (p) => isNewToMe(p.id) && !(p.id in away) && !!CONTEXT_DOCS[contextKey(p.id)]?.body
  )
}

export function YourProjects({ projects }: { projects: Project[] }) {
  if (!projects.length) return null
  return (
    <YourProjectsFrame>
      {projects.map((p) => (
        <CatchUpRow key={p.id} project={p} />
      ))}
    </YourProjectsFrame>
  )
}

/** The section and its card, for the rows. */
export function YourProjectsFrame({ children }: { children: ReactNode }) {
  return (
    <section aria-label="Your projects" className="flex flex-col gap-3">
      <div className="flex h-8 items-center gap-2">
        <h2 className="type-section">Your projects</h2>
      </div>
      <ul className="flex flex-col rounded-card border bg-paper">{children}</ul>
    </section>
  )
}

function CatchUpRow({ project }: { project: Project }) {
  const withdrawn = useWithdrawn()
  const { doc } = useContextDoc(project.id)
  const count = DECISIONS.filter((d) => d.project === project.id && !withdrawn(d)).length
  return (
    <CatchUpRowView
      project={project.id}
      name={project.name}
      decisions={count}
      body={doc?.body}
      onCatchUp={() => navigate(`/p/${project.id}`)}
    />
  )
}

/** One project: its mark, name and decision count, where it stands and what's open, and Catch up. */
export function CatchUpRowView({
  project,
  name,
  decisions,
  body,
  onCatchUp
}: {
  project: string
  name: string
  decisions: number
  body?: string
  onCatchUp: () => void
}) {
  const { lead, open } = docLines(body ?? '')
  return (
    <li className="flex items-start gap-4 border-b px-5 py-4 last:border-b-0">
      <ProjectMark project={project} className="mt-1 size-6 shrink-0" />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="flex min-w-0 items-baseline gap-2.5">
          <span className="truncate type-heading">{name}</span>
          {decisions > 0 && (
            <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
              {decisions === 1 ? '1 decision' : `${decisions} decisions`}
            </span>
          )}
        </div>
        {lead && <p className="line-clamp-2 text-sm text-foreground/80">{lead}</p>}
        {open && <p className="line-clamp-2 text-sm text-muted-foreground">{open}</p>}
      </div>
      <Button variant="secondary" className="shrink-0" onClick={onCatchUp}>
        Catch up
      </Button>
    </li>
  )
}

// A context doc's paragraphs: what the work is for and where it stands lead, and the last one says what's still open
// when there is one (the doc's prompt ends with it, and leaves it out when nothing is open).
export function docLines(body: string): { lead: string; open?: string } {
  const paras = body
    .split(/\n\s*\n/)
    .map((p) =>
      p
        .replace(/^#+\s+|^[-*]\s+/gm, '')
        .replace(/\*\*|__/g, '')
        .replace(/\s+/g, ' ')
        .trim()
    )
    .filter(Boolean)
  const last = paras[paras.length - 1]
  if (paras.length > 1 && (paras.length > 2 || /^still open\b/i.test(last)))
    return { lead: paras.slice(0, -1).join(' '), open: last }
  return { lead: paras.join(' ') }
}
