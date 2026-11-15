import { useId, useRef, useState } from 'react'
import { Paperclip, X } from 'lucide-react'
import {
  attachFiles,
  errorText,
  FILE_TYPES,
  logDecision,
  MAX_FILE_BYTES,
  MAX_FILES,
  SOURCE_KINDS,
  type SourceKind,
  type Thread
} from '../lib/data'
import { formatBytes } from '../lib/format'
import Button from './Button'
import Field, { FieldDescription, FieldError, FieldLabel } from './Field'
import Input from './Input'
import Select from './Select'
import Tabs, { TabsContent, TabsList, TabsTrigger } from './Tabs'
import Textarea from './Textarea'

type Props = {
  projectId: string
  threads: Thread[]
  onLogged: () => void
}

type Kind = 'confirmed' | 'open'

export default function LogDecision({ projectId, threads, onLogged }: Props): React.JSX.Element {
  const [kind, setKind] = useState<Kind>('confirmed')
  const [title, setTitle] = useState('')
  const [why, setWhy] = useState('')
  const [threadId, setThreadId] = useState('')
  const [sourceKind, setSourceKind] = useState<SourceKind>('meeting')
  const [sourceLabel, setSourceLabel] = useState('')
  const [files, setFiles] = useState<File[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const id = useId()

  const isQuestion = kind === 'open'

  function addFiles(picked: FileList | null): void {
    if (!picked) return
    const problems: string[] = []
    const usable = Array.from(picked).filter((file) => {
      if (!FILE_TYPES.includes(file.type)) {
        problems.push(`${file.name} isn't an image or a PDF.`)
        return false
      }
      if (file.size > MAX_FILE_BYTES) {
        problems.push(`${file.name} is over 10 MB.`)
        return false
      }
      return true
    })
    const next = [...files, ...usable]
    if (next.length > MAX_FILES) problems.push('A decision can have up to 3 files.')
    setFiles(next.slice(0, MAX_FILES))
    setError(problems.length ? problems.join(' ') : null)
    if (fileInput.current) fileInput.current.value = ''
  }

  async function submit(event: React.SubmitEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()
    if (!title.trim()) {
      setError(isQuestion ? 'Add the question.' : 'Add what the team decided.')
      return
    }
    if (!isQuestion && !why.trim()) {
      setError('Add why. It is the part people forget first.')
      return
    }

    setBusy(true)
    setError(null)
    setNotice(null)
    try {
      const id = await logDecision({
        projectId,
        threadId: threadId || null,
        title,
        why,
        state: kind,
        source: sourceLabel.trim() ? { kind: sourceKind, label: sourceLabel } : null
      })
      const failed = files.length ? await attachFiles(projectId, id, files) : []
      setTitle('')
      setWhy('')
      setSourceLabel('')
      setFiles([])
      setNotice(
        failed.length
          ? `Logged, but ${failed.join(', ')} didn't upload.`
          : 'Logged. Everyone in this project can see it now.'
      )
      onLogged()
    } catch (e) {
      setError(errorText(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="card" aria-labelledby={`${id}-heading`}>
      <Tabs value={kind} onValueChange={(next) => setKind(next as Kind)} className="log-tabs">
        <div className="row row-between">
          <h2 id={`${id}-heading`} className="t-heading">
            Log a decision
          </h2>
          <TabsList aria-label="What are you logging?">
            <TabsTrigger value="confirmed">Decided</TabsTrigger>
            <TabsTrigger value="open">Open question</TabsTrigger>
          </TabsList>
        </div>

        <TabsContent value={kind}>
          <form className="stack-loose" noValidate onSubmit={submit}>
            <Field>
              <FieldLabel htmlFor={`${id}-title`}>
                {isQuestion ? 'Question' : 'Decision'}
              </FieldLabel>
              <Input
                id={`${id}-title`}
                placeholder={
                  isQuestion ? 'What does the team need to decide?' : 'What did the team decide?'
                }
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </Field>

            <Field>
              <FieldLabel htmlFor={`${id}-why`}>
                {isQuestion ? 'What we know so far' : 'Why'}
              </FieldLabel>
              <Textarea
                id={`${id}-why`}
                placeholder={isQuestion ? 'Optional.' : 'The reason, in a sentence or two.'}
                value={why}
                onChange={(e) => setWhy(e.target.value)}
              />
            </Field>

            <div className="form-grid">
              <Field>
                <FieldLabel htmlFor={`${id}-thread`}>Thread</FieldLabel>
                <Select id={`${id}-thread`} value={threadId} onValueChange={setThreadId}>
                  <option value="">No thread</option>
                  {threads.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </Select>
              </Field>

              <Field>
                <FieldLabel htmlFor={`${id}-source`}>Where it happened</FieldLabel>
                <div className="source-row">
                  <Select
                    id={`${id}-source`}
                    value={sourceKind}
                    onValueChange={(next) => setSourceKind(next as SourceKind)}
                  >
                    {SOURCE_KINDS.map((k) => (
                      <option key={k.kind} value={k.kind}>
                        {k.label}
                      </option>
                    ))}
                  </Select>
                  <Input
                    aria-label="Name of the source"
                    placeholder="Like Tuesday standup"
                    value={sourceLabel}
                    onChange={(e) => setSourceLabel(e.target.value)}
                  />
                </div>
              </Field>
            </div>

            <Field>
              <FieldLabel htmlFor={`${id}-files`}>Files</FieldLabel>
              {files.length > 0 && (
                <ul className="plain-list">
                  {files.map((file, i) => (
                    <li key={`${file.name}-${i}`} className="row">
                      <span>{file.name}</span>
                      <span className="t-caption muted">{formatBytes(file.size)}</span>
                      <Button
                        variant="ghost"
                        size="icon-xs"
                        aria-label={`Remove ${file.name}`}
                        onClick={() => setFiles(files.filter((_, j) => j !== i))}
                      >
                        <X />
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
              {files.length < MAX_FILES && (
                <div className="row">
                  <Button variant="outline" size="sm" onClick={() => fileInput.current?.click()}>
                    <Paperclip />
                    Add files
                  </Button>
                  <FieldDescription>Up to 3 images or PDFs, 10 MB each.</FieldDescription>
                </div>
              )}
              <input
                ref={fileInput}
                id={`${id}-files`}
                type="file"
                multiple
                hidden
                accept={FILE_TYPES.join(',')}
                onChange={(e) => addFiles(e.target.files)}
              />
            </Field>

            <FieldError>{error}</FieldError>
            {notice && (
              <p className="notice" role="status">
                {notice}
              </p>
            )}

            <div className="row">
              <Button type="submit" disabled={busy}>
                {busy ? 'Logging…' : isQuestion ? 'Log question' : 'Log decision'}
              </Button>
            </div>
          </form>
        </TabsContent>
      </Tabs>
    </section>
  )
}
