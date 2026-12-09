import type { ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { ProjectMark } from '@/components/app/project-mark'
import { StatusIcon } from '@/components/app/status-badge'
import { GoesAgainst } from '@/components/decisions/decision-card'
import { archiveNow, restoreNow } from '@/lib/decision-actions'
import { stateLabel } from '@/lib/marks'
import { useStore } from '@/lib/store'
import {
  MY_PROJECTS,
  ME,
  decisionById,
  projectName,
  useDataVersion,
  type Decision
} from '@/lib/workspace'
import { DuetAvatar } from './duet-avatar'
import { pickToldProject, usePickingProject, type DuetLog } from './duet-state'
import { threadOf } from './threads'

// Telling your Bobbin what you decided (Keller, Dec 8, UX audit fix 3): on its page, a message that
// says you decided something is logged right away, in your name, and your Bobbin's reply is the
// decision's slip, on a tray: "Logged by your Bobbin", its mark and words, where it lives, Undo while
// it's as logged, and Edit. Undo archives it, since nothing deletes a decision. When your Bobbin
// couldn't tell the project, the slip asks which one, with a button for each project you're in.
// `said`: the reply as it was saved, for a decision that hasn't loaded or that you can't see anymore.
export function ToldSlip({ log, said }: { log: DuetLog; said: string }) {
  const { openDecision } = useStore()
  const busy = usePickingProject(log.id)
  useDataVersion()
  const d = log.decision ? decisionById(log.decision) : undefined
  if (d?.archivedAt) return <ArchivedSlip d={d} onRestore={() => void restoreNow(d)} />
  if (d)
    return (
      <LoggedSlip
        d={d}
        onOpen={() => openDecision(d.id)}
        onEdit={() => openDecision(d.id, { edit: 'title' })}
        // Undo takes back the log itself: once someone changed it, it's archived from its window.
        onUndo={d.owner === ME.id && d.version < 2 ? () => void archiveNow(d) : undefined}
      />
    )
  if (!log.logged && !log.decision && MY_PROJECTS.length)
    return (
      <WhichProjectSlip
        title={log.title}
        decided={log.decided}
        projects={MY_PROJECTS.map((p) => p.id)}
        busy={busy}
        onPick={(project) => void pickToldProject(log, project)}
      />
    )
  return <p className="text-sm whitespace-pre-line select-text">{said}</p>
}

const shortName = (project: string) => projectName(project).replace(/\s*\(.*\)$/, '')
// "Tally › Pricing", in words.
const whereOf = (d: Pick<Decision, 'project' | 'part'>): string[] =>
  [shortName(d.project), d.part ? threadOf(d.project, d.part).name : ''].filter(Boolean)

// Your Bobbin's face, then the slip on its tray.
function Tray({ children }: { children: ReactNode }) {
  return (
    <div className="flex gap-3">
      <DuetAvatar owner={ME.id} className="mt-1 size-7" />
      <div className="flex min-w-0 flex-1 flex-col rounded-tray bg-tray p-(--tray-pad)">
        <div className="flex flex-col gap-3 rounded-tray-inner bg-paper p-4">{children}</div>
      </div>
    </div>
  )
}

export function LoggedSlip({
  d,
  onOpen,
  onEdit,
  onUndo
}: {
  d: Decision
  onOpen: () => void
  onEdit: () => void
  // Only while it's as your Bobbin logged it.
  onUndo?: () => void
}) {
  return (
    <Tray>
      <span className="type-label text-muted-foreground">Logged by your Bobbin</span>
      <button
        type="button"
        onClick={onOpen}
        className="flex items-start gap-2.5 text-left hover:underline"
      >
        <StatusIcon status={d.status} className="mt-1 size-3.5 shrink-0 text-muted-foreground" />
        <span className="type-heading">{d.title}</span>
      </button>
      <div className="flex min-h-8 flex-wrap items-center gap-x-2 gap-y-1 pl-6 text-xs text-muted-foreground">
        <span>{stateLabel(d.status)}</span>
        {whereOf(d).map((part, i) => (
          <span key={i} className="contents">
            <span aria-hidden>{i ? '›' : '·'}</span>
            <span className="min-w-0 truncate">{part}</span>
          </span>
        ))}
        <span className="ml-auto flex shrink-0 items-center gap-1">
          {onUndo && (
            <Button size="sm" variant="ghost" className="text-muted-foreground" onClick={onUndo}>
              Undo
            </Button>
          )}
          <Button size="sm" variant="secondary" onClick={onEdit}>
            Edit
          </Button>
        </span>
      </div>
      <GoesAgainst d={d} className="block pl-6 text-xs" />
    </Tray>
  )
}

// Taken back with Undo, or archived since: it says so, and Restore brings it back.
export function ArchivedSlip({ d, onRestore }: { d: Decision; onRestore: () => void }) {
  return (
    <div className="flex items-center gap-3 text-sm text-muted-foreground">
      <DuetAvatar owner={ME.id} className="size-7" />
      <span className="min-w-0 truncate">Archived “{d.title}”.</span>
      <Button size="xs" variant="ghost" className="-ml-1 text-muted-foreground" onClick={onRestore}>
        Restore
      </Button>
    </div>
  )
}

export function WhichProjectSlip({
  title,
  decided,
  projects,
  busy = false,
  onPick
}: {
  title: string
  decided: boolean
  projects: string[]
  // A project was just picked, and it's logging there.
  busy?: boolean
  onPick: (project: string) => void
}) {
  return (
    <Tray>
      <span className="type-label text-muted-foreground">Which project is this for?</span>
      <div className="flex items-start gap-2.5">
        <StatusIcon
          status={decided ? 'decided' : 'open'}
          className="mt-1 size-3.5 shrink-0 text-muted-foreground"
        />
        <span className="type-heading">{title}</span>
      </div>
      <div className="flex flex-wrap gap-2 pl-6">
        {projects.map((p) => (
          <Button key={p} size="sm" variant="outline" disabled={busy} onClick={() => onPick(p)}>
            <ProjectMark project={p} className="size-4" />
            {shortName(p)}
          </Button>
        ))}
      </div>
    </Tray>
  )
}
