// Google's Drive, Docs, Sheets and Slides, through one person's sign-in (Keller, Dec 11 2026). Only for
// files Google opened to Whyspace for them (drive.file): any other file answers as not found.

import type { Doc } from './docs-edit.ts'
import type { Permission } from './access.ts'

/** Google no longer takes this sign-in: renew it, or ask them to reconnect. */
export class SignedOut extends Error {}
/** The file isn't there for this sign-in: deleted, or no longer shared with them. */
export class NotFound extends Error {}
/** Google said no: this sign-in can't do that to the file, or it's asking too much too fast. */
export class Refused extends Error {
  constructor(
    readonly reason: string,
    message: string
  ) {
    super(message)
  }
}

export type Meta = {
  id: string
  name: string
  mimeType: string
  modifiedTime?: string
  trashed?: boolean
  webViewLink?: string
  capabilities?: { canEdit?: boolean; canComment?: boolean }
}

const DRIVE = 'https://www.googleapis.com/drive/v3/files'
const META = 'id,name,mimeType,modifiedTime,trashed,webViewLink,capabilities(canEdit,canComment)'
// A file's words are read up to this size. Past it the copy waits for a smaller file.
const LARGEST = 8 * 1024 * 1024

export class Google {
  constructor(private token: string) {}

  private async call(
    url: string,
    init: RequestInit = {},
    as: 'json' | 'text' = 'json'
  ): Promise<unknown> {
    const res = await fetch(url, {
      ...init,
      headers: { ...(init.headers ?? {}), Authorization: `Bearer ${this.token}` },
      signal: AbortSignal.timeout(20000)
    })
    if (res.status === 401) throw new SignedOut('Google no longer takes this sign-in.')
    if (res.status === 404) throw new NotFound('Not there for this sign-in.')
    if (!res.ok) {
      const body = await res.json().catch(() => ({}))
      const reason = String(body?.error?.errors?.[0]?.reason ?? body?.error?.status ?? res.status)
      throw new Refused(reason, `Google said ${res.status} (${reason}).`)
    }
    if (as === 'text') {
      const length = Number(res.headers.get('content-length') ?? 0)
      if (length > LARGEST) {
        await res.body?.cancel()
        throw new Refused('tooLarge', 'Too large to read.')
      }
      const text = await res.text()
      return text.length > LARGEST ? text.slice(0, LARGEST) : text
    }
    return res.json()
  }

  meta(id: string): Promise<Meta> {
    return this.call(
      `${DRIVE}/${id}?fields=${encodeURIComponent(META)}&supportsAllDrives=true`
    ) as Promise<Meta>
  }

  /** A Google Docs, Sheets or Slides file's words in another format. */
  exported(id: string, mime: 'text/markdown' | 'text/plain'): Promise<string> {
    return this.call(
      `${DRIVE}/${id}/export?mimeType=${encodeURIComponent(mime)}`,
      {},
      'text'
    ) as Promise<string>
  }

  /** A text file's words. */
  downloaded(id: string): Promise<string> {
    return this.call(
      `${DRIVE}/${id}?alt=media&supportsAllDrives=true`,
      {},
      'text'
    ) as Promise<string>
  }

  /** Who a file is shared with. Someone who can only view it may not be allowed to see this. */
  async permissions(id: string): Promise<Permission[]> {
    const body = (await this.call(
      `${DRIVE}/${id}/permissions?fields=${encodeURIComponent('permissions(type,role,emailAddress,domain,deleted)')}&supportsAllDrives=true&pageSize=100`
    )) as { permissions?: Permission[] }
    return body.permissions ?? []
  }

  document(id: string): Promise<Doc> {
    return this.call(`https://docs.googleapis.com/v1/documents/${id}`) as Promise<Doc>
  }

  editDocument(id: string, edits: Record<string, unknown>): Promise<unknown> {
    return this.call(`https://docs.googleapis.com/v1/documents/${id}:batchUpdate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(edits)
    })
  }

  /** A spreadsheet's sheets with their rows, as Sheets shows them. */
  async sheets(id: string): Promise<{ title: string; rows: unknown[][] }[]> {
    const book = (await this.call(
      `https://sheets.googleapis.com/v4/spreadsheets/${id}?fields=${encodeURIComponent('sheets.properties(title,sheetType)')}`
    )) as { sheets?: { properties?: { title?: string; sheetType?: string } }[] }
    const titles = (book.sheets ?? [])
      .filter((s) => (s.properties?.sheetType ?? 'GRID') === 'GRID' && s.properties?.title)
      .map((s) => s.properties!.title!)
      .slice(0, 20)
    if (!titles.length) return []
    const ranges = titles
      .map((t) => `ranges=${encodeURIComponent(`'${t.replace(/'/g, "''")}'!A1:Z500`)}`)
      .join('&')
    const values = (await this.call(
      `https://sheets.googleapis.com/v4/spreadsheets/${id}/values:batchGet?${ranges}&majorDimension=ROWS&valueRenderOption=FORMATTED_VALUE`
    )) as { valueRanges?: { values?: unknown[][] }[] }
    return titles.map((title, i) => ({ title, rows: values.valueRanges?.[i]?.values ?? [] }))
  }

  /** Adds rows at the end of a sheet, as words. */
  appendRows(id: string, range: string, rows: string[][]): Promise<unknown> {
    return this.call(
      `https://sheets.googleapis.com/v4/spreadsheets/${id}/values/${encodeURIComponent(range)}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ values: rows })
      }
    )
  }

  /** Swaps words in a presentation: how many places changed. */
  async replaceInSlides(id: string, find: string, replace: string): Promise<number> {
    const body = (await this.call(
      `https://slides.googleapis.com/v1/presentations/${id}:batchUpdate`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          requests: [
            {
              replaceAllText: {
                containsText: { text: find, matchCase: true },
                replaceText: replace
              }
            }
          ]
        })
      }
    )) as { replies?: { replaceAllText?: { occurrencesChanged?: number } }[] }
    return body.replies?.[0]?.replaceAllText?.occurrencesChanged ?? 0
  }
}
