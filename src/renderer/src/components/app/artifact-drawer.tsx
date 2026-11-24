import { useState, type ReactNode } from 'react'
import { toast } from 'sonner'
import {
  ArrowUpRight,
  ChevronDown,
  ChevronRight,
  Download,
  Link2,
  MoreHorizontal
} from 'lucide-react'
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
  SheetTitle,
  useSetSheetLook,
  useSheetLook
} from '@/components/ui/sheet'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { ArtifactPreview } from '@/components/app/artifact-card'
import { DocReader } from '@/components/app/artifact-doc'
import { PersonAvatar } from '@/components/app/person'
import { SourceLogos } from '@/components/app/source-logo'
import { ToolLogo } from '@/components/app/tool-logo'
import { hostingOf, placeOfLink, sourceOfLink, withScheme } from '@/lib/artifact-sources'
import { errorText, fileText, updateArtifact } from '@/lib/data'
import { daysAgo, listWhen } from '@/lib/format'
import { useTasks, useWithdrawn } from '@/lib/work'
import { ME, change, firstName, type DocVersion } from '@/lib/workspace'
import { cn } from '@/lib/utils'
import {
  captionOf,
  copyArtifactLink,
  lookedWords,
  onItOf,
  openInTool,
  openLabel,
  savedByOf,
  savedWhen,
  stateOf,
  summaryOf,
  versionWhen
} from '@/app/artifact-model'
import { downloadDoc, isDoc, logosOf, useVersionText } from '@/app/artifact-doc'
import { DecisionRow } from '@/app/card'
import { peekSinceOf } from '@/app/caught-model'
import type { Thread } from '@/app/threads'
import type { Item } from '@/app/work'

// An artifact's drawer (Keller, Nov 23), kept calm: its name with the copy-link button in the top row, the picture,
// the name again with where it lives and the way into its tool, then one gray tray with who is on it now and what
// changed since you looked. The decisions behind it wait at the foot, folded. Nothing else: the work itself lives in
// its tool. Moving it to another thread, changing its link and removing it sit in the ⋯ menu.
// A doc kept in Whyspace (pasted, saved by an AI tool, or a .md upload) shows whole in its preview, and Open turns the
// drawer into the overlay with the doc in its column to read (Keller, Nov 23). Download keeps it as a .md file.
// Every version is kept: the tray says who saved the newest, and while reading, the version menu in the top row opens
// any older one.

// The top row's buttons, like the drawer's own corner buttons beside them (ui/sheet.tsx).
const BAR_BUTTON =
  'flex size-8 shrink-0 items-center justify-center rounded-settings-close text-muted-foreground outline-none transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring [&_svg]:size-4'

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
  const look = useSheetLook()
  const setLook = useSetSheetLook()
  const doc = isDoc(a)
  const reading = doc && look === 'overlay'
  const versions = doc ? (a.versions ?? []) : []
  // The version being read, when it isn't the newest; and whether the version menu is open.
  const [shown, setShown] = useState<number>()
  const [picking, setPicking] = useState(false)
  const older = shown !== versions[0]?.number ? versions.find((v) => v.number === shown) : undefined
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
        <span className="mr-1.5 flex">
          <SourceLogos sources={logosOf(a)} className="size-4" />
        </span>
        <span className="min-w-0 flex-1 truncate text-sm font-medium">{a.name}</span>
        {reading && versions.length > 0 && (
          <VersionMenu
            versions={versions}
            shown={older?.number ?? versions[0].number}
            onShow={(n) => setShown(n === versions[0].number ? undefined : n)}
            open={picking}
            onOpenChange={setPicking}
          />
        )}
        {doc && <DownloadButton artifact={a} version={reading ? older : undefined} />}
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

      {reading ? (
        <div className="min-h-0 flex-1 overflow-y-auto">
          <SheetColumn className="px-5">
            <SheetTitle className="sr-only">{a.name}</SheetTitle>
            <SheetDescription className="sr-only">{captionOf(a)}</SheetDescription>
            <DocReader artifact={a} version={older} onNewest={() => setShown(undefined)} />
          </SheetColumn>
        </div>
      ) : (
        <div className="min-h-0 flex-1 overflow-y-auto">
          <SheetColumn className="flex flex-col gap-5 px-5 pt-1 pb-6">
            <div data-artifact-drawer>
              <ArtifactPreview
                artifact={a}
                interactive
                className={doc ? 'h-(--artifact-drawer-doc-h)' : 'h-(--artifact-drawer-preview-h)'}
              />
            </div>

            <div className="flex items-start gap-4">
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <SheetTitle className="type-title">{a.name}</SheetTitle>
                <SheetDescription className="truncate text-xs">{captionOf(a)}</SheetDescription>
              </div>
              {open && (
                <Button
                  size="sm"
                  className="mt-1 shrink-0"
                  onClick={() => (doc ? setLook('overlay') : openInTool(a))}
                >
                  {open}
                  <ArrowUpRight />
                </Button>
              )}
            </div>

            <div className="flex flex-col gap-3">
              <div className="flex flex-col rounded-tray bg-tray">
                {on.length > 0 && <OnItNow artifact={a} />}
                {versions.length > 0 && <LastSaved version={versions[0]} />}
                <div className="flex items-start gap-3 px-4 py-3.5">
                  <PersonAvatar id={ME.id} agent className="mt-0.5 size-6 shrink-0" />
                  <div className="flex min-w-0 flex-col gap-0.5">
                    <span className="text-xs text-muted-foreground">{lookedWords(since)}</span>
                    <p className="text-sm">{summary ?? 'Nothing new since you looked.'}</p>
                  </div>
                </div>
              </div>
              {versions.length > 1 && (
                <button
                  type="button"
                  onClick={() => {
                    setLook('overlay')
                    setPicking(true)
                  }}
                  className="flex w-fit items-center gap-1 text-xs text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                >
                  See all {versions.length} versions
                  <ChevronRight className="size-3.5" />
                </button>
              )}
              {hostingOf(a) === 'connected' && a.url && (
                <button
                  type="button"
                  onClick={() => openInTool(a)}
                  className="flex w-fit items-center gap-1 text-xs text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                >
                  See every change in {a.source}
                  <ArrowUpRight className="size-3.5" />
                </button>
              )}
            </div>
          </SheetColumn>
        </div>
      )}

      {decisions.length > 0 && !reading && (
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

// Keeps a doc as a .md file: its text as it shows here (the version being read), or the file itself for an upload.
function DownloadButton({ artifact: a, version }: { artifact: Item; version?: DocVersion }) {
  const doc = useVersionText(a, version)
  const name = version ? `${a.name} v${version.number}` : a.name
  const save = () => {
    if (doc?.state === 'ready') return downloadDoc(name, doc.text)
    if (doc?.state === 'loading') return toast('It’s still loading. Try again in a moment.')
    if (a.file && !version)
      fileText(a.file).then(
        (text) => downloadDoc(name, text),
        (e) => toast.error(errorText(e))
      )
  }
  return (
    <BarButton label="Download" onClick={save}>
      <Download />
    </BarButton>
  )
}

// The tray's first line for a doc (Keller, Nov 23): who saved its newest version, through which AI tool, and when.
function LastSaved({ version: v }: { version: DocVersion }) {
  const now = new Date()
  return (
    <>
      <div className="flex items-center gap-2.5 px-4 py-3 text-sm">
        {v.by ? (
          <PersonAvatar id={v.by} className="size-6 shrink-0" />
        ) : (
          <span className="size-6 shrink-0" />
        )}
        <span className="min-w-0 flex-1 truncate">
          <span className="font-medium">{savedByOf(v)}</span> saved v{v.number}
        </span>
        <span className="flex shrink-0 items-center gap-1.5 text-xs text-muted-foreground">
          {v.tool && <ToolLogo tool={v.tool} className="size-3.5" />}
          {daysAgo(v.at, now) <= 0 ? `${savedWhen(v.at, now)} ago` : savedWhen(v.at, now)}
        </span>
      </div>
      <div className="mx-4 h-px bg-border" />
    </>
  )
}

// The version menu in the top row while reading (Keller, Nov 23): "v3 · Today", and every version with what changed,
// who saved it and when. The one being read is shaded.
function VersionMenu({
  versions,
  shown,
  onShow,
  open,
  onOpenChange
}: {
  versions: DocVersion[]
  shown: number
  onShow: (number: number) => void
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const current = versions.find((v) => v.number === shown) ?? versions[0]
  return (
    <DropdownMenu open={open} onOpenChange={onOpenChange}>
      <DropdownMenuTrigger
        render={<Button variant="outline" size="sm" className="mr-1 gap-1 px-2.5 font-normal" />}
      >
        v{current.number} · {daysAgo(current.at) <= 0 ? 'Today' : listWhen(current.at)}
        <ChevronDown className="size-3.5 text-muted-foreground" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-80 p-1.5">
        {versions.map((v) => (
          <DropdownMenuItem
            key={v.id}
            onClick={() => onShow(v.number)}
            data-current={v.number === current.number ? '' : undefined}
            className="items-start gap-3 rounded-card-inner px-3 py-2.5 data-current:bg-muted"
          >
            <span className="w-5 shrink-0 font-medium tabular-nums">v{v.number}</span>
            <span className="flex min-w-0 flex-col gap-0.5">
              <span className={cn(!v.note && 'text-muted-foreground')}>
                {v.note ?? (v.number === 1 ? 'First version.' : 'Saved without a note.')}
              </span>
              <span className="text-xs text-muted-foreground">
                {savedByOf(v)} · {versionWhen(v.at)}
              </span>
            </span>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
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
