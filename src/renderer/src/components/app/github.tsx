import {
  ArrowRight,
  ExternalLink,
  GitBranch,
  GitMerge,
  GitPullRequest,
  GitPullRequestClosed,
  GitPullRequestDraft,
  Loader2,
  MoreHorizontal
} from 'lucide-react'
import {
  ArtifactThumb,
  ROW_MENU_BUTTON,
  RowBody,
  RowMeta,
  TILE_BESIDE_STAR,
  TILE_CORNER_BUTTON,
  TileStar,
  listCard,
  threadTintOf
} from '@/components/app/artifact-card'
import { PersonAvatar } from '@/components/app/person'
import { SourceLogo } from '@/components/app/source-logo'
import { WhyspaceIcon } from '@/components/brand/logo'
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { sinceLabel } from '@/lib/format'
import { platform } from '@/lib/platform'
import { cn } from '@/lib/utils'
import { THREADS } from '@/lib/workspace'
import {
  isActive,
  lastBy,
  moveRepo,
  moveWork,
  nameOf,
  type Repo,
  type Work,
  type WorkState
} from '@/app/github-model'
import type { Item } from '@/app/work'

// GitHub's parts, shared by every place that shows a repo, a pull request or a branch.

export function GitHubMark({ className }: { className?: string }) {
  return <SourceLogo source="GitHub" className={cn('size-4', className)} />
}

// Whyspace and GitHub, with a thread between them: the marks on GitHub's return page.
export function GitHubPair({ className }: { className?: string }) {
  return (
    <div className={cn('flex items-center', className)}>
      <span className="flex size-10 shrink-0 items-center justify-center rounded-xl border bg-background">
        <GitHubMark className="size-5" />
      </span>
      <span aria-hidden className="mx-2 w-10 border-t-2 border-dotted border-muted-foreground/40" />
      <WhyspaceIcon className="size-10" />
    </div>
  )
}

const STATE_WORD: Record<WorkState, string> = {
  open: 'Open',
  draft: 'Draft',
  merged: 'Merged',
  closed: 'Closed',
  active: 'Branch'
}
const STATE_ICON: Record<WorkState, typeof GitPullRequest> = {
  open: GitPullRequest,
  draft: GitPullRequestDraft,
  merged: GitMerge,
  closed: GitPullRequestClosed,
  active: GitBranch
}
// GitHub's own colors on a pull request's mark (Keller, Dec 5): open green, merged purple, closed red, draft gray. A
// branch keeps the ink.
const STATE_COLOR: Record<WorkState, string | undefined> = {
  open: 'text-gh-open',
  draft: 'text-gh-draft',
  merged: 'text-gh-merged',
  closed: 'text-gh-closed',
  active: undefined
}
const stateOf = (state: string) => (state in STATE_WORD ? state : 'open') as WorkState

// A pull request's or branch's mark, in GitHub's color, in front of its name.
export function WorkStateIcon({ state, className }: { state: string; className?: string }) {
  const s = stateOf(state)
  const Icon = STATE_ICON[s]
  return (
    <Icon
      aria-label={STATE_WORD[s]}
      className={cn('size-3.5 shrink-0', STATE_COLOR[s], className)}
    />
  )
}

// The mark and its word, for a place that says where it stands in words.
export function WorkStateMark({ state, className }: { state: string; className?: string }) {
  const s = stateOf(state)
  return (
    <span className={cn('inline-flex shrink-0 items-center gap-1', className)}>
      <WorkStateIcon state={s} />
      {STATE_WORD[s]}
    </span>
  )
}

// A repo's picture: the code page, like an artifact row's.
export function CodeThumb({ name = 'repo', className }: { name?: string; className?: string }) {
  const page = {
    id: name,
    name,
    source: 'GitHub',
    kind: 'Repo',
    where: name,
    project: '',
    part: ''
  }
  return <ArtifactThumb artifact={page as unknown as Item} className={className} />
}

// Who did the newest thing: their face when they're in Whyspace, GitHub's mark when they aren't.
export function WorkFace({ work, className }: { work: Work; className?: string }) {
  const by = lastBy(work)
  if (by.person) return <PersonAvatar id={by.person} className={cn('size-5', className)} />
  return (
    <span
      className={cn(
        'flex size-5 shrink-0 items-center justify-center rounded-full bg-muted',
        className
      )}
    >
      <GitHubMark className="size-3" />
    </span>
  )
}

// A row inside a repo lines its name up under the repo's: the row's 8px, the 56px picture and the 12px gap.
const REPO_INSET = 'pl-[76px]'

// A pull request or branch as a row (Keller, Dec 5): its state's mark in GitHub's color in front of its name, then the
// number and who did the newest thing, with when at the right. ⋯ puts it on a thread or takes it off one; it shows on
// hover, in place of the time. Inside a repo it has no picture, and its name lines up under the repo's.
export function WorkRow({
  work,
  threads = false,
  inRepo = false,
  onOpen,
  className
}: {
  work: Work
  // The menu with the project's threads, to put it on one.
  threads?: boolean
  inRepo?: boolean
  onOpen?: () => void
  className?: string
}) {
  const by = lastBy(work)
  const open = onOpen ?? (() => platform.openExternal(work.url))
  return (
    <div className={cn(!inRepo && listCard, className)}>
      <RowBody
        pic={inRepo ? undefined : <CodeThumb name={work.title} />}
        mark={<WorkStateIcon state={work.state} />}
        keepMark
        name={work.title}
        meta={
          <RowMeta
            text={`${work.number ? `#${work.number} · ` : ''}${nameOf(by)}`}
            time={sinceLabel(work.last_at)}
            hideTime={threads}
          />
        }
        inset={inRepo ? REPO_INSET : undefined}
        onOpen={open}
        label={work.title}
        menu={threads ? <WorkMenu work={work} /> : undefined}
      />
    </div>
  )
}

const SHOWN = 3

function WorkMenu({ work }: { work: Work }) {
  const threads = (THREADS[work.project_id] ?? []).filter((t) => !t.archived)
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <button
            type="button"
            className={cn(
              'absolute flex items-center justify-center text-muted-foreground opacity-0 outline-none transition-[opacity,color] hover:text-foreground focus-ring data-popup-open:text-foreground data-popup-open:opacity-100',
              ROW_MENU_BUTTON
            )}
            aria-label={`More for ${work.title}`}
          />
        }
      >
        <MoreHorizontal />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-52">
        {threads.length > 0 && (
          <>
            <DropdownMenuGroup>
              <DropdownMenuLabel>On a thread</DropdownMenuLabel>
              {threads.map((t) => (
                <DropdownMenuCheckboxItem
                  key={t.id}
                  checked={work.thread_id === t.id}
                  onCheckedChange={(on) => void moveWork(work, on ? t.id : null)}
                >
                  {t.name}
                </DropdownMenuCheckboxItem>
              ))}
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
          </>
        )}
        <DropdownMenuItem onClick={() => platform.openExternal(work.url)}>
          <ExternalLink />
          Open on GitHub
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

// ---- A repo as a tile, in line with its thread's artifacts (Keller, Dec 6) -------------------------------------

// A repo sits in its thread's row like an artifact, the same 216 × 96 tile (Keller, Dec 6, picked B): its picture is a
// page with the pull requests and branches still going drawn on it, or the newest few done when nothing is, each with
// its state's mark in GitHub's color. Under it GitHub's logo, the repo's name and when something last happened. It
// opens like an artifact, over the page (RepoOverlay). ⋯ opens it on GitHub or moves it to another thread.
export function RepoTile({
  repo,
  work,
  onOpen,
  starred = false,
  onStar,
  draggable = false,
  className
}: {
  repo: Repo
  // Its pull requests and branches, newest first.
  work: Work[]
  onOpen: () => void
  starred?: boolean
  onStar?: () => void
  // Drag it onto another thread's row to move it there.
  draggable?: boolean
  className?: string
}) {
  const going = work.filter(isActive)
  const drawn = (going.length ? going : work).slice(0, SHOWN)
  const at = work[0]?.last_at ?? repo.last_activity_at ?? repo.linked_at
  return (
    <div
      draggable={draggable}
      onDragStart={draggable ? (e) => e.dataTransfer.setData('whyspace/repo', repo.id) : undefined}
      className={cn(
        'group/tile relative flex w-54 shrink-0 flex-col rounded-card border bg-paper p-(--artifact-card-pad) transition-colors hover:border-foreground/15 has-data-popup-open:border-foreground/15',
        className
      )}
    >
      <button
        type="button"
        onClick={onOpen}
        aria-label={repo.name}
        data-press
        className="absolute inset-0 rounded-card outline-none focus-ring"
      />
      <div
        className="pointer-events-none relative h-(--artifact-preview-h-small) overflow-hidden rounded-artifact-preview bg-thread-tray"
        style={threadTintOf(repo.project_id, repo.thread_id ?? '')}
      >
        <div className="absolute inset-x-3 top-3 bottom-0 flex flex-col gap-1.5 rounded-t-thumb-page border border-b-0 bg-paper px-2.5 pt-2">
          {drawn.length ? (
            drawn.map((w) => (
              <span key={w.id} className="flex min-w-0 items-center gap-1.5 text-xs">
                <WorkStateIcon state={w.state} className="size-3" />
                <span className="truncate">{w.title}</span>
              </span>
            ))
          ) : (
            <span className="text-xs text-muted-foreground">Nothing from GitHub yet</span>
          )}
        </div>
        <RepoTileMenu repo={repo} besideStar={!!onStar} />
        {onStar && <TileStar name={repo.name} starred={starred} onStar={onStar} />}
      </div>
      <div className="pointer-events-none flex h-8 min-w-0 items-center gap-1.5 px-1.5">
        <SourceLogo source="GitHub" className="size-3 shrink-0" />
        <span className="flex-1 truncate text-xs font-medium">{repo.name}</span>
        <span className="shrink-0 pl-1 text-xs text-muted-foreground tabular-nums">
          {sinceLabel(at)}
        </span>
      </div>
    </div>
  )
}

// A repo just picked, as a tile while it links and its pull requests come in.
export function RepoTileBringing({ name, className }: { name: string; className?: string }) {
  return (
    <div
      role="status"
      className={cn(
        'flex w-54 shrink-0 flex-col rounded-card border bg-paper p-(--artifact-card-pad)',
        className
      )}
    >
      <div className="flex h-(--artifact-preview-h-small) items-center justify-center rounded-artifact-preview bg-tray text-muted-foreground">
        <Loader2 className="size-4 animate-spin" />
      </div>
      <div className="flex h-8 min-w-0 items-center gap-1.5 px-1.5">
        <SourceLogo source="GitHub" className="size-3 shrink-0" />
        <span className="flex-1 truncate text-xs font-medium">{name}</span>
      </div>
    </div>
  )
}

// Moving a repo to another thread, or onto the project itself: in its tile's ⋯ and its overlay's.
export function MoveRepoItems({ repo }: { repo: Repo }) {
  const threads = (THREADS[repo.project_id] ?? []).filter((t) => !t.archived)
  if (!threads.length) return null
  return (
    <DropdownMenuSub>
      <DropdownMenuSubTrigger>
        <ArrowRight />
        Move to thread
      </DropdownMenuSubTrigger>
      <DropdownMenuSubContent>
        {threads.map((t) => (
          <DropdownMenuItem
            key={t.id}
            disabled={repo.thread_id === t.id}
            onClick={() => void moveRepo(repo, t.id)}
          >
            {t.name}
          </DropdownMenuItem>
        ))}
      </DropdownMenuSubContent>
    </DropdownMenuSub>
  )
}

function RepoTileMenu({ repo, besideStar }: { repo: Repo; besideStar: boolean }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <button
            type="button"
            aria-label={`${repo.name} options`}
            onClick={(e) => e.stopPropagation()}
            className={cn(
              'pointer-events-auto absolute flex items-center justify-center text-muted-foreground opacity-0 outline-none transition-[opacity,color] hover:text-foreground focus-ring data-popup-open:text-foreground data-popup-open:opacity-100 [&_svg]:size-3.5',
              TILE_CORNER_BUTTON,
              besideStar ? TILE_BESIDE_STAR : 'right-(--artifact-inset)'
            )}
          />
        }
      >
        <MoreHorizontal />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-52">
        <DropdownMenuItem
          onClick={() => platform.openExternal(`https://github.com/${repo.owner}/${repo.name}`)}
        >
          <ExternalLink />
          Open on GitHub
        </DropdownMenuItem>
        <MoveRepoItems repo={repo} />
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
