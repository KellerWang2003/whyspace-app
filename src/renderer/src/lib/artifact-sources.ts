import type { ArtifactKind, ArtifactSource } from './workspace'

// Where an artifact lives, read from what it is: a link's address, an upload's file name, or what an older row says.
// `artifacts.source` is text, so rows saved before a source had its own name (a Google Doc saved as "Google Drive", a
// Vercel preview saved as a plain link) read as their tool here, with nothing to migrate.
//
// Hosted: kept in Whyspace (an upload, pasted text). Connected: in a tool Whyspace can read once it's connected, so it
// can tell what changed. Linked: anywhere else on the web, with nothing to compare (Keller, Nov 23, "Whyspace
// artifacts: sources and look").
export type Hosting = 'hosted' | 'connected' | 'linked'

const CONNECTED: ArtifactSource[] = [
  'Figma',
  'Google Docs',
  'Google Sheets',
  'Google Slides',
  'Google Drive',
  'GitHub',
  'Notion',
  'Miro',
  'Canva',
  'Vercel'
]

// What each source's work is drawn as. The kinds are the database's (artifact_kind), so a new tool takes the closest.
export const KIND_OF_SOURCE: Record<ArtifactSource, ArtifactKind> = {
  Figma: 'Figma',
  Miro: 'Figma',
  Canva: 'Figma',
  'Google Docs': 'Doc',
  'Google Sheets': 'Sheet',
  'Google Slides': 'Doc',
  'Google Drive': 'Doc',
  GitHub: 'Repo',
  Notion: 'Doc',
  Loom: 'Video',
  Runway: 'Video',
  Vercel: 'Prototype',
  Claude: 'AI output',
  ChatGPT: 'AI output',
  Gemini: 'AI output',
  'Grok Build': 'AI output',
  Grok: 'AI output',
  Perplexity: 'AI output',
  Markdown: 'Doc',
  Word: 'Doc',
  PDF: 'Doc',
  Link: 'Prototype',
  Whyspace: 'Doc'
}

export const withScheme = (url: string) => (/^https?:\/\//i.test(url) ? url : `https://${url}`)

function parts(url: string): { host: string; path: string } {
  try {
    const u = new URL(withScheme(url.trim()))
    return { host: u.hostname.toLowerCase().replace(/^www\./, ''), path: u.pathname }
  } catch {
    return { host: url.trim().toLowerCase().split('/')[0], path: '' }
  }
}

const is = (host: string, domain: string) => host === domain || host.endsWith(`.${domain}`)
const decode = (s: string) => {
  try {
    return decodeURIComponent(s)
  } catch {
    return s
  }
}

// A file's type by its name: "brief.md", "agreement.docx", "Uploaded · notes.pdf".
// A video kept in Whyspace (Keller, Dec 13): an mp4, mov or webm upload. It shows a frame of itself on its tile and
// plays in its overlay (components/app/video-frame.tsx).
export const VIDEO_TYPES: Record<string, string> = {
  mp4: 'video/mp4',
  mov: 'video/quicktime',
  webm: 'video/webm'
}
const extOf = (name: string) => /\.([a-z0-9]+)\s*$/i.exec(name.trim())?.[1]?.toLowerCase() ?? ''
export const isVideoFile = (name?: string | null): boolean => !!name && extOf(name) in VIDEO_TYPES
export const videoTypeOf = (name: string): string | undefined => VIDEO_TYPES[extOf(name)]

export function sourceOfFile(name: string): ArtifactSource | undefined {
  const ext = /\.([a-z0-9]+)\s*$/i.exec(name.trim())?.[1]?.toLowerCase()
  if (ext === 'pdf') return 'PDF'
  if (ext === 'md' || ext === 'markdown') return 'Markdown'
  if (ext === 'doc' || ext === 'docx') return 'Word'
  return undefined
}

// Where a link lives. `kind` picks between Docs and Sheets for a bare docs.google.com address.
export function sourceOfLink(url: string, kind?: ArtifactKind): ArtifactSource {
  const { host, path } = parts(url)
  const p = path.toLowerCase()
  if (is(host, 'figma.com')) return 'Figma'
  if (host === 'docs.google.com') {
    if (p.startsWith('/spreadsheets')) return 'Google Sheets'
    if (p.startsWith('/presentation')) return 'Google Slides'
    if (p.startsWith('/document')) return 'Google Docs'
    return kind === 'Sheet' ? 'Google Sheets' : 'Google Docs'
  }
  if (host === 'drive.google.com') return 'Google Drive'
  if (is(host, 'github.com')) return 'GitHub'
  if (is(host, 'notion.so') || is(host, 'notion.site')) return 'Notion'
  if (is(host, 'miro.com')) return 'Miro'
  if (is(host, 'canva.com') || is(host, 'canva.link')) return 'Canva'
  if (is(host, 'loom.com')) return 'Loom'
  if (is(host, 'vercel.app') || is(host, 'vercel.com')) return 'Vercel'
  if (is(host, 'runwayml.com') || is(host, 'runway.com')) return 'Runway'
  if (is(host, 'claude.ai') || is(host, 'claude.com')) return 'Claude'
  if (is(host, 'chatgpt.com') || is(host, 'chat.openai.com')) return 'ChatGPT'
  if (host === 'gemini.google.com') return 'Gemini'
  if (host === 'grok.com') return 'Grok'
  if (is(host, 'perplexity.ai')) return 'Perplexity'
  // A file shared by its address, like a PDF on a site or a Word file in OneDrive.
  const file = sourceOfFile(decode(p)) ?? sourceOfFile(url.split('?')[0])
  return file ?? 'Link'
}

// Where a saved artifact lives: from its file or its address first, then what its row says.
export function sourceOfRow(row: {
  source: ArtifactSource
  url?: string | null
  location?: string | null
  file?: string | null
  name: string
  kind?: ArtifactKind
}): ArtifactSource {
  const stored = row.source
  if (row.file || (stored === 'Whyspace' && !row.url))
    return (
      sourceOfFile(row.file ?? '') ??
      sourceOfFile(row.location ?? '') ??
      sourceOfFile(row.name) ??
      'Whyspace'
    )
  const address = row.url || row.location || ''
  let found = address ? sourceOfLink(address, row.kind) : 'Link'
  // A link with a bare address can say more in its location: "whiskr-proto.vercel.app".
  if (found === 'Link' && row.location && row.location !== address)
    found = sourceOfLink(row.location, row.kind)
  if (found !== 'Link') return found
  return stored
}

export function hostingOf(a: {
  source: ArtifactSource
  file?: string
  url?: string
  text?: string
}): Hosting {
  // Text kept here is hosted, whoever wrote it: pasted, or saved by an AI tool. A link's text is only a copy of what
  // the work said, so a link stays where it lives.
  if (
    a.file ||
    (!a.url && (a.text != null || ['Whyspace', 'Markdown', 'Word', 'PDF'].includes(a.source)))
  )
    return 'hosted'
  return CONNECTED.includes(a.source) ? 'connected' : 'linked'
}

// A short name for where a pasted link points, for its card: a Figma file's name, a repo, a Notion page's title, or
// else the site.
export function placeOfLink(url: string): string {
  const { host, path } = parts(url)
  const bits = path.split('/').filter(Boolean).map(decode)
  const words = (s: string) => s.replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim()
  if (is(host, 'figma.com') && bits.length >= 3) return words(bits[2])
  if (is(host, 'github.com') && bits.length >= 2) return `${bits[0]}/${bits[1]}`
  if ((is(host, 'notion.so') || is(host, 'notion.site')) && bits.length) {
    const title = words(bits[bits.length - 1].replace(/-?[0-9a-f]{32}$/i, ''))
    if (title) return title
  }
  return host
}
