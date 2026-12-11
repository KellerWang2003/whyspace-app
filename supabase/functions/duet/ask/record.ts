// What the Duet reads before it answers: the projects, docs and decisions the person asking can
// see in the workspace, and the one tool that opens a doc.
//
// The database hands the record over in one read, as the person asking (duet_record), so its
// access rules decide what is in it. Here it is turned into words. The order never changes from
// one question to the next, and a new decision goes at the end, so Claude reads everything before
// it from its cache.
//
// The context docs of the projects and threads (the short doc at the top of each, Nov 25) come
// last, as their own entries: they are the big picture the Duet starts from, and they change after
// a burst of decisions, so only the end of the record is read again.
//
// Files the team added from Google Drive (Keller, Dec 11) are docs here too: Whyspace keeps a copy of each
// one's words, which open_doc opens, and says what the person asking can do with it in Drive, so the
// Bobbin knows which ones it may suggest a change to (drive.ts, change_file).
//
// Claude knows each thing by a short name, like decision-12 or doc-3: its place in the record.
// A short name costs a fraction of an id to read, and it is harder to get wrong when Claude asks
// to open a doc. What an answer cites is turned back into ids here (`sources`).

import type { SupabaseClient } from 'npm:@supabase/supabase-js@2.119.0'
import type { Entry, Tool } from '../../_shared/claude.ts'
import { isUuid } from '../../_shared/http.ts'
import { type Copy, type DriveRow, changeable, editOf } from './drive.ts'

type Named = { id: string; title: string }

interface ProjectRow {
  id: string
  name: string
  about?: string
  archived?: boolean
  threads?: string[]
}

interface DecisionRow extends Named {
  why?: string
  /** Confirmed (decided), Open or Clash, as the database says it for AI tools. */
  mark: string
  decided_by?: string
  /** Who decided it: its author, or whoever decided it as an open question. */
  confirmed_by?: string
  decided_at?: string
  logged_by_tool?: string
  project_id: string
  project?: string
  thread?: string
  decide_by?: string
  replaces?: Named
  replaced_by?: Named
  builds_on?: Named[]
  options?: { title: string; why_not?: string }[]
  sources?: { kind: string; label: string; tool?: string; quote?: string }[]
  clashes_with?: (Named & { note?: string })[]
}

interface DocRow {
  id: string
  name: string
  /** doc: its text is kept in Whyspace. link: it lives in another tool. upload: a file. */
  kind: 'doc' | 'link' | 'upload'
  lives_in?: string
  project_id: string
  project?: string
  thread?: string
  summary?: string
  updated_at?: string
  /** The newest version's number, for a doc kept in Whyspace. */
  version?: number
  text?: string
  /** A file from Google Drive: what Whyspace keeps of it, and what the person asking can do with it there. */
  drive?: DriveRow
}

/** What a short name stands for. */
export type Source =
  | { kind: 'project'; id: string }
  | { kind: 'decision'; id: string }
  | { kind: 'doc'; id: string }
  | { kind: 'context'; id: string }

export interface TeamRecord {
  /** Everything Claude is given to read, in an order that stays the same. */
  entries: Entry[]
  /** What each short name in `entries` stands for, like decision-12. */
  sources: Map<string, Source>
  /** The short name of each decision and doc, by id. */
  names: Map<string, string>
  projects: Map<string, ProjectRow>
  decisions: Map<string, DecisionRow>
  docs: Map<string, DocRow>
  /** The version of each doc kept in Whyspace: the newest when the record was read, or the one opened since. */
  versions: Map<string, number>
}

const list = <T>(value: unknown): T[] => (Array.isArray(value) ? (value as T[]) : [])

const DAY = new Intl.DateTimeFormat('en-US', { dateStyle: 'long', timeZone: 'UTC' })
const day = (at?: string): string => {
  const date = at ? new Date(at) : null
  return date && !Number.isNaN(date.getTime()) ? DAY.format(date) : ''
}

/** A sentence ends on one full stop, whatever its last mark was. */
const sentence = (text: string): string => {
  const clean = text.trim()
  return /[.!?…]["”’)]?$/.test(clean) ? clean : `${clean}.`
}

const where = (project?: string, thread?: string): string =>
  project ? `In the project ${project}${thread ? `, thread ${thread}` : ''}.` : ''

const quoted = (title: string): string => `“${title}”`

function projectEntry(p: ProjectRow, source: string): Entry {
  return {
    source,
    title: p.name,
    text: [
      `Project: ${p.name}${p.archived ? ' (archived)' : ''}`,
      p.about ? `About: ${sentence(p.about)}` : '',
      p.threads?.length ? `Threads: ${p.threads.join(', ')}.` : ''
    ]
  }
}

/** A doc kept in Whyspace has its text here, in versions. Anything else lives in another tool. */
const kept = (d: DocRow): boolean => d.kind === 'doc' && !!d.version

/** Where a doc lives, when that isn't Whyspace. "Link" is what a plain link is saved under. */
const livesIn = (d: DocRow): string =>
  d.lives_in && !/^link$/i.test(d.lives_in) ? d.lives_in : 'another tool'

function docEntry(d: DocRow, source: string): Entry {
  if (d.drive) return driveEntry(d, d.drive, source)
  return {
    source,
    title: d.name,
    text: [
      `Doc: ${d.name}`,
      kept(d)
        ? `Kept in Whyspace, at version ${d.version}. To read it, use open_doc with the id ${source}.`
        : d.kind === 'upload'
          ? "A file uploaded to Whyspace. It can't be opened here."
          : `Lives in ${livesIn(d)}, so it can't be opened here.`,
      where(d.project, d.thread),
      d.summary ? `About: ${sentence(d.summary)}` : '',
      day(d.updated_at) ? `Last changed on ${day(d.updated_at)}.` : ''
    ]
  }
}

/** What kind of Google Drive file it is, in a few words. */
const KINDS = { docs: 'A Google Doc', sheets: 'A Google Sheet', slides: 'A Google Slides deck' }
const driveKind = (mime: string): string => {
  const edit = editOf(mime)
  return edit ? KINDS[edit] : 'A file'
}

/** What the person asking can do with a Drive file there, and so whether their Bobbin may change it. */
function driveAccess(f: DriveRow): string {
  if (f.gone)
    return "It was deleted in Drive, so it can't be changed. Its copy is the last one Whyspace read."
  if (f.access === 'none') return "They can't open it in Drive, so it can't be changed."
  if (f.access === 'view' || f.access === 'comment')
    return "They can only view it in Drive, so it can't be changed."
  if (!changeable(f)) return "Whyspace can't change this kind of file."
  return 'When they ask you to change it, suggest the change with change_file.'
}

/** A file from Google Drive: Whyspace keeps a copy of its words, as it last read them. */
function driveEntry(d: DocRow, f: DriveRow, source: string): Entry {
  const read = day(f.read_at)
  return {
    source,
    title: d.name,
    text: [
      `File from Google Drive: ${d.name}`,
      `${driveKind(f.mime_type)} in Google Drive, added to Whyspace.`,
      f.has_text
        ? `Whyspace keeps a copy of its words${read ? `, last read on ${read}` : ''}${f.cut ? ', only its start since it is long' : ''}. To read it, use open_doc with the id ${source}.`
        : "Whyspace doesn't keep its words, so it can't be opened here.",
      driveAccess(f),
      where(d.project, d.thread),
      d.summary ? `About: ${sentence(d.summary)}` : ''
    ]
  }
}

// Every decision is decided or open (Nov 25): decided the moment it's logged, open while it's a question
// nobody has decided. One that goes against another says so at its end.
function decisionEntry(d: DecisionRow, source: string): Entry {
  const open = d.mark === 'Open'
  const on = day(d.decided_at)
  // An open question someone else decided: who asked it, then who decided it.
  const answered =
    !open && d.confirmed_by && !(d.decided_by ?? '').split(' and ').includes(d.confirmed_by)
      ? d.confirmed_by
      : undefined
  return {
    source,
    title: d.title,
    text: [
      `${open ? 'Open question' : 'Decision'}: ${d.title}`,
      [
        answered
          ? `${d.decided_by ? `Asked by ${d.decided_by}. ` : ''}Decided by ${answered}.`
          : d.decided_by
            ? `${open ? 'Asked' : 'Decided'} by ${d.decided_by}${on ? ` on ${on}` : ''}.`
            : '',
        open ? 'Nobody has decided it yet.' : '',
        d.logged_by_tool ? `Logged with ${d.logged_by_tool}.` : '',
        where(d.project, d.thread),
        day(d.decide_by) ? `To be decided by ${day(d.decide_by)}.` : ''
      ]
        .filter(Boolean)
        .join(' '),
      open ? '' : d.why ? `Why: ${sentence(d.why)}` : 'Why: no reason was given.',
      ...(d.options ?? []).map(
        (o) =>
          `An option not taken: ${o.title}${o.why_not ? `. Why not: ${sentence(o.why_not)}` : '.'}`
      ),
      ...(d.sources ?? []).map(
        (s) =>
          `Where it came from: ${s.label}${s.tool ? ` (${s.tool})` : ''}${s.quote ? `. It said: ${quoted(s.quote)}` : '.'}`
      ),
      d.builds_on?.length
        ? `Builds on: ${d.builds_on.map((b) => quoted(b.title)).join(', ')}.`
        : '',
      d.replaces ? `It replaced an earlier decision: ${quoted(d.replaces.title)}.` : '',
      d.replaced_by
        ? `It has been replaced by a newer decision: ${quoted(d.replaced_by.title)}. Answer from the newer one.`
        : '',
      ...(d.clashes_with ?? []).map(
        (c) =>
          `It goes against the decision ${quoted(c.title)}${c.note ? `. ${sentence(c.note)}` : '.'}`
      )
    ]
  }
}

/** A project's or a thread's context doc, as the record holds it. */
interface ContextRow {
  id: string
  project: string
  /** The thread's name, or none for the project's own doc. */
  thread?: string
  body: string
  written_at?: string
}

function contextEntry(c: ContextRow, source: string): Entry {
  const changed = day(c.written_at)
  return {
    source,
    title: c.thread ? `Context: ${c.project}, ${c.thread}` : `Context: ${c.project}`,
    text: [
      `Context doc of ${c.thread ? `the thread ${c.thread} in the project ${c.project}` : `the project ${c.project}`}: what it's for, where it stands and what's still open.${changed ? ` Last changed on ${changed}.` : ''}`,
      ...c.body
        .split(/\n\s*\n/)
        .map((p) => p.trim())
        .filter(Boolean)
    ]
  }
}

/** The context docs of the projects in the record, the project's own first, then its threads' in order. */
async function loadContexts(db: SupabaseClient, projects: ProjectRow[]): Promise<ContextRow[]> {
  const ids = projects.map((p) => p.id)
  if (!ids.length) return []
  const [docs, threads] = await Promise.all([
    db
      .from('context_docs')
      .select('id, project_id, thread_id, body, written_at')
      .in('project_id', ids)
      .not('body', 'is', null),
    db.from('threads').select('id, name, position, archived_at').in('project_id', ids)
  ])
  if (docs.error) throw docs.error
  if (threads.error) throw threads.error
  const thread = new Map(
    (threads.data ?? []).map((t) => [
      t.id as string,
      t as { name: string; position: number; archived_at: string | null }
    ])
  )
  const order = new Map(ids.map((id, i) => [id, i]))
  return (docs.data ?? [])
    .filter(
      (d) => !d.thread_id || (thread.has(d.thread_id) && !thread.get(d.thread_id)!.archived_at)
    )
    .sort(
      (a, b) =>
        (order.get(a.project_id) ?? 0) - (order.get(b.project_id) ?? 0) ||
        (a.thread_id ? (thread.get(a.thread_id)?.position ?? 0) + 1 : 0) -
          (b.thread_id ? (thread.get(b.thread_id)?.position ?? 0) + 1 : 0)
    )
    .map((d) => ({
      id: d.id,
      project: projects.find((p) => p.id === d.project_id)?.name ?? '',
      thread: d.thread_id ? thread.get(d.thread_id)?.name : undefined,
      body: d.body as string,
      written_at: d.written_at ?? undefined
    }))
}

/** The record of one workspace, as the person behind `db` sees it. */
export async function loadRecord(db: SupabaseClient, workspaceId: string): Promise<TeamRecord> {
  const [{ data, error }, drive] = await Promise.all([
    db.rpc('duet_record', { p_workspace_id: workspaceId }),
    db.rpc('duet_drive_files', { p_workspace_id: workspaceId })
  ])
  if (error) throw error
  // A database without Drive files yet answers as before.
  if (drive.error) console.error('duet ask: reading the Drive files', drive.error.message)
  const driveOf = new Map(list<DriveRow>(drive.error ? [] : drive.data).map((f) => [f.id, f]))
  const projects = list<ProjectRow>(data?.projects)
  const docs = list<DocRow>(data?.docs).map((d) =>
    driveOf.has(d.id) ? { ...d, drive: driveOf.get(d.id) } : d
  )
  const decisions = list<DecisionRow>(data?.decisions)
  const contexts = await loadContexts(
    db,
    projects.filter((p) => !p.archived)
  )

  const sources = new Map<string, Source>()
  const names = new Map<string, string>()
  const named = <T extends { id: string }>(
    kind: Source['kind'],
    rows: T[],
    entry: (row: T, source: string) => Entry
  ): Entry[] =>
    rows.map((row, i) => {
      const source = `${kind}-${i + 1}`
      sources.set(source, { kind, id: row.id })
      names.set(row.id, source)
      return entry(row, source)
    })

  return {
    // Decisions last: they are added to most often, and whatever comes before a change stays cached.
    entries: [
      ...named('project', projects, projectEntry),
      ...named('doc', docs, docEntry),
      ...named('decision', decisions, decisionEntry),
      ...named('context', contexts, contextEntry)
    ],
    sources,
    names,
    projects: new Map(projects.map((p) => [p.id, p])),
    decisions: new Map(decisions.map((d) => [d.id, d])),
    docs: new Map(docs.map((d) => [d.id, d])),
    versions: new Map(docs.flatMap((d) => (kept(d) ? [[d.id, d.version as number]] : [])))
  }
}

// A doc's text in parts of about a paragraph, so a citation points at the part it used.
const PART = 1200
const PARTS = 400
function parts(text: string): string[] {
  const out: string[] = []
  for (const paragraph of text.split(/\n\s*\n/)) {
    const p = paragraph.trim()
    if (!p) continue
    const last = out[out.length - 1]
    if (last !== undefined && (out.length >= PARTS || last.length + p.length < PART))
      out[out.length - 1] = `${last}\n\n${p}`
    else out.push(p)
  }
  return out
}

/**
 * The tool that opens a doc. It opens a doc kept in Whyspace at its newest version, or Whyspace's copy of a
 * file from Google Drive, as the person asking, and only one that is in their record of this workspace.
 */
export function openDoc(db: SupabaseClient, record: TeamRecord): Tool {
  return {
    name: 'open_doc',
    description:
      "Opens one of the team's docs that is kept in Whyspace, or Whyspace's copy of a file from Google Drive, and gives back its newest text, which you can then answer from. Give the doc's id as the record lists it, like doc-3. Work that lives in another tool can't be opened.",
    input: {
      properties: {
        id: { type: 'string', description: "The doc's id from the record, like doc-3." }
      },
      required: ['id'],
      additionalProperties: false
    },
    async run(input) {
      const id = docId(input.id, record)
      const source = id && record.names.get(id)
      if (!id || !source) return { error: 'There is no doc with that id in the record.' }
      if (record.docs.get(id)?.drive) return openCopy(db, id, source)
      const { data, error } = await db.rpc('duet_doc', { p_artifact_id: id })
      if (error) throw error
      const doc = data as DocRow | null
      if (!doc) return { error: "That doc isn't here anymore." }
      if (!kept(doc) || !doc.text?.trim())
        return {
          error: `${doc.name} lives in ${livesIn(doc)}. Whyspace doesn't keep its text, so it can't be opened.`
        }
      // The version that was read is the one the answer cites, even if a newer one was saved since
      // the record was read.
      record.versions.set(id, doc.version as number)
      return {
        entries: [{ source, title: `${doc.name}, version ${doc.version}`, text: parts(doc.text) }]
      }
    }
  }
}

/** A Drive file's copy, as Whyspace last read it. */
async function openCopy(
  db: SupabaseClient,
  id: string,
  source: string
): Promise<{ entries: Entry[] } | { error: string }> {
  const { data, error } = await db.rpc('duet_drive_copy', { p_artifact_id: id })
  if (error) throw error
  const copy = data as Copy | null
  if (!copy) return { error: "That file isn't here anymore." }
  if (!copy.text?.trim())
    return {
      error: `Whyspace doesn't keep the words of ${copy.name}, so it can't be opened. It lives in Google Drive.`
    }
  const read = day(copy.read_at)
  return {
    entries: [
      {
        source,
        title: `${copy.name}, as Whyspace last read it${read ? ` on ${read}` : ''}`,
        text: parts(copy.text)
      }
    ]
  }
}

/** Whether there's a doc the Bobbin can open: one kept in Whyspace, or a Drive file with a copy. */
export const opensDocs = (record: TeamRecord): boolean =>
  [...record.docs.values()].some((d) => d.kind === 'doc' || !!d.drive?.has_text)

/** The Drive file Claude means, by its short name in the record or by its own id. */
export function driveFileOf(value: unknown, record: TeamRecord): DriveRow | null {
  const id = docId(value, record)
  return (id && record.docs.get(id)?.drive) || null
}

/** Whether there's a Drive file the Bobbin may suggest a change to. */
export const changesFiles = (record: TeamRecord): boolean =>
  [...record.docs.values()].some((d) => !!d.drive && changeable(d.drive))

/** The doc Claude means, by its short name in the record or by its own id. */
export function docId(value: unknown, record: TeamRecord): string | null {
  if (typeof value !== 'string') return null
  const name = value.trim().toLowerCase()
  const source = record.sources.get(name)
  if (source) return source.kind === 'doc' ? source.id : null
  return isUuid(name) && record.docs.has(name) ? name : null
}
