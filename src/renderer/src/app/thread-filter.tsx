import { Check, ChevronDown, X } from 'lucide-react'
import { navigate } from '@/lib/router'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { ProjectMark } from '@/components/app/project-mark'
import { cn } from '@/lib/utils'
import type { Project } from '@/lib/workspace'
import { pigmentOf } from './hifi-model'
import { ThreadIcon } from './thread-ui'
import { useHidden, useThreads, type Thread } from './threads'

// The Thread filter of Decisions and artifacts (Keller, Dec 5): a chip under the context doc that says which thread
// the lists show, "Thread · Marketing ×" in a thread and "All threads ⌄" on Home. Its menu picks another thread and
// the × shows all of them. It's the page's own Thread filter, like the bar's thread step (app/project-header.tsx):
// picking one opens that thread, so the panel and the page always show the same thread.
export function ThreadFilter({
  project,
  thread,
  onPick,
  className
}: {
  project: Project
  thread?: Thread
  // Where a pick goes: the thread's page, or Home for all threads. The Components page keeps it on the page.
  onPick?: (thread: Thread | undefined) => void
  className?: string
}) {
  const off = useHidden(project.id)
  const live = useThreads(project.id).filter((t) => !off.includes(t.id) || t.id === thread?.id)
  // An archived thread you opened stays in the menu, so it shows where you are.
  const threads = thread && !live.some((t) => t.id === thread.id) ? [...live, thread] : live
  const pick =
    onPick ?? ((t?: Thread) => navigate(t ? `/p/${project.id}/t/${t.id}` : `/p/${project.id}/home`))
  return (
    <div
      className={cn(
        'flex h-7 w-fit max-w-full items-center rounded-full text-sm',
        thread ? 'bg-muted text-foreground' : 'border text-muted-foreground',
        className
      )}
    >
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <button
              type="button"
              aria-label={thread ? `Thread: ${thread.name}` : 'Thread: all threads'}
              className={cn(
                'flex h-full min-w-0 items-center gap-1.5 rounded-full outline-none focus-ring',
                thread ? 'pr-1 pl-2.5' : 'px-2.5 hover:text-foreground'
              )}
            >
              {thread ? (
                <>
                  <span className="text-muted-foreground">Thread</span>
                  <ThreadIcon
                    thread={thread}
                    className="size-3.5 shrink-0"
                    style={{ color: pigmentOf(thread) }}
                  />
                  <span className="truncate">{thread.name}</span>
                </>
              ) : (
                <>
                  All threads
                  <ChevronDown className="size-3.5 shrink-0" />
                </>
              )}
            </button>
          }
        />
        <DropdownMenuContent align="start" className="w-60">
          <DropdownMenuItem onClick={() => pick(undefined)} className="gap-2.5">
            <ProjectMark project={project.id} look="tile" className="size-4" />
            <span className="min-w-0 flex-1 truncate">All threads</span>
            {!thread && <Check className="size-4 text-foreground" />}
          </DropdownMenuItem>
          {threads.length > 0 && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">
                Threads
              </DropdownMenuLabel>
            </>
          )}
          {threads.map((t) => (
            <DropdownMenuItem key={t.id} onClick={() => pick(t)} className="gap-2.5">
              <ThreadIcon thread={t} className="size-4" style={{ color: pigmentOf(t) }} />
              <span className="min-w-0 flex-1 truncate">{t.name}</span>
              {t.id === thread?.id && <Check className="size-4 text-foreground" />}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
      {thread && (
        <button
          type="button"
          aria-label="Show all threads"
          onClick={() => pick(undefined)}
          className="mr-1 flex size-5 shrink-0 items-center justify-center rounded-full text-muted-foreground outline-none hover:bg-background hover:text-foreground focus-ring"
        >
          <X className="size-3.5" />
        </button>
      )}
    </div>
  )
}
