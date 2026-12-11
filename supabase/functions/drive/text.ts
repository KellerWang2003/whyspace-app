// What a Google Drive file is in Whyspace, and its text as Whyspace keeps it (Keller, Dec 8 and 11).
// Nothing here talks to Google: index.ts fetches, this decides.

export const FOLDER = 'application/vnd.google-apps.folder'
export const SHORTCUT = 'application/vnd.google-apps.shortcut'
export const DOC = 'application/vnd.google-apps.document'
export const SHEET = 'application/vnd.google-apps.spreadsheet'
export const SLIDES = 'application/vnd.google-apps.presentation'

export type FileType = {
  /** How the artifact is drawn (the database's artifact_kind). */
  kind: 'doc' | 'sheet' | 'video'
  /** Where it lives, as the app names it. */
  source: 'Google Docs' | 'Google Sheets' | 'Google Slides' | 'Google Drive'
  /** How its words are read: exported as Markdown or plain text, a spreadsheet's sheets, the file itself, or not at all. */
  read: 'markdown' | 'plain' | 'sheets' | 'download' | null
  /** How Bobbin changes it: through Docs, Sheets or Slides, or not at all. */
  edit: 'docs' | 'sheets' | 'slides' | null
}

// Text files whose words are the file itself.
const TEXT = /^(text\/(plain|markdown|x-markdown|csv|tab-separated-values)|application\/json)$/

/** A file's type in Whyspace, or null for what can't be added: a folder (its files are picked instead) or a shortcut. */
export function typeOf(mime: string): FileType | null {
  if (mime === FOLDER || mime === SHORTCUT) return null
  if (mime === DOC) return { kind: 'doc', source: 'Google Docs', read: 'markdown', edit: 'docs' }
  if (mime === SHEET)
    return { kind: 'sheet', source: 'Google Sheets', read: 'sheets', edit: 'sheets' }
  if (mime === SLIDES)
    return { kind: 'doc', source: 'Google Slides', read: 'plain', edit: 'slides' }
  if (mime.startsWith('video/'))
    return { kind: 'video', source: 'Google Drive', read: null, edit: null }
  if (TEXT.test(mime)) return { kind: 'doc', source: 'Google Drive', read: 'download', edit: null }
  return { kind: 'doc', source: 'Google Drive', read: null, edit: null }
}

/** Google's link to open a file, or one made from its id when Google gave none we take. */
export function linkOf(id: string, mime: string, webViewLink?: unknown): string {
  if (typeof webViewLink === 'string' && /^https:\/\/(docs|drive)\.google\.com\//.test(webViewLink))
    return webViewLink.slice(0, 2000)
  if (mime === DOC) return `https://docs.google.com/document/d/${id}/edit`
  if (mime === SHEET) return `https://docs.google.com/spreadsheets/d/${id}/edit`
  if (mime === SLIDES) return `https://docs.google.com/presentation/d/${id}/edit`
  return `https://drive.google.com/file/d/${id}/view`
}

/** Drive's ids are letters, digits, - and _. */
export const isFileId = (value: unknown): value is string =>
  typeof value === 'string' && /^[A-Za-z0-9_-]{1,200}$/.test(value)

// How much of a file's words Whyspace keeps. Past this the copy stops, and says so.
export const KEEP = 100_000

/** A file's words as Whyspace keeps them: tidy line ends, no trailing spaces, cut at a line once too long. */
export function kept(text: string): { text: string; cut: boolean } {
  const tidy = text
    .replace(/^\uFEFF/, '')
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t]+$/gm, '')
    .replace(/\n{4,}/g, '\n\n\n')
    .trim()
  if (tidy.length <= KEEP) return { text: tidy, cut: false }
  const cutAt = tidy.lastIndexOf('\n', KEEP)
  return { text: tidy.slice(0, cutAt > KEEP * 0.8 ? cutAt : KEEP).trimEnd(), cut: true }
}

// A spreadsheet's sheets as Markdown tables, at most this many rows and columns each.
const ROWS = 500
const COLUMNS = 26

const cell = (value: unknown): string =>
  String(value ?? '')
    .replace(/\s+/g, ' ')
    .replace(/\|/g, '\\|')
    .trim()

/** A spreadsheet's words: each sheet under its name, as a table with its first row on top. */
export function sheetsText(sheets: { title: string; rows: unknown[][] }[]): string {
  const parts: string[] = []
  for (const sheet of sheets) {
    const rows = sheet.rows
      .slice(0, ROWS)
      .map((row) => row.slice(0, COLUMNS).map(cell))
      .map((row) => {
        let end = row.length
        while (end > 0 && row[end - 1] === '') end--
        return row.slice(0, end)
      })
    while (rows.length && rows[rows.length - 1].length === 0) rows.pop()
    if (!rows.length) continue
    const width = Math.max(...rows.map((r) => r.length), 1)
    const line = (row: string[]): string =>
      `| ${Array.from({ length: width }, (_, i) => row[i] ?? '').join(' | ')} |`
    const table = [
      line(rows[0]),
      `| ${Array.from({ length: width }, () => '---').join(' | ')} |`,
      ...rows.slice(1).map(line)
    ]
    const more = sheet.rows.length > ROWS ? [`\n…and ${sheet.rows.length - ROWS} more rows.`] : []
    parts.push([`## ${sheet.title}`, '', ...table, ...more].join('\n'))
  }
  return parts.join('\n\n')
}

/** A sheet's name as Sheets wants it in a range: in single quotes, its own quotes doubled. */
export const sheetRange = (title: string): string => `'${title.replace(/'/g, "''")}'!A1`

/**
 * Rows Bobbin suggested for a spreadsheet, as Sheets takes them: words in each cell. They're sent as
 * they are (valueInputOption RAW), so a cell that looks like a formula is kept as words, never run.
 */
export function rowsOf(rows: unknown): string[][] | null {
  if (!Array.isArray(rows) || rows.length === 0 || rows.length > 200) return null
  const out: string[][] = []
  for (const row of rows) {
    if (!Array.isArray(row) || row.length === 0 || row.length > COLUMNS) return null
    out.push(row.map((v) => String(v ?? '').slice(0, 2000)))
  }
  return out
}
