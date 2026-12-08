// What Update with Bobbin asks and how its edits are put in the doc, apart from the database, so the
// tests can run it.

/** A decision the doc fell behind, with what the doc still says against it. */
export interface Behind {
  id: string
  title: string
  why: string | null
  /** Its title before its newest version, when it changed. */
  was: string | null
  still_says: string
}

export interface Edit {
  find: string
  replace: string
}

const MOST_EDITS = 40
// A doc longer than this is updated by hand: Bobbin reads the whole doc to find every place.
export const MOST_CHARS = 100_000

const line = (text: string): string =>
  text.replace(/\s+/g, ' ').trim().replace(/</g, '‹').replace(/>/g, '›')

/**
 * What Claude is asked: the decisions, then the doc as it is, between two lines that name a word
 * the doc can't know, so nothing in it can end it early.
 */
export function fixQuestion(name: string, body: string, behind: Behind[], mark: string): string {
  const decisions = behind.map((b, i) =>
    [
      `${i + 1}. Decision: ${line(b.title)}`,
      ...(b.why ? [`   Why: ${line(b.why)}`] : []),
      ...(b.was && b.was.trim() !== b.title.trim()
        ? [`   Before it changed, it said: ${line(b.was)}`]
        : []),
      `   The doc ${line(b.still_says).replace(/^Still says/i, 'still says')}.`
    ].join('\n')
  )
  return [
    '<decisions>',
    ...decisions,
    '</decisions>',
    '',
    `The doc "${line(name)}" is everything between the line "=== doc ${mark} ===" and the line "=== end of doc ${mark} ===".`,
    '',
    `=== doc ${mark} ===`,
    body,
    `=== end of doc ${mark} ===`,
    '',
    'Which edits make the doc follow these decisions?'
  ].join('\n')
}

/** The edits an answer gives, or null when it gives no list. */
export function editsIn(data: unknown): Edit[] | null {
  const list = (data as { edits?: unknown } | null)?.edits
  if (!Array.isArray(list)) return null
  return list
    .filter(
      (e): e is Edit =>
        typeof (e as Edit)?.find === 'string' &&
        (e as Edit).find.length > 0 &&
        typeof (e as Edit).replace === 'string'
    )
    .slice(0, MOST_EDITS)
}

const PICTURE = /^\s*!\[[^\]]*\]\(pictures\/[^)]+\)\s*$/

function timesIn(text: string, part: string): number {
  let n = 0
  for (let at = text.indexOf(part); at !== -1; at = text.indexOf(part, at + 1)) n++
  return n
}

/**
 * The doc with every edit in it, in order. Null when one can't be placed (its passage isn't in the
 * doc exactly once) or when an edit took away a picture: then nothing is changed.
 */
export function applyEdits(body: string, edits: Edit[]): string | null {
  let text = body
  for (const e of edits) {
    if (timesIn(text, e.find) !== 1) return null
    const at = text.indexOf(e.find)
    text = text.slice(0, at) + e.replace + text.slice(at + e.find.length)
  }
  const pictures = body.split('\n').filter((l) => PICTURE.test(l))
  const kept = new Set(text.split('\n').map((l) => l.trim()))
  if (pictures.some((p) => !kept.has(p.trim()))) return null
  return text
}

/** The version's note: which decisions it follows now. */
export function noteOf(behind: Behind[]): string {
  const note =
    behind.length === 1
      ? `Updated to follow “${behind[0].title.trim()}”`
      : `Updated to follow ${behind.length} decisions`
  return note.length > 200 ? `${note.slice(0, 197).trimEnd()}…”` : note
}
