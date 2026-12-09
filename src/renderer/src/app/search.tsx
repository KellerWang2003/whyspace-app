import { useEffect, useMemo, useState, type KeyboardEvent, type ReactNode } from 'react'
import { FolderKanban, MessageCircle } from 'lucide-react'
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList
} from '@/components/ui/command'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { MarkIcon, StatusIcon } from '@/components/app/status-badge'
import { PersonAvatar } from '@/components/app/person'
import { TaskSheet, TaskStatusIcon } from '@/components/app/tasks'
import {
  DECISIONS,
  ME,
  MEMBERS,
  MY_PROJECTS,
  PEOPLE,
  TASK_STATUS_LABEL,
  useDataVersion,
  type Decision,
  type Status
} from '@/lib/workspace'
import { dayLabel } from '@/lib/format'
import { MARKS, MARK_LABEL, markOf, stateLabel, type Mark } from '@/lib/marks'
import { navigate, useRoute } from '@/lib/router'
import { useStore } from '@/lib/store'
import { cn } from '@/lib/utils'
import { useWithdrawn } from '@/lib/work'
import { SourceLogo } from '@/components/app/source-logo'
import { ThreadIcon, ThreadTag } from './thread-ui'
import { threadsNow } from './threads'
import { openArtifact } from './artifact-open'
import { Illo } from '@/components/brand/illo/pieces'
import { useAllTasks, useArtifactsOf } from './work'
import { chatFor, isListed, useChats } from './chats-model'
import { first } from './duet-state'

// ⌘K search, over every project. Search sits at the top of the main nav (Keller, Nov 21), in both apps, and opens
// this panel near the top of the window. Tags under the field narrow it to one kind of work, and
// Decisions adds state tags. Each tag shows how many matches it holds. It finds what docs say, not only their
// names, what was said in your chats, and the people you work with (Keller, Dec 8): a doc or a chat shows the line
// it was found in, and a person what they last decided that matches.

type Kind = 'decision' | 'task' | 'artifact' | 'thread' | 'chat' | 'person' | 'project'
type Tag = Kind | 'all'
type Hit = {
  key: string
  kind: Kind
  title: string
  projectId: string
  part?: string
  status?: Status
  icon: ReactNode
  words: string
  open: () => void
  /** The line under the title and what's on the right instead of the project, for what was searched. */
  detail?: (terms: string[], q: string) => { line?: ReactNode; side?: string }
}

const TAGS: { tag: Tag; label: string }[] = [
  { tag: 'all', label: 'All' },
  { tag: 'decision', label: 'Decisions' },
  { tag: 'task', label: 'Tasks' },
  { tag: 'artifact', label: 'Artifacts' },
  { tag: 'thread', label: 'Threads' },
  { tag: 'chat', label: 'Chats' },
  { tag: 'person', label: 'People' }
]
const GROUP: Record<Kind, string> = {
  decision: 'Decisions',
  task: 'Tasks',
  artifact: 'Artifacts',
  thread: 'Threads',
  chat: 'Chats',
  person: 'People',
  project: 'Projects'
}
const ORDER: Kind[] = ['decision', 'task', 'artifact', 'thread', 'chat', 'person', 'project']
// Chats and people only show for something typed, or under their own tag.
const ASKED: Kind[] = ['chat', 'person']
// Open questions first: those are the ones you go looking for.
const RANK: Mark[] = ['empty', 'filled']
const PER_GROUP = 5

const projectOf = (id: string) => MY_PROJECTS.find((p) => p.id === id || p.name === id)
const short = (name: string) => name.replace(/\s*\(.*\)$/, '')
const icon = 'size-4 shrink-0 text-muted-foreground'

// A doc's lines without their Markdown: each heading, paragraph, list item and table row a line, pictures left
// out, links as their words, no marks.
function linesOf(md: string): string[] {
  return md
    .split(/\n+/)
    .map((l) =>
      l
        .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
        .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
        .replace(/^\s{0,3}(#{1,6}|>|[-*+]|\d+[.)])\s+/, '')
        .replace(/[*_`~|]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
    )
    .filter((l) => l && !/^[-:\s]+$/.test(l))
}
// How much of a line shows before and after the words it was found by.
const BEFORE = 36
const AFTER = 72
// The part of some text around where it has what was searched: the whole search if it's there, else its first
// word that is, cut at spaces, with … where it goes on.
function around(text: string, terms: string[], q: string): string | undefined {
  const low = text.toLowerCase()
  let at = q ? low.indexOf(q) : -1
  let size = q.length
  for (const t of terms) {
    if (at >= 0) break
    at = low.indexOf(t)
    size = t.length
  }
  if (at < 0) return undefined
  let from = Math.max(0, at - BEFORE)
  const space = from > 0 ? text.indexOf(' ', from) : -1
  if (space >= 0 && space < at) from = space + 1
  let to = Math.min(text.length, at + size + AFTER)
  if (to < text.length) to = text.lastIndexOf(' ', to) > at + size ? text.lastIndexOf(' ', to) : to
  return `${from > 0 ? '…' : ''}${text.slice(from, to).trim()}${to < text.length ? '…' : ''}`
}
// The words searched for, a step darker, wherever they are in a line.
function Found({ text, terms }: { text: string; terms: string[] }) {
  const words = terms.filter(Boolean).map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  if (!words.length) return <>{text}</>
  const parts = text.split(new RegExp(`(${words.join('|')})`, 'gi'))
  return (
    <>
      {parts.map((part, i) =>
        i % 2 ? (
          <b key={i} className="font-medium text-foreground">
            {part}
          </b>
        ) : (
          part
        )
      )}
    </>
  )
}
// Of some things, the newest that has every word searched, else one that has any, else the newest.
function best<T>(items: T[], words: (x: T) => string, terms: string[]): T | undefined {
  if (!terms.length) return items[0]
  return (
    items.find((x) => terms.every((t) => words(x).toLowerCase().includes(t))) ??
    items.find((x) => terms.some((t) => words(x).toLowerCase().includes(t))) ??
    items[0]
  )
}
const decidedBy = (d: Decision) => d.decidedBy ?? d.owner

export function SearchPanel() {
  const { searchOpen, setSearchOpen, patchTask, openDecision } = useStore()
  const version = useDataVersion()
  // Read once the workspace has loaded: your projects aren't known yet when this file is.
  const PROJECT_IDS = MY_PROJECTS.map((p) => p.id)
  const [, here] = useRoute()
  const tasks = useAllTasks()
  const artifacts = useArtifactsOf(PROJECT_IDS)
  const chats = useChats()
  const withdrawn = useWithdrawn()
  const [query, setQuery] = useState('')
  const [tag, setTag] = useState<Tag>('all')
  const [states, setStates] = useState<Mark[]>([])
  const [taskId, setTaskId] = useState<string | null>(null)
  const openTask = tasks.find((t) => t.id === taskId)

  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'k' && (e.metaKey || e.ctrlKey)) {
        e.preventDefault()
        setSearchOpen(!searchOpen)
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [searchOpen, setSearchOpen])

  const close = () => {
    setSearchOpen(false)
    setQuery('')
  }
  const go = (path: string) => {
    close()
    navigate(path)
  }

  // Everything searchable, current project first.
  const all = useMemo<Hit[]>(() => {
    const thread = (pid: string, part: string) =>
      threadsNow(pid).find((t) => t.part === part)?.name ?? part
    const words = (...xs: (string | undefined)[]) => xs.filter(Boolean).join(' ').toLowerCase()
    const hits: Hit[] = [
      ...DECISIONS.filter((d) => PROJECT_IDS.includes(d.project) && !withdrawn(d)).map((d) => ({
        key: `d-${d.id}`,
        kind: 'decision' as const,
        title: d.title,
        projectId: d.project,
        part: d.part,
        status: d.status,
        icon: <StatusIcon status={d.status} className={icon} />,
        words: words(
          d.title,
          thread(d.project, d.part),
          projectOf(d.project)?.name,
          stateLabel(d.status),
          d.why
        ),
        open: () => {
          close()
          openDecision(d.id)
        }
      })),
      ...tasks.flatMap((t) => {
        const p = projectOf(t.project)
        if (!p) return []
        return [
          {
            key: `t-${t.id}`,
            kind: 'task' as const,
            title: t.title,
            projectId: p.id,
            part: t.part,
            icon: <TaskStatusIcon status={t.status} />,
            words: words(t.title, thread(p.id, t.part), p.name, TASK_STATUS_LABEL[t.status]),
            open: () => {
              close()
              setTaskId(t.id)
            }
          }
        ]
      }),
      ...artifacts.map((a) => {
        // What a doc kept in Whyspace says is searched too, and the line it was found in shows under its name.
        const lines = a.text ? linesOf(a.text) : []
        return {
          key: `a-${a.id}`,
          kind: 'artifact' as const,
          title: a.name,
          projectId: a.project,
          part: a.part,
          // Where it lives, by its tool's logo, as on its card.
          icon: <SourceLogo source={a.source} className="size-4" />,
          words: words(
            a.name,
            thread(a.project, a.part),
            projectOf(a.project)?.name,
            a.kind,
            a.source,
            ...lines
          ),
          open: () => {
            close()
            openArtifact(a.id)
          },
          detail: (terms: string[], q: string) => {
            const has = (l: string, all: boolean) =>
              terms[all ? 'every' : 'some']((t) => l.toLowerCase().includes(t))
            const at = terms.length
              ? (lines.find((l) => has(l, true)) ?? lines.find((l) => has(l, false)))
              : undefined
            const line = at && around(at, terms, q)
            return { line: line && <Found text={line} terms={terms} /> }
          }
        }
      }),
      ...PROJECT_IDS.flatMap((pid) =>
        threadsNow(pid).map((t) => ({
          key: `th-${pid}-${t.id}`,
          kind: 'thread' as const,
          title: t.name,
          projectId: pid,
          icon: <ThreadIcon thread={t} className="size-4" />,
          words: words(t.name, projectOf(pid)?.name, 'thread'),
          open: () => go(`/p/${pid}/t/${t.id}`)
        }))
      ),
      // Your chats in this workspace, by their name, who's in them and what was said.
      ...chats
        .filter((c) => isListed(c))
        .map((c) => {
          const said = c.msgs.filter((m) => m.text.trim() && !m.sending).reverse()
          const who = (m: (typeof said)[number]) =>
            m.duet ? `${first(m.who)}’s Bobbin` : m.who === ME.id ? 'You' : first(m.who)
          return {
            key: `c-${c.id}`,
            kind: 'chat' as const,
            title: c.name,
            projectId: '',
            icon: <MessageCircle className={icon} />,
            words: words(
              c.name,
              ...c.members.map((m) => PEOPLE[m]?.name),
              ...said.map((m) => m.text)
            ),
            open: () => go(`/chats/${c.id}`),
            detail: (terms: string[], q: string) => {
              const m = best(said, (x) => x.text, terms)
              if (!m) return {}
              const line = (terms.length && around(m.text, terms, q)) || m.text
              return {
                line: (
                  <>
                    {who(m)}: <Found text={line} terms={terms} />
                  </>
                ),
                side: dayLabel(m.at)
              }
            }
          }
        }),
      // The people you work with, by name, and by what they decided.
      ...MEMBERS.filter((id) => id !== ME.id && PEOPLE[id] && !PEOPLE[id].left).map((id) => {
        const theirs = DECISIONS.filter(
          (d) => PROJECT_IDS.includes(d.project) && !withdrawn(d) && decidedBy(d) === id
        ).sort((a, b) => (b.decidedAt ?? b.at).localeCompare(a.decidedAt ?? a.at))
        return {
          key: `pe-${id}`,
          kind: 'person' as const,
          title: PEOPLE[id].name,
          projectId: '',
          icon: <PersonAvatar id={id} className="size-5" />,
          words: words(PEOPLE[id].name, PEOPLE[id].email, ...theirs.map((d) => d.title)),
          // Your chat with them.
          open: () => {
            close()
            void chatFor(undefined, id)
          },
          detail: (terms: string[]) => {
            const d = best(theirs, (x) => x.title, terms)
            if (!d) return {}
            return {
              line: (
                <>
                  {markOf(d.status) === 'filled' ? 'Decided' : 'Asked'} “
                  <Found text={d.title} terms={terms} />”
                </>
              ),
              side: short(projectOf(d.project)?.name ?? '')
            }
          }
        }
      }),
      ...MY_PROJECTS.map((p) => ({
        key: `p-${p.id}`,
        kind: 'project' as const,
        title: p.name,
        projectId: p.id,
        icon: <FolderKanban className={icon} />,
        words: words(p.name, 'project'),
        open: () => go(`/p/${p.id}/home`)
      }))
    ]
    const rank = (h: Hit) =>
      (h.projectId === here ? 0 : 1) + (h.status ? RANK.indexOf(markOf(h.status)) / 10 : 0)
    return hits.sort((a, b) => rank(a) - rank(b))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version, tasks, artifacts, chats, here, searchOpen])

  // Every word typed has to appear; titles that start with the query come first.
  const q = query.trim().toLowerCase()
  const terms = useMemo(() => (q ? q.split(/\s+/) : []), [q])
  const matched = useMemo(() => {
    if (!q) return all.filter((h) => h.kind !== 'project')
    const score = (h: Hit) =>
      h.title.toLowerCase().startsWith(q) ? 0 : h.title.toLowerCase().includes(q) ? 1 : 2
    return all
      .filter((h) => terms.every((t) => h.words.includes(t)))
      .sort((a, b) => score(a) - score(b))
  }, [all, q, terms])

  const inStates = (h: Hit) =>
    h.kind !== 'decision' || !states.length || (!!h.status && states.includes(markOf(h.status)))
  const inAll = (h: Hit) => !!q || !ASKED.includes(h.kind)
  const count = (t: Tag) =>
    matched.filter((h) => (t === 'all' ? inAll(h) : h.kind === t) && inStates(h)).length
  const stateCount = (m: Mark) => matched.filter((h) => !!h.status && markOf(h.status) === m).length
  const shown = matched.filter((h) => (tag === 'all' ? inAll(h) : h.kind === tag) && inStates(h))

  const pick = (t: Tag) => {
    setTag(t)
    if (t !== 'decision') setStates([])
  }
  const toggleState = (m: Mark) =>
    setStates((xs) => (xs.includes(m) ? xs.filter((x) => x !== m) : [...xs, m]))
  // Tab steps through the tags; Backspace on an empty field clears them.
  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Tab') {
      e.preventDefault()
      const i = TAGS.findIndex((t) => t.tag === tag)
      pick(TAGS[(i + (e.shiftKey ? -1 : 1) + TAGS.length) % TAGS.length].tag)
    } else if (e.key === 'Backspace' && !query && (tag !== 'all' || states.length)) {
      if (states.length) setStates(states.slice(0, -1))
      else pick('all')
    }
  }

  return (
    <>
      <Dialog open={searchOpen} onOpenChange={(open) => (open ? setSearchOpen(true) : close())}>
        <DialogContent
          showCloseButton={false}
          data-search-drop="center"
          className="gap-0 overflow-hidden p-0"
        >
          <DialogTitle className="sr-only">Search</DialogTitle>
          <DialogDescription className="sr-only">Search every project</DialogDescription>
          <Command
            shouldFilter={false}
            loop
            className="**:data-[slot=command-input-wrapper]:h-(--search-field-h) **:data-[slot=command-input-wrapper]:gap-2 **:data-[slot=command-input-wrapper]:border-b-0 **:data-[slot=command-input-wrapper]:px-(--search-field-pad) [&_[data-slot=command-input-wrapper]_svg]:size-3.5 [&_[data-slot=command-input-wrapper]_svg]:text-muted-foreground [&_[data-slot=command-input-wrapper]_svg]:opacity-100"
          >
            <CommandInput
              value={query}
              onValueChange={setQuery}
              onKeyDown={onKeyDown}
              placeholder="Search"
              className="h-(--search-field-h) text-sm"
            />
            <div className="flex flex-col gap-2 border-b px-(--search-field-pad) pt-1 pb-3">
              <div
                role="radiogroup"
                aria-label="Type"
                className="flex flex-wrap items-center gap-1.5"
              >
                {TAGS.map(({ tag: t, label }) => (
                  <Chip
                    key={t}
                    role="radio"
                    on={tag === t}
                    onClick={() => pick(t)}
                    count={count(t)}
                    solid
                  >
                    {label}
                  </Chip>
                ))}
              </div>
              {tag === 'decision' && (
                <div
                  role="group"
                  aria-label="Decision state"
                  className="flex flex-wrap items-center gap-1.5"
                >
                  {MARKS.map((m) => (
                    <Chip
                      key={m}
                      on={states.includes(m)}
                      onClick={() => toggleState(m)}
                      count={stateCount(m)}
                    >
                      <MarkIcon mark={m} className="size-3.5 shrink-0" />
                      {MARK_LABEL[m]}
                    </Chip>
                  ))}
                </div>
              )}
            </div>
            <CommandList key={`${tag}-${states.join()}`} className="max-h-(--search-list-h) p-1.5">
              <CommandEmpty className="type-body flex flex-col items-center gap-3 py-16 text-center text-muted-foreground">
                <Illo name="no-projects" className="h-14" />
                Nothing matches
              </CommandEmpty>
              {ORDER.map((k) => {
                const rows = shown.filter((h) => h.kind === k)
                if (!rows.length) return null
                return (
                  <CommandGroup
                    key={k}
                    heading={tag === 'all' ? GROUP[k] : undefined}
                    className="[&_[cmdk-group-heading]]:type-label [&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:pt-3 [&_[cmdk-group-heading]]:pb-1.5 [&_[cmdk-group-heading]]:text-muted-foreground"
                  >
                    {(tag === 'all' ? rows.slice(0, PER_GROUP) : rows).map((h) => (
                      <Row key={h.key} hit={h} terms={terms} q={q} />
                    ))}
                  </CommandGroup>
                )
              })}
            </CommandList>
          </Command>
        </DialogContent>
      </Dialog>
      <TaskSheet
        task={openTask}
        onClose={() => setTaskId(null)}
        onChange={(patch) => openTask && patchTask(openTask.id, patch)}
      />
    </>
  )
}

function Chip({
  on,
  onClick,
  count,
  solid,
  role,
  children
}: {
  on: boolean
  onClick: () => void
  count: number
  solid?: boolean
  role?: string
  children: ReactNode
}) {
  return (
    <button
      type="button"
      role={role}
      aria-checked={role ? on : undefined}
      aria-pressed={role ? undefined : on}
      onClick={onClick}
      // Keep focus in the field so typing carries on after a click.
      onMouseDown={(e) => e.preventDefault()}
      className={cn(
        'type-caption inline-flex h-7 shrink-0 items-center gap-1.5 rounded-full border px-2.5 transition-colors',
        on
          ? solid
            ? 'border-foreground bg-foreground text-background'
            : 'border-foreground bg-muted text-foreground'
          : 'text-muted-foreground hover:bg-muted hover:text-foreground',
        !on && count === 0 && 'opacity-50'
      )}
    >
      {children}
      <span
        className={cn(
          'tabular-nums',
          on && solid ? 'text-background/60' : 'text-muted-foreground/70'
        )}
      >
        {count}
      </span>
    </button>
  )
}

function Row({ hit: h, terms, q }: { hit: Hit; terms: string[]; q: string }) {
  const { line, side } = h.detail?.(terms, q) ?? {}
  return (
    <CommandItem value={h.key} onSelect={h.open} className="type-body gap-3 rounded-md px-3 py-2.5">
      {h.icon}
      {/* Its own width never comes from a long line, so the panel keeps its width. */}
      <span className="flex min-w-0 flex-1 flex-col contain-inline-size">
        <span className="truncate">{h.title}</span>
        {line && <span className="truncate type-caption text-muted-foreground">{line}</span>}
      </span>
      {h.part && (
        <ThreadTag
          projectId={h.projectId}
          part={h.part}
          className="type-caption w-28 shrink-0 text-muted-foreground"
        />
      )}
      {h.kind !== 'project' && (
        <span className="type-caption w-28 shrink-0 truncate text-right text-muted-foreground">
          {side ?? short(projectOf(h.projectId)?.name ?? '')}
        </span>
      )}
    </CommandItem>
  )
}
