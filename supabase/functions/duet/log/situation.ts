// The chat as your Bobbin reads it to log a decision, from what the database sends back or from a test
// chat: no database, no network, so think.test.ts can check it with Node.

import { firstOf } from '../reply/situation.ts'
import type { Mode, Project, Said, Situation } from './think.ts'

// What duet_log_read sends back (private.duet_log_read in the migration).
type Person = { id: string; name: string }
type Spoken = { who: string; duet: boolean; body: string }
export type ReadBack =
  | { act: false; why: string; mode: Mode }
  | {
      act: true
      mode: Mode
      message: { id: string; body: string; at: string; quote?: Spoken }
      chat: { id: string; kind: 'dm' | 'group'; workspace_id: string }
      person: Person
      people: Person[]
      before: Spoken[]
      projects: {
        id: string
        name: string
        linked: boolean
        threads: { id: string; name: string; linked: boolean }[]
      }[]
    }

/** The chat as your Bobbin reads it, everyone by first name. */
export function situationOf(r: Extract<ReadBack, { act: true }>): Situation {
  const names = new Map([
    [r.person.id, firstOf(r.person.name)],
    ...r.people.map((p): [string, string] => [p.id, firstOf(p.name)])
  ])
  const said = (s: Spoken): Said => ({
    who: names.get(s.who) ?? 'Someone',
    ...(s.duet && { duet: true }),
    body: s.body
  })
  return {
    mode: r.mode,
    kind: r.chat.kind,
    person: firstOf(r.person.name),
    people: r.people.map((p) => ({ id: p.id, name: firstOf(p.name) })),
    message: r.message.body,
    ...(r.message.quote && { quote: said(r.message.quote) }),
    before: r.before.map(said),
    projects: r.projects.map((p) => ({
      id: p.id,
      name: p.name,
      ...(p.linked && { linked: true }),
      threads: p.threads.map((t) => ({ id: t.id, name: t.name, ...(t.linked && { linked: true }) }))
    }))
  }
}

const text = (v: unknown, most: number): string | undefined => {
  const s = typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : ''
  return s ? s.slice(0, most) : undefined
}

/**
 * A dry run's chat. Everyone else and every project are numbered from 1, and a project's threads from
 * 1 within it ("2.1" is the first thread of the second project). Told is the person's own chat with
 * their Bobbin (kind own, nobody else in it), and only told is. Null when it isn't one.
 */
export function testOf(body: Record<string, unknown>): Situation | null {
  const t = body.test as Record<string, unknown> | null
  const person = text(t?.person, 40)
  const message = text(t?.message, 2000)
  if (!t || !person || !message) return null
  if (t.mode !== 'asked' && t.mode !== 'noticed' && t.mode !== 'told') return null
  if (t.kind !== 'dm' && t.kind !== 'group' && t.kind !== 'own') return null
  if ((t.mode === 'told') !== (t.kind === 'own')) return null
  const said = (raw: unknown): Said | null => {
    const s = raw as Record<string, unknown> | null
    const who = text(s?.who, 40)
    const body = text(s?.body, 400)
    return who && body ? { who, ...(s?.duet === true && { duet: true }), body } : null
  }
  const people: Situation['people'] = []
  for (const [i, raw] of (Array.isArray(t.people) ? t.people.slice(0, 20) : []).entries()) {
    const name = text(raw, 40)
    if (!name) return null
    people.push({ id: String(i + 1), name })
  }
  if (t.kind === 'dm' && people.length !== 1) return null
  if (t.kind === 'own' && people.length) return null
  const before: Said[] = []
  for (const raw of Array.isArray(t.before) ? t.before.slice(-8) : []) {
    const s = said(raw)
    if (!s) return null
    before.push(s)
  }
  const projects: Project[] = []
  for (const [i, raw] of (Array.isArray(t.projects) ? t.projects.slice(0, 50) : []).entries()) {
    const p = raw as Record<string, unknown> | null
    const name = text(p?.name, 80)
    if (!name) return null
    const threads: Project['threads'] = []
    for (const [j, rawThread] of (Array.isArray(p?.threads)
      ? p.threads.slice(0, 40)
      : []
    ).entries()) {
      const th = (typeof rawThread === 'string' ? { name: rawThread } : rawThread) as Record<
        string,
        unknown
      > | null
      const threadName = text(th?.name, 80)
      if (!threadName) return null
      threads.push({
        id: `${i + 1}.${j + 1}`,
        name: threadName,
        ...(th?.linked === true && { linked: true })
      })
    }
    projects.push({ id: String(i + 1), name, ...(p?.linked === true && { linked: true }), threads })
  }
  const quote = t.quote ? said(t.quote) : null
  return {
    mode: t.mode,
    kind: t.kind,
    person,
    people,
    message,
    ...(quote && { quote }),
    before,
    projects
  }
}
