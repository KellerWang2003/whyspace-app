import { useEffect, useState } from 'react'
import { errorText, fileText, versionText } from '@/lib/data'
import { hostingOf } from '@/lib/artifact-sources'
import { CODEX_NAMES } from '@/lib/tools'
import { ACTIVITY, type ArtifactSource, type DocVersion } from '@/lib/workspace'
import type { Item } from './work'

// An artifact Whyspace can show as a doc (Keller, Nov 23): text kept here (pasted, or saved by an AI tool) and .md or
// .txt uploads. Its words come from the row, or from the stored file the first time it's shown. A link can carry a
// copy of what its work said: its card shows those words too, but the work opens in its own tool.

const TEXT_FILE = /\.(md|markdown|txt)$/i

export const isDoc = (a: Pick<Item, 'text' | 'file' | 'url'>) =>
  (a.text != null && !a.url && !a.file) || (!!a.file && TEXT_FILE.test(a.file))

// Words to show on its picture: a doc's, or the copy a link carries.
export const hasText = (a: Pick<Item, 'text' | 'file' | 'url'>) => a.text != null || isDoc(a)

export type DocText =
  | { state: 'loading' }
  | { state: 'ready'; text: string }
  | { state: 'error'; reason: string; retry: () => void }

export function useDocText(a: Pick<Item, 'text' | 'file'>): DocText | undefined {
  const file = a.text == null && a.file && TEXT_FILE.test(a.file) ? a.file : undefined
  const [loaded, setLoaded] = useState<{
    file: string
    text?: string
    reason?: string
  }>()
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    if (!file) return
    let live = true
    fileText(file).then(
      (text) => live && setLoaded({ file, text }),
      (e) => live && setLoaded({ file, reason: errorText(e) })
    )
    return () => {
      live = false
    }
  }, [file, attempt])
  if (a.text != null) return { state: 'ready', text: a.text }
  if (!file) return undefined
  if (loaded?.file !== file) return { state: 'loading' }
  if (loaded.text != null) return { state: 'ready', text: loaded.text }
  return {
    state: 'error',
    reason: loaded.reason ?? 'That file didn’t load.',
    retry: () => {
      setLoaded(undefined)
      setAttempt((n) => n + 1)
    }
  }
}

// One version's words: the newest is the doc's own text; an older one loads the first time it's opened.
export function useVersionText(
  a: Pick<Item, 'text' | 'file'>,
  v?: DocVersion
): DocText | undefined {
  const newest = useDocText(a)
  const id = v && v.text == null ? v.id : undefined
  const [loaded, setLoaded] = useState<{ id: string; text?: string; reason?: string }>()
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    if (!id) return
    let live = true
    versionText(id).then(
      (text) => live && setLoaded({ id, text }),
      (e) => live && setLoaded({ id, reason: errorText(e) })
    )
    return () => {
      live = false
    }
  }, [id, attempt])
  if (!v) return newest
  if (v.text != null) return { state: 'ready', text: v.text }
  if (loaded?.id !== v.id) return { state: 'loading' }
  if (loaded.text != null) return { state: 'ready', text: loaded.text }
  return {
    state: 'error',
    reason: loaded.reason ?? 'That version didn’t load.',
    retry: () => {
      setLoaded(undefined)
      setAttempt((n) => n + 1)
    }
  }
}

// Whether a doc can be typed in (Keller, Nov 24): text kept in Whyspace, with no link or file. Every save is a new
// version. An uploaded .md file stays as it was uploaded.
export const canEdit = (a: Pick<Item, 'text' | 'file' | 'url'>) =>
  a.text != null && !a.url && !a.file

// What a version added, for its reader (Keller, Nov 24): a remark plugin that marks each block, list item and table
// row with a line the version before didn't have, as data-added. What it took out isn't shown.
type MdNode = {
  type: string
  children?: MdNode[]
  position?: { start: { offset?: number }; end: { offset?: number } }
  data?: { hProperties?: Record<string, unknown> }
}
export function markAdded(previous: string) {
  const before = new Set(
    previous
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean)
  )
  return () => (tree: MdNode, file: { value: unknown }) => {
    const text = String(file.value)
    const added = (n: MdNode) => {
      const start = n.position?.start.offset
      const end = n.position?.end.offset
      if (start == null || end == null) return false
      return text
        .slice(start, end)
        .split('\n')
        .some((l) => l.trim() && !before.has(l.trim()))
    }
    const mark = (n: MdNode) => {
      n.data = { ...n.data, hProperties: { ...n.data?.hProperties, dataAdded: '' } }
    }
    for (const n of tree.children ?? []) {
      // A list or a table marks only its new items or rows.
      if (n.type === 'list' || n.type === 'table') n.children?.forEach((c) => added(c) && mark(c))
      else if (added(n)) mark(n)
    }
  }
}

// Whether a doc's text starts with its own title, so the reader doesn't say the name twice.
export const startsWithTitle = (text: string) => /^\s*#\s/.test(text)

// The AI tools that wrote in it, as their marks: a tool's own name from its versions and the activity rows ("Claude
// Code" is Claude, and Codex, under any name it gives itself, is ChatGPT's).
const AI_TOOLS: Record<string, ArtifactSource> = {
  Claude: 'Claude',
  'Claude Code': 'Claude',
  ChatGPT: 'ChatGPT',
  ...Object.fromEntries(CODEX_NAMES.map((name) => [name, 'ChatGPT' as const])),
  Gemini: 'Gemini',
  'Grok Build': 'Grok Build',
  Grok: 'Grok',
  Perplexity: 'Perplexity'
}

// An AI tool's mark among an artifact's logos ("Claude Code" shows Claude's).
export const markOfTool = (tool: string): string => AI_TOOLS[tool] ?? tool

// The logos in an artifact's corner (Keller, Nov 23): where it lives, and for a doc kept in Whyspace, every AI tool
// that worked on it too, so one Claude and ChatGPT both wrote in shows both. Three at most. The tools come from the
// versions they saved, who is working on it now (the activity rows) and what a page passes in.
export function logosOf(
  a: Pick<Item, 'id' | 'source' | 'file' | 'url' | 'text' | 'tools' | 'versions'>
): ArtifactSource[] {
  if (hostingOf(a) !== 'hosted') return [a.source]
  const named = [
    ...(a.versions ?? []).map((v) => v.tool),
    ...ACTIVITY.filter((x) => x.artifact === a.id).map((x) => x.tool)
  ].flatMap((tool) => (tool && AI_TOOLS[tool] ? [AI_TOOLS[tool]] : []))
  const tools = [...new Set([...(a.tools ?? []), ...named])].filter((t) => t !== a.source)
  // A plain file mark gives way to the tools that wrote it.
  const own = tools.length && ['Whyspace', 'Markdown'].includes(a.source) ? [] : [a.source]
  return [...own, ...tools].slice(0, 3)
}

// A doc's words as a file to keep: "<name>.md".
export function downloadDoc(name: string, text: string) {
  const file = new Blob([text], { type: 'text/markdown' })
  const link = document.createElement('a')
  link.href = URL.createObjectURL(file)
  link.download = /\.(md|markdown|txt)$/i.test(name) ? name : `${name}.md`
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 1000)
}
