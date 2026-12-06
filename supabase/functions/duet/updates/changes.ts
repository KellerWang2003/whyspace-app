// What changed in a project since a moment, as the person who asks can see it, and the lines Claude
// reads to write Latest updates.
//
// The same changes as the card on Home (app/latest-updates.tsx): decisions added since (a decision, or
// an open question), older ones someone decided, edited or brought an earlier version of back since
// (and new ones a teammate changed after, as that teammate's change), knots tied since and artifacts
// updated since. Clashes that came up since are added, since a clash is
// what matters most. Archiving tells nobody, so an archived decision stays out. Everything is read with
// the person's own token, so the database's access rules decide what is in it: a clash held for its
// author, a project they aren't in, all stay out.

import type { SupabaseClient } from 'npm:@supabase/supabase-js@2.119.0'

/** At most this many of each kind, the newest. A Home that has been away that long reads the gist. */
export const MOST = 40

export interface DecisionRow {
  id: string
  title: string
  why: string | null
  // Since Nov 25 a decision is confirmed (decided) or open; inferred no longer comes up.
  state: 'open' | 'inferred' | 'confirmed'
  author_id: string
  created_at: string
  logged_by_tool: string | null
  thread_id: string | null
  replaces_id: string | null
}

/** A version of an older decision saved since: an open question decided, new words, or an earlier version back. */
export interface DecisionVersionRow {
  decision_id: string
  number: number
  kind: 'logged' | 'edited' | 'decided' | 'restored'
  title: string
  why: string | null
  restored_from: number | null
  saved_by: string | null
  tool: string | null
  saved_at: string
}

/** An older decision changed since: its newest version, and what it said before the first change since. */
export interface DecisionEdit {
  decision: DecisionRow
  version: DecisionVersionRow
  before?: { title: string; why: string | null }
}

export interface OlderDecision {
  id: string
  title: string
  state: DecisionRow['state']
  author_id: string
}

export interface ClashRow {
  decision_id: string
  clashes_with_id: string
  note: string
  created_at: string
}

export interface KnotRow {
  id: string
  title: string
  assignee_id: string | null
  created_by: string
  thread_id: string | null
  tied_at: string
}

export interface ArtifactRow {
  id: string
  name: string
  kind: string
  source: string
  owner_id: string | null
  thread_id: string | null
  updated_at: string
}

export interface VersionRow {
  artifact_id: string
  number: number
  note: string | null
  saved_by: string | null
  tool: string | null
  created_at: string
}

export interface Changes {
  /** Decisions added since. */
  decisions: DecisionRow[]
  /** Older decisions someone changed since, newest first. */
  edits: DecisionEdit[]
  /** Decisions the changes point at that aren't changes themselves: what one replaces or clashes with. */
  older: Map<string, OlderDecision>
  /** Open clashes on a changed decision, or that came up since. */
  clashes: ClashRow[]
  knots: KnotRow[]
  artifacts: ArtifactRow[]
  versions: VersionRow[]
  threads: Map<string, string>
  people: Map<string, string>
  /** How many there were before MOST cut them, when it did. */
  total: number
}

type Read<T> = { data: T[] | null; error: { code?: string; message?: string } | null }
const rows = <T>(read: Read<T>, where: string): T[] => {
  if (read.error) throw Object.assign(new Error(`${where}: ${read.error.message}`), read.error)
  return read.data ?? []
}

const DECISION =
  'id, title, why, state, author_id, created_at, logged_by_tool, thread_id, replaces_id'

/** Reads what changed in the project since `since` (an ISO time), as the person whose token `db` carries. */
export async function readChanges(
  db: SupabaseClient,
  projectId: string,
  since: string,
  myId: string
): Promise<Changes> {
  const [threads, decisions, saves, clashes, knots, artifacts, versions] = await Promise.all([
    db.from('threads').select('id, name').eq('project_id', projectId),
    db
      .from('decisions')
      .select(DECISION)
      .eq('project_id', projectId)
      .is('withdrawn_at', null)
      .gt('created_at', since)
      .order('created_at', { ascending: false })
      .limit(MOST),
    db
      .from('decision_versions')
      .select('decision_id, number, kind, title, why, restored_from, saved_by, tool, saved_at')
      .eq('project_id', projectId)
      .gt('number', 1)
      .gt('saved_at', since)
      .order('saved_at', { ascending: false })
      .limit(MOST * 2),
    db
      .from('clashes')
      .select('decision_id, clashes_with_id, note, created_at')
      .eq('project_id', projectId)
      .eq('state', 'open'),
    db
      .from('knots')
      .select('id, title, assignee_id, created_by, thread_id, tied_at')
      .eq('project_id', projectId)
      .eq('state', 'tied')
      .gt('tied_at', since)
      .order('tied_at', { ascending: false })
      .limit(MOST),
    db
      .from('artifacts')
      .select('id, name, kind, source, owner_id, thread_id, updated_at')
      .eq('project_id', projectId)
      // An archived one is out of the work, so it's not news (Dec 6).
      .is('archived_at', null)
      .gt('updated_at', since)
      .order('updated_at', { ascending: false })
      .limit(MOST),
    db
      .from('artifact_versions')
      .select('artifact_id, number, note, saved_by, tool, created_at')
      .eq('project_id', projectId)
      .gt('created_at', since)
      .order('created_at', { ascending: false })
      .limit(MOST)
  ])

  // A decision added since is news as it is now (as on Home). Unless someone else saved its newest
  // version: then it's their edit, so nobody reads as deciding words a teammate wrote.
  const fresh = rows<DecisionRow>(decisions, 'decisions')
  const saved = rows<DecisionVersionRow>(saves, 'decision versions')
  const authorOf = new Map(fresh.map((d) => [d.id, d.author_id]))
  const newestSave = (id: string): DecisionVersionRow | undefined =>
    saved.find((v) => v.decision_id === id)
  const added = fresh.filter((d) => {
    const by = newestSave(d.id)?.saved_by
    return !by || by === d.author_id
  })
  const addedIds = new Set(added.map((d) => d.id))
  // The rest's news is its newest version since. What it said before is the version before the first
  // one saved since: for one added since, the first one someone other than its author saved.
  const newest = new Map<string, DecisionVersionRow>()
  const first = new Map<string, number>()
  for (const v of saved) {
    if (addedIds.has(v.decision_id)) continue
    if (!newest.has(v.decision_id)) newest.set(v.decision_id, v)
    if (v.saved_by && v.saved_by === authorOf.get(v.decision_id)) continue
    first.set(v.decision_id, Math.min(first.get(v.decision_id) ?? v.number, v.number))
  }
  const editedIds = [...newest.keys()].slice(0, MOST)
  const [editedRows, earlier] = editedIds.length
    ? await Promise.all([
        db
          .from('decisions')
          .select(DECISION)
          .in('id', editedIds)
          .is('withdrawn_at', null)
          .then((read) => rows<DecisionRow>(read, 'changed decisions')),
        db
          .from('decision_versions')
          .select('decision_id, number, title, why')
          .in('decision_id', editedIds)
          .then((read) =>
            rows<{ decision_id: string; number: number; title: string; why: string | null }>(
              read,
              'earlier versions'
            )
          )
      ])
    : [[], []]
  const edits: DecisionEdit[] = editedRows
    .map((decision) => {
      const before = earlier.find(
        (v) => v.decision_id === decision.id && v.number === (first.get(decision.id) ?? 0) - 1
      )
      return {
        decision,
        version: newest.get(decision.id)!,
        before: before && { title: before.title, why: before.why }
      }
    })
    .sort((a, b) => b.version.saved_at.localeCompare(a.version.saved_at))

  const ids = new Set([...addedIds, ...edits.map((e) => e.decision.id)])
  const open = rows<ClashRow>(clashes, 'clashes').filter(
    (c) => ids.has(c.decision_id) || c.created_at > since
  )

  // The decisions the changes point at: what one replaces or clashes with.
  const refs = new Set<string>()
  for (const d of added) if (d.replaces_id) refs.add(d.replaces_id)
  for (const c of open) [c.decision_id, c.clashes_with_id].forEach((id) => refs.add(id))
  for (const id of ids) refs.delete(id)
  const older = new Map(
    (refs.size
      ? rows<OlderDecision>(
          await db
            .from('decisions')
            .select('id, title, state, author_id')
            .in('id', [...refs]),
          'older decisions'
        )
      : []
    ).map((d) => [d.id, d])
  )

  const knotRows = rows<KnotRow>(knots, 'knots')
  const artifactRows = rows<ArtifactRow>(artifacts, 'artifacts')
  const versionRows = rows<VersionRow>(versions, 'versions')

  const who = new Set<string>()
  for (const d of [...added, ...editedRows, ...older.values()]) who.add(d.author_id)
  for (const e of edits) if (e.version.saved_by) who.add(e.version.saved_by)
  for (const k of knotRows) who.add(k.assignee_id ?? k.created_by)
  for (const a of artifactRows) if (a.owner_id) who.add(a.owner_id)
  for (const v of versionRows) if (v.saved_by) who.add(v.saved_by)
  who.delete(myId)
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
    decisions: added,
    edits,
    older,
    clashes: open,
    knots: knotRows,
    artifacts: artifactRows,
    versions: versionRows,
    threads: new Map(
      rows<{ id: string; name: string }>(threads, 'threads').map((t) => [t.id, t.name])
    ),
    people: new Map(people.map((p) => [p.id, p.name])),
    total: added.length + newest.size + knotRows.length + artifactRows.length
  }
}

/** Nothing changed: no decision, clash, knot or artifact. */
export const isQuiet = (c: Changes): boolean =>
  !c.decisions.length &&
  !c.edits.length &&
  !c.clashes.length &&
  !c.knots.length &&
  !c.artifacts.length

const quoted = (title: string): string => `“${title.trim()}”`

/** A sentence ends on one full stop, whatever its last mark was. */
const sentence = (text: string): string => {
  const clean = text.trim().replace(/\s+/g, ' ')
  return /[.!?…]["”’)]?$/.test(clean) ? clean : `${clean}.`
}

/**
 * The changes as Claude reads them: one line each, oldest first. "You" is the person it writes for,
 * and teammates go by their first names.
 */
export function linesOf(c: Changes, myId: string): string[] {
  const name = (id: string | null | undefined, possessive = false): string => {
    if (!id) return possessive ? 'someone’s' : 'someone'
    if (id === myId) return possessive ? 'your' : 'you'
    const first = (c.people.get(id) ?? 'Someone').trim().split(/\s+/)[0]
    return possessive ? `${first}’s` : first
  }
  const inThread = (thread: string | null): string => {
    const t = thread ? c.threads.get(thread) : undefined
    return t ? ` in the thread ${t}` : ''
  }
  const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1)
  const lines: { at: string; text: string }[] = []

  // A decision is decided the moment it's logged (Nov 25); an open question waits for someone to decide it.
  for (const d of c.decisions) {
    const replaces = d.replaces_id ? c.older.get(d.replaces_id) : undefined
    const parts =
      d.state === 'open'
        ? [
            `${cap(name(d.author_id))} asked an open question${inThread(d.thread_id)}: ${quoted(d.title)}`,
            'Nobody has decided it yet'
          ]
        : [
            `${cap(name(d.author_id))} decided ${quoted(d.title)}${inThread(d.thread_id)}${d.logged_by_tool ? `, logged with ${d.logged_by_tool}` : ''}`,
            d.why?.trim() ? `Why: ${d.why}` : '',
            replaces
              ? `It replaces ${name(replaces.author_id, true)} decision ${quoted(replaces.title)}`
              : ''
          ]
    lines.push({ at: d.created_at, text: parts.filter(Boolean).map(sentence).join(' ') })
  }

  // An older decision someone changed since: who changed it and what it says now.
  for (const { decision: d, version: v, before } of c.edits) {
    const by = cap(name(v.saved_by))
    const whose = name(d.author_id, true)
    const where = inThread(d.thread_id)
    const why = v.why?.trim() && v.why !== before?.why ? `Why: ${v.why}` : ''
    const parts =
      v.kind === 'decided'
        ? [
            `${by} decided ${whose} open question${before ? ` ${quoted(before.title)}` : ''}${where}: ${quoted(v.title)}`,
            why
          ]
        : v.kind === 'restored'
          ? [
              `${by} brought back an earlier version of ${whose} decision${where}: ${quoted(v.title)}`
            ]
          : [
              `${by} edited ${whose} decision${v.tool ? ` with ${v.tool}` : ''}${where}. It now says ${quoted(v.title)}`,
              before && before.title !== v.title ? `Before, it said ${quoted(before.title)}` : '',
              why
            ]
    lines.push({ at: v.saved_at, text: parts.filter(Boolean).map(sentence).join(' ') })
  }

  for (const x of c.clashes) {
    const mine = c.decisions.find((d) => d.id === x.decision_id) ?? c.older.get(x.decision_id)
    const theirs =
      c.decisions.find((d) => d.id === x.clashes_with_id) ?? c.older.get(x.clashes_with_id)
    if (!mine || !theirs) continue
    lines.push({
      at: x.created_at,
      text: [
        `Clash: ${name(mine.author_id, true)} decision ${quoted(mine.title)} goes against ${name(theirs.author_id, true)} decision ${quoted(theirs.title)}`,
        x.note?.trim() ? `Whyspace says why: ${sentence(x.note)}` : ''
      ]
        .filter(Boolean)
        .map(sentence)
        .join(' ')
    })
  }

  for (const k of c.knots)
    lines.push({
      at: k.tied_at,
      text: sentence(
        `${cap(name(k.assignee_id ?? k.created_by))} finished the task ${quoted(k.title)}${inThread(k.thread_id)}`
      )
    })

  for (const a of c.artifacts) {
    const saves = c.versions.filter((v) => v.artifact_id === a.id)
    if (saves.length) {
      for (const v of saves) {
        const tool = v.tool ? ` with ${v.tool}` : ''
        lines.push({
          at: v.created_at,
          text: [
            `${cap(name(v.saved_by))} saved version ${v.number} of the doc ${quoted(a.name)}${tool}${inThread(a.thread_id)}`,
            v.note?.trim() ? `What changed: ${sentence(v.note)}` : ''
          ]
            .filter(Boolean)
            .map(sentence)
            .join(' ')
        })
      }
      continue
    }
    const where = a.source && !/^(link|whyspace)$/i.test(a.source) ? ` in ${a.source}` : ''
    lines.push({
      at: a.updated_at,
      text: sentence(
        `${cap(name(a.owner_id, true))} ${a.kind.replace(/_/g, ' ')} ${quoted(a.name)}${where} was updated${inThread(a.thread_id)}`
      )
    })
  }

  return lines.sort((x, y) => x.at.localeCompare(y.at)).map((l) => `- ${l.text}`)
}

/** What Claude wrote, as one or two plain sentences that fit the card. Empty when nothing usable came back. */
export function cleanSummary(text: string, most = 320): string {
  let s = text
    .replace(/[*_`#>]+/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^["“]+|["”]+$/g, '')
    .trim()
  if (s.length > most) {
    const cut = s.slice(0, most)
    const end = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('! '), cut.lastIndexOf('? '))
    s = end > 40 ? cut.slice(0, end + 1) : ''
  }
  // A sentence that stops halfway is no summary.
  return /[.!?…]["”’)]?$/.test(s) ? s : ''
}
