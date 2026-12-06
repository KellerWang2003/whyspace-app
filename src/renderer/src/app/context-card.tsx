import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { ChevronDown, Pencil, Sparkles } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { Bloom, useArrived } from '@/components/brand/bloom'
import { Textarea } from '@/components/ui/textarea'
import { PersonAvatar } from '@/components/app/person'
import { WhyspaceMark } from '@/components/brand/logo'
import { errorText, loadContextVersions, type ContextVersionRow } from '@/lib/data'
import { agoLabel, clockLabel, daysAgo, listWhen } from '@/lib/format'
import { cn } from '@/lib/utils'
import { ME, firstName, type ContextDoc, type Project, type Thread } from '@/lib/workspace'
import { saveContextDoc, useContextDoc, type ContextState, type Saved } from './context-docs'

// The Context card (Keller, Nov 25, decisions system plan, phase 2): the short doc that says what a project or a
// thread is for, where it stands and what's still open. It sits on top of the lists in Decisions and artifacts
// (app/library.tsx, Keller, Dec 2): the project's on Home, the thread's in a thread, cut to four lines with Show all. Whyspace writes it and
// writes it again a couple of quiet minutes after the work changes (app/context-docs.ts). Anyone in the project can
// edit it, and Whyspace keeps their words when it next writes it. History lists every version, and any older one can
// be read and restored.
//
// It sits in the Latest updates tray's look: the words on paper, History on the tray under them.

const CONTEXT_MAX = 2000

export function ContextCard({
  project,
  thread,
  compact = false,
  className
}: {
  project: Project
  thread?: Thread
  compact?: boolean
  className?: string
}) {
  const { doc, state, retry } = useContextDoc(project.id, thread?.id)
  const readOnly = project.archived || !!thread?.archived
  return (
    <ContextCardView
      className={className}
      compact={compact}
      title={thread ? thread.name : 'Whole project'}
      doc={doc}
      state={state}
      scope={thread ? 'thread' : 'project'}
      fallback={(thread ? thread.intent : project.brief) || undefined}
      readOnly={readOnly}
      onRetry={retry}
      onSave={(body, basedOn, restoredFrom) =>
        saveContextDoc({
          project: project.id,
          thread: thread?.id ?? null,
          body,
          basedOn,
          restoredFrom
        })
      }
      loadVersions={doc && doc.number > 0 ? () => loadContextVersions(doc.id) : undefined}
    />
  )
}

type Shown = Pick<ContextDoc, 'body' | 'number' | 'byWhyspace' | 'writtenBy' | 'writtenAt'>

// The card itself, from what it's given, so the Components page can show every state.
export function ContextCardView({
  doc,
  state,
  scope,
  fallback,
  readOnly = false,
  onSave,
  onRetry,
  loadVersions,
  start,
  compact = false,
  title = 'Context',
  className,
  now = new Date()
}: {
  doc?: Shown
  state: ContextState
  scope: 'thread' | 'project'
  // What the team wrote before there was a context doc: a thread's intent, a project's brief. Shown while nothing is
  // written, and where an edit starts.
  fallback?: string
  readOnly?: boolean
  onSave?: (body: string, basedOn: number, restoredFrom?: number) => Promise<Saved>
  onRetry?: () => void
  loadVersions?: () => Promise<ContextVersionRow[]>
  // For the Components page: open in the editor, with History open, with a teammate's newer version, or reading an
  // older version.
  start?: { editing?: string; history?: boolean; newer?: boolean; older?: ContextVersionRow }
  // In the Decisions and artifacts panel: smaller words, cut to four lines with Show all.
  compact?: boolean
  // What the header says it's about: the thread's name, or "Whole project".
  title?: string
  className?: string
  now?: Date
}) {
  const [editing, setEditing] = useState<string | null>(start?.editing ?? null)
  // Another person saved a version while this one was being typed.
  const [newer, setNewer] = useState(start?.newer ?? false)
  const [saving, setSaving] = useState(false)
  const [historyOpen, setHistoryOpen] = useState(start?.history ?? false)
  // The older version being read, if any.
  const [older, setOlder] = useState<ContextVersionRow | null>(start?.older ?? null)
  const historyId = useId()
  const number = doc?.number ?? 0
  const canEdit = !readOnly && !!onSave
  const body = doc?.body

  // Nothing to show on an archived page that never had words.
  const arrived = useArrived(state === 'writing')
  if (readOnly && !body && !fallback) return null

  const save = async (text: string, basedOn: number): Promise<void> => {
    if (!onSave) return
    setSaving(true)
    // The words show at once (an optimistic save), so the editor closes while it saves.
    setEditing(null)
    const said = await onSave(text, basedOn)
    setSaving(false)
    if ('newer' in said) {
      setEditing(text)
      setNewer(true)
    } else if ('failed' in said) setEditing(text)
    else setNewer(false)
  }

  const restore = async (v: ContextVersionRow): Promise<void> => {
    if (!onSave) return
    const said = await onSave(v.body, number, v.number)
    if ('saved' in said) {
      setOlder(null)
      toast(`Restored as v${said.saved}`)
    } else if ('newer' in said) toast.error('Someone changed it just now. Try again.')
  }

  const meta =
    editing != null
      ? null
      : state === 'writing'
        ? 'Writing…'
        : state === 'updating'
          ? 'Updating…'
          : body && doc?.writtenAt
            ? updatedWords(doc, now)
            : null

  return (
    <section
      aria-label="Context"
      className={cn('flex flex-col gap-1 rounded-tray bg-tray p-(--tray-pad)', className)}
    >
      <div
        className={cn(
          'flex flex-col rounded-tray-inner bg-paper',
          compact ? 'gap-2.5 px-4 pt-2 pb-4' : 'gap-3 px-5 pt-3.5 pb-5'
        )}
      >
        <header className="flex min-h-8 min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
          <Sparkles aria-hidden className="size-3.5 shrink-0 stroke-[1.5]" />
          <span className="truncate">{title}</span>
          {meta && (
            <>
              <span aria-hidden>·</span>
              <span aria-live="polite" className="shrink-0">
                {meta}
              </span>
            </>
          )}
          <span className="flex-1" />
          {canEdit && editing == null && !older && (body || fallback) && (
            <Button
              variant="ghost"
              size="icon-sm"
              className="-mr-2 text-muted-foreground"
              aria-label="Edit context"
              title="Edit"
              onClick={() => setEditing(body ?? fallback ?? '')}
            >
              <Pencil />
            </Button>
          )}
        </header>

        {editing != null ? (
          <Editor
            text={editing}
            basedOn={number}
            saving={saving}
            newer={newer ? (doc?.writtenBy ?? null) : undefined}
            placeholder={PLACEHOLDER[scope]}
            focus={!start}
            compact={compact}
            onSave={(text, basedOn) => void save(text, basedOn)}
            onCancel={() => {
              setEditing(null)
              setNewer(false)
            }}
            onTheirs={() => {
              setEditing(null)
              setNewer(false)
            }}
          />
        ) : older ? (
          <>
            <OlderBar
              version={older}
              now={now}
              onRestore={canEdit ? () => void restore(older) : undefined}
              onNewest={() => setOlder(null)}
            />
            <Words text={older.body} compact={compact} />
          </>
        ) : body ? (
          <div className={cn(arrived && 'bloom-settle')}>
            <Words text={body} compact={compact} clamp={compact} />
          </div>
        ) : state === 'writing' ? (
          <Bloom
            mode="write"
            className={cn('flex max-w-2xl flex-col py-1.5', compact ? 'gap-2.5' : 'gap-3')}
          >
            <span className="sr-only">Whyspace is writing this.</span>
            <Skeleton className="h-3.5 w-full rounded-full" />
            <Skeleton className="h-3.5 w-full rounded-full" />
            <Skeleton className="h-3.5 w-3/5 rounded-full" />
          </Bloom>
        ) : (
          <>
            {fallback ? (
              <Words text={fallback} compact={compact} clamp={compact} />
            ) : canEdit ? (
              // The way to say what it's for while nothing is written, like the intent line it replaced.
              <button
                type="button"
                onClick={() => setEditing('')}
                className={cn(
                  '-mx-1.5 max-w-2xl self-start rounded-md px-1.5 text-left text-muted-foreground outline-none hover:bg-muted/60 focus-ring',
                  compact ? 'text-sm' : 'type-prose'
                )}
              >
                {PLACEHOLDER[scope]}
              </button>
            ) : null}
            {state === 'failed' && (
              <p className="flex flex-wrap items-center gap-x-2 text-sm text-muted-foreground">
                Whyspace couldn’t write this yet.
                {onRetry && (
                  <Button size="sm" variant="ghost" className="-ml-1" onClick={onRetry}>
                    Try again
                  </Button>
                )}
              </p>
            )}
          </>
        )}
      </div>

      {number > 0 && loadVersions && editing == null && (
        <>
          <button
            type="button"
            onClick={() => {
              setHistoryOpen(!historyOpen)
              setOlder(null)
            }}
            aria-expanded={historyOpen}
            aria-controls={historyOpen ? historyId : undefined}
            className={cn(
              'flex items-center gap-1.5 self-start rounded-tray-inner text-xs text-muted-foreground outline-none hover:text-foreground focus-ring',
              compact ? 'h-8 px-3' : 'h-9 px-4'
            )}
          >
            History
            <ChevronDown
              className={cn(
                'size-3.5 stroke-[1.5] transition-transform',
                historyOpen && 'rotate-180'
              )}
            />
          </button>
          {historyOpen && (
            <History
              id={historyId}
              newest={number}
              load={loadVersions}
              shown={older?.number ?? number}
              now={now}
              onShow={(v) => setOlder(v.number === number ? null : v)}
            />
          )}
        </>
      )}
    </section>
  )
}

const PLACEHOLDER = {
  thread: 'What is this thread for?',
  project: 'What is this project about?'
} as const

// "Updated 5 min ago" for Whyspace's words, "Kelly edited it 5 min ago" for a person's.
function updatedWords(doc: Shown, now: Date): string {
  const at = doc.writtenAt!
  const fresh = now.getTime() - new Date(at).getTime() < 60_000
  const when = fresh ? 'just now' : agoLabel(at, now)
  if (doc.byWhyspace || !doc.writtenBy) return `Updated ${when}`
  return `${doc.writtenBy === ME.id ? 'You' : firstName(doc.writtenBy) || 'Someone'} edited it ${when}`
}

// The doc's paragraphs, as plain text. Cut (`clamp`), they run together in four lines, with Show all when there's
// more.
function Words({
  text,
  compact = false,
  clamp = false
}: {
  text: string
  compact?: boolean
  clamp?: boolean
}) {
  const [all, setAll] = useState(false)
  const [cut, setCut] = useState(false)
  const ref = useRef<HTMLParagraphElement>(null)
  const paras = text
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean)
  const clamped = clamp && !all
  // Whether four lines hide anything, again whenever the panel's width changes.
  useEffect(() => {
    const el = ref.current
    if (!clamped || !el) return
    const check = (): void => setCut(el.scrollHeight > el.clientHeight + 1)
    check()
    const seen = new ResizeObserver(check)
    seen.observe(el)
    return () => seen.disconnect()
  }, [clamped, text])
  return (
    <div
      className={cn('flex max-w-2xl flex-col', compact ? 'gap-2.5 text-sm' : 'gap-3 type-prose')}
    >
      {clamped ? (
        <p ref={ref} className="line-clamp-4 select-text">
          {paras.join(' ')}
        </p>
      ) : (
        paras.map((p, i) => (
          <p key={i} className="whitespace-pre-line select-text">
            {p}
          </p>
        ))
      )}
      {clamp && (all || cut) && (
        <button
          type="button"
          aria-expanded={all}
          onClick={() => setAll(!all)}
          className="-mx-1 self-start rounded-md px-1 text-xs text-muted-foreground outline-none hover:text-foreground focus-ring"
        >
          {all ? 'Show less' : 'Show all'}
        </button>
      )}
    </div>
  )
}

function Editor({
  text,
  basedOn,
  saving,
  newer,
  placeholder,
  focus,
  compact = false,
  onSave,
  onCancel,
  onTheirs
}: {
  text: string
  basedOn: number
  saving: boolean
  // Someone else saved a version while this was typed: who (null when it can't say).
  newer?: string | null
  placeholder: string
  // Takes the typing cursor when it opens (not on the Components page, where several are open at once).
  focus: boolean
  compact?: boolean
  onSave: (text: string, basedOn: number) => void
  onCancel: () => void
  onTheirs: () => void
}) {
  const [draft, setDraft] = useState(text)
  // The version this edit starts from. After someone else saved one, the editor opens again from the newest, so Keep
  // mine saves over it.
  const [from] = useState(basedOn)
  const clean = draft.trim()
  // Words that are already the doc's make no new version. A first version can start from the team's old words.
  const ready = !!clean && (clean !== text.trim() || basedOn === 0) && !saving
  const submit = (): void => {
    if (clean && !saving) onSave(clean, from)
  }
  return (
    <div className="flex flex-col gap-3">
      {newer !== undefined && (
        <div className="flex flex-wrap items-center gap-3 rounded-tray bg-tray py-2 pr-2 pl-3">
          {newer && (
            <PersonAvatar id={newer} className="size-6 [&_[data-slot=avatar-fallback]]:bg-paper" />
          )}
          <p className="min-w-0 flex-1 text-sm">
            {newer ? firstName(newer) || 'Someone' : 'Someone'} changed this while you were editing.
          </p>
          <Button size="sm" variant="ghost" className="shrink-0" onClick={onTheirs}>
            Use theirs
          </Button>
          <Button size="sm" variant="outline" className="shrink-0" onClick={submit}>
            Keep mine
          </Button>
        </div>
      )}
      <Textarea
        autoFocus={focus}
        value={draft}
        maxLength={CONTEXT_MAX}
        placeholder={placeholder}
        aria-label="Context"
        onChange={(e) => setDraft(e.target.value)}
        onFocus={(e) => {
          // Start at the end of the words, not before them.
          const end = e.currentTarget.value.length
          e.currentTarget.setSelectionRange(end, end)
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
            e.preventDefault()
            submit()
          }
          if (e.key === 'Escape') {
            e.preventDefault()
            onCancel()
          }
        }}
        className={cn(
          'min-h-24 max-w-2xl resize-none',
          compact ? 'text-sm md:text-sm' : 'type-prose md:type-prose'
        )}
      />
      <div className="flex max-w-2xl items-center justify-end gap-2">
        <Button size="sm" variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
        <Button size="sm" disabled={!ready && newer === undefined} onClick={submit}>
          Save
        </Button>
      </div>
    </div>
  )
}

// Who wrote a version: Whyspace's mark, or the person's face.
function VersionFace({
  version
}: {
  version: Pick<ContextVersionRow, 'by_whyspace' | 'written_by'>
}) {
  if (version.by_whyspace || !version.written_by)
    return (
      <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-paper text-muted-foreground">
        <WhyspaceMark tone="current" title={null} className="w-3" />
      </span>
    )
  return (
    <PersonAvatar
      id={version.written_by}
      className="size-6 shrink-0 [&_[data-slot=avatar-fallback]]:bg-paper"
    />
  )
}

const whoOf = (v: Pick<ContextVersionRow, 'by_whyspace' | 'written_by'>): string =>
  v.by_whyspace
    ? 'Whyspace'
    : v.written_by === ME.id
      ? 'You'
      : (v.written_by && firstName(v.written_by)) || 'Someone'

// What a version did, in a few words.
const whatOf = (v: ContextVersionRow): string =>
  v.restored_from != null
    ? `Restored v${v.restored_from}`
    : v.by_whyspace
      ? (v.note ?? (v.number === 1 ? 'First version' : 'Brought up to date'))
      : v.number === 1
        ? 'First version'
        : 'Edited'

// "Today, 9:40", "Yesterday", "Fri", "Nov 19".
const whenOf = (at: string, now: Date): string =>
  daysAgo(at, now) <= 0 ? `Today, ${clockLabel(at)}` : listWhen(at, now)

function History({
  id,
  newest,
  load,
  shown,
  now,
  onShow
}: {
  id: string
  newest: number
  load: () => Promise<ContextVersionRow[]>
  shown: number
  now: Date
  onShow: (v: ContextVersionRow) => void
}) {
  // A new version, or Try again, loads the list again.
  const [tries, setTries] = useState(0)
  const want = `${newest}:${tries}`
  const [got, setGot] = useState<{
    for: string
    versions?: ContextVersionRow[]
    why?: string
  } | null>(null)
  useEffect(() => {
    let live = true
    load().then(
      (versions) => live && setGot({ for: want, versions }),
      (e) => live && setGot({ for: want, why: errorText(e) })
    )
    return () => {
      live = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [want])
  const list =
    got?.for !== want
      ? ({ state: 'loading' } as const)
      : got.versions
        ? ({ state: 'ready', versions: got.versions } as const)
        : ({ state: 'error', why: got.why ?? '' } as const)

  let inner: ReactNode
  if (list.state === 'loading')
    inner = Array.from({ length: Math.min(newest, 3) }, (_, i) => (
      <li key={i} className="flex items-center gap-3 px-4 py-2.5">
        <Skeleton className="size-6 rounded-full" />
        <Skeleton className="h-3.5 w-48" />
      </li>
    ))
  else if (list.state === 'error')
    inner = (
      <li className="flex flex-wrap items-center gap-x-2 px-4 py-2 text-sm text-muted-foreground">
        Couldn’t load History. {list.why}
        <Button size="sm" variant="ghost" onClick={() => setTries(tries + 1)}>
          Try again
        </Button>
      </li>
    )
  else
    inner = list.versions.map((v) => (
      <li key={v.id}>
        <button
          type="button"
          onClick={() => onShow(v)}
          data-current={v.number === shown ? '' : undefined}
          className="flex w-full items-center gap-3 rounded-tray-inner px-4 py-2 text-left outline-none transition-colors hover:bg-paper/60 focus-ring data-current:bg-paper"
        >
          <VersionFace version={v} />
          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="truncate text-sm">{whatOf(v)}</span>
            <span className="truncate text-xs text-muted-foreground">
              {whoOf(v)} · {whenOf(v.written_at, now)}
            </span>
          </span>
          <span className="shrink-0 text-xs text-muted-foreground tabular-nums">v{v.number}</span>
        </button>
      </li>
    ))
  return (
    <ol id={id} aria-label="History" className="-mt-1 flex flex-col pb-1">
      {inner}
    </ol>
  )
}

// An older version, read in the card's place: whose it is and when, with Restore and the way back.
function OlderBar({
  version,
  now,
  onRestore,
  onNewest
}: {
  version: ContextVersionRow
  now: Date
  onRestore?: () => void
  onNewest: () => void
}) {
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-tray bg-tray py-2 pr-2 pl-3">
      <VersionFace version={version} />
      <p className="min-w-0 flex-1 basis-40 truncate text-sm">
        v{version.number} · {whoOf(version)} · {whenOf(version.written_at, now)}
      </p>
      {onRestore && (
        <Button size="sm" variant="ghost" className="shrink-0" onClick={onRestore}>
          Restore
        </Button>
      )}
      <Button size="sm" variant="outline" className="shrink-0" onClick={onNewest}>
        Back to newest
      </Button>
    </div>
  )
}
