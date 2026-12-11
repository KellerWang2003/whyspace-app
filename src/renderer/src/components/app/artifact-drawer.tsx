import { lazy, Suspense, useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { toast } from 'sonner'
import {
  Archive,
  ArchiveRestore,
  ArrowRight,
  ArrowUpRight,
  ChevronDown,
  ChevronRight,
  Download,
  Link2,
  Maximize2,
  Minimize2,
  MoreHorizontal,
  PanelRight,
  Pencil,
  X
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
  SheetClose,
  SheetColumn,
  SheetContent,
  SheetDescription,
  SheetTitle
} from '@/components/ui/sheet'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { ArtifactPreview, ArtifactStatusBadge } from '@/components/app/artifact-card'
import { BuiltFromLine, BuiltFromMenu, useBuiltFromOptions } from '@/components/app/built-from'
import { DocReader, VersionFace } from '@/components/app/artifact-doc'
import { Markdown } from '@/components/app/markdown'
import { OutOfDateCard } from '@/components/app/out-of-date-card'
import { PersonAvatar } from '@/components/app/person'
import { ProjectMark } from '@/components/app/project-mark'
import { SourceLogos } from '@/components/app/source-logo'
import { ToolLogo } from '@/components/app/tool-logo'
import { hostingOf, placeOfLink, sourceOfLink, withScheme } from '@/lib/artifact-sources'
import { NewerVersion, errorText, fileText, saveDocText, updateArtifact } from '@/lib/data'
import { agoLabel, clockLabel, daysAgo, formatDate, listWhen } from '@/lib/format'
import { useTasks, useWithdrawn } from '@/lib/work'
import { ME, change, firstName, loadWorkspace, threadById, type DocVersion } from '@/lib/workspace'
import { cn } from '@/lib/utils'
import {
  captionOf,
  copyArtifactLink,
  lookedWords,
  onItOf,
  openInTool,
  openLabel,
  savedByOf,
  stateOf,
  summaryOf
} from '@/app/artifact-model'
import { canEdit, downloadDoc, isDoc, logosOf, useVersionText } from '@/app/artifact-doc'
import { DecisionRow } from '@/app/card'
import { driveAppOf, driveCaption, drivePillOf } from '@/app/drive-files'
import { lookAtDrive } from '@/app/drive-model'
import { peekSinceOf } from '@/app/caught-model'
import { pigmentOf } from '@/app/hifi-model'
import { ThreadIcon } from '@/app/thread-ui'
import type { Thread } from '@/app/threads'
import { archivedLine } from '@/app/card-model'
import { projectNameOf, restoreArtifact, type Item } from '@/app/work'

// The doc editor is the heaviest thing in the app (Tiptap), and only an open doc needs it. So it arrives
// when the first doc opens, not with the app, and the doc shows as plain reading for the moment that takes.
const DocEditor = lazy(() =>
  import('@/components/app/doc-editor').then((m) => ({ default: m.DocEditor }))
)

// An artifact, opened (Keller, Nov 24): always an overlay in the middle of the window, never a drawer, or full screen
// over the whole page beside the nav. The top row says where it is, like a page's bar (project › thread › the
// artifact with its logos), and holds ⋯, the versions panel's button, full screen and the X.
// - A doc kept in Whyspace fills the overlay's column, and you just type in it, like Notion. One sitting is one new
//   version: it saves when you close it, leave the app, open another version, or stop typing for a minute. If someone
//   saved a newer version meanwhile, nothing is written over it, and you pick whose to keep.
// - The panel on the right lists every version, who saved it through which AI tool and when, newest first, by day,
//   with a dot on the ones since you looked. Opening an older one shades what it added, with Restore and the way back.
//   The decisions behind it are the panel's second tab.
// - Anything else (a Figma file, a repo, an upload) shows its picture, the way into its tool, who is on it now and
//   what changed since you looked, with the decisions behind it folded at the foot.
// - Under its name, what it was built from, each a link that opens it where it lives (components/app/built-from.tsx).
// ⋯ holds Copy link, Download, Move to thread, Built from, Edit link and Remove.

// The top row's buttons, the size and inset of Settings' close button.
const BAR_BUTTON =
  'flex size-8 shrink-0 items-center justify-center rounded-settings-close text-muted-foreground outline-none transition-colors hover:bg-muted hover:text-foreground focus-ring data-on:bg-muted data-on:text-foreground data-popup-open:bg-muted data-popup-open:text-foreground [&_svg]:size-4'

function BarButton({
  label,
  on,
  onClick,
  children
}: {
  label: string
  on?: boolean
  onClick: () => void
  children: ReactNode
}) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <button
            type="button"
            className={BAR_BUTTON}
            aria-label={label}
            aria-pressed={on}
            data-on={on ? '' : undefined}
            onClick={onClick}
          />
        }
      >
        {children}
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  )
}

// A choice that's yours on this computer only, like the panel being open (browser storage; it still works when blocked).
function useKept(key: string): [boolean, (on: boolean) => void] {
  const [on, setOn] = useState(() => {
    try {
      return localStorage.getItem(key) === '1'
    } catch {
      return false
    }
  })
  const set = useCallback(
    (next: boolean) => {
      setOn(next)
      try {
        localStorage.setItem(key, next ? '1' : '0')
      } catch {
        /* storage blocked: it still changes for now */
      }
    },
    [key]
  )
  return [on, set]
}

export type ArtifactDrawerProps = {
  artifact?: Item
  onClose: () => void
  // The project's threads, to move it to another one.
  threads?: Thread[]
  onMove?: (threadId: string) => void
  // Archive it (Keller, Dec 6): it leaves every list, so the overlay closes with it.
  onArchive?: () => void
}

// The overlay. It remembers, on this computer, whether you last had the panel open and whether it was full screen.
export function ArtifactDrawer({ artifact, onClose, ...actions }: ArtifactDrawerProps) {
  const [panel, setPanel] = useKept('whyspace.artifact-panel')
  const [full, setFull] = useKept('whyspace.artifact-full')
  const doc = !!artifact && isDoc(artifact)
  return (
    <Sheet
      open={!!artifact}
      // Full screen leaves the nav free: going somewhere else closes it.
      modal={!full}
      onOpenChange={(o) => {
        if (!o) onClose()
      }}
    >
      <SheetContent
        look="overlay"
        wide={doc && panel}
        full={full}
        showCloseButton={false}
        className="w-full gap-0"
      >
        {artifact && (
          <ArtifactDrawerBody
            key={artifact.id}
            artifact={artifact}
            panel={doc && panel}
            onPanel={setPanel}
            full={full}
            onFull={setFull}
            onLeave={onClose}
            {...actions}
          />
        )}
      </SheetContent>
    </Sheet>
  )
}

export function ArtifactDrawerBody({
  artifact: a,
  threads = [],
  onMove,
  onArchive,
  panel = false,
  onPanel,
  full = false,
  onFull,
  onLeave
}: Omit<ArtifactDrawerProps, 'artifact' | 'onClose'> & {
  artifact: Item
  panel?: boolean
  onPanel?: (open: boolean) => void
  full?: boolean
  onFull?: (full: boolean) => void
  onLeave?: () => void
}) {
  const withdrawn = useWithdrawn()
  const tasks = useTasks()
  const [editing, setEditing] = useState(false)
  const doc = isDoc(a)
  // An archived one stays as it was until someone restores it (the database turns changes away).
  const archived = !!a.archivedAt
  const editable = canEdit(a) && !archived
  const versions = doc ? (a.versions ?? []) : []
  const newest = versions[0]
  // The older version being read, if any.
  const [shown, setShown] = useState<number>()
  const older =
    shown != null && shown !== newest?.number ? versions.find((v) => v.number === shown) : undefined
  const draft = useDocDraft(a, editable)
  const state = stateOf(a, tasks)
  const decisions = state.follows.filter((d) => !withdrawn(d))
  // Decisions it still says something else than, as Whyspace read it (components/app/out-of-date-card.tsx).
  const behind = state.behind.filter((b) => !withdrawn(b.decision))
  const movable = !!onMove && threads.length > 0 && !archived
  const options = useBuiltFromOptions(a)
  const sources = archived ? [] : options

  const show = (n?: number) => {
    // Leaving what you typed saves it first, as its own version.
    if (n != null && n !== newest?.number) void draft.save()
    setShown(n == null || n === newest?.number ? undefined : n)
  }
  const restore = (text: string) => {
    if (!newest) return
    void change(
      () => saveDocText(a.id, text, newest.number),
      `Restored as v${newest.number + 1}`
    ).then((ok) => {
      if (ok) {
        setShown(undefined)
        draft.reload()
      }
    })
  }

  return (
    <>
      <SheetTitle className="sr-only">{a.name}</SheetTitle>
      <SheetDescription className="sr-only">{captionOf(a)}</SheetDescription>
      <div className="flex h-(--drawer-bar-h) shrink-0 items-center gap-1 pr-(--settings-close-inset) pl-5">
        <Crumbs artifact={a} onLeave={onLeave} />
        <span className="flex-1" />
        <DropdownMenu>
          <DropdownMenuTrigger
            render={<button type="button" className={BAR_BUTTON} aria-label="More" />}
          >
            <MoreHorizontal />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56">
            <DropdownMenuItem onClick={() => copyArtifactLink(a)}>
              <Link2 />
              Copy link
            </DropdownMenuItem>
            {doc && <DownloadItem artifact={a} version={older} draft={draft.text} />}
            {(movable || sources.length > 0 || (a.url && !archived && !a.drive)) && (
              <DropdownMenuSeparator />
            )}
            {movable && (
              <DropdownMenuSub>
                <DropdownMenuSubTrigger>
                  <ArrowRight />
                  Move to thread
                </DropdownMenuSubTrigger>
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
            {sources.length > 0 && <BuiltFromMenu artifact={a} options={sources} />}
            {a.url && !archived && !a.drive && (
              <DropdownMenuItem onClick={() => setEditing(true)}>
                <Pencil />
                Edit link
              </DropdownMenuItem>
            )}
            {archived ? (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={() => void restoreArtifact(a)}>
                  <ArchiveRestore />
                  Restore
                </DropdownMenuItem>
              </>
            ) : (
              onArchive && (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem variant="destructive" onClick={onArchive}>
                    <Archive />
                    Archive
                  </DropdownMenuItem>
                </>
              )
            )}
          </DropdownMenuContent>
        </DropdownMenu>
        {doc && onPanel && (
          <BarButton
            label={panel ? 'Hide versions' : 'Show versions'}
            on={panel}
            onClick={() => onPanel(!panel)}
          >
            <PanelRight />
          </BarButton>
        )}
        {onFull && (
          <BarButton
            label={full ? 'Exit full screen' : 'Full screen'}
            onClick={() => onFull(!full)}
          >
            {full ? <Minimize2 /> : <Maximize2 />}
          </BarButton>
        )}
        <Tooltip>
          <TooltipTrigger render={<SheetClose className={BAR_BUTTON} aria-label="Close" />}>
            <X />
          </TooltipTrigger>
          <TooltipContent>Close</TooltipContent>
        </Tooltip>
      </div>

      {/* Archived: who and when, and Restore, like an archived thread's note. */}
      {archived && (
        <SheetColumn className="shrink-0 px-5 pt-2 pb-2">
          <div className="flex items-center gap-3 rounded-lg border border-dashed px-4 py-2.5 text-sm">
            <Archive className="size-4 shrink-0 text-muted-foreground" />
            <span className="min-w-0 flex-1 truncate">{archivedLine(a)}</span>
            <Button size="sm" variant="outline" onClick={() => void restoreArtifact(a)}>
              <ArchiveRestore />
              Restore
            </Button>
          </div>
        </SheetColumn>
      )}

      <div className="flex min-h-0 flex-1">
        <div className="min-h-0 min-w-0 flex-1 overflow-y-auto">
          {doc ? (
            <SheetColumn className="px-5">
              {older || !editable ? (
                <DocReader
                  artifact={a}
                  version={older}
                  onNewest={older && (() => setShown(undefined))}
                  onRestore={older && editable ? restore : undefined}
                >
                  <BuiltFromLine artifact={a} className="mb-4" />
                </DocReader>
              ) : (
                <article className="flex flex-col pt-4 pb-16">
                  {draft.conflict != null && (
                    <NewerBanner
                      version={versions.find((v) => v.number === draft.conflict)}
                      number={draft.conflict}
                      onTheirs={draft.discard}
                      onMine={draft.keepMine}
                    />
                  )}
                  <OutOfDateCard
                    artifactId={a.id}
                    behind={behind}
                    before={draft.save}
                    after={draft.reload}
                  />
                  {!/^\s*#\s/.test(draft.text) && <h1 className="mb-3 type-title">{a.name}</h1>}
                  <BuiltFromLine artifact={a} className="mb-4" />
                  <Suspense fallback={<Markdown text={draft.text} />}>
                    <DocEditor key={draft.key} text={draft.text} onText={draft.onText} />
                  </Suspense>
                </article>
              )}
            </SheetColumn>
          ) : a.drive ? (
            <DriveBody artifact={a} onArchive={archived ? undefined : onArchive} />
          ) : (
            <LinkBody artifact={a} />
          )}
        </div>
        {doc && panel && (
          <ArtifactPanel
            artifact={a}
            versions={versions}
            shown={older?.number ?? newest?.number}
            editing={draft.dirty}
            onShow={show}
            decisions={decisions}
          />
        )}
      </div>

      {!doc && decisions.length > 0 && (
        <Collapsible className="shrink-0 border-t">
          <SheetColumn>
            <CollapsibleTrigger className="group flex h-12 w-full items-center gap-2 px-5 text-left text-sm outline-none focus-ring">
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

// Where it is, like a page's bar (app/content-bar.tsx): the project, its thread, then the artifact with its logos.
// The project and thread go there and close it.
function Crumbs({ artifact: a, onLeave }: { artifact: Item; onLeave?: () => void }) {
  const thread = a.part ? threadById(a.part) : undefined
  const link =
    'flex min-w-0 items-center gap-1.5 rounded-md px-1 text-muted-foreground outline-none hover:text-foreground focus-ring'
  const sep = <ChevronRight aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
  return (
    <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-1.5 text-sm">
      <a href={`#/p/${a.project}/home`} onClick={onLeave} className={cn(link, 'shrink-0')}>
        <ProjectMark project={a.project} look="tile" className="size-5" />
        <span className="truncate">{projectNameOf(a.project)}</span>
      </a>
      {thread && (
        <>
          {sep}
          <a
            href={`#/p/${a.project}/t/${thread.id}`}
            onClick={onLeave}
            className={cn(link, 'shrink')}
          >
            <ThreadIcon thread={thread} style={{ color: pigmentOf(thread) }} />
            <span className="truncate">{thread.name}</span>
          </a>
        </>
      )}
      {sep}
      <span aria-current="page" className="flex min-w-0 items-center gap-1.5 px-1">
        <SourceLogos sources={logosOf(a)} className="size-4" />
        <span className="truncate">{a.name}</span>
      </span>
    </nav>
  )
}

// ---- Typing in a doc --------------------------------------------------------------------------------------------

// What you typed and haven't saved yet, kept in this browser too, so it comes back if the app closes first.
type Draft = { base: number; text: string }
const DRAFT = 'whyspace.doc-draft.'
const readDraft = (id: string): Draft | undefined => {
  try {
    const d = JSON.parse(localStorage.getItem(DRAFT + id) ?? 'null') as Draft | null
    return d && typeof d.text === 'string' && typeof d.base === 'number' ? d : undefined
  } catch {
    return undefined
  }
}
const keepDraft = (id: string, d?: Draft) => {
  try {
    if (d) localStorage.setItem(DRAFT + id, JSON.stringify(d))
    else localStorage.removeItem(DRAFT + id)
  } catch {
    /* storage blocked: it still saves when you close it */
  }
}

// A minute without typing ends a sitting.
const QUIET_MS = 60_000

// One sitting's typing, saved as one new version. `base` is the version you started from: a save checks no one saved a
// newer one since, and when someone did, `conflict` says which, until you keep theirs or yours.
function useDocDraft(a: Item, editable: boolean) {
  const newest = a.versions?.[0]?.number ?? 0
  const [draft, setDraft] = useState<Draft | undefined>(() =>
    editable ? readDraft(a.id) : undefined
  )
  const latest = useRef(draft)
  // A draft from last time that someone has saved over since asks at once.
  const [conflict, setConflict] = useState<number | undefined>(() =>
    draft && draft.base < newest ? newest : undefined
  )
  const [key, setKey] = useState(0)
  const timer = useRef<number | undefined>(undefined)
  // Whether the editor opened on the saved text, with nothing saved since: typing it back to that is no change.
  const asSaved = useRef(!draft)

  const save = useCallback(
    async (over?: number) => {
      window.clearTimeout(timer.current)
      const d = latest.current
      if (!d) return
      // Keeping yours over a newer version saves it on top of that one.
      const base = over ?? d.base
      try {
        const saved = await saveDocText(a.id, d.text, base)
        if (latest.current === d) {
          latest.current = undefined
          setDraft(undefined)
          keepDraft(a.id)
        } else if (latest.current && saved != null) {
          // Typing went on while it saved: that goes on top of the version just saved.
          latest.current = { ...latest.current, base: saved }
          keepDraft(a.id, latest.current)
        }
        setConflict(undefined)
        // Typed and then put back as it was: nothing to keep.
        if (saved == null) return
        asSaved.current = false
        toast(`Saved as v${saved}`)
        await loadWorkspace()
      } catch (e) {
        if (e instanceof NewerVersion) {
          setConflict(e.newest)
          await loadWorkspace().catch(() => undefined)
        } else toast.error(errorText(e))
      }
    },
    [a.id]
  )

  const onText = useCallback(
    (text: string, asOpened: boolean) => {
      if (asOpened && asSaved.current) {
        window.clearTimeout(timer.current)
        latest.current = undefined
        setDraft(undefined)
        keepDraft(a.id)
        return
      }
      const d = { base: latest.current?.base ?? newest, text }
      latest.current = d
      setDraft(d)
      keepDraft(a.id, d)
      window.clearTimeout(timer.current)
      timer.current = window.setTimeout(() => void save(), QUIET_MS)
    },
    [a.id, newest, save]
  )

  // Closing it, or leaving the app, ends the sitting.
  useEffect(() => {
    const hidden = () => {
      if (document.visibilityState === 'hidden') void save()
    }
    document.addEventListener('visibilitychange', hidden)
    return () => {
      document.removeEventListener('visibilitychange', hidden)
      void save()
    }
  }, [save])

  // Starts again from the saved text: after keeping theirs, or restoring an older version.
  const reload = () => {
    window.clearTimeout(timer.current)
    latest.current = undefined
    asSaved.current = true
    setDraft(undefined)
    keepDraft(a.id)
    setConflict(undefined)
    setKey((k) => k + 1)
  }

  return {
    text: draft?.text ?? a.text ?? '',
    dirty: !!draft,
    conflict: conflict != null && draft ? conflict : undefined,
    key,
    onText,
    save: () => save(),
    keepMine: () => {
      if (conflict != null) void save(conflict)
    },
    discard: reload,
    reload
  }
}

// Someone saved a newer version while you typed. Theirs stays a version either way.
export function NewerBanner({
  version,
  number,
  onTheirs,
  onMine
}: {
  version?: DocVersion
  number: number
  onTheirs: () => void
  onMine: () => void
}) {
  return (
    <div className="mb-6 flex items-center gap-3 rounded-tray bg-tray py-2 pr-2 pl-3">
      {version && <VersionFace version={version} on="tray" />}
      <p className="min-w-0 flex-1 text-sm">
        {version ? savedByOf(version) : 'Someone'} saved v{number} while you were typing.
      </p>
      <Button size="sm" variant="ghost" className="shrink-0" onClick={onTheirs}>
        Use theirs
      </Button>
      <Button size="sm" variant="outline" className="shrink-0" onClick={onMine}>
        Keep mine
      </Button>
    </div>
  )
}

// Keeps a doc as a .md file: what you're reading (an older version, or the newest with what you typed), or the file
// itself for an upload.
function DownloadItem({
  artifact: a,
  version,
  draft
}: {
  artifact: Item
  version?: DocVersion
  draft: string
}) {
  const doc = useVersionText(a, version)
  const name = version ? `${a.name} v${version.number}` : a.name
  const save = () => {
    if (!version && canEdit(a)) return downloadDoc(name, draft)
    if (doc?.state === 'ready') return downloadDoc(name, doc.text)
    if (doc?.state === 'loading') return toast('It’s still loading. Try again in a moment.')
    if (a.file && !version)
      fileText(a.file).then(
        (text) => downloadDoc(name, text),
        (e) => toast.error(errorText(e))
      )
  }
  return (
    <DropdownMenuItem onClick={save}>
      <Download />
      Download
    </DropdownMenuItem>
  )
}

// ---- The panel ---------------------------------------------------------------------------------------------------

// A gray tray set in from the overlay's corner: Versions, then Decisions behind it.
function ArtifactPanel({
  artifact: a,
  versions,
  shown,
  editing,
  onShow,
  decisions
}: {
  artifact: Item
  versions: DocVersion[]
  shown?: number
  editing: boolean
  onShow: (n: number) => void
  decisions: ReturnType<typeof stateOf>['follows']
}) {
  const [tab, setTab] = useState<'versions' | 'decisions'>('versions')
  const since = peekSinceOf(a.project)
  const on = onItOf(a)
  const people = [...new Set(on.map((x) => x.who))].map((who) => on.find((x) => x.who === who)!)
  const now = new Date()
  const days: { label: string; versions: DocVersion[] }[] = []
  for (const v of versions) {
    const d = daysAgo(v.at, now)
    const label = d <= 0 ? 'Today' : d === 1 ? 'Yesterday' : listWhen(v.at, now)
    const last = days[days.length - 1]
    if (last?.label === label) last.versions.push(v)
    else days.push({ label, versions: [v] })
  }
  const row =
    'relative flex w-full items-start gap-3 rounded-artifact-panel-row p-2.5 text-left outline-none'
  return (
    <aside className="mr-(--artifact-panel-inset) mb-(--artifact-panel-inset) flex w-(--artifact-panel-w) shrink-0 flex-col overflow-hidden rounded-artifact-panel bg-tray p-(--artifact-panel-pad)">
      <Tabs
        value={tab}
        onValueChange={(v) => setTab(v as typeof tab)}
        className="shrink-0 px-1.5 pt-1"
      >
        <TabsList variant="line">
          <TabsTrigger value="versions">Versions</TabsTrigger>
          <TabsTrigger value="decisions">
            Decisions
            {decisions.length > 0 && (
              <span className="text-muted-foreground tabular-nums">{decisions.length}</span>
            )}
          </TabsTrigger>
        </TabsList>
      </Tabs>
      <div className="mt-2 min-h-0 flex-1 overflow-y-auto">
        {tab === 'versions' ? (
          <>
            {editing && (
              <div className={cn(row, 'bg-paper')}>
                <PersonAvatar
                  id={ME.id}
                  className="size-6 shrink-0 ring-2 ring-foreground ring-offset-1 ring-offset-paper"
                />
                <span className="flex min-w-0 flex-col gap-0.5">
                  <span className="text-sm">Editing</span>
                  <span className="text-xs text-muted-foreground">You · now</span>
                </span>
              </div>
            )}
            {people
              .filter((x) => x.who !== ME.id || !editing)
              .map((x) => (
                <div key={x.who} className={row}>
                  <span className="relative flex shrink-0">
                    <PersonAvatar
                      id={x.who}
                      className="size-6 ring-2 ring-foreground ring-offset-1 ring-offset-tray"
                    />
                  </span>
                  <span className="flex min-w-0 flex-col gap-0.5">
                    <span className="text-sm">
                      {x.who === ME.id ? 'You’re on it' : `${firstName(x.who)} is on it`}
                    </span>
                    <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                      {x.tool && <ToolLogo tool={x.tool} className="size-3" />}
                      {[x.tool, x.since].filter(Boolean).join(' · ')}
                    </span>
                  </span>
                </div>
              ))}
            {versions.length === 0 && (
              <p className="px-2.5 py-3 text-sm text-muted-foreground">
                This file keeps the one version it was uploaded as.
              </p>
            )}
            {days.map((day) => (
              <div key={day.label}>
                <p className="px-2.5 pt-3 pb-1 text-xs text-muted-foreground">{day.label}</p>
                {day.versions.map((v) => (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => onShow(v.number)}
                    data-current={v.number === shown && !editing ? '' : undefined}
                    className={cn(
                      row,
                      'transition-colors hover:bg-paper/60 focus-ring data-current:bg-paper'
                    )}
                  >
                    {v.at > since && v.by !== ME.id && (
                      <span
                        aria-label="New since you looked"
                        className="absolute top-5 left-0.5 size-1.5 rounded-full bg-foreground"
                      />
                    )}
                    <VersionFace
                      version={v}
                      on={v.number === shown && !editing ? 'paper' : 'tray'}
                    />
                    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span
                        className={cn(
                          'text-sm',
                          !v.note && v.number > 1 && 'text-muted-foreground'
                        )}
                      >
                        {v.note ?? (v.number === 1 ? 'First version.' : 'Saved without a note.')}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {savedByOf(v)} · {clockLabel(v.at)}
                      </span>
                    </span>
                    <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                      v{v.number}
                    </span>
                  </button>
                ))}
              </div>
            ))}
          </>
        ) : decisions.length > 0 ? (
          <ul className="flex flex-col gap-3 px-2.5 py-2 text-sm">
            {decisions.map((d) => (
              <DecisionRow key={d.id} decision={d} />
            ))}
          </ul>
        ) : (
          <p className="px-2.5 py-3 text-sm text-muted-foreground">No decisions behind it yet.</p>
        )}
      </div>
    </aside>
  )
}

// ---- Anything that isn't a doc -----------------------------------------------------------------------------------

// Its picture, the way into its tool, and one gray tray with who is on it now and what changed since you looked.
function LinkBody({ artifact: a }: { artifact: Item }) {
  const tasks = useTasks()
  const withdrawn = useWithdrawn()
  const since = peekSinceOf(a.project)
  const follows = stateOf(a, tasks).follows.filter((d) => !withdrawn(d))
  const on = onItOf(a)
  const summary = summaryOf(a, follows, since)
  const open = openLabel(a)
  return (
    <SheetColumn className="flex flex-col gap-5 px-5 pt-1 pb-6">
      <div data-artifact-drawer>
        <ArtifactPreview artifact={a} interactive className="h-(--artifact-overlay-preview-h)" />
      </div>
      <div className="flex items-start gap-4">
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <h2 className="type-title">{a.name}</h2>
          <p className="truncate text-xs text-muted-foreground">{captionOf(a)}</p>
          <BuiltFromLine artifact={a} className="mt-1" />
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
            className="flex w-fit items-center gap-1 text-xs text-muted-foreground outline-none hover:text-foreground focus-ring"
          >
            See every change in {a.source}
            <ArrowUpRight className="size-3.5" />
          </button>
        )}
      </div>
    </SheetColumn>
  )
}

// ---- A file in Google Drive ---------------------------------------------------------------------------------------

// "Read 5 min ago", or the day when it was longer ago.
const readWords = (at: string): string =>
  Date.now() - Date.parse(at) < 24 * 3_600_000 ? `Read ${agoLabel(at)}` : `Read ${formatDate(at)}`

// A Google Drive file, opened (Keller, Dec 11, the board's "Open"): like a link's page, with where it stands for you in
// Drive beside its kind, the way into Google's own app (Open in Google Docs, or Request access when you can't open it),
// then the copy of its words Whyspace keeps and when it read them. Deleted in Drive, it keeps that last copy, with
// Archive. Opening it asks Drive whether it changed (app/drive-model.ts).
function DriveBody({ artifact: a, onArchive }: { artifact: Item; onArchive?: () => void }) {
  const tasks = useTasks()
  const withdrawn = useWithdrawn()
  const d = a.drive!
  // Deleted in Drive, no access, view only (or comment only), or none of those: you can edit it, or Whyspace hasn't
  // found out yet, so Open is the way in.
  const pill = drivePillOf(d)
  const since = peekSinceOf(a.project)
  const follows = stateOf(a, tasks).follows.filter((x) => !withdrawn(x))
  const on = onItOf(a)
  const summary = summaryOf(a, follows, since)
  const app = driveAppOf(d)
  useEffect(() => {
    void lookAtDrive(a.project, a.id)
  }, [a.project, a.id])

  const gone = pill === 'gone'
  const open = (): void => openInTool(a)
  return (
    <SheetColumn className="flex flex-col gap-5 px-5 pt-1 pb-6">
      {!gone && (
        <div data-artifact-drawer>
          <ArtifactPreview artifact={a} interactive className="h-(--artifact-overlay-preview-h)" />
        </div>
      )}
      <div className={cn('flex items-start gap-4', gone && 'pt-4')}>
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <h2 className="type-title">{a.name}</h2>
          <p className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
            <span className="truncate">{driveCaption(d)}</span>
            {pill && (
              <>
                <span aria-hidden>·</span>
                <ArtifactStatusBadge
                  status={pill}
                  inline
                  className="font-normal text-muted-foreground"
                />
              </>
            )}
          </p>
          <BuiltFromLine artifact={a} className="mt-1" />
        </div>
        {!gone && (
          <Button
            size="sm"
            variant={pill === 'view' ? 'outline' : 'default'}
            className="mt-1 shrink-0"
            onClick={open}
          >
            {/* No access: Drive's own page asks the owner for it. */}
            {pill === 'none' ? 'Request access' : `Open in ${app}`}
            <ArrowUpRight />
          </Button>
        )}
      </div>
      {gone && (
        <div className="flex items-center gap-3 rounded-lg border px-4 py-3 text-sm">
          <span className="min-w-0 flex-1">
            Deleted in Drive{d.goneAt ? ` on ${formatDate(d.goneAt)}` : ''}.
            {a.text && ' This is the last copy Whyspace read.'}
          </span>
          {onArchive && (
            <Button size="sm" variant="outline" onClick={onArchive}>
              Archive
            </Button>
          )}
        </div>
      )}
      {!gone && pill !== 'none' && (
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
      )}
      {/* Deleted in Drive with no words kept: the banner says it all. */}
      {(a.text || !gone) && (
        <div className="flex flex-col gap-2">
          <span className="text-xs text-muted-foreground">
            {d.readAt ? readWords(d.readAt) : 'Reading…'}
          </span>
          {a.text ? (
            <>
              <Markdown text={a.text} />
              {d.cut && (
                <p className="text-xs text-muted-foreground">
                  {gone
                    ? 'Whyspace kept the first 100,000 characters.'
                    : `Whyspace keeps the first 100,000 characters. Open it in ${app} for the rest.`}
                </p>
              )}
            </>
          ) : (
            d.readAt && (
              <p className="text-sm text-muted-foreground">
                Whyspace can’t read the words in this kind of file. Open it in {app} to see it.
              </p>
            )
          )}
        </div>
      )}
    </SheetColumn>
  )
}

// Who is in it right now, from the activity rows: one line each, with their face, and the tool and how long at the
// right (Keller, Nov 23, Who's on what).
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
