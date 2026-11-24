// What changed in a project since a moment, as the person who asks can see it, and the lines Claude
// reads to write Latest updates.
//
// The same changes as the card on Home (app/latest-updates.tsx): decisions logged since, decisions
// a teammate confirmed since, knots tied since and artifacts updated since. Clashes that came up
// since are added, since a clash is what matters most. Everything is read with the person's own
// token, so the database's access rules decide what is in it: a clash held for its author, a
// project they aren't in, all stay out.

import type { SupabaseClient } from 'npm:@supabase/supabase-js@2.119.0'

/** At most this many of each kind, the newest. A Home that has been away that long reads the gist. */
export const MOST = 40

export interface DecisionRow {
  id: string
  title: string
  why: string | null
  state: 'open' | 'inferred' | 'confirmed'
  author_id: string
  confirmed_by: string | null
  created_at: string
  confirmed_at: string | null
  logged_by_tool: string | null
  thread_id: string | null
  replaces_id: string | null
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
  decisions: DecisionRow[]
  /** Decisions the changes point at that aren't changes themselves: what one replaces or clashes with. */
  older: Map<string, OlderDecision>
  /** Open clashes on a changed decision, or that came up since. */
  clashes: ClashRow[]
  /** Decisions that build on a confirmed one, so a guess among them reads as from precedent. */
  precedent: Set<string>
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

const newest = <T>(list: T[], at: (item: T) => string): T[] =>
  [...list].sort((a, b) => at(b).localeCompare(at(a))).slice(0, MOST)

/** Reads what changed in the project since `since` (an ISO time), as the person whose token `db` carries. */
export async function readChanges(
  db: SupabaseClient,
  projectId: string,
  since: string,
  myId: string
): Promise<Changes> {
  const [threads, decisions, clashes, links, knots, artifacts, versions] = await Promise.all([
    db.from('threads').select('id, name').eq('project_id', projectId),
    db
      .from('decisions')
      .select(
        'id, title, why, state, author_id, confirmed_by, created_at, confirmed_at, logged_by_tool, thread_id, replaces_id'
      )
      .eq('project_id', projectId)
      .is('withdrawn_at', null)
      .or(`created_at.gt.${since},confirmed_at.gt.${since}`)
      .order('created_at', { ascending: false })
      .limit(MOST * 2),
    db
      .from('clashes')
      .select('decision_id, clashes_with_id, note, created_at')
      .eq('project_id', projectId)
      .eq('state', 'open'),
    db.from('decision_links').select('decision_id, follows_id').eq('project_id', projectId),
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

  // A decision counts when it was logged since, or a teammate confirmed it since (as on Home).
  const all = rows<DecisionRow>(decisions, 'decisions').filter(
    (d) => d.created_at > since || confirmedSince(d, since, myId)
  )
  const changed = newest(all, (d) => [d.created_at, d.confirmed_at ?? ''].sort().pop()!)
  const ids = new Set(changed.map((d) => d.id))
  const open = rows<ClashRow>(clashes, 'clashes').filter(
    (c) => ids.has(c.decision_id) || c.created_at > since
  )
  const follows = rows<{ decision_id: string; follows_id: string }>(links, 'decision links').filter(
    (l) => ids.has(l.decision_id)
  )

  // The decisions the changes point at: what one replaces, clashes with or builds on.
  const refs = new Set<string>()
  for (const d of changed) if (d.replaces_id) refs.add(d.replaces_id)
  for (const c of open) [c.decision_id, c.clashes_with_id].forEach((id) => refs.add(id))
  for (const l of follows) refs.add(l.follows_id)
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
  const stateOf = (id: string): DecisionRow['state'] | undefined =>
    changed.find((d) => d.id === id)?.state ?? older.get(id)?.state
  const precedent = new Set(
    follows.filter((l) => stateOf(l.follows_id) === 'confirmed').map((l) => l.decision_id)
  )

  const knotRows = rows<KnotRow>(knots, 'knots')
  const artifactRows = rows<ArtifactRow>(artifacts, 'artifacts')
  const versionRows = rows<VersionRow>(versions, 'versions')

  const who = new Set<string>()
  for (const d of [...changed, ...older.values()]) who.add(d.author_id)
  for (const d of changed) if (d.confirmed_by) who.add(d.confirmed_by)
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
    decisions: changed,
    older,
    clashes: open,
    precedent,
    knots: knotRows,
    artifacts: artifactRows,
    versions: versionRows,
    threads: new Map(
      rows<{ id: string; name: string }>(threads, 'threads').map((t) => [t.id, t.name])
    ),
    people: new Map(people.map((p) => [p.id, p.name])),
    total: all.length + knotRows.length + artifactRows.length
  }
}

/** A teammate confirmed it since: the confirming is news even for a decision logged before. */
const confirmedSince = (d: DecisionRow, since: string, myId: string): boolean =>
  d.state === 'confirmed' &&
  !!d.confirmed_at &&
  d.confirmed_at > since &&
  d.confirmed_at > d.created_at &&
  (d.confirmed_by ?? d.author_id) !== myId

/** Nothing changed: no decision, clash, knot or artifact. */
export const isQuiet = (c: Changes): boolean =>
  !c.decisions.length && !c.clashes.length && !c.knots.length && !c.artifacts.length

const quoted = (title: string): string => `“${title.trim()}”`

/** A sentence ends on one full stop, whatever its last mark was. */
const sentence = (text: string): string => {
  const clean = text.trim().replace(/\s+/g, ' ')
  return /[.!?…]["”’)]?$/.test(clean) ? clean : `${clean}.`
}

/** How settled a decision is, in Whyspace's words. */
function markOf(d: { id: string; state: DecisionRow['state'] }, c: Changes): string {
  if (c.clashes.some((x) => x.decision_id === d.id)) return 'Clash'
  if (d.state === 'confirmed') return 'Confirmed'
  if (d.state === 'open') return 'Open, a question nobody has answered yet'
  return c.precedent.has(d.id)
    ? 'From precedent, a guess that builds on a confirmed decision'
    : 'Guess, not confirmed yet'
}

/**
 * The changes as Claude reads them: one line each, oldest first. "You" is the person it writes for,
 * and teammates go by their first names.
 */
export function linesOf(c: Changes, since: string, myId: string): string[] {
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

  for (const d of c.decisions) {
    if (d.created_at > since) {
      const tool = d.logged_by_tool ? ` with ${d.logged_by_tool}` : ''
      const replaces = d.replaces_id ? c.older.get(d.replaces_id) : undefined
      const parts = [
        `${cap(name(d.author_id))} logged a decision${tool}${inThread(d.thread_id)}: ${quoted(d.title)}`,
        `Mark: ${markOf(d, c)}`,
        d.why?.trim() ? `Why: ${d.why}` : '',
        replaces
          ? `It replaces ${name(replaces.author_id, true)} decision ${quoted(replaces.title)}`
          : ''
      ]
      lines.push({ at: d.created_at, text: parts.filter(Boolean).map(sentence).join(' ') })
    }
    if (confirmedSince(d, since, myId))
      lines.push({
        at: d.confirmed_at!,
        text: sentence(
          `${cap(name(d.confirmed_by ?? d.author_id))} confirmed ${name(d.author_id, true)} decision ${quoted(d.title)}`
        )
      })
  }

  for (const x of c.clashes) {
    const mine = c.decisions.find((d) => d.id === x.decision_id) ?? c.older.get(x.decision_id)
    const theirs =
      c.decisions.find((d) => d.id === x.clashes_with_id) ?? c.older.get(x.clashes_with_id)
    if (!mine || !theirs) continue
    lines.push({
      at: x.created_at,
      text: [
        `Clash: ${name(mine.author_id, true)} decision ${quoted(mine.title)} goes against ${name(theirs.author_id, true)} confirmed decision ${quoted(theirs.title)}`,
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
        `${cap(name(k.assignee_id ?? k.created_by))} tied the knot ${quoted(k.title)}${inThread(k.thread_id)}`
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
