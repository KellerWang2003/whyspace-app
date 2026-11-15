import { useRef, useState } from 'react'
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
    <section className="card" aria-labelledby="log-heading">
      <div className="row row-between">
        <h2 id="log-heading" className="t-heading">
          Log a decision
        </h2>
        <div className="segmented" role="group" aria-label="What are you logging?">
          <button type="button" aria-pressed={!isQuestion} onClick={() => setKind('confirmed')}>
            Decided
          </button>
          <button type="button" aria-pressed={isQuestion} onClick={() => setKind('open')}>
            Open question
          </button>
        </div>
      </div>

      <form className="stack" noValidate onSubmit={submit}>
        <label className="field">
          <span className="t-label">{isQuestion ? 'Question' : 'Decision'}</span>
          <input
            className="input"
            placeholder={
              isQuestion ? 'What does the team need to decide?' : 'What did the team decide?'
            }
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
        </label>

        <label className="field">
          <span className="t-label">{isQuestion ? 'What we know so far' : 'Why'}</span>
          <textarea
            className="input"
            rows={3}
            placeholder={isQuestion ? 'Optional.' : 'The reason, in a sentence or two.'}
            value={why}
            onChange={(e) => setWhy(e.target.value)}
          />
        </label>

        <div className="form-grid">
          <label className="field">
            <span className="t-label">Thread</span>
            <select
              className="input"
              value={threadId}
              onChange={(e) => setThreadId(e.target.value)}
            >
              <option value="">No thread</option>
              {threads.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </label>

          <div className="field">
            <span className="t-label" id="source-heading">
              Where it happened
            </span>
            <div className="source-row" role="group" aria-labelledby="source-heading">
              <select
                className="input"
                aria-label="Kind of source"
                value={sourceKind}
                onChange={(e) => setSourceKind(e.target.value as SourceKind)}
              >
                {SOURCE_KINDS.map((k) => (
                  <option key={k.kind} value={k.kind}>
                    {k.label}
                  </option>
                ))}
              </select>
              <input
                className="input"
                aria-label="Name of the source"
                placeholder="Like Tuesday standup"
                value={sourceLabel}
                onChange={(e) => setSourceLabel(e.target.value)}
              />
            </div>
          </div>
        </div>

        <div className="field">
          <span className="t-label">Files</span>
          {files.length > 0 && (
            <ul className="plain-list">
              {files.map((file, i) => (
                <li key={`${file.name}-${i}`} className="row">
                  <span>{file.name}</span>
                  <span className="t-caption muted">{formatBytes(file.size)}</span>
                  <button
                    className="link-button"
                    type="button"
                    onClick={() => setFiles(files.filter((_, j) => j !== i))}
                  >
                    Remove
                  </button>
                </li>
              ))}
            </ul>
          )}
          {files.length < MAX_FILES && (
            <div className="row">
              <button className="button" type="button" onClick={() => fileInput.current?.click()}>
                Add files
              </button>
              <span className="t-caption muted">Up to 3 images or PDFs, 10 MB each.</span>
            </div>
          )}
          <input
            ref={fileInput}
            type="file"
            multiple
            hidden
            accept={FILE_TYPES.join(',')}
            onChange={(e) => addFiles(e.target.files)}
          />
        </div>

        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        {notice && (
          <p className="notice" role="status">
            {notice}
          </p>
        )}

        <div className="row">
          <button className="button button-primary" type="submit" disabled={busy}>
            {busy ? 'Logging…' : isQuestion ? 'Log question' : 'Log decision'}
          </button>
        </div>
      </form>
    </section>
  )
}
