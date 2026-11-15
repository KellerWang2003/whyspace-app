import { Fragment, useEffect, useRef, useState, type ReactNode, type Ref } from 'react'
import {
  decisionExists,
  errorText,
  fileLink,
  listFiles,
  type Decision,
  type Project,
  type ProjectData,
  type StoredFile
} from '../lib/data'
import { formatBytes, formatWhen } from '../lib/format'
import { markOf } from '../lib/marks'
import { platform } from '../lib/platform'
import DecisionMark from './DecisionMark'

type Props = {
  project: Project
  data: ProjectData
  decisionId: string
  // Shows another decision (one it clashes with, replaces or was replaced by) in the same window.
  onOpen: (decisionId: string) => void
  onClose: () => void
  // The decision was deleted after the list loaded, so the list needs to load again.
  onGone: () => void
}

// A decision and its why, in a window over the project (a modal <dialog>). The page behind dims
// and can't be used. Esc, a click outside or Close closes it, and focus goes back to the
// decision in the list.
export default function DecisionView({
  project,
  data,
  decisionId,
  onOpen,
  onClose,
  onGone
}: Props): React.JSX.Element {
  const dialog = useRef<HTMLDialogElement>(null)
  const title = useRef<HTMLHeadingElement>(null)
  const shown = useRef(decisionId)
  const pressedOutside = useRef(false)

  // Focus starts on the title rather than Close, so a screen reader reads the decision first.
  useEffect(() => {
    const element = dialog.current
    if (element && !element.open) {
      element.showModal()
      title.current?.focus()
    }
  }, [])

  // Another decision opened from inside the window starts at the top, with focus on its title.
  useEffect(() => {
    if (shown.current === decisionId) return
    shown.current = decisionId
    dialog.current?.scrollTo({ top: 0 })
    title.current?.focus()
  }, [decisionId])

  const close = (): void => dialog.current?.close()
  const decision = data.decisions.find((d) => d.id === decisionId)

  // A click on the dimmed page closes the window. The dialog gets those clicks itself, so this
  // checks that the press began and ended outside it: selecting text out past the edge stays open.
  const outside = (e: React.MouseEvent<HTMLDialogElement>): boolean => {
    const box = e.currentTarget.getBoundingClientRect()
    return (
      e.target === e.currentTarget &&
      (e.clientX < box.left ||
        e.clientX > box.right ||
        e.clientY < box.top ||
        e.clientY > box.bottom)
    )
  }

  return (
    <dialog
      ref={dialog}
      className="window"
      aria-labelledby="decision-title"
      onClose={onClose}
      onPointerDown={(e) => {
        pressedOutside.current = outside(e)
      }}
      onClick={(e) => {
        if (pressedOutside.current && outside(e)) close()
      }}
    >
      <button className="link-button window-close" type="button" onClick={close}>
        Close
      </button>
      {decision ? (
        <DecisionBody
          key={decision.id}
          project={project}
          data={data}
          decision={decision}
          titleRef={title}
          onOpen={onOpen}
          onGone={onGone}
          onBack={close}
        />
      ) : (
        <Gone titleRef={title} onBack={close} />
      )}
    </dialog>
  )
}

type BodyProps = {
  project: Project
  data: ProjectData
  decision: Decision
  titleRef: Ref<HTMLHeadingElement>
  onOpen: (decisionId: string) => void
  onGone: () => void
  onBack: () => void
}

function DecisionBody({
  project,
  data,
  decision: d,
  titleRef,
  onOpen,
  onGone,
  onBack
}: BodyProps): React.JSX.Element {
  // null while the files load. The other blocks show right away and Files joins them after.
  const [files, setFiles] = useState<StoredFile[] | null>(null)
  const [fileError, setFileError] = useState<string | null>(null)
  const [gone, setGone] = useState(false)

  useEffect(() => {
    let live = true
    decisionExists(d.id)
      .then((exists) => {
        if (live && !exists) {
          setGone(true)
          onGone()
        }
      })
      // Offline, it keeps showing what the list loaded, and the Files block says what failed.
      .catch(() => {})
    listFiles(project.id, d.id)
      .then((found) => {
        if (live) setFiles(found)
      })
      .catch((e) => {
        if (live) setFileError(errorText(e))
      })
    return () => {
      live = false
    }
  }, [project.id, d.id, onGone])

  async function openFile(path: string): Promise<void> {
    try {
      platform.openExternal(await fileLink(path))
    } catch (e) {
      setFileError(errorText(e))
    }
  }

  if (gone) return <Gone titleRef={titleRef} onBack={onBack} />

  const people = new Map(data.members.map((m) => [m.id, m.name]))
  const byId = new Map(data.decisions.map((x) => [x.id, x]))
  const thread = data.threads.find((t) => t.id === d.thread_id)?.name
  // "Trevor · Oct 23": who logged a decision and when the team decided.
  const byline = (x: Decision): string =>
    [people.get(x.author_id), formatWhen(x.decided_at)].filter(Boolean).join(' · ')
  // Only the decision that clashes lists what it clashes with.
  const clashes = data.clashes.filter((c) => c.decision_id === d.id)
  const replaces = d.replaces_id ? byId.get(d.replaces_id) : undefined
  const replacedBy = data.decisions.filter((x) => x.replaces_id === d.id)

  return (
    <>
      <header className="window-head">
        <p className="t-caption muted">{[project.name, thread].filter(Boolean).join(' · ')}</p>
        <h2 id="decision-title" ref={titleRef} tabIndex={-1} className="t-title">
          {d.title}
        </h2>
        <div className="row">
          <DecisionMark mark={markOf(d, data.clashes)} />
          <span className="t-caption muted">{byline(d)}</span>
        </div>
      </header>

      <Block title="Why">
        <p className="t-prose why">
          {d.why || (d.state === 'open' ? 'Not decided yet.' : 'No reason yet.')}
        </p>
        {d.sources.length > 0 && (
          <div className="tiles">
            {d.sources.map((s) => {
              const url = s.url
              return (
                <Tile
                  key={s.id}
                  label={s.label}
                  sub={s.quote ? `“${s.quote}”` : s.tool}
                  onClick={url ? () => platform.openExternal(url) : undefined}
                />
              )
            })}
          </div>
        )}
      </Block>

      {clashes.length > 0 && (
        <Block title="Clashes with">
          {clashes.map((c) => {
            const other = byId.get(c.clashes_with_id)
            if (!other) return null
            const name = people.get(other.author_id)
            return (
              <Fragment key={c.id}>
                <div className="tiles">
                  <Tile label={other.title} sub={byline(other)} onClick={() => onOpen(other.id)} />
                </div>
                {other.why && (
                  <p className="muted">
                    {name ? `${name.split(' ')[0]}: ${other.why}` : other.why}
                  </p>
                )}
              </Fragment>
            )
          })}
        </Block>
      )}

      {replacedBy.length > 0 && (
        <Block title="Replaced by">
          <div className="tiles">
            {replacedBy.map((x) => (
              <Tile key={x.id} label={x.title} sub={byline(x)} onClick={() => onOpen(x.id)} />
            ))}
          </div>
        </Block>
      )}

      {replaces && (
        <Block title="Replaced">
          <div className="tiles">
            <Tile
              label={replaces.title}
              sub={byline(replaces)}
              onClick={() => onOpen(replaces.id)}
            />
          </div>
        </Block>
      )}

      {(fileError || (files && files.length > 0)) && (
        <Block title="Files">
          {files && files.length > 0 && (
            <div className="tiles">
              {files.map((f) => (
                <Tile
                  key={f.path}
                  label={f.name}
                  sub={f.size === null ? null : formatBytes(f.size)}
                  onClick={() => openFile(f.path)}
                />
              ))}
            </div>
          )}
          {fileError && (
            <p className="error" role="alert">
              {fileError}
            </p>
          )}
        </Block>
      )}
    </>
  )
}

// Same look as Something went wrong: what happened and a way back.
function Gone({
  titleRef,
  onBack
}: {
  titleRef: Ref<HTMLHeadingElement>
  onBack: () => void
}): React.JSX.Element {
  return (
    <div className="window-gone">
      <h2 id="decision-title" ref={titleRef} tabIndex={-1} className="t-title">
        This decision isn’t here anymore
      </h2>
      <button className="button button-primary" type="button" onClick={onBack}>
        Back to decisions
      </button>
    </div>
  )
}

function Block({ title, children }: { title: string; children: ReactNode }): React.JSX.Element {
  return (
    <section className="window-block">
      <h3 className="t-label muted">{title}</h3>
      {children}
    </section>
  )
}

// A small card in a row of three: a source behind the why, another decision, or a file.
function Tile({
  label,
  sub,
  onClick
}: {
  label: string
  sub?: string | null
  onClick?: () => void
}): React.JSX.Element {
  const text = (
    <>
      <span className="tile-label">{label}</span>
      {sub && <span className="tile-sub t-caption muted">{sub}</span>}
    </>
  )
  // The whole text on hover, for a label or quote too long for the card.
  const hint = sub ? `${label}\n${sub}` : label
  return onClick ? (
    <button className="tile" type="button" title={hint} onClick={onClick}>
      {text}
    </button>
  ) : (
    <div className="tile" title={hint}>
      {text}
    </div>
  )
}
