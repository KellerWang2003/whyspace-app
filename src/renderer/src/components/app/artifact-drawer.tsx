import { useState, type ReactNode } from 'react'
import { ArrowUpRight, ChevronDown, Link2, MoreHorizontal } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import {
  Sheet,
  SheetColumn,
  SheetContent,
  SheetDescription,
  SheetTitle
} from '@/components/ui/sheet'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { ArtifactPreview } from '@/components/app/artifact-card'
import { PersonAvatar } from '@/components/app/person'
import { SourceLogo } from '@/components/app/source-logo'
import { ToolLogo } from '@/components/app/tool-logo'
import { hostingOf, placeOfLink, sourceOfLink, withScheme } from '@/lib/artifact-sources'
import { updateArtifact } from '@/lib/data'
import { useTasks, useWithdrawn } from '@/lib/work'
import { ME, change, firstName } from '@/lib/workspace'
import {
  captionOf,
  copyArtifactLink,
  lookedWords,
  onItOf,
  openInTool,
  openLabel,
  stateOf,
  summaryOf
} from '@/app/artifact-model'
import { DecisionRow } from '@/app/card'
import { peekSinceOf } from '@/app/caught-model'
import type { Thread } from '@/app/threads'
import type { Item } from '@/app/work'

// An artifact's drawer (Keller, Nov 23), kept calm: its name with the copy-link button in the top row, the picture,
// the name again with where it lives and the way into its tool, then one gray tray with who is on it now and what
// changed since you looked. The decisions behind it wait at the foot, folded. Nothing else: the work itself lives in
// its tool. Moving it to another thread, changing its link and removing it sit in the ⋯ menu.

// The top row's buttons, like the drawer's own corner buttons beside them (ui/sheet.tsx).
const BAR_BUTTON =
  'flex size-8 shrink-0 items-center justify-center rounded-settings-close text-muted-foreground outline-none transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring [&_svg]:size-4'

function BarButton({
  label,
  onClick,
  children
}: {
  label: string
  onClick: () => void
  children: ReactNode
}) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <button type="button" className={BAR_BUTTON} aria-label={label} onClick={onClick} />
        }
      >
        {children}
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  )
}

export type ArtifactDrawerProps = {
  artifact?: Item
  onClose: () => void
  // The project's threads, to move it to another one.
  threads?: Thread[]
  onMove?: (threadId: string) => void
  onRemove?: () => void
}

// The drawer from the right, with the overlay switch beside its X. It remembers its look and width.
export function ArtifactDrawer({ artifact, onClose, ...actions }: ArtifactDrawerProps) {
  return (
    <Sheet
      open={!!artifact}
      onOpenChange={(o) => {
        if (!o) onClose()
      }}
    >
      <SheetContent remember="artifact" className="w-full gap-0 sm:max-w-md">
        {artifact && <ArtifactDrawerBody key={artifact.id} artifact={artifact} {...actions} />}
      </SheetContent>
    </Sheet>
  )
}

export function ArtifactDrawerBody({
  artifact: a,
  threads = [],
  onMove,
  onRemove
}: Omit<ArtifactDrawerProps, 'artifact' | 'onClose'> & { artifact: Item }) {
  const tasks = useTasks()
  const withdrawn = useWithdrawn()
  const [editing, setEditing] = useState(false)
  const since = peekSinceOf(a.project)
  const decisions = stateOf(a, tasks).follows.filter((d) => !withdrawn(d))
  const on = onItOf(a)
  const summary = summaryOf(a, decisions, since)
  const open = openLabel(a)
  const movable = !!onMove && threads.length > 0
  const more = movable || !!a.url || !!onRemove

  return (
    <>
      <div className="flex h-(--drawer-bar-h) shrink-0 items-center gap-1 pr-(--drawer-corner-w) pl-5">
        <SourceLogo source={a.source} className="mr-1.5 size-4" />
        <span className="min-w-0 flex-1 truncate text-sm font-medium">{a.name}</span>
        <BarButton label="Copy link" onClick={() => copyArtifactLink(a)}>
          <Link2 />
        </BarButton>
        {more && (
          <DropdownMenu>
            <DropdownMenuTrigger
              render={<button type="button" className={BAR_BUTTON} aria-label="More" />}
            >
              <MoreHorizontal />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {movable && (
                <DropdownMenuSub>
                  <DropdownMenuSubTrigger>Move to thread</DropdownMenuSubTrigger>
                  <DropdownMenuSubContent>
                    {threads.map((t) => (
                      <DropdownMenuItem
                        key={t.id}
                        disabled={t.part === a.part}
                        onClick={() => onMove?.(t.part)}
                      >
                        {t.name}
                      </DropdownMenuItem>
                    ))}
                  </DropdownMenuSubContent>
                </DropdownMenuSub>
              )}
              {a.url && (
                <DropdownMenuItem onClick={() => setEditing(true)}>Edit link</DropdownMenuItem>
              )}
              {onRemove && (
                <>
                  {(movable || a.url) && <DropdownMenuSeparator />}
                  <DropdownMenuItem variant="destructive" onClick={onRemove}>
                    Remove from Whyspace
                  </DropdownMenuItem>
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        <SheetColumn className="flex flex-col gap-5 px-5 pt-1 pb-6">
          <div data-artifact-drawer>
            <ArtifactPreview artifact={a} interactive className="h-(--artifact-drawer-preview-h)" />
          </div>

          <div className="flex items-start gap-4">
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <SheetTitle className="type-title">{a.name}</SheetTitle>
              <SheetDescription className="truncate text-xs">{captionOf(a)}</SheetDescription>
            </div>
            {open && (
              <Button size="sm" className="mt-1 shrink-0" onClick={() => openInTool(a)}>
                {open}
                <ArrowUpRight />
              </Button>
            )}
          </div>

          <div className="flex flex-col gap-3">
            <div className="flex flex-col rounded-tray bg-tray">
              {on.length > 0 && <OnItNow artifact={a} />}
              <div className="flex items-start gap-3 px-4 py-3.5">
                <PersonAvatar id={ME.id} agent className="mt-0.5 size-6 shrink-0" />
                <div className="flex min-w-0 flex-col gap-0.5">
                  <span className="text-xs text-muted-foreground">{lookedWords(since)}</span>
                  <p className="text-sm">{summary ?? 'Nothing new since you looked.'}</p>
                </div>
              </div>
            </div>
            {hostingOf(a) === 'connected' && a.url && (
              <button
                type="button"
                onClick={() => openInTool(a)}
                className="flex w-fit items-center gap-1 text-xs text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
              >
                See every change in {a.source}
                <ArrowUpRight className="size-3.5" />
              </button>
            )}
          </div>
        </SheetColumn>
      </div>

      {decisions.length > 0 && (
        <Collapsible className="shrink-0 border-t">
          <SheetColumn>
            <CollapsibleTrigger className="group flex h-12 w-full items-center gap-2 px-5 text-left text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset">
              <span className="font-medium">Decisions behind it</span>
              <span className="text-muted-foreground tabular-nums">{decisions.length}</span>
              <ChevronDown className="ml-auto size-4 text-muted-foreground transition-transform group-data-panel-open:rotate-180" />
            </CollapsibleTrigger>
            <CollapsibleContent>
              <ul className="flex max-h-80 flex-col gap-3 overflow-y-auto px-5 pb-5 text-sm">
                {decisions.map((d) => (
                  <DecisionRow key={d.id} decision={d} />
                ))}
              </ul>
            </CollapsibleContent>
          </SheetColumn>
        </Collapsible>
      )}

      <EditLinkDialog artifact={a} open={editing} onOpenChange={setEditing} />
    </>
  )
}

// Who is in it right now, from the activity rows: one line each, with their face, and the tool and how long at the
// right (Keller, Nov 23, Who's on what: the side column shows the same faces on the artifact).
function OnItNow({ artifact }: { artifact: Item }) {
  const on = onItOf(artifact)
  const people = [...new Set(on.map((x) => x.who))].map((who) => on.find((x) => x.who === who)!)
  return (
    <>
      <ul className="flex flex-col px-4">
        {people.map((x) => (
          <li
            key={x.who}
            className="flex items-center gap-2.5 border-b py-3 text-sm last:border-b-0"
          >
            <PersonAvatar
              id={x.who}
              className="size-6 shrink-0 ring-2 ring-foreground ring-offset-1 ring-offset-tray"
            />
            <span className="min-w-0 flex-1 truncate font-medium">
              {x.who === ME.id ? 'You' : firstName(x.who)}
            </span>
            <span className="flex shrink-0 items-center gap-1.5 text-xs text-muted-foreground">
              {x.tool && <ToolLogo tool={x.tool} className="size-3.5" />}
              {[x.tool, x.since].filter(Boolean).join(' · ')}
            </span>
          </li>
        ))}
      </ul>
      <div className="mx-4 h-px bg-border" />
    </>
  )
}

function EditLinkDialog({
  artifact: a,
  open,
  onOpenChange
}: {
  artifact: Item
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const [url, setUrl] = useState(a.url ?? '')
  const host = placeOfLink(url.trim())
  const save = () => {
    const next = withScheme(url.trim())
    void change(
      () =>
        updateArtifact(a.id, {
          url: next,
          location: placeOfLink(next).slice(0, 120),
          source: sourceOfLink(next, a.kind)
        }),
      'Link changed'
    )
    onOpenChange(false)
  }
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Edit link</DialogTitle>
        </DialogHeader>
        <form
          onSubmit={(e) => {
            e.preventDefault()
            if (host) save()
          }}
          className="space-y-4"
        >
          <Input autoFocus value={url} onChange={(e) => setUrl(e.target.value)} aria-label="Link" />
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={!host}>
              Save
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
