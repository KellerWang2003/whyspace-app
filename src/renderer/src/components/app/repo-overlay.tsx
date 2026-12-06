import { useState } from 'react'
import { ExternalLink, MoreHorizontal, Trash2, X } from 'lucide-react'
import { toast } from 'sonner'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import {
  Sheet,
  SheetClose,
  SheetColumn,
  SheetContent,
  SheetDescription,
  SheetTitle
} from '@/components/ui/sheet'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { GitHubMark, MoveRepoItems, WorkRow } from '@/components/app/github'
import { platform } from '@/lib/platform'
import { PROJECTS } from '@/lib/workspace'
import { isActive, unlink, useGitHub, workOfRepo, type Repo, type Work } from '@/app/github-model'

// A repo, opened (Keller, Dec 6): like an artifact, an overlay in the middle of the window. Its pull requests and
// branches still going, then the merged ones and the closed ones, each a row that opens on GitHub. The bar has
// Open in GitHub, ⋯ (move it to another thread, unlink it) and the X.

const BAR_BUTTON =
  'flex size-8 shrink-0 items-center justify-center rounded-settings-close text-muted-foreground outline-none transition-colors hover:bg-muted hover:text-foreground focus-ring data-popup-open:bg-muted data-popup-open:text-foreground [&_svg]:size-4'

export function RepoOverlay({ repoId, onClose }: { repoId: string | null; onClose: () => void }) {
  const { repos } = useGitHub()
  const repo = repos.find((r) => r.id === repoId)
  return (
    <Sheet
      open={!!repo}
      onOpenChange={(o) => {
        if (!o) onClose()
      }}
    >
      <SheetContent look="overlay" showCloseButton={false} className="w-full gap-0">
        {repo && <RepoOverlayBody key={repo.id} repo={repo} onGone={onClose} />}
      </SheetContent>
    </Sheet>
  )
}

function RepoOverlayBody({ repo, onGone }: { repo: Repo; onGone: () => void }) {
  const [unlinking, setUnlinking] = useState(false)
  const work = workOfRepo(repo)
  const url = `https://github.com/${repo.owner}/${repo.name}`
  const groups: { label: string; rows: Work[] }[] = [
    { label: 'Open', rows: work.filter(isActive) },
    { label: 'Merged', rows: work.filter((w) => w.state === 'merged') },
    { label: 'Closed', rows: work.filter((w) => w.state === 'closed') }
  ].filter((g) => g.rows.length)
  const project = PROJECTS.find((p) => p.id === repo.project_id)
  return (
    <>
      <SheetTitle className="sr-only">{repo.name}</SheetTitle>
      <SheetDescription className="sr-only">
        {repo.owner}/{repo.name} on GitHub
      </SheetDescription>
      <div className="flex h-(--drawer-bar-h) shrink-0 items-center gap-1 pr-(--settings-close-inset) pl-5">
        <h2 className="flex min-w-0 flex-1 items-center gap-2 text-sm">
          <GitHubMark className="size-4 shrink-0" />
          <span className="truncate">
            <span className="text-muted-foreground">{repo.owner}/</span>
            {repo.name}
          </span>
        </h2>
        <Button
          variant="outline"
          size="sm"
          className="mr-1"
          onClick={() => platform.openExternal(url)}
        >
          <ExternalLink />
          Open in GitHub
        </Button>
        <DropdownMenu>
          <DropdownMenuTrigger
            render={<button type="button" className={BAR_BUTTON} aria-label="More" />}
          >
            <MoreHorizontal />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56">
            <MoveRepoItems repo={repo} />
            {!project?.archived && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem variant="destructive" onClick={() => setUnlinking(true)}>
                  <Trash2 />
                  Unlink
                </DropdownMenuItem>
              </>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
        <Tooltip>
          <TooltipTrigger render={<SheetClose className={BAR_BUTTON} aria-label="Close" />}>
            <X />
          </TooltipTrigger>
          <TooltipContent>Close</TooltipContent>
        </Tooltip>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto pb-6">
        <SheetColumn className="flex flex-col gap-5 px-5 pt-2">
          {groups.length ? (
            groups.map((g) => (
              <section key={g.label} className="flex flex-col gap-1">
                <h3 className="px-1 pb-1 text-xs text-muted-foreground">{g.label}</h3>
                <ul className="flex flex-col gap-2">
                  {g.rows.map((w) => (
                    <li key={w.id}>
                      <WorkRow work={w} />
                    </li>
                  ))}
                </ul>
              </section>
            ))
          ) : (
            <p className="px-1 py-6 text-sm text-muted-foreground">Nothing from GitHub yet.</p>
          )}
        </SheetColumn>
      </div>
      <AlertDialog open={unlinking} onOpenChange={setUnlinking}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Unlink {repo.name}?</AlertDialogTitle>
            <AlertDialogDescription>
              Its pull requests and branches leave {project?.name ?? 'the project'}. Nothing changes
              on GitHub.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                setUnlinking(false)
                onGone()
                void unlink(repo).then((ok) => ok && toast(`${repo.name} unlinked`))
              }}
            >
              Unlink
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
