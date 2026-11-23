import { useState } from 'react'
import { Upload } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'
import { SourceLogo } from '@/components/app/source-logo'
import { addArtifact, addArtifactFile } from '@/lib/data'
import { KIND_OF_SOURCE, placeOfLink, sourceOfLink, withScheme } from '@/lib/artifact-sources'
import { KIND_ROW, change, type ArtifactKind, type ArtifactSource } from '@/lib/workspace'
import { threadOf, type Thread } from './threads'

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

// Add an artifact: paste a link, upload a small file, or paste text, into one of the project's threads, or onto the
// project itself while it has none.
export function AddArtifactDialog({
  projectId,
  open,
  thread,
  threads,
  onClose
}: {
  projectId: string
  open: boolean
  thread?: string
  threads: Thread[]
  onClose: () => void
}) {
  const [tab, setTab] = useState('link')
  const [url, setUrl] = useState('')
  const [title, setTitle] = useState('')
  const [text, setText] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [to, setTo] = useState('')
  const target = to || thread || threads[0]?.part || ''
  const reset = () => {
    setUrl('')
    setTitle('')
    setText('')
    setFile(null)
    setTo('')
    setTab('link')
  }
  const done = () => {
    reset()
    onClose()
  }
  const place = url.trim() ? placeOfLink(withScheme(url.trim())) : ''
  const ready = ({ link: !!place, upload: !!file, text: !!text.trim() } as Record<string, boolean>)[
    tab
  ]

  const submit = () => {
    if (tab === 'link')
      void saveNewArtifact(projectId, { type: 'link', url, name: title, threadId: target })
    if (tab === 'upload' && file)
      void saveNewArtifact(projectId, { type: 'file', file, name: title, threadId: target })
    if (tab === 'text')
      void saveNewArtifact(projectId, { type: 'text', title, text, threadId: target })
    done()
  }
  const found = sourceOf(url).source

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o) done()
      }}
    >
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Add artifact</DialogTitle>
        </DialogHeader>
        <Tabs value={tab} onValueChange={setTab} className="gap-4">
          <TabsList className="w-full">
            <TabsTrigger value="link">Link</TabsTrigger>
            <TabsTrigger value="upload">Upload</TabsTrigger>
            <TabsTrigger value="text">Text</TabsTrigger>
          </TabsList>
          <TabsContent value="link" className="space-y-3">
            <Input
              autoFocus
              placeholder="Paste a link"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              aria-label="Link"
            />
            {place && (
              <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <SourceLogo source={found} className="size-3.5" />
                {found === 'Link' ? place : `${found} · ${place}`}
              </p>
            )}
            <Input
              placeholder="Name (optional)"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              aria-label="Name"
            />
          </TabsContent>
          <TabsContent value="upload" className="space-y-3">
            <label className="flex cursor-pointer flex-col items-center justify-center gap-1 rounded-lg border border-dashed px-4 py-8 text-sm text-muted-foreground hover:border-foreground/40">
              <Upload className="size-4" />
              {file ? file.name : 'Choose a file'}
              <input
                type="file"
                accept="image/png,image/jpeg,image/gif,image/webp,application/pdf,text/plain,text/markdown,.md,text/csv"
                className="sr-only"
                onChange={(e) => setFile(e.target.files?.[0] ?? null)}
              />
            </label>
            <p className="text-xs text-muted-foreground">
              Images, PDFs and text files up to 10 MB, stored in Whyspace.
            </p>
          </TabsContent>
          <TabsContent value="text" className="space-y-3">
            <Input
              placeholder="Title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              aria-label="Title"
            />
            <Textarea
              placeholder="Paste an AI answer or notes"
              rows={6}
              value={text}
              onChange={(e) => setText(e.target.value)}
              aria-label="Text"
            />
          </TabsContent>
        </Tabs>
        {threads.length > 0 && (
          <div className="space-y-1.5">
            <Label className="text-xs text-muted-foreground">Thread</Label>
            <Select
              items={threads.map((t) => ({ value: t.part, label: t.name }))}
              value={target}
              onValueChange={(v) => v !== null && setTo(v)}
            >
              <SelectTrigger className="w-full">
                <SelectValue placeholder="Pick a thread" />
              </SelectTrigger>
              <SelectContent>
                {threads.map((t) => (
                  <SelectItem key={t.id} value={t.part}>
                    {t.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}
        <DialogFooter>
          <Button variant="ghost" onClick={done}>
            Cancel
          </Button>
          <Button disabled={!ready} onClick={submit}>
            Add
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
