import { addArtifact, addArtifactFile } from '@/lib/data'
import { KIND_OF_SOURCE, placeOfLink, sourceOfLink, withScheme } from '@/lib/artifact-sources'
import { KIND_ROW, change, type ArtifactKind, type ArtifactSource } from '@/lib/workspace'
import { threadOf } from './threads'

// Artifacts are a quiet shelf of links: the work lives in its own tool. Only uploads and pasted text
// are stored in Whyspace. The card and the drawer are in components/app (artifact-card.tsx,
// artifact-drawer.tsx); what they say is in artifact-model.ts.

export { accentOf, stateOf } from './artifact-model'

// Guess where a pasted link lives, and what its work is drawn as.
export function sourceOf(url: string): { source: ArtifactSource; kind: ArtifactKind } {
  const source = sourceOfLink(url)
  return { source, kind: KIND_OF_SOURCE[source] }
}

// Saving a new artifact: a link, an upload or pasted text, into a thread.
export type NewItem =
  | { type: 'link'; url: string; name?: string; threadId: string }
  | { type: 'file'; file: File; name?: string; threadId: string }
  | { type: 'text'; title: string; text: string; threadId: string }

export function saveNewArtifact(projectId: string, a: NewItem) {
  const threadId = a.threadId || null
  // A project with no threads keeps its artifacts on the project itself (Keller, Nov 23).
  const said = threadId ? `Added to ${threadOf(projectId, a.threadId).name}` : 'Artifact added'

  if (a.type === 'link') {
    const url = withScheme(a.url.trim())
    const { source, kind } = sourceOf(url)
    // A Figma file's name, a repo or a Notion page's title, or else the site.
    const place = placeOfLink(url).slice(0, 120)
    return change(
      () =>
        addArtifact({
          projectId,
          threadId,
          name: (a.name?.trim() || place).slice(0, 120),
          kind: KIND_ROW[kind],
          source,
          location: place,
          url
        }),
      said
    )
  }
  if (a.type === 'file')
    return change(
      () =>
        addArtifactFile({ projectId, threadId, name: a.name?.trim() || a.file.name, file: a.file }),
      said
    )
  return change(
    () =>
      addArtifact({
        projectId,
        threadId,
        name: (a.title.trim() || 'Untitled note').slice(0, 120),
        kind: 'ai_output',
        source: 'Whyspace',
        location: 'Saved as text',
        body: a.text.trim()
      }),
    said
  )
}
