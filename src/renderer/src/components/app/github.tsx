import {
  ChevronRight,
  ExternalLink,
  GitBranch,
  GitMerge,
  GitPullRequest,
  GitPullRequestClosed,
  GitPullRequestDraft,
  Loader2,
  MoreHorizontal
} from 'lucide-react'
import { useState } from 'react'
import {
  ArtifactThumb,
  ROW_MENU_BUTTON,
  RowBody,
  RowMeta,
  listCard
} from '@/components/app/artifact-card'
import { PersonAvatar } from '@/components/app/person'
import { SourceLogo } from '@/components/app/source-logo'
import { WhyspaceIcon } from '@/components/brand/logo'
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
const SHOWN = 3

// A linked repo in its own card among the artifacts (Keller, Dec 5, one card system): the repo as a row with its code
// page, GitHub's mark, how many are open, who did the newest thing and when, then a hairline and its pull requests and
// branches, three and then "Show N more". It holds the ones still going, or the newest few done when nothing is;
// `everything` lists the done ones too, under the going ones. A repo with nothing from GitHub yet doesn't open.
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
  const [more, setMore] = useState(false)
  const going = work.filter(isActive)
  const done = work.filter((w) => !isActive(w))
  const all = everything ? [...going, ...done] : going.length ? going : done.slice(0, SHOWN)
  const shown = more ? all : all.slice(0, SHOWN)
  const newest = work[0]
  const head = (
    <RowBody
      pic={<CodeThumb name={repo.name} />}
      mark={<GitHubMark className="size-3.5" />}
      name={repo.name}
      meta={
        <RowMeta
          text={
            newest
              ? `${going.length ? `${going.length} open` : 'Nothing open'} · ${nameOf(lastBy(newest))} ${DID[newest.last_action] ?? 'pushed'}`
              : 'Nothing from GitHub yet'
          }
          time={newest ? sinceLabel(newest.last_at) : undefined}
        />
      }
      trail={
        newest ? (
          <ChevronRight
            className={cn('size-4 text-muted-foreground transition-transform', open && 'rotate-90')}
          />
        ) : (
          <span aria-hidden className="size-4" />
        )
      }
      action={
        newest ? (
          <CollapsibleTrigger
            aria-label={repo.name}
            className="absolute inset-0 rounded-artifact-preview outline-none focus-ring"
          />
        ) : undefined
      }
      className={cn(!newest && 'hover:bg-transparent')}
    />
  )
  if (!newest) return <div className={cn(listCard, className)}>{head}</div>
  return (
    <Collapsible open={open} onOpenChange={onOpenChange} className={cn(listCard, className)}>
      {head}
      <CollapsibleContent>
        <div className="mx-2 mt-1 mb-0.5 h-px bg-border" />
        <ul className="flex flex-col">
          {shown.map((w) => (
            <li key={w.id}>
              <WorkRow work={w} threads={threads} inRepo />
            </li>
          ))}
        </ul>
        {all.length > shown.length && (
          <button
            type="button"
            onClick={() => setMore(true)}
            className={cn(
              'flex w-full rounded-artifact-preview py-2 text-left text-xs text-muted-foreground outline-none hover:text-foreground focus-ring',
              REPO_INSET
            )}
          >
            Show {all.length - shown.length} more
          </button>
        )}
      </CollapsibleContent>
    </Collapsible>
  )
}

// A repo just linked, in its card while its pull requests come in.
export function RepoBringing({ name, className }: { name: string; className?: string }) {
  return (
    <div className={cn(listCard, className)} role="status">
      <RowBody
        pic={<CodeThumb name={name} />}
        mark={<GitHubMark className="size-3.5" />}
        name={name}
        meta={
          <RowMeta
            icon={<Loader2 className="size-3 shrink-0 animate-spin" />}
            text="Bringing in pull requests"
          />
        }
        trail={<span aria-hidden className="size-4" />}
        className="hover:bg-transparent"
      />
    </div>
  )
}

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
