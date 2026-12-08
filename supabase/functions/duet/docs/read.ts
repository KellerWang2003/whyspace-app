// What the docs job reads and how it reads Claude's answer, apart from the database, so the tests can
// run it.

/** A doc kept in Whyspace, as the person asking can see it. */
export interface Doc {
  id: string
  name: string
  body: string
  thread_id: string | null
  updated_at: string
}

/** The decision, as the claim gave its words. */
export interface Decision {
  title: string
  why: string | null
  thread: string | null
  /** Its title before its newest version, when it changed. */
  was: string | null
}

/** What was found in one doc, as docs_checked takes it. */
export interface Found {
  artifact_id: string
  read_at: string
  reaches: boolean
  still_says: string
}

// How much is read. The reader is cheap, so a doc is read far enough to find what it says; the
// docs the decision is most likely to reach come first.
export const MOST_DOCS = 12
export const PER_DOC = 10_000
export const MOST_CHARS = 80_000
const SAYS_MOST = 120

/** The docs to read: the ones it already reaches, then its thread's, then the newest; each cut. */
export function pickDocs(docs: Doc[], threadId: string | null, linked: Set<string>): Doc[] {
  const rank = (d: Doc): number =>
    linked.has(d.id) ? 0 : threadId && d.thread_id === threadId ? 1 : 2
  const sorted = docs
    .filter((d) => d.body.trim())
    .sort((a, b) => rank(a) - rank(b) || Date.parse(b.updated_at) - Date.parse(a.updated_at))
  const picked: Doc[] = []
  let total = 0
  for (const d of sorted) {
    if (picked.length === MOST_DOCS || total >= MOST_CHARS) break
    const body = d.body.slice(0, Math.min(PER_DOC, MOST_CHARS - total))
    total += body.length
    picked.push({ ...d, body })
  }
  return picked
}

// The record is quoted inside tags, so its text can't close them or open its own.
const quote = (text: string): string => text.replace(/</g, '‹').replace(/>/g, '›')
const line = (text: string): string => quote(text.replace(/\s+/g, ' ').trim())

/** What Claude is asked: the decision, then every doc by its number. */
export function questionOf(decision: Decision, docs: Doc[]): string {
  const about = [
    '<decision>',
    `Decision: ${line(decision.title)}`,
    ...(decision.why ? [`Why: ${line(decision.why)}`] : []),
    ...(decision.thread ? [`Thread: ${line(decision.thread)}`] : []),
    ...(decision.was && decision.was.trim() !== decision.title.trim()
      ? [`Before it changed, it said: ${line(decision.was)}`]
      : []),
    '</decision>'
  ]
  const read = docs.map((d, i) =>
    [
      `<doc number="${i + 1}" name="${line(d.name).replace(/"/g, "'")}">`,
      quote(d.body.trim()),
      '</doc>'
    ].join('\n')
  )
  return `${about.join('\n')}\n\n<docs>\n${read.join('\n\n')}\n</docs>\n\nFor each doc, does it reach the decision, and what does it still say that the decision changed?`
}

/** "Still says $12 a month", however it came back; empty when it says nothing. */
export function saysOf(value: unknown): string {
  if (typeof value !== 'string') return ''
  let says = value
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[.。]+$/, '')
  if (!says) return ''
  if (/^still says\b/i.test(says)) says = says.slice('still says'.length).trim()
  else if (/^[A-Z][a-z]/.test(says)) says = says.charAt(0).toLowerCase() + says.slice(1)
  if (!says) return ''
  says = `Still says ${says}`
  if (says.length > SAYS_MOST) says = `${says.slice(0, SAYS_MOST - 1).trimEnd()}…`
  return says
}

/**
 * What the answer found, once for every doc read. A doc the answer leaves out doesn't reach the
 * decision. Null when the answer isn't a list.
 */
export function foundIn(data: unknown, docs: Doc[]): Found[] | null {
  const list = (data as { docs?: unknown } | null)?.docs
  if (!Array.isArray(list)) return null
  const said = new Map<number, { reaches: boolean; still_says: string }>()
  for (const item of list) {
    const n = (item as { doc?: unknown })?.doc
    if (
      !Number.isInteger(n) ||
      (n as number) < 1 ||
      (n as number) > docs.length ||
      said.has(n as number)
    )
      continue
    const reaches = (item as { reaches?: unknown }).reaches === true
    said.set(n as number, {
      reaches,
      still_says: reaches ? saysOf((item as { still_says?: unknown }).still_says) : ''
    })
  }
  return docs.map((d, i) => ({
    artifact_id: d.id,
    read_at: d.updated_at,
    reaches: said.get(i + 1)?.reaches ?? false,
    still_says: said.get(i + 1)?.still_says ?? ''
  }))
}
