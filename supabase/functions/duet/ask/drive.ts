// Your Bobbin changes a Google Drive file (Keller, Dec 11 2026, the board "Google Drive files: every new
// screen", section 5). When someone asks it to change one of the team's Drive files, it opens Whyspace's
// copy (open_doc) and suggests the change with change_file. Nothing changes in Drive here: the change is
// kept until the answer is saved, then saved under it (drive_change_proposed), and the drive function
// makes it through that person's own Google sign-in only when they press Make the change.
//
// What's checked here: the file is one in their record that Bobbin can change (a Google Doc, Sheet or
// Slides deck that Whyspace has read and that isn't deleted in Drive), the change has the right shape for
// its kind of file, and its passage is in the copy exactly once, so the drive function finds it again. A
// file they can only view, or can't open, gets a change that can't be made: the app says so under the
// answer, with Request access.
//
// Only types are imported, apart from passage.ts, so Node runs the checks in drive.test.ts.

import type { SupabaseClient } from 'npm:@supabase/supabase-js@2.119.0'
import type { Tool } from '../../_shared/claude.ts'
import { timesInCopy } from '../../_shared/passage.ts'

export type Access = 'edit' | 'comment' | 'view' | 'none'

/** A Drive file as duet_drive_files lists it, for the person asking. */
export interface DriveRow {
  id: string
  mime_type: string
  read_at?: string
  gone?: boolean
  cut?: boolean
  has_text?: boolean
  /** What they can do with it in Drive. Unset: Whyspace hasn't found out yet. */
  access?: Access
}

export type How = 'add_after' | 'replace' | 'add_at_end' | 'add_rows'

/** A change your Bobbin suggested, as drive_change_proposed saves it. */
export interface Change {
  artifact_id: string
  how: How
  passage?: string
  body?: string
  rows?: string[][]
  sheet?: string
  summary: string
  /** They can only view it in Drive, or can't open it: saved as a change that can't be made. */
  blocked?: 'view_only' | 'no_access'
}

const DOC = 'application/vnd.google-apps.document'
const SHEET = 'application/vnd.google-apps.spreadsheet'
const SLIDES = 'application/vnd.google-apps.presentation'

/** How a file is changed: through Docs, Sheets or Slides, or not at all (drive/text.ts, typeOf). */
export function editOf(mime: string): 'docs' | 'sheets' | 'slides' | null {
  if (mime === DOC) return 'docs'
  if (mime === SHEET) return 'sheets'
  if (mime === SLIDES) return 'slides'
  return null
}

/** Whether your Bobbin may suggest a change to it: a Doc, Sheet or deck Whyspace has read, still in Drive. */
export const changeable = (f: DriveRow): boolean => !!editOf(f.mime_type) && !f.gone && !!f.has_text

/** What they can't do in Drive, for a change: view only (or comment only), or no access at all. */
export function blockedBy(access: Access | undefined | null): Change['blocked'] {
  if (access === 'view' || access === 'comment') return 'view_only'
  if (access === 'none') return 'no_access'
  return undefined
}

/** The sheets in a spreadsheet's copy, by name: each one is a "## Name" heading (drive/text.ts, sheetsText). */
export function sheetsOf(copy: string): string[] {
  return [...copy.matchAll(/^## (.+)$/gm)].map((m) => m[1].trim())
}

// The most one change may hold, as the database keeps it (drive_changes), and how many one answer suggests.
const PASSAGE = 4000
const BODY = 20000
const ROWS = 200
const COLUMNS = 26
const SUMMARY = 200
export const CHANGES_PER_ANSWER = 3

const HOWS: { [edit in 'docs' | 'sheets' | 'slides']: How[] } = {
  docs: ['add_after', 'replace', 'add_at_end'],
  sheets: ['add_rows'],
  slides: ['replace']
}

const words = (value: unknown): string => (typeof value === 'string' ? value.trim() : '')

/** Rows as Sheets takes them: 1 to 200 rows of 1 to 26 cells, each cell its words. Null when they aren't. */
export function rowsOf(value: unknown): string[][] | null {
  if (!Array.isArray(value) || value.length === 0 || value.length > ROWS) return null
  const out: string[][] = []
  for (const row of value) {
    if (!Array.isArray(row) || row.length === 0 || row.length > COLUMNS) return null
    out.push(
      row.map((cell) =>
        typeof cell === 'string' || typeof cell === 'number' || typeof cell === 'boolean'
          ? String(cell).slice(0, 2000)
          : ''
      )
    )
  }
  return out
}

/**
 * A change_file call checked against the file and its copy, as one of: the change to keep, or what Claude
 * should hear instead. `access` is what the person asking can do with it in Drive.
 */
export function checkChange(
  input: Record<string, unknown>,
  file: { id: string; name: string; mime_type: string; gone?: boolean; access?: Access | null },
  copy: string
): { change: Change } | { error: string } {
  const edit = editOf(file.mime_type)
  if (file.gone) return { error: `${file.name} was deleted in Drive, so it can't be changed.` }
  if (!edit)
    return {
      error: `Whyspace can't change this kind of file. They can change ${file.name} in Drive themselves.`
    }
  if (!copy.trim())
    return { error: `Whyspace hasn't read ${file.name} yet, so it can't be changed yet.` }
  const how = words(input.how) as How
  if (!HOWS[edit].includes(how))
    return {
      error:
        edit === 'docs'
          ? 'In a Google Doc, how is add_after, replace or add_at_end.'
          : edit === 'sheets'
            ? 'In a Google Sheet, how is add_rows, with the new rows.'
            : 'In a Google Slides deck, how is replace: new words in place of a passage on a slide.'
    }
  const summary = words(input.summary).replace(/\s+/g, ' ')
  if (!summary) return { error: 'Give a summary: one short line on what the change does.' }

  const change: Change = {
    artifact_id: file.id,
    how,
    summary: summary.slice(0, SUMMARY),
    blocked: blockedBy(file.access)
  }
  if (how === 'add_rows') {
    const rows = rowsOf(input.rows)
    if (!rows)
      return {
        error: `Give rows as a list of 1 to ${ROWS} rows, each a list of 1 to ${COLUMNS} cells in the sheet's column order.`
      }
    change.rows = rows
    const sheet = words(input.sheet)
    if (sheet) {
      const sheets = sheetsOf(copy)
      const found = sheets.find((s) => s.toLowerCase() === sheet.toLowerCase())
      if (!found)
        return {
          error: `There's no sheet called ${sheet}. The sheets are: ${sheets.join(', ') || 'none'}.`
        }
      change.sheet = found
    }
    return { change }
  }

  const body = typeof input.text === 'string' ? input.text.replace(/\r\n?/g, '\n').trim() : ''
  if (!body) return { error: 'Give text: the new words.' }
  if (body.length > BODY) return { error: 'The new words are too long. Keep them shorter.' }
  change.body = body
  if (how === 'add_at_end') return { change }

  const passage = words(input.passage)
  if (!passage)
    return {
      error: `Give passage: the words from ${file.name} that the new words ${how === 'replace' ? 'take the place of' : 'go after'}.`
    }
  if (passage.length > PASSAGE) return { error: 'That passage is too long. Quote a shorter one.' }
  change.passage = passage
  // A change they can't make anyway isn't held up by where it goes.
  if (change.blocked) return { change }
  const times = timesInCopy(copy, passage)
  if (times === 0)
    return {
      error: `Those words aren't in ${file.name}. Quote them exactly as open_doc gave them: a sentence or a short paragraph.`
    }
  if (times > 1)
    return {
      error: `Those words are in ${file.name} ${times} times. Quote a longer passage, one that's in it once.`
    }
  return { change }
}

/** What Claude hears once a change is kept, so it writes the line that goes above the change. */
export function keptWords(name: string, change: Change): string {
  if (change.blocked)
    return `${change.blocked === 'view_only' ? `They can only view ${name}` : `They can't open ${name}`} in Drive, so it can't be changed. The app tells them so under your answer, with Request access, so don't say it yourself: say in one short sentence what you would have changed and where, without the new words.`
  return `It's ready. The app shows the change under your answer, with Make the change, and nothing changes in Drive until they press it. Don't repeat the new words: say in one short sentence what you suggest and where it goes.`
}

/** A file's copy as your Bobbin opens it (duet_drive_copy). */
export interface Copy {
  id: string
  name: string
  text?: string
  read_at?: string
  gone?: boolean
  cut?: boolean
  access?: Access
}

/**
 * The change_file tool. It reads the file's copy again as the person asking, checks the change and keeps
 * it in `kept`, to be saved once the answer is. `fileOf` turns the name Claude gives (like doc-3) into a
 * Drive file in their record.
 */
export function changeFile(
  db: SupabaseClient,
  fileOf: (id: unknown) => DriveRow | null,
  kept: Change[]
): Tool {
  return {
    name: 'change_file',
    description:
      "Suggests a change to one of the team's Google Drive files, which they make with one press under your answer. Open the file with open_doc first and work from its words. how: add_after (the new words go after a passage), replace (they take a passage's place), add_at_end, or add_rows (new rows at the end of a sheet, in a Google Sheet). A Google Doc takes add_after, replace or add_at_end; a Google Sheet add_rows; a Google Slides deck replace.",
    input: {
      properties: {
        id: { type: 'string', description: "The file's id from the record, like doc-3." },
        how: { type: 'string', enum: ['add_after', 'replace', 'add_at_end', 'add_rows'] },
        passage: {
          type: 'string',
          description:
            'For add_after and replace: words from the file exactly as open_doc gave them, a sentence or a short paragraph that is in it once.'
        },
        text: {
          type: 'string',
          description: 'For add_after, replace and add_at_end: the new words.'
        },
        rows: {
          type: 'array',
          items: { type: 'array', items: { type: 'string' } },
          description:
            "For add_rows: the new rows, each a list of cells in the sheet's column order."
        },
        sheet: {
          type: 'string',
          description:
            'For add_rows: the name of the sheet they go in, as open_doc gave it. Leave it out for the first sheet.'
        },
        summary: {
          type: 'string',
          description:
            'One short line on what the change does, like "Adds the vet finding under What owners told us".'
        }
      },
      required: ['id', 'how', 'summary'],
      additionalProperties: false
    },
    async run(input) {
      const file = fileOf(input.id)
      if (!file) return { error: 'There is no Google Drive file with that id in the record.' }
      if (kept.length >= CHANGES_PER_ANSWER)
        return {
          error: `That is as many changes as one answer suggests (${CHANGES_PER_ANSWER}). Answer with those.`
        }
      const { data, error } = await db.rpc('duet_drive_copy', { p_artifact_id: file.id })
      if (error) throw error
      const copy = data as Copy | null
      if (!copy) return { error: "That file isn't here anymore." }
      const checked = checkChange(
        input,
        {
          id: file.id,
          name: copy.name,
          mime_type: file.mime_type,
          gone: copy.gone,
          access: copy.access ?? file.access
        },
        copy.text ?? ''
      )
      if ('error' in checked) return checked
      kept.push(checked.change)
      return { text: keptWords(copy.name, checked.change) }
    }
  }
}
