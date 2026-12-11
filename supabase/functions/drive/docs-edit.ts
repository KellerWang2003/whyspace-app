// A change your Bobbin suggested, as Google Docs' own edits (Keller, Dec 11 2026). The passage it goes
// under is found again in the document as Google has it now, by its words (../_shared/passage.ts), so a
// change lands where it was meant to, or not at all when those words moved or are there twice.
// Nothing here talks to Google: index.ts reads the document and sends the edits.

import { folded, placesOf, plainLines, wordsOf } from '../_shared/passage.ts'

// The parts of Docs' document Whyspace reads (documents.get).
type TextRun = { content?: string }
type Element = { startIndex?: number; endIndex?: number; textRun?: TextRun }
type Paragraph = {
  elements?: Element[]
  paragraphStyle?: { namedStyleType?: string }
}
export type Structural = {
  startIndex?: number
  endIndex?: number
  paragraph?: Paragraph
  table?: { tableRows?: { tableCells?: { content?: Structural[] }[] }[] }
  tableOfContents?: { content?: Structural[] }
}
export type Doc = { revisionId?: string; body?: { content?: Structural[] } }

export type Para = { start: number; end: number; style: string; text: string }

/** Every paragraph in the document's body, tables' included, in order. */
export function paragraphsOf(doc: Doc): Para[] {
  const out: Para[] = []
  const walk = (content: Structural[] | undefined): void => {
    for (const el of content ?? []) {
      if (el.paragraph) {
        let text = ''
        for (const e of el.paragraph.elements ?? []) text += e.textRun?.content ?? ''
        out.push({
          start: el.startIndex ?? 0,
          end: el.endIndex ?? 0,
          style: el.paragraph.paragraphStyle?.namedStyleType ?? 'NORMAL_TEXT',
          text
        })
      } else if (el.table) {
        for (const row of el.table.tableRows ?? [])
          for (const c of row.tableCells ?? []) walk(c.content)
      } else if (el.tableOfContents) {
        // A table of contents repeats the headings: its words aren't where a change goes.
        continue
      }
    }
  }
  walk(doc.body?.content)
  return out
}

/** The document's words with where each character is in it (Docs counts in UTF-16 units, as JavaScript does). */
export function textOf(doc: Doc): { text: string; at: number[] } {
  let text = ''
  const at: number[] = []
  const walk = (content: Structural[] | undefined): void => {
    for (const el of content ?? []) {
      if (el.paragraph) {
        for (const e of el.paragraph.elements ?? []) {
          const run = e.textRun?.content
          if (!run) continue
          const start = e.startIndex ?? 0
          for (let i = 0; i < run.length; i++) {
            text += run[i]
            at.push(start + i)
          }
        }
      } else if (el.table) {
        for (const row of el.table.tableRows ?? [])
          for (const c of row.tableCells ?? []) {
            walk(c.content)
            // A cell's end is a break between words, like a line's.
            text += '\n'
            at.push(-1)
          }
      }
    }
  }
  walk(doc.body?.content)
  return { text, at }
}

export type Spot = { start: number; end: number }

/** Where a passage's words are in the document, or why it can't say: not there, or there more than once. */
export function find(doc: Doc, passage: string): Spot | 'missing' | 'many' {
  const { text, at } = textOf(doc)
  const f = folded(text)
  const needle = wordsOf(passage)
  const places = placesOf(f.text, needle)
  if (places.length === 0) return 'missing'
  if (places.length > 1) return 'many'
  const first = places[0]
  const last = first + folded(needle).text.length - 1
  const start = at[f.from[first]]
  const end = at[f.from[last]]
  if (start === undefined || end === undefined || start < 0 || end < 0) return 'missing'
  return { start, end: end + 1 }
}

type Request = Record<string, unknown>

const HEADING = /^(TITLE|SUBTITLE|HEADING_\d)$/

// The words Bobbin adds take no bold, italics or link from the words before them.
const plainStyle = (start: number, end: number): Request => ({
  updateTextStyle: {
    range: { startIndex: start, endIndex: end },
    textStyle: {},
    fields: 'bold,italic,underline,strikethrough,link'
  }
})

/** New paragraphs after a paragraph: they're body text, even after a heading, and keep a list going. */
function after(p: Para, words: string): Request[] {
  const empty = p.text.replace(/\n$/, '').trim() === ''
  const at = p.end - 1
  const text = empty ? words : `\n${words}`
  const from = empty ? at : at + 1
  const to = at + text.length
  const reqs: Request[] = [{ insertText: { location: { index: at }, text } }, plainStyle(from, to)]
  if (HEADING.test(p.style))
    reqs.push({
      updateParagraphStyle: {
        range: { startIndex: from, endIndex: to },
        paragraphStyle: { namedStyleType: 'NORMAL_TEXT' },
        fields: 'namedStyleType'
      }
    })
  return reqs
}

export type Change = {
  how: 'add_after' | 'replace' | 'add_at_end' | 'add_rows'
  passage?: string | null
  body?: string | null
}

/**
 * Docs' edits for a change, with the document's revision so Google refuses them if it changed since it
 * was read. 'missing' or 'many' when the passage isn't there once; 'cant' for a change Docs can't take.
 */
export function editsFor(
  doc: Doc,
  change: Change
):
  | { requests: Request[]; writeControl?: { requiredRevisionId: string } }
  | 'missing'
  | 'many'
  | 'cant' {
  const words = plainLines(change.body ?? '')
  if (!words) return 'cant'
  const paras = paragraphsOf(doc)
  let requests: Request[]
  if (change.how === 'add_at_end') {
    const last = paras.filter((p) => p.end > p.start).at(-1)
    if (!last) return 'cant'
    requests = after(last, words)
  } else if (change.how === 'add_after' || change.how === 'replace') {
    if (!change.passage) return 'cant'
    const spot = find(doc, change.passage)
    if (spot === 'missing' || spot === 'many') return spot
    if (change.how === 'add_after') {
      const p = paras.find((x) => x.start <= spot.end - 1 && spot.end - 1 < x.end)
      if (!p) return 'missing'
      requests = after(p, words)
    } else {
      requests = [
        { deleteContentRange: { range: { startIndex: spot.start, endIndex: spot.end } } },
        { insertText: { location: { index: spot.start }, text: words } }
      ]
    }
  } else {
    return 'cant'
  }
  return doc.revisionId
    ? { requests, writeControl: { requiredRevisionId: doc.revisionId } }
    : { requests }
}
