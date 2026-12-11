import type { DriveFile } from '@/lib/workspace'

// A Google Drive file on a shelf and when it's open (Keller, Dec 11, the board "Google Drive files: every new screen"):
// where it stands for you, in one word, and what to call it.

/**
 * Where a Drive file stands for you, the first that's true: deleted in Drive, no access for you, not read yet, view
 * only (or comment only) for you, or you can edit it. Unknown: Whyspace hasn't found out what you can do with it yet.
 */
export type DriveState = 'gone' | 'none' | 'reading' | 'view' | 'edit' | 'unknown'

export function driveStateOf(d: DriveFile): DriveState {
  if (d.goneAt) return 'gone'
  if (d.access === 'none') return 'none'
  if (!d.readAt) return 'reading'
  if (d.access === 'view' || d.access === 'comment') return 'view'
  if (d.access === 'edit') return 'edit'
  return 'unknown'
}

/**
 * The pill a Drive file shows for you, on its tile's picture and beside its caption when it's open: deleted in Drive,
 * no access, or view only (comment only too), whether or not Whyspace has read it yet.
 */
export function drivePillOf(d: DriveFile): 'gone' | 'none' | 'view' | undefined {
  if (d.goneAt) return 'gone'
  if (d.access === 'none') return 'none'
  if (d.access === 'view' || d.access === 'comment') return 'view'
  return undefined
}

const DOC = 'application/vnd.google-apps.document'
const SHEET = 'application/vnd.google-apps.spreadsheet'
const SLIDES = 'application/vnd.google-apps.presentation'

/** What kind of file it is, for its caption: "Google Docs", or "PDF in Google Drive" for a file Drive only keeps. */
export function driveCaption(d: DriveFile): string {
  const m = d.mime
  if (m === DOC) return 'Google Docs'
  if (m === SHEET) return 'Google Sheets'
  if (m === SLIDES) return 'Google Slides'
  if (m === 'application/pdf') return 'PDF in Google Drive'
  if (/wordprocessingml|msword/.test(m)) return 'Word file in Google Drive'
  if (/spreadsheetml|ms-excel/.test(m)) return 'Excel file in Google Drive'
  if (/presentationml|ms-powerpoint/.test(m)) return 'PowerPoint file in Google Drive'
  if (m.startsWith('image/')) return 'Picture in Google Drive'
  if (m.startsWith('video/')) return 'Video in Google Drive'
  if (m.startsWith('text/') || m === 'application/json') return 'Text file in Google Drive'
  return 'File in Google Drive'
}

/** The app that opens it: Google Docs, Sheets or Slides, or Drive itself. */
export function driveAppOf(
  d: DriveFile
): 'Google Docs' | 'Google Sheets' | 'Google Slides' | 'Google Drive' {
  if (d.mime === DOC) return 'Google Docs'
  if (d.mime === SHEET) return 'Google Sheets'
  if (d.mime === SLIDES) return 'Google Slides'
  return 'Google Drive'
}

/** Whether your Bobbin can change it: a Google Doc, Sheet or Slides deck. Anything else you change in Drive. */
export const bobbinChanges = (d: DriveFile): boolean =>
  d.mime === DOC || d.mime === SHEET || d.mime === SLIDES

/**
 * Words your Bobbin wrote for a file, as Google gets them: no Markdown marks, their lines kept. The same as the drive
 * function does before it changes a Doc or a deck (supabase/functions/_shared/passage.ts, plainLines).
 */
export function plainLines(text: string): string {
  return text
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) =>
      line
        .replace(/^\s{0,3}#{1,6}\s+/, '')
        .replace(/^\s*(?:[-*+•]|\d{1,3}[.)])\s+/, '')
        .replace(/\*\*|__|~~|`/g, '')
        .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
        .replace(/\s+$/, '')
    )
    .join('\n')
    .replace(/^\n+|\n+$/g, '')
    .replace(/\n{3,}/g, '\n\n')
}
