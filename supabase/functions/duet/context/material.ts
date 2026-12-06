// What a context doc is written from, read as the person who asks, and the words Claude reads.
//
// A thread's doc is written from the thread's own decisions, docs and knots. A project's doc is
// written from its threads' context docs, plus the decisions, docs and knots that belong to no
// thread, so it never reads every decision at once. Everything is read with the person's own
// token, so the database's access rules decide what goes in.
//
// The doc is due for a rewrite when something it's written from changed after the moment its
// newest version covers (`covers_at`). For a thread that's the newest `updated_at` of its
// decisions (archived ones too), artifacts and knots, and of what its artifacts were built from
// (Built from, and when someone said so). An archived artifact counts by when it was archived:
// archiving keeps its own time, but changes what the doc should say, and the doc is written
// without it. For a project it's the newest version of any of its threads' docs, and the newest
// change to what belongs to no thread. The app works out the same moment from what it loaded
// (CONTEXT_NEWEST in lib/workspace.ts), so both agree on when a doc is due.

import type { SupabaseClient } from 'npm:@supabase/supabase-js@2.119.0'

/** At most this many of each, the newest. A thread that big reads the gist. */
export const MOST = { decisions: 60, artifacts: 30, knots: 40, untold: 60 }

export interface DocNow {
  id: string
  number: number
  body: string | null
  by_whyspace: boolean
  written_by: string | null
  written_at: string | null
  /** '-infinity' until a version covers anything. */
  covers_at: string
}

export interface DecisionRow {
  id: string
  title: string
  why: string | null
  state: string
  author_id: string
  logged_by_tool: string | null
  thread_id: string | null
  replaces_id: string | null
  created_at: string
  updated_at: string
  withdrawn_at: string | null
}

export interface ArtifactRow {
  id: string
  name: string
  kind: string
  source: string
  summary: string | null
  version: string | null
  owner_id: string | null
  thread_id: string | null
  created_at: string
  updated_at: string
}

/** An artifact it was built from: another artifact in the project, maybe in another thread. */
export interface SourceRow {
  id: string
  name: string
  version: string | null
  updated_at: string
}

/** Someone said an artifact was built from another (artifact_sources). */
export interface BuiltFromRow {
  artifact_id: string
  source_id: string
  added_by: string | null
  created_at: string
}

export interface VersionRow {
  artifact_id: string
  number: number
  note: string | null
  saved_by: string | null
  tool: string | null
  created_at: string
}

export interface KnotRow {
  id: string
  title: string
  state: string
  assignee_id: string | null
  created_by: string
  due_on: string | null
  tied_at: string | null
  thread_id: string | null
  created_at: string
  updated_at: string
}

/** A thread as a project's doc reads it: its own context doc, or a little about it when it has none. */
export interface ThreadAbout {
  id: string
  name: string
  intent: string | null
  doc: { body: string; written_at: string } | null
  /** Only for a thread with no doc yet: its newest decisions and how much it holds. */
  decisions: { title: string; open: boolean }[]
  knotsOpen: number
}

export interface Material {
  kind: 'thread' | 'project'
  project: { id: string; name: string; brief: string | null; workspace_id: string }
  thread: { id: string; name: string; intent: string | null } | null
  doc: DocNow | null
  /** Current decisions, newest change first. */
  decisions: DecisionRow[]
  /** Decisions archived since the doc's newest version. */
  archived: DecisionRow[]
  artifacts: ArtifactRow[]
  /** What those artifacts were built from, oldest link first, and the artifacts they name. */
  builtFrom: BuiltFromRow[]
  sources: SourceRow[]
  /** Versions of its docs saved since the doc's newest version. */
  versions: VersionRow[]
  knots: KnotRow[]
  /** A project's threads, in their order. Empty for a thread. */
  threads: ThreadAbout[]
  people: Map<string, string>
  /** The newest change among what the doc is written from, or null when there's nothing. */
  newest: string | null
}

type Failure = { code?: string; message?: string }
type Read<T> = { data: T[] | null; error: Failure | null }
const rows = <T>(read: Read<T>, where: string): T[] => {
  if (read.error) throw Object.assign(new Error(`${where}: ${read.error.message}`), read.error)
  return read.data ?? []
}

/** A moment as a number, so times written in different ways compare right. -infinity is never. */
export const timeOf = (at: string | null | undefined): number => {
  if (!at || at === '-infinity') return Number.NEGATIVE_INFINITY
  const t = Date.parse(at)
  return Number.isNaN(t) ? Number.NEGATIVE_INFINITY : t
}

/** The latest of some moments, as it was written, or null. */
export function latest(times: (string | null | undefined)[]): string | null {
  let best: string | null = null
  for (const t of times) if (t && t !== '-infinity' && timeOf(t) > timeOf(best)) best = t
  return best
}

/** The moment the doc's newest version covers, or null while it covers nothing. */
export const coversOf = (doc: DocNow | null): string | null =>
  doc && doc.covers_at && doc.covers_at !== '-infinity' ? doc.covers_at : null

/** Something changed after the doc's newest version, or there's no version yet and something to write about. */
export function isDue(m: Pick<Material, 'doc' | 'newest'>): boolean {
  if (!m.newest) return false
  if (!m.doc?.body) return true
  return timeOf(m.newest) > timeOf(coversOf(m.doc))
}

const DOC_COLUMNS = 'id, number, body, by_whyspace, written_by, written_at, covers_at'
const DECISION_COLUMNS =
  'id, title, why, state, author_id, logged_by_tool, thread_id, replaces_id, created_at, updated_at, withdrawn_at'
const ARTIFACT_COLUMNS =
  'id, name, kind, source, summary, version, owner_id, thread_id, created_at, updated_at'
const KNOT_COLUMNS =
  'id, title, state, assignee_id, created_by, due_on, tied_at, thread_id, created_at, updated_at'

/** The doc of a thread, or of the project with no thread. Null when nobody has written one. */
export async function readDoc(
  db: SupabaseClient,
  projectId: string,
  threadId: string | null
): Promise<DocNow | null> {
  const query = db.from('context_docs').select(DOC_COLUMNS).eq('project_id', projectId)
  const { data, error } = await (
    threadId ? query.eq('thread_id', threadId) : query.is('thread_id', null)
  ).maybeSingle()
  if (error) throw Object.assign(new Error(`context doc: ${error.message}`), error)
  return (data as DocNow | null) ?? null
}

/**
 * Everything one doc is written from: a thread's (with `threadId`) or the project's own. The
 * decisions, artifacts and knots are those of the thread, or for a project those in no thread.
 */
export async function readMaterial(
  db: SupabaseClient,
  project: Material['project'],
  thread: Material['thread'],
  doc: DocNow | null
): Promise<Material> {
  // The thread's own rows, or for a project the ones in no thread, the newest change first.
  // Archived artifacts are out of the work until someone restores them (Dec 6): the doc leaves them out, and
  // `archived` reads only them, newest archived first, for when one was last archived.
  const scoped = (
    table: string,
    columns: string,
    most: number,
    archived = false
  ): PromiseLike<unknown> => {
    const all = db.from(table).select(columns).eq('project_id', project.id)
    const q =
      table !== 'artifacts'
        ? all
        : archived
          ? all.not('archived_at', 'is', null)
          : all.is('archived_at', null)
    return (thread ? q.eq('thread_id', thread.id) : q.is('thread_id', null))
      .order(archived ? 'archived_at' : 'updated_at', { ascending: false })
      .limit(most)
  }
  const [decisions, artifacts, knots, shelved] = await Promise.all([
    scoped('decisions', DECISION_COLUMNS, MOST.decisions * 2),
    scoped('artifacts', ARTIFACT_COLUMNS, MOST.artifacts),
    scoped('knots', KNOT_COLUMNS, MOST.knots),
    scoped('artifacts', 'archived_at', 1, true)
  ])
  const all = rows(decisions as unknown as Read<DecisionRow>, 'decisions')
  const artifactRows = rows(artifacts as unknown as Read<ArtifactRow>, 'artifacts')
  const knotRows = rows(knots as unknown as Read<KnotRow>, 'knots')
  const lastArchived = rows(shelved as unknown as Read<{ archived_at: string }>, 'archived')
  const covers = coversOf(doc)
  const since = (at: string | null): boolean => !!at && timeOf(at) > timeOf(covers)

  const artifactIds = artifactRows.map((a) => a.id)
  const [versions, builtFrom] = await Promise.all([
    covers && artifactIds.length
      ? db
          .from('artifact_versions')
          .select('artifact_id, number, note, saved_by, tool, created_at')
          .eq('project_id', project.id)
          .in('artifact_id', artifactIds)
          .gt('created_at', covers)
          .order('created_at', { ascending: false })
          .limit(MOST.artifacts)
          .then((r) => rows(r as unknown as Read<VersionRow>, 'versions'))
      : [],
    artifactIds.length
      ? db
          .from('artifact_sources')
          .select('artifact_id, source_id, added_by, created_at')
          .eq('project_id', project.id)
          .in('artifact_id', artifactIds)
          .order('created_at')
          .then((r) => rows(r as unknown as Read<BuiltFromRow>, 'built from'))
      : []
  ])
  const sourceIds = [...new Set(builtFrom.map((l) => l.source_id))]
  // An archived source is left out of the words, though when it was archived still makes the doc due.
  const everySource = sourceIds.length
    ? rows<SourceRow & { archived_at: string | null }>(
        await db
          .from('artifacts')
          .select('id, name, version, updated_at, archived_at')
          .eq('project_id', project.id)
          .in('id', sourceIds),
        'sources'
      )
    : []
  const sources: SourceRow[] = everySource
    .filter((x) => !x.archived_at)
    .map(({ id, name, version, updated_at }) => ({ id, name, version, updated_at }))

  // A project's doc reads its threads' docs. A thread with no doc yet adds its newest decisions.
  let threads: ThreadAbout[] = []
  let threadDocTimes: string[] = []
  if (!thread) {
    const [list, docs] = await Promise.all([
      db
        .from('threads')
        .select('id, name, intent, archived_at, position')
        .eq('project_id', project.id)
        .is('archived_at', null)
        .order('position'),
      db
        .from('context_docs')
        .select('thread_id, body, written_at')
        .eq('project_id', project.id)
        .not('thread_id', 'is', null)
    ])
    const docRows = rows<{ thread_id: string; body: string | null; written_at: string | null }>(
      docs,
      'thread docs'
    )
    const docOf = new Map(docRows.map((d) => [d.thread_id, d]))
    const listRows = rows<{ id: string; name: string; intent: string | null }>(list, 'threads')
    threadDocTimes = docRows.flatMap((d) => (d.written_at ? [d.written_at] : []))
    const untold = listRows.filter((t) => !docOf.get(t.id)?.body).map((t) => t.id)
    const [toldRows, openRows] = untold.length
      ? await Promise.all([
          db
            .from('decisions')
            .select('thread_id, title, state, updated_at')
            .eq('project_id', project.id)
            .in('thread_id', untold)
            .is('withdrawn_at', null)
            .order('updated_at', { ascending: false })
            .limit(MOST.untold)
            .then((r) =>
              rows(
                r as unknown as Read<{ thread_id: string; title: string; state: string }>,
                'thread decisions'
              )
            ),
          db
            .from('knots')
            .select('thread_id')
            .eq('project_id', project.id)
            .in('thread_id', untold)
            .neq('state', 'tied')
            .limit(MOST.untold)
            .then((r) => rows(r as unknown as Read<{ thread_id: string }>, 'thread knots'))
        ])
      : [[], []]
    threads = listRows.map((t) => {
      const d = docOf.get(t.id)
      return {
        id: t.id,
        name: t.name,
        intent: t.intent,
        doc: d?.body && d.written_at ? { body: d.body, written_at: d.written_at } : null,
        decisions: toldRows
          .filter((x) => x.thread_id === t.id)
          .slice(0, 4)
          .map((x) => ({ title: x.title, open: x.state === 'open' })),
        knotsOpen: openRows.filter((x) => x.thread_id === t.id).length
      }
    })
  }

  // Who's who, by first name.
  const who = new Set<string>()
  for (const d of all) who.add(d.author_id)
  for (const a of artifactRows) if (a.owner_id) who.add(a.owner_id)
  for (const v of versions) if (v.saved_by) who.add(v.saved_by)
  for (const l of builtFrom) if (l.added_by) who.add(l.added_by)
  for (const k of knotRows) {
    who.add(k.created_by)
    if (k.assignee_id) who.add(k.assignee_id)
  }
  if (doc?.written_by) who.add(doc.written_by)
  const people = who.size
    ? rows<{ id: string; name: string }>(
        await db
          .from('profiles')
          .select('id, name')
          .in('id', [...who]),
        'people'
      )
    : []

  return {
    kind: thread ? 'thread' : 'project',
    project,
    thread,
    doc,
    decisions: all.filter((d) => !d.withdrawn_at).slice(0, MOST.decisions),
    archived: all.filter((d) => d.withdrawn_at && since(d.withdrawn_at)),
    artifacts: artifactRows,
    builtFrom,
    sources,
    versions,
    knots: knotRows,
    threads,
    people: new Map(people.map((p) => [p.id, p.name])),
    newest: latest([
      ...all.map((d) => d.updated_at),
      ...artifactRows.map((a) => a.updated_at),
      ...lastArchived.map((a) => a.archived_at),
      ...builtFrom.map((l) => l.created_at),
      ...everySource.map((x) => x.archived_at ?? x.updated_at),
      ...knotRows.map((k) => k.updated_at),
      ...threadDocTimes
    ])
  }
}

// The words Claude reads ----------------------------------------------------------------------

const quoted = (title: string): string => `“${title.trim().replace(/\s+/g, ' ')}”`

/** A sentence ends on one full stop, whatever its last mark was. */
const sentence = (text: string): string => {
  const clean = text.trim().replace(/\s+/g, ' ')
  return /[.!?…]["”’)]?$/.test(clean) ? clean : `${clean}.`
}

/** At most `most` characters, cut at a word. */
const short = (text: string, most: number): string => {
  const clean = text.trim().replace(/\s+/g, ' ')
  if (clean.length <= most) return clean
  const cut = clean.slice(0, most)
  return `${cut.slice(0, Math.max(cut.lastIndexOf(' '), most - 20)).trim()}…`
}

const firstName = (m: Material, id: string | null | undefined): string =>
  id ? ((m.people.get(id) ?? 'Someone').trim().split(/\s+/)[0] ?? 'Someone') : 'Someone'

/** How settled a decision is, in plain words: decided, or an open question. */
function stateWords(d: DecisionRow): string {
  return d.state === 'open' ? 'Open question, nobody has answered it yet' : 'Decided'
}

function decisionLine(m: Material, d: DecisionRow): string {
  const who = firstName(m, d.author_id)
  const tool = d.logged_by_tool ? ` with ${d.logged_by_tool}` : ''
  const replaced = d.replaces_id ? m.decisions.find((x) => x.id === d.replaces_id) : undefined
  return [
    quoted(d.title),
    d.state === 'open'
      ? `${stateWords(d)}. Asked by ${who}${tool}`
      : `${stateWords(d)} by ${who}${tool}`,
    d.why?.trim() ? `Why: ${short(d.why, 300)}` : '',
    replaced ? `It replaces the decision ${quoted(replaced.title)}` : ''
  ]
    .filter(Boolean)
    .map(sentence)
    .join(' ')
}

/** A list in words: “a”, “a and b”, “a, b and c”. */
const andList = (items: string[]): string =>
  items.length < 2 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`

/** What an artifact was built from, and which of those changed after it last did. */
export function sourcesOf(m: Material, a: ArtifactRow): { source: SourceRow; changed: boolean }[] {
  return m.builtFrom
    .filter((l) => l.artifact_id === a.id)
    .flatMap((l) => {
      const source = m.sources.find((x) => x.id === l.source_id)
      return source ? [{ source, changed: timeOf(source.updated_at) > timeOf(a.updated_at) }] : []
    })
}

function artifactLine(m: Material, a: ArtifactRow): string {
  const kind = a.kind.replace(/_/g, ' ')
  const where = a.source && !/^(link|whyspace)$/i.test(a.source) ? ` in ${a.source}` : ''
  const version = a.version?.trim() ? `, ${a.version.trim()}` : ''
  const from = sourcesOf(m, a)
  const changed = from.filter((f) => f.changed).map((f) => quoted(f.source.name))
  return [
    `${quoted(a.name)}, a ${kind}${where}${version}`,
    a.summary?.trim() ? short(a.summary, 200) : '',
    from.length
      ? `Built from ${andList(from.map((f) => `${quoted(f.source.name)}${f.source.version?.trim() ? ` (${f.source.version.trim()})` : ''}`))}`
      : '',
    changed.length ? `${andList(changed)} changed after ${quoted(a.name)} was last updated` : ''
  ]
    .filter(Boolean)
    .map(sentence)
    .join(' ')
}

const KNOT_STATE: Record<string, string> = {
  open: 'still to do',
  in_progress: 'in progress',
  tied: 'done'
}

function knotLine(m: Material, k: KnotRow): string {
  const who = k.assignee_id ? `, ${firstName(m, k.assignee_id)} has it` : ', nobody has it yet'
  const due = k.due_on && k.state !== 'tied' ? `, due ${k.due_on}` : ''
  return sentence(
    `${quoted(k.title)}, ${KNOT_STATE[k.state] ?? k.state}${k.state === 'tied' ? '' : who}${due}`
  )
}

/** What changed after the doc's newest version, one line each, oldest first. */
export function changesOf(m: Material): string[] {
  const covers = coversOf(m.doc)
  if (!m.doc?.body) return []
  const after = (at: string | null | undefined): boolean => !!at && timeOf(at) > timeOf(covers)
  const lines: { at: string; text: string }[] = []
  for (const d of m.decisions) {
    if (after(d.created_at)) {
      lines.push({
        at: d.created_at,
        text: `${firstName(m, d.author_id)} ${d.state === 'open' ? 'asked an open question' : 'logged a decision'}${d.logged_by_tool ? ` with ${d.logged_by_tool}` : ''}: ${quoted(d.title)}`
      })
    } else if (after(d.updated_at)) {
      lines.push({ at: d.updated_at, text: `The decision ${quoted(d.title)} was changed` })
    }
  }
  for (const d of m.archived)
    lines.push({
      at: d.withdrawn_at!,
      text: `The decision ${quoted(d.title)} was archived, so it no longer stands`
    })
  for (const a of m.artifacts) {
    const saves = m.versions.filter((v) => v.artifact_id === a.id)
    if (after(a.created_at)) {
      lines.push({ at: a.created_at, text: `${firstName(m, a.owner_id)} added ${quoted(a.name)}` })
    } else if (saves.length) {
      for (const v of saves)
        lines.push({
          at: v.created_at,
          text: [
            `${firstName(m, v.saved_by)} saved version ${v.number} of ${quoted(a.name)}${v.tool ? ` with ${v.tool}` : ''}`,
            v.note?.trim() ? `What changed: ${short(v.note, 200)}` : ''
          ]
            .filter(Boolean)
            .map(sentence)
            .join(' ')
        })
    } else if (after(a.updated_at)) {
      lines.push({ at: a.updated_at, text: `${quoted(a.name)} was updated` })
    }
  }
  for (const l of m.builtFrom) {
    const a = m.artifacts.find((x) => x.id === l.artifact_id)
    const source = m.sources.find((x) => x.id === l.source_id)
    if (a && source && after(l.created_at))
      lines.push({
        at: l.created_at,
        text: `${firstName(m, l.added_by)} said ${quoted(a.name)} was built from ${quoted(source.name)}`
      })
  }
  // A source in another thread changed. One in this thread already has its own line.
  for (const source of m.sources) {
    if (m.artifacts.some((x) => x.id === source.id) || !after(source.updated_at)) continue
    const built = m.builtFrom
      .filter((l) => l.source_id === source.id)
      .flatMap((l) => m.artifacts.filter((x) => x.id === l.artifact_id).map((x) => quoted(x.name)))
    lines.push({
      at: source.updated_at,
      text: `${quoted(source.name)}, which ${andList(built)} was built from, was updated`
    })
  }
  for (const k of m.knots) {
    if (after(k.created_at))
      lines.push({
        at: k.created_at,
        text: `${firstName(m, k.created_by)} added the task ${quoted(k.title)}`
      })
    else if (k.state === 'tied' && after(k.tied_at))
      lines.push({
        at: k.tied_at!,
        text: `${firstName(m, k.assignee_id ?? k.created_by)} finished the task ${quoted(k.title)}`
      })
    else if (after(k.updated_at))
      lines.push({ at: k.updated_at, text: `The task ${quoted(k.title)} changed` })
  }
  for (const t of m.threads)
    if (t.doc && after(t.doc.written_at))
      lines.push({ at: t.doc.written_at, text: `The context doc of the thread ${t.name} changed` })
  return lines.sort((x, y) => timeOf(x.at) - timeOf(y.at)).map((l) => `- ${sentence(l.text)}`)
}

/** The words Claude is given. */
export function promptOf(m: Material): string {
  const parts: string[] = []
  parts.push(
    m.thread
      ? `[The context doc of the thread ${m.thread.name}, in the project ${m.project.name}.]`
      : `[The context doc of the project ${m.project.name}, at the top of its Home.]`
  )
  if (m.project.brief?.trim())
    parts.push(`The project's brief, as the team wrote it:\n${short(m.project.brief, 600)}`)
  if (m.thread?.intent?.trim())
    parts.push(`What the thread is for, as the team wrote it:\n${short(m.thread.intent, 300)}`)

  if (m.doc?.body) {
    const by = m.doc.by_whyspace
      ? 'Whyspace wrote it'
      : `${firstName(m, m.doc.written_by)} wrote it`
    parts.push(`The doc as it is now (version ${m.doc.number}, ${by}):\n${m.doc.body.trim()}`)
    const changes = changesOf(m)
    parts.push(
      changes.length
        ? `What changed since that version, oldest first:\n${changes.join('\n')}`
        : 'What changed since that version: nothing that it would mention.'
    )
  }

  if (m.kind === 'project') {
    const told = m.threads.map((t) => {
      if (t.doc) return `The thread ${t.name}. Its context doc says:\n${t.doc.body.trim()}`
      const about = [
        t.intent?.trim() ? `What it's for: ${short(t.intent, 200)}` : '',
        t.decisions.length
          ? `Its newest decisions: ${t.decisions.map((d) => `${quoted(d.title)}${d.open ? ' (open)' : ''}`).join(', ')}`
          : 'No decisions yet',
        t.knotsOpen ? `${t.knotsOpen} ${t.knotsOpen === 1 ? 'task' : 'tasks'} still to do` : ''
      ]
        .filter(Boolean)
        .map(sentence)
        .join(' ')
      return `The thread ${t.name}, with no context doc yet. ${about}`
    })
    parts.push(
      told.length
        ? `The project's threads:\n\n${told.join('\n\n')}`
        : 'The project has no threads yet.'
    )
  }

  const scope = m.kind === 'project' ? 'in no thread' : 'in the thread'
  const decisions = m.decisions.map((d) => `- ${decisionLine(m, d)}`)
  const artifacts = m.artifacts.map((a) => `- ${artifactLine(m, a)}`)
  // Knots still to do first, then the newest tied ones.
  const knots = [...m.knots]
    .sort((a, b) => Number(a.state === 'tied') - Number(b.state === 'tied'))
    .map((k) => `- ${knotLine(m, k)}`)
  parts.push(
    decisions.length
      ? `Decisions ${scope}, newest first:\n${decisions.join('\n')}`
      : `No decisions ${scope}.`
  )
  if (artifacts.length) parts.push(`Docs and other artifacts ${scope}:\n${artifacts.join('\n')}`)
  if (knots.length) parts.push(`Tasks ${scope}:\n${knots.join('\n')}`)
  return parts.join('\n\n')
}

const plural = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`

/** What Whyspace wrote a version after, in a few words, for History. */
export function noteOf(m: Material): string {
  if (!m.doc?.body) return 'First version'
  const covers = coversOf(m.doc)
  const after = (at: string | null | undefined): boolean => !!at && timeOf(at) > timeOf(covers)
  const added = m.decisions.filter((d) => after(d.created_at)).length
  const changed = m.decisions.filter((d) => !after(d.created_at) && after(d.updated_at)).length
  const archived = m.archived.length
  const docs =
    m.artifacts.filter((a) => after(a.updated_at)).length +
    m.sources.filter((x) => !m.artifacts.some((a) => a.id === x.id) && after(x.updated_at)).length
  const knots = m.knots.filter((k) => after(k.updated_at)).length
  const threads = m.threads.filter((t) => t.doc && after(t.doc.written_at)).length
  const parts = [
    added && plural(added, 'new decision', 'new decisions'),
    changed && plural(changed, 'changed decision', 'changed decisions'),
    archived && plural(archived, 'archived decision', 'archived decisions'),
    docs && plural(docs, 'updated artifact', 'updated artifacts'),
    knots && plural(knots, 'task changed', 'tasks changed'),
    threads && plural(threads, 'thread moved on', 'threads moved on')
  ].filter((p): p is string => !!p)
  if (!parts.length) return 'Brought up to date'
  const joined =
    parts.length === 1
      ? parts[0]
      : `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`
  return `After ${joined}`
}

/** The most a doc holds, a little under the database's 2,000 characters. */
export const MOST_CHARS = 1800

/**
 * What Claude wrote, as plain paragraphs: no Markdown, no list marks, no quotes around it, at most
 * four paragraphs and MOST_CHARS characters, cut at a sentence. Empty when nothing usable came back.
 */
export function cleanDoc(text: string): string {
  const paragraphs = text
    .replace(/\r\n?/g, '\n')
    .split(/\n\s*\n/)
    .map((p) =>
      p
        .split('\n')
        // A heading isn't part of the doc: the card has its own.
        .filter((line) => !/^\s{0,3}#{1,6}\s/.test(line))
        .map((line) =>
          line
            .replace(/^\s{0,3}(#{1,6}\s+|>\s?|[-*•]\s+|\d+[.)]\s+)/, '')
            .replace(/\*\*|__|`/g, '')
            .replace(/(^|\s)[*_]([^*_\n]+)[*_](?=\s|[.,;:!?]|$)/g, '$1$2')
            .trim()
        )
        .filter(Boolean)
        .join(' ')
        .replace(/\s+/g, ' ')
        .trim()
    )
    .filter(Boolean)
  if (!paragraphs.length) return ''
  // A doc that came back wrapped in quotes loses them.
  const first = paragraphs[0]
  const last = paragraphs[paragraphs.length - 1]
  if (/^["“]/.test(first) && /["”]$/.test(last)) {
    paragraphs[0] = first.replace(/^["“]+/, '')
    paragraphs[paragraphs.length - 1] = paragraphs[paragraphs.length - 1].replace(/["”]+$/, '')
  }
  const kept: string[] = []
  let length = 0
  for (const p of paragraphs.slice(0, 4)) {
    const room = MOST_CHARS - length - (kept.length ? 2 : 0)
    if (p.length <= room) {
      kept.push(p)
      length += p.length + (kept.length > 1 ? 2 : 0)
      continue
    }
    // The paragraph that doesn't fit keeps its whole sentences that do.
    const cut = p.slice(0, room)
    const end = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('! '), cut.lastIndexOf('? '))
    if (end > 40) kept.push(cut.slice(0, end + 1))
    break
  }
  const doc = kept.join('\n\n').trim()
  // A doc that stops halfway through a sentence is no doc.
  return /[.!?…]["”’)]?$/.test(doc) ? doc : ''
}
