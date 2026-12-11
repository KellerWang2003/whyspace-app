import { useState, useSyncExternalStore } from 'react'
import { ArrowUpRight } from 'lucide-react'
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
import { SourceLogo } from '@/components/app/source-logo'
import { dismissDriveChange, errorText, makeDriveChange } from '@/lib/data'
import { navigate } from '@/lib/router'
import { cn } from '@/lib/utils'
import { ARTIFACTS, loadWorkspace, useDataVersion, type Artifact } from '@/lib/workspace'
import { openInTool } from './artifact-model'
import { openArtifact } from './artifact-open'
import { driveAppOf, plainLines } from './drive-files'
import { selectOnce } from './drive-model'
import { loadDuetChats, type DriveChange } from './duet-state'
import { UNDO_MS, itemOf } from './work'

// Your Bobbin changes a Google Drive file (Keller, Dec 11, the board "Google Drive files: every new screen", section 5).
// Asked to change one of the team's Drive files, it suggests the change under its answer, and nothing changes in Drive
// until you press Make the change: the file's name, the words it goes after or replaces in gray, and the new words on a
// pale Forest wash. Make the change goes through your own Google sign-in, so Drive shows you as the editor; a
// teammate's file is selected once in Google's picker first ("Select it once in Google"). Then the card says it's done,
// with Open in Google Docs, or why it couldn't be made: a file you can only view (or can't open) offers Request access,
// which opens it in Google, where you ask its owner.

// The changes being made, or put away with Not now while its Undo shows.
const busy = new Set<string>()
const putAway = new Set<string>()
const listeners = new Set<() => void>()
let version = 0
const changed = () => {
  version += 1
  listeners.forEach((l) => l())
}
const useChangesVersion = () =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => version
  )

/**
 * Make the change. `again`: after selecting the file in Google, so a second "select it" doesn't open the dialog again.
 * `selectFirst` asks before Google's picker opens, since it's another window.
 */
async function makeChange(
  c: DriveChange,
  name: string,
  { again = false, selectFirst }: { again?: boolean; selectFirst: () => void }
): Promise<void> {
  if (busy.has(c.id)) return
  busy.add(c.id)
  changed()
  try {
    const { result } = await makeDriveChange(c.id)
    if (result === 'select_once') {
      if (again) toast.error(`Select ${name} in Google to make the change.`)
      else selectFirst()
      return
    }
    if (result === 'reconnect') {
      toast.error('Connect Google Drive again to make the change.', {
        action: { label: 'Settings', onClick: () => navigate('/settings/connectors') }
      })
      return
    }
    // Made: the file's copy in Whyspace has the change now.
    if (result === 'made') void loadWorkspace().catch(() => undefined)
    await loadDuetChats()
  } catch (e) {
    toast.error(errorText(e))
  } finally {
    busy.delete(c.id)
    changed()
  }
}

/** Not now: the change goes at once, with Undo, and is put away for good once the toast has gone. */
function notNow(c: DriveChange): void {
  putAway.add(c.id)
  changed()
  let undone = false
  toast('Not changed.', {
    action: {
      label: 'Undo',
      onClick: () => {
        undone = true
        putAway.delete(c.id)
        changed()
      }
    },
    duration: UNDO_MS
  })
  window.setTimeout(() => {
    if (undone) return
    void dismissDriveChange(c.id)
      .then(() => loadDuetChats())
      .catch((e) => {
        toast.error(errorText(e))
        putAway.delete(c.id)
        changed()
      })
  }, UNDO_MS)
}

const DONE: { [how in DriveChange['how']]: (name: string) => string } = {
  add_after: (name) => `Done. I added it to ${name}.`,
  add_at_end: (name) => `Done. I added it to ${name}.`,
  replace: (name) => `Done. I changed it in ${name}.`,
  add_rows: (name) => `Done. I added the rows to ${name}.`
}

/** Why a change couldn't be made, in your Bobbin's words, and whether asking the owner or trying again helps. */
function whyNot(
  problem: string | undefined,
  name: string
): { words: string; ask?: boolean; again?: boolean } {
  switch (problem) {
    case 'view_only':
      return { words: `You can only view ${name} in Drive, so I can’t change it.`, ask: true }
    case 'no_access':
      return { words: `You can’t open ${name} in Drive, so I can’t change it.`, ask: true }
    case 'gone':
      return { words: `${name} was deleted in Drive, so I can’t change it.` }
    case 'moved':
      return { words: `${name} changed since, so I couldn’t find where this goes. Ask me again.` }
    case 'cant_change':
      return { words: 'I can’t change this kind of file.' }
    default:
      return { words: 'I couldn’t make the change.', again: true }
  }
}

/** Where the change goes, as the card shows it: the words it goes after or replaces, then the new words. */
function ChangeBody({ c }: { c: DriveChange }) {
  const passage = c.passage && plainLines(c.passage)
  return (
    <div className="flex flex-col gap-1.5 px-4 py-3 text-sm leading-relaxed text-muted-foreground">
      {passage && (
        <p
          className={cn(
            'line-clamp-3 whitespace-pre-line',
            c.how === 'replace' && 'line-through decoration-muted-foreground/60'
          )}
        >
          {passage}
        </p>
      )}
      {c.how === 'add_rows' && c.rows ? (
        <div className="overflow-x-auto rounded-sm border-l-2 border-primary bg-added">
          {c.sheet && <p className="px-2.5 pt-1.5 text-xs">{c.sheet}</p>}
          <table className="text-foreground">
            <tbody>
              {c.rows.map((row, i) => (
                <tr key={i}>
                  {row.map((cell, j) => (
                    <td key={j} className="px-2.5 py-1 whitespace-nowrap">
                      {cell}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        c.body && (
          <p className="rounded-sm border-l-2 border-primary bg-added px-2.5 py-1.5 whitespace-pre-line text-foreground">
            {plainLines(c.body)}
          </p>
        )
      )}
    </div>
  )
}

// The logo of the Google app a file opens in, or of where it lives.
const logoOf = (a: Artifact) => (a.drive ? driveAppOf(a.drive) : itemOf(a).source)

// What a line under the card offers: open the file in its Google app, or ask for access there.
function OpenButton({ a, label, onOpen }: { a: Artifact; label: string; onOpen: () => void }) {
  return (
    <Button variant="outline" size="sm" onClick={onOpen}>
      <SourceLogo source={logoOf(a)} className="size-3.5" />
      {label}
      <ArrowUpRight />
    </Button>
  )
}

/**
 * A change as it stands, drawn: the card while it waits for you, then a line once it's done, put away or couldn't be
 * made. `away`: put away with Not now, while its Undo shows. The Components page draws it too.
 */
export function DriveChangeView({
  change: c,
  file: a,
  working = false,
  away = false,
  onMake,
  onNotNow,
  onOpen,
  onOpenInDrive
}: {
  change: DriveChange
  file: Artifact
  working?: boolean
  away?: boolean
  onMake: () => void
  onNotNow: () => void
  // The file opens over the page, or in its Google app.
  onOpen: () => void
  onOpenInDrive: () => void
}) {
  const name = a.name
  if (c.state === 'dismissed' || away)
    return <p className="text-sm text-muted-foreground">Left {name} as it was.</p>
  if (c.state === 'made')
    return (
      <div className="flex flex-col items-start gap-2.5 text-sm">
        <p>{DONE[c.how](name)}</p>
        {a.drive && (
          <OpenButton a={a} label={`Open in ${driveAppOf(a.drive)}`} onOpen={onOpenInDrive} />
        )}
      </div>
    )
  if (c.state === 'failed') {
    const why = whyNot(c.problem, name)
    return (
      <div className="flex flex-col items-start gap-2.5 text-sm">
        <p>{why.words}</p>
        {why.ask && <OpenButton a={a} label="Request access" onOpen={onOpenInDrive} />}
        {why.again && (
          <Button variant="outline" size="sm" disabled={working} onClick={onMake}>
            Try again
          </Button>
        )}
      </div>
    )
  }
  return (
    <div className="overflow-hidden rounded-xl border bg-paper">
      <button
        type="button"
        onClick={onOpen}
        className="flex w-full items-center gap-2 border-b px-4 py-3 text-left text-sm hover:bg-muted/40"
      >
        <SourceLogo source={logoOf(a)} className="size-3.5 shrink-0" />
        <span className="min-w-0 truncate">{name}</span>
      </button>
      <ChangeBody c={c} />
      <div className="flex gap-2 px-4 pb-3.5">
        <Button size="sm" disabled={working} onClick={onMake}>
          Make the change
        </Button>
        <Button size="sm" variant="outline" disabled={working} onClick={onNotNow}>
          Not now
        </Button>
      </div>
    </div>
  )
}

/** One change your Bobbin suggested, under its answer, as it stands now. */
export function DriveChangeCard({ change: c }: { change: DriveChange }) {
  useDataVersion()
  useChangesVersion()
  const [selecting, setSelecting] = useState(false)
  const a = ARTIFACTS.find((x) => x.id === c.artifact)
  if (!a)
    return <p className="text-sm text-muted-foreground">That file isn’t in Whyspace anymore.</p>
  const make = (again = false): void =>
    void makeChange(c, a.name, { again, selectFirst: () => setSelecting(true) })
  return (
    <>
      <DriveChangeView
        change={c}
        file={a}
        working={busy.has(c.id)}
        away={putAway.has(c.id)}
        onMake={() => make()}
        onNotNow={() => notNow(c)}
        onOpen={() => openArtifact(a.id)}
        onOpenInDrive={() => openInTool(itemOf(a))}
      />
      <SelectOnceDialog
        open={selecting}
        name={a.name}
        onOpenChange={setSelecting}
        onContinue={() => {
          setSelecting(false)
          // Google's picker opens in its own window, so it opens right from this press.
          void selectOnce({
            projectId: c.project,
            artifactId: c.artifact,
            changeId: c.id,
            then: (picked) => {
              if (picked) make(true)
            }
          })
        }}
      />
    </>
  )
}

/** Before your Bobbin changes a teammate's file the first time: you select it once in Google's picker. */
export function SelectOnceDialog({
  open,
  name,
  onOpenChange,
  onContinue
}: {
  open: boolean
  name: string
  onOpenChange: (open: boolean) => void
  onContinue: () => void
}) {
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Select it once in Google</AlertDialogTitle>
          <AlertDialogDescription>
            Then your changes to {name} show as yours in Drive.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction onClick={onContinue}>Continue</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
