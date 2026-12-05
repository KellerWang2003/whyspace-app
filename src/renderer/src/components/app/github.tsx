import {
  ChevronRight,
  ExternalLink,
  GitBranch,
  GitMerge,
  GitPullRequest,
  GitPullRequestClosed,
  GitPullRequestDraft,
  MoreHorizontal
} from 'lucide-react'
import { PersonAvatar } from '@/components/app/person'
import { SourceLogo } from '@/components/app/source-logo'
import { WhyspaceIcon } from '@/components/brand/logo'
import { Button } from '@/components/ui/button'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { sinceLabel } from '@/lib/format'
import { platform } from '@/lib/platform'
import { cn } from '@/lib/utils'
import { THREADS } from '@/lib/workspace'
import {
  isActive,
  lastBy,
  moveWork,
  nameOf,
  type Repo,
  type Work,
  type WorkState
} from '@/app/github-model'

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

export function WorkStateMark({ state, className }: { state: string; className?: string }) {
  const s = (state in STATE_WORD ? state : 'open') as WorkState
  const Icon = STATE_ICON[s]
  return (
    <span className={cn('inline-flex shrink-0 items-center gap-1', className)}>
      <Icon className="size-3.5" />
      {STATE_WORD[s]}
    </span>
  )
}

// A small paper page with lines of code on it, where an artifact row has its picture. (The artifact
// cards overhaul draws every category's page; this one becomes its code page then.)
export function CodeThumb({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        'relative flex h-10 w-14 shrink-0 overflow-hidden rounded-picture border bg-tray',
        className
      )}
    >
      <span className="absolute inset-x-2 top-2 bottom-0 flex flex-col gap-1 rounded-t-sm bg-paper px-1.5 pt-1.5">
        <span className="h-0.5 w-3/5 rounded-full bg-muted-foreground/40" />
        <span className="ml-2 h-0.5 w-2/5 rounded-full bg-muted-foreground/40" />
        <span className="h-0.5 w-3/4 rounded-full bg-muted-foreground/40" />
      </span>
    </span>
  )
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

// A pull request or branch as a row, the way an artifact row reads: its paper page, its name with
// GitHub's mark, then one line of where it stands, who did the newest thing and when. The menu
// puts it on a thread or takes it off one; it shows on hover, in place of the time. Inside a repo
// row the repo already shows its picture and GitHub's mark, so the rows are only their two lines
// of text (Keller, Dec 5, picked B: less noise).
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
    <div
      className={cn(
        'group/work relative flex w-full min-w-0 items-center gap-3 rounded-card-inner px-2 py-1.5 hover:bg-muted',
        className
      )}
    >
      <button
        type="button"
        onClick={open}
        className="flex min-w-0 flex-1 items-center gap-3 text-left outline-none"
      >
        {!inRepo && <CodeThumb />}
        <span className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="flex min-w-0 items-center gap-1.5">
            <span className="truncate text-sm font-medium">{work.title}</span>
            {!inRepo && <GitHubMark className="size-3.5 shrink-0" />}
          </span>
          <span className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
            <WorkStateMark state={work.state} className="text-foreground" />
            <span>·</span>
            <span className="truncate">
              {work.number ? `#${work.number} · ` : ''}
              {nameOf(by)}
            </span>
            <span
              className={cn(
                'ml-auto shrink-0 tabular-nums',
                threads &&
                  'group-has-focus-visible/work:invisible group-hover/work:invisible group-has-data-popup-open/work:invisible'
              )}
            >
              {sinceLabel(work.last_at)}
            </span>
          </span>
        </span>
      </button>
      {threads && (
        <span className="absolute right-2 bottom-1">
          <WorkMenu work={work} />
        </span>
      )}
    </div>
  )
}

// What someone did last, said after their name: "Keller pushed", "@kelly-k opened a pull request".
const DID: Record<string, string> = {
  opened: 'opened a pull request',
  reopened: 'reopened one',
  pushed: 'pushed',
  merged: 'merged one',
  closed: 'closed one',
  ready: 'marked one ready',
  draft: 'made one a draft',
  reviewed: 'reviewed one',
  approved: 'approved one',
  changes: 'asked for changes'
}

// A linked repo as one row among the artifacts (Keller, Dec 5, picked C): its paper page, its name
// with GitHub's mark, how many pull requests and branches are open, who did the newest thing and
// when. It opens to the ones still going, or the newest few done when nothing is; `everything`
// lists the done ones too, under the going ones. A repo with nothing from GitHub yet doesn't open.
export function RepoRow({
  repo,
  work,
  open,
  onOpenChange,
  everything = false,
  threads = false,
  className
}: {
  repo: Repo
  // Its pull requests and branches, newest first.
  work: Work[]
  open: boolean
  onOpenChange: (open: boolean) => void
  everything?: boolean
  // The rows' menu with the project's threads.
  threads?: boolean
  className?: string
}) {
  const going = work.filter(isActive)
  const done = work.filter((w) => !isActive(w))
  const shown = everything ? [...going, ...done] : going.length ? going : done.slice(0, 3)
  const newest = work[0]
  const face = (
    <>
      <CodeThumb />
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="flex min-w-0 items-center gap-1.5">
          <span className="truncate text-sm font-medium">{repo.name}</span>
          <GitHubMark className="size-3.5 shrink-0" />
        </span>
        <span className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
          <span className="truncate">
            {newest
              ? `${going.length ? `${going.length} open` : 'Nothing open'} · ${nameOf(lastBy(newest))} ${DID[newest.last_action] ?? 'pushed'}`
              : 'Nothing from GitHub yet'}
          </span>
          {newest && (
            <span className="ml-auto shrink-0 tabular-nums">{sinceLabel(newest.last_at)}</span>
          )}
        </span>
      </span>
    </>
  )
  if (!newest)
    return (
      <div className={cn('flex w-full min-w-0 items-center gap-3 px-3 py-2', className)}>
        {face}
        <span aria-hidden className="size-4 shrink-0" />
      </div>
    )
  return (
    <Collapsible open={open} onOpenChange={onOpenChange} className={className}>
      <CollapsibleTrigger className="flex w-full min-w-0 items-center gap-3 rounded-card-inner px-3 py-2 text-left outline-none hover:bg-muted focus-ring">
        {face}
        <ChevronRight
          className={cn(
            'size-4 shrink-0 text-muted-foreground transition-transform',
            open && 'rotate-90'
          )}
        />
      </CollapsibleTrigger>
      <CollapsibleContent>
        <ul className="mt-0.5 ml-6 flex flex-col gap-0.5 border-l pl-1">
          {shown.map((w) => (
            <li key={w.id}>
              <WorkRow work={w} threads={threads} inRepo className="px-2 py-2" />
            </li>
          ))}
        </ul>
      </CollapsibleContent>
    </Collapsible>
  )
}

function WorkMenu({ work }: { work: Work }) {
  const threads = (THREADS[work.project_id] ?? []).filter((t) => !t.archived)
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="ghost"
            size="icon-xs"
            className="text-muted-foreground opacity-0 group-has-focus-visible/work:opacity-100 group-hover/work:opacity-100 data-popup-open:opacity-100"
            aria-label={`More for ${work.title}`}
          />
        }
      >
        <MoreHorizontal className="size-4" />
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
