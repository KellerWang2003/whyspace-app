import { hasText } from '@/app/artifact-doc'
import type { Item } from '@/app/work'
import { isVideoFile } from '@/lib/artifact-sources'

// The seven categories an artifact's picture comes in (components/app/artifact-page.tsx, Keller, Dec 4), and the one
// slot on its page that follows the artifact.

export type ArtifactCategory = 'doc' | 'design' | 'site' | 'code' | 'video' | 'sheet' | 'link'
export const CATEGORY_LABEL: Record<ArtifactCategory, string> = {
  doc: 'Doc',
  design: 'Design',
  site: 'Site',
  code: 'Code',
  video: 'Video',
  sheet: 'Sheet',
  link: 'Link'
}

export function categoryOf(
  a: Pick<Item, 'source' | 'kind' | 'text' | 'file' | 'url'>
): ArtifactCategory {
  if (hasText(a)) return 'doc'
  if (isVideoFile(a.file)) return 'video'
  switch (a.source) {
    case 'Figma':
    case 'Miro':
    case 'Canva':
    case 'Google Slides':
      return 'design'
    case 'GitHub':
      return 'code'
    case 'Loom':
    case 'Runway':
      return 'video'
    case 'Google Sheets':
      return 'sheet'
    case 'Vercel':
      return 'site'
    case 'Link':
      return 'link'
    case 'Google Docs':
    case 'Notion':
    case 'Markdown':
    case 'Word':
    case 'PDF':
    case 'Whyspace':
    case 'Claude':
    case 'ChatGPT':
      return 'doc'
  }
  switch (a.kind) {
    case 'Prototype':
      return 'site'
    case 'Figma':
      return 'design'
    case 'Repo':
      return 'code'
    case 'Video':
      return 'video'
    case 'Sheet':
      return 'sheet'
    case 'Doc':
    case 'AI output':
      return 'doc'
  }
  return 'link'
}

const hostOf = (url?: string) => {
  try {
    return url ? new URL(url).hostname.replace(/^www\./, '') : ''
  } catch {
    return ''
  }
}
const firstHeading = (text?: string) =>
  text
    ?.split('\n')
    .map((l) => l.replace(/^#+\s*/, '').trim())
    .find(Boolean)
const bare = (t: string) =>
  t
    .toLowerCase()
    .replace(/\.[a-z0-9]+$/, '')
    .trim()

// The one slot that follows the artifact, or nothing when it would only repeat the name.
export function slotOf(a: Item): string {
  const c = categoryOf(a)
  const slot =
    c === 'doc'
      ? firstHeading(a.text)
      : c === 'code'
        ? a.where
        : c === 'site' || c === 'link'
          ? hostOf(a.url) || a.where
          : undefined
  return slot && bare(slot) !== bare(a.name) ? slot : ''
}
