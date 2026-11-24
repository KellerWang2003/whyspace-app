import { Archive } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useStore } from '@/lib/store'
import type { Project } from '@/lib/workspace'
import { archivedLine, bringBackProject } from './project-archive'

// The note at the top of an archived project's pages, like an archived thread's (app/thread-page.tsx). `member`
// stands in for your own access on the Components page.
export function ArchivedProjectNote({ project, member }: { project: Project; member?: boolean }) {
  const limited = useStore().current?.limited
  if (!project.archived) return null
  return (
    <div className="flex items-center gap-3 rounded-lg border border-dashed px-4 py-2.5 text-sm">
      <Archive className="size-4 shrink-0 text-muted-foreground" />
      <span className="min-w-0 flex-1">{archivedLine(project, 'this project')}.</span>
      {(member ?? !limited) && (
        <Button
          size="sm"
          variant="outline"
          onClick={() => bringBackProject(project.id, project.name)}
        >
          Bring back
        </Button>
      )}
    </div>
  )
}
