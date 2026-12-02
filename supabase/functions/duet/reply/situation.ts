// The chat as a Duet reads it, from what the database sends back or from a test chat: no database,
// no network, so think.test.ts can check it with Node.

import type { Decided, Level, Said, Situation } from './think.ts'

// Everyone goes by their first name in a chat.
export const firstOf = (name: unknown): string =>
  (typeof name === 'string' ? name.trim().split(/\s+/)[0] : '') || 'Someone'

/** "Ana", "Ana and Raj", "Ana, Raj and Kim", from the full names the database joins with "and". */
export function byOf(names: unknown): string | undefined {
  if (typeof names !== 'string' || !names.trim()) return undefined
  const all = names.split(' and ').map(firstOf)
  return all.length > 1 ? `${all.slice(0, -1).join(', ')} and ${all[all.length - 1]}` : all[0]
}

// What duet_reply_read sends back (private.duet_reply_read in the migration).
type Person = { id: string; name: string }
type Spoken = { who: string; duet: boolean; body: string }
export type ReadBack =
  | { act: false; why: string }
  | {
      act: true
      message: { id: string; body: string; at: string; quote?: Spoken }
      chat: { id: string; kind: 'dm' | 'group'; workspace_id: string }
      asker: Person
      owner: Person & { level: Level | 'off' }
      people: Person[]
      before: (Spoken & { at: string })[]
      projects: { id: string; name: string; linked: boolean }[]
      decisions: {
        id: string
        title: string
        why?: string
        decided_by?: string
        project_id?: string
        project?: string
        thread?: string
      }[]
    }

/** The chat as the Duet reads it, everyone by first name. */
export function situationOf(r: Extract<ReadBack, { act: true }>): Situation {
  const names = new Map(r.people.map((p) => [p.id, firstOf(p.name)]))
  const said = (s: Spoken): Said => ({
    who: names.get(s.who) ?? (s.who === r.owner.id ? firstOf(r.owner.name) : 'Someone'),
    ...(s.duet && { duet: true }),
    body: s.body
  })
  return {
    kind: r.chat.kind,
    owner: firstOf(r.owner.name),
    asker: firstOf(r.asker.name),
    people: r.people.map((p) => firstOf(p.name)),
    level: r.owner.level === 'draft' ? 'draft' : 'answer',
    message: r.message.body,
    ...(r.message.quote && { quote: said(r.message.quote) }),
    before: r.before.map(said),
    decisions: r.decisions.map((d): Decided => ({
      id: d.id,
      title: d.title,
      ...(d.why && { why: d.why }),
      ...(byOf(d.decided_by) && { by: byOf(d.decided_by) }),
      ...(d.project && { project: d.project }),
      ...(d.project_id && { project_id: d.project_id }),
      ...(d.thread && { thread: d.thread })
    })),
    projects: r.projects.map((p) => ({ id: p.id, name: p.name, ...(p.linked && { linked: true }) }))
  }
}

const text = (v: unknown, most: number): string | undefined => {
  const s = typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : ''
  return s ? s.slice(0, most) : undefined
}

/** A dry run's chat, with its decisions and projects numbered from 1. Null when it isn't one. */
export function testOf(body: Record<string, unknown>): Situation | null {
  const t = body.test as Record<string, unknown> | null
  const owner = text(t?.owner, 40)
  const asker = text(t?.asker, 40)
  const message = text(t?.message, 2000)
  if (!t || !owner || !asker || !message || !Array.isArray(t.decisions)) return null
  if (t.kind !== 'dm' && t.kind !== 'group') return null
  if (t.level !== 'answer' && t.level !== 'draft') return null
  if (t.decisions.length > 300) return null
  const said = (raw: unknown): Said | null => {
    const s = raw as Record<string, unknown> | null
    const who = text(s?.who, 40)
    const body = text(s?.body, 400)
    return who && body ? { who, ...(s?.duet === true && { duet: true }), body } : null
  }
  const before: Said[] = []
  for (const raw of Array.isArray(t.before) ? t.before.slice(-8) : []) {
    const s = said(raw)
    if (!s) return null
    before.push(s)
  }
  const decisions: Decided[] = []
  for (const [i, raw] of t.decisions.entries()) {
    const d = raw as Record<string, unknown> | null
    const title = text(d?.title, 200)
    if (!title) return null
    decisions.push({
      id: String(i + 1),
      title,
      why: text(d?.why, 2000),
      by: text(d?.by, 80),
      project: text(d?.project, 80),
      thread: text(d?.thread, 80)
    })
  }
  const projects: Situation['projects'] = []
  for (const [i, raw] of (Array.isArray(t.projects) ? t.projects.slice(0, 50) : []).entries()) {
    const p = raw as Record<string, unknown> | null
    const name = text(p?.name, 80)
    if (!name) return null
    projects.push({ id: String(i + 1), name, ...(p?.linked === true && { linked: true }) })
  }
  const quote = t.quote ? said(t.quote) : null
  return {
    kind: t.kind,
    owner,
    asker,
    people: Array.isArray(t.people)
      ? t.people.map((p) => text(p, 40)).filter((p): p is string => !!p)
      : [asker, owner],
    level: t.level,
    message,
    ...(quote && { quote }),
    before,
    decisions,
    projects
  }
}
