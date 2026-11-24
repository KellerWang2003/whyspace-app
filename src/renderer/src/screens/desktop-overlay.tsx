import { Fragment, useEffect } from 'react'
import { Check, ChevronDown } from 'lucide-react'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { AppShell } from '@/components/app/app-shell'
import { OverlayLogo, OverlayWhere } from '@/components/app/overlay-kit'
import { OverlayStack } from '@/components/app/overlay-stack'
import { ProjectMark } from '@/components/app/project-mark'
import { ThreadChip } from '@/app/hifi-kit'
import { threadOf } from '@/app/threads'
import { useNeedsRows } from '@/app/today-model'
import { navigate } from '@/lib/router'
import { projectName, useDataVersion } from '@/lib/workspace'
import { useOverlay } from './overlay-items'
import { firstWhere, whereOf, wheresNow, type Where } from './overlay-model'

// The overlay, as screens in the app: its open panel for one thread at a time, at
// #/overlay/<project>/<thread>. One card at a time, in Today's words: a possible misalignment first,
// then your guesses. Under the card: what you saved, and what waits in Today.
// The window that floats over the apps you work in, the pill it folds into and live sessions come
// later. They will show this same panel.

const shortName = (project: string) => projectName(project).replace(/\s*\(.*\)$/, '')
const linkOf = (w: Where) => `/overlay/${w.project}/${w.part}`

export function OverlayPage({ project, part }: { project?: string; part?: string }) {
  useDataVersion()
  const rows = useNeedsRows()
  const linked = whereOf(project, part)
  // A link with no thread, or with one that isn't yours, opens where something needs you.
  const where = linked ?? firstWhere(rows)
  const to = linked || !where ? undefined : `#${linkOf(where)}`
  useEffect(() => {
    if (to) window.location.replace(to)
  }, [to])
  return (
    <AppShell crumbs={[{ label: 'Overlay' }]}>
      <div className="flex flex-1 items-start justify-center px-6 py-16">
        <OverlayPanel key={where && linkOf(where)} where={where} />
      </div>
    </AppShell>
  )
}

// The open overlay: where it saves on top, then the stack. Keyed by where, so each thread starts on its
// own first card.
export function OverlayPanel({ where }: { where?: Where }) {
  const { items, log, more } = useOverlay(where)
  return (
    <section
      aria-label="Whyspace overlay"
      data-overlay="open"
      className="flex max-h-(--overlay-max-h) w-(--overlay-w) max-w-full flex-col overflow-hidden"
    >
      <header data-overlay-head className="flex h-12 shrink-0 items-center gap-2 pr-2 pl-4">
        <OverlayLogo />
        {where && <WhereMenu where={where} />}
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <OverlayStack
          items={items}
          log={log}
          more={{ n: more, onOpen: () => navigate('/today') }}
        />
      </div>
    </section>
  )
}

// Where it saves, and the way to another thread of yours.
function WhereMenu({ where }: { where: Where }) {
  const name = shortName(where.project)
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={`Saving to ${name}, ${threadOf(where.project, where.part).name}`}
        className="flex min-w-0 flex-1 items-center gap-1.5 rounded-sm py-1 text-left text-xs outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
      >
        <OverlayWhere project={where.project} name={name} part={where.part} />
        <ChevronDown className="size-3 shrink-0 text-muted-foreground" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-60">
        {wheresNow().map(({ project, threads }, i) => (
          <Fragment key={project.id}>
            {i > 0 && <DropdownMenuSeparator />}
            <DropdownMenuLabel className="flex items-center gap-2 text-xs text-muted-foreground">
              <ProjectMark project={project.id} className="size-4" />
              {shortName(project.id)}
            </DropdownMenuLabel>
            {threads.map((t) => (
              <DropdownMenuItem
                key={t.part}
                onClick={() => navigate(linkOf({ project: project.id, part: t.part }))}
              >
                <ThreadChip projectId={project.id} part={t.part} />
                {where.project === project.id && where.part === t.part && (
                  <Check className="ml-auto" />
                )}
              </DropdownMenuItem>
            ))}
          </Fragment>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
