import { useEffect, useState } from 'react'
import {
  errorText,
  fileLink,
  listFiles,
  sourceKindLabel,
  type Clash,
  type Decision,
  type DecisionState,
  type ProjectData,
  type StoredFile
} from '../lib/data'
import { formatDate, formatWhen } from '../lib/format'
import { platform } from '../lib/platform'

type Props = { projectId: string; data: ProjectData }

// The same words as the prototype's marks: a confirmed decision needs no label.
const STATE_LABEL: Record<DecisionState, string | null> = {
  confirmed: null,
  open: 'Open',
  inferred: 'Guess'
}

export default function DecisionList({ projectId, data }: Props): React.JSX.Element {
  const [openId, setOpenId] = useState<string | null>(null)

  if (data.decisions.length === 0) {
    return <p className="muted">No decisions yet. Log the first one above.</p>
  }

  const people = new Map(data.members.map((m) => [m.id, m.name]))
  const threads = new Map(data.threads.map((t) => [t.id, t.name]))
  const byId = new Map(data.decisions.map((d) => [d.id, d]))
  const replacedBy = new Map(
    data.decisions.flatMap((d) => (d.replaces_id ? [[d.replaces_id, d] as const] : []))
  )

  return (
    <div className="decision-list">
      {data.decisions.map((d) => {
        const open = openId === d.id
        const replacement = replacedBy.get(d.id)
        const clashes = data.clashes.filter(
          (c) => c.decision_id === d.id || c.clashes_with_id === d.id
        )
        const meta = [
          people.get(d.author_id),
          d.thread_id ? threads.get(d.thread_id) : null,
          formatWhen(d.decided_at)
        ].filter(Boolean)

        return (
          <article
            key={d.id}
            className={replacement ? 'decision decision-replaced' : 'decision'}
            data-open={open}
          >
            <button
              className="decision-head"
              type="button"
              aria-expanded={open}
              onClick={() => setOpenId(open ? null : d.id)}
            >
              <span className="row">
                <span className="t-section decision-title">{d.title}</span>
                {STATE_LABEL[d.state] && (
                  <span className="pill pill-outline t-caption">{STATE_LABEL[d.state]}</span>
                )}
                {clashes.length > 0 && <span className="clash t-caption">Clash</span>}
              </span>
              <span className="t-caption muted">{meta.join(' · ')}</span>
            </button>
            {open && (
              <DecisionBody
                projectId={projectId}
                decision={d}
                replaces={d.replaces_id ? byId.get(d.replaces_id) : undefined}
                replacement={replacement}
                clashes={clashes}
                byId={byId}
              />
            )}
          </article>
        )
      })}
    </div>
  )
}

type BodyProps = {
  projectId: string
  decision: Decision
  replaces?: Decision
  replacement?: Decision
  clashes: Clash[]
  byId: Map<string, Decision>
}

function DecisionBody({
  projectId,
  decision,
  replaces,
  replacement,
  clashes,
  byId
}: BodyProps): React.JSX.Element {
  const [files, setFiles] = useState<StoredFile[]>([])
  const [fileError, setFileError] = useState<string | null>(null)

  useEffect(() => {
    let live = true
    listFiles(projectId, decision.id)
      .then((found) => {
        if (live) setFiles(found)
      })
      .catch((e) => {
        if (live) setFileError(errorText(e))
      })
    return () => {
      live = false
    }
  }, [projectId, decision.id])

  async function open(path: string): Promise<void> {
    try {
      platform.openExternal(await fileLink(path))
    } catch (e) {
      setFileError(errorText(e))
    }
  }

  return (
    <div className="decision-body">
      {decision.why && <p className="t-prose">{decision.why}</p>}

      {replacement && (
        <p className="muted">
          Replaced by &ldquo;{replacement.title}&rdquo; on {formatDate(replacement.decided_at)}.
        </p>
      )}
      {replaces && <p className="muted">Replaces &ldquo;{replaces.title}&rdquo;.</p>}

      {clashes.map((c) => {
        const other = byId.get(c.decision_id === decision.id ? c.clashes_with_id : c.decision_id)
        return (
          <p key={c.id} className="clash">
            Clashes with &ldquo;{other?.title ?? 'another decision'}&rdquo;.
            {c.note ? ` ${c.note}` : ''}
          </p>
        )
      })}

      {decision.sources.length > 0 && (
        <ul className="plain-list">
          {decision.sources.map((s) => (
            <li key={s.id} className="stack-tight">
              <span>
                <span className="t-label muted">{sourceKindLabel(s.kind)}</span> {s.label}
                {s.tool ? <span className="muted"> in {s.tool}</span> : null}
              </span>
              {s.quote && <span className="source-quote muted">&ldquo;{s.quote}&rdquo;</span>}
              {s.url && (
                <button
                  className="link-button"
                  type="button"
                  onClick={() => platform.openExternal(s.url!)}
                >
                  Open source
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      {files.length > 0 && (
        <div className="row">
          {files.map((f) => (
            <button key={f.path} className="link-button" type="button" onClick={() => open(f.path)}>
              {f.name}
            </button>
          ))}
        </div>
      )}
      {fileError && <p className="error">{fileError}</p>}
    </div>
  )
}
