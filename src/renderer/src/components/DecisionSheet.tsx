import { Fragment, useEffect, useId, useRef, type ReactNode } from 'react'
import {
  BookOpen,
  CircleDot,
  FileText,
  FlaskConical,
  History,
  Image,
  MessageSquare,
  Play,
  Users,
  type LucideIcon
} from 'lucide-react'
import type { Decision, Project, ProjectData, SourceKind, StoredFile } from '../lib/data'
import { formatBytes, formatWhen } from '../lib/format'
import { statusOf } from '../lib/marks'
import { platform } from '../lib/platform'
import Button from './Button'
import Dialog from './Dialog'
import StatusBadge from './StatusBadge'

type Props = {
  project: Pick<Project, 'name'>
  data: ProjectData
  // The decision showing, or null when the sheet is closed.
  decisionId: string | null
  // The decision's files: null while they load. They load after the rest, which shows right away.
  files: StoredFile[] | null
  fileError: string | null
  // The decision was deleted after the list loaded.
  gone: boolean
  // Shows another decision (one it clashes with, replaces or was replaced by) in the same sheet.
  onOpen: (decisionId: string) => void
  onOpenFile: (path: string) => void
  onClose: () => void
  // Draws the sheet in place, for the Components screen.
  inline?: boolean
}

const SOURCE_ICON: Record<SourceKind, LucideIcon> = {
  meeting: Users,
  chat: MessageSquare,
  doc: FileText,
  research: BookOpen,
  test: FlaskConical,
  clip: Play,
  feedback: Users
}

// A decision and its why, in a dialog over the project. The one detailed view of a decision:
// its mark, why, where it came from, what it clashes with, its history and its files.
export default function DecisionSheet({
  project,
  data,
  decisionId,
  files,
  fileError,
  gone,
  onOpen,
  onOpenFile,
  onClose,
  inline
}: Props): React.JSX.Element | null {
  const title = useRef<HTMLHeadingElement>(null)
  const titleId = useId()
  const shown = useRef(decisionId)

  // Another decision opened from inside the sheet starts at the top, with focus on its title.
  useEffect(() => {
    if (shown.current === decisionId) return
    shown.current = decisionId
    title.current?.closest('.dialog')?.scrollTo({ top: 0 })
    title.current?.focus()
  }, [decisionId])

  const decision = data.decisions.find((d) => d.id === decisionId)

  return (
    <Dialog
      open={decisionId !== null}
      onOpenChange={(open) => !open && onClose()}
      size="2xl"
      // Focus starts on the title, so a screen reader reads the decision first.
      initialFocus={title}
      inline={inline}
      className="decision-sheet"
      aria-labelledby={titleId}
    >
      {decision && !gone ? (
        <DecisionBody
          key={decision.id}
          project={project}
          data={data}
          decision={decision}
          files={files}
          fileError={fileError}
          titleRef={title}
          titleId={titleId}
          onOpen={onOpen}
          onOpenFile={onOpenFile}
        />
      ) : (
        <div className="decision-gone">
          <h2 id={titleId} ref={title} tabIndex={-1} className="t-title">
            This decision isn’t here anymore
          </h2>
          <Button onClick={onClose}>Back to decisions</Button>
        </div>
      )}
    </Dialog>
  )
}

type BodyProps = Pick<
  Props,
  'project' | 'data' | 'files' | 'fileError' | 'onOpen' | 'onOpenFile'
> & {
  decision: Decision
  titleRef: React.Ref<HTMLHeadingElement>
  titleId: string
}

function DecisionBody({
  project,
  data,
  decision: d,
  files,
  fileError,
  titleRef,
  titleId,
  onOpen,
  onOpenFile
}: BodyProps): React.JSX.Element {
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
      <header className="decision-head">
        <p className="t-caption muted">{[project.name, thread].filter(Boolean).join(' · ')}</p>
        <h2 id={titleId} ref={titleRef} tabIndex={-1} className="t-title">
          {d.title}
        </h2>
        <div className="decision-byline t-caption muted">
          <StatusBadge status={statusOf(d, data.clashes)} />
          <span>{byline(d)}</span>
        </div>
      </header>

      <Block title="Why">
        <p className="t-prose decision-why">
          {d.why || (d.state === 'open' ? 'Not decided yet.' : 'No reason yet.')}
        </p>
        {d.sources.length > 0 && (
          <Tiles>
            {d.sources.map((s) => {
              const url = s.url
              return (
                <Tile
                  key={s.id}
                  icon={SOURCE_ICON[s.kind]}
                  label={s.label}
                  sub={s.quote ?? s.tool}
                  onClick={url ? () => platform.openExternal(url) : undefined}
                />
              )
            })}
          </Tiles>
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
                <Tiles>
                  <Tile
                    icon={CircleDot}
                    label={other.title}
                    sub={byline(other)}
                    onClick={() => onOpen(other.id)}
                  />
                </Tiles>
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
          <Tiles>
            {replacedBy.map((x) => (
              <Tile
                key={x.id}
                icon={History}
                label={x.title}
                sub={byline(x)}
                onClick={() => onOpen(x.id)}
              />
            ))}
          </Tiles>
        </Block>
      )}

      {replaces && (
        <Block title="Replaced">
          <Tiles>
            <Tile
              icon={History}
              label={replaces.title}
              sub={byline(replaces)}
              onClick={() => onOpen(replaces.id)}
            />
          </Tiles>
        </Block>
      )}

      {(fileError || (files && files.length > 0)) && (
        <Block title="Files">
          {files && files.length > 0 && (
            <Tiles>
              {files.map((f) => (
                <Tile
                  key={f.path}
                  icon={/\.(png|jpe?g|gif|webp)$/i.test(f.name) ? Image : FileText}
                  label={f.name}
                  sub={f.size === null ? null : formatBytes(f.size)}
                  onClick={() => onOpenFile(f.path)}
                />
              ))}
            </Tiles>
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

function Block({ title, children }: { title: string; children: ReactNode }): React.JSX.Element {
  return (
    <section className="decision-block">
      <h3 className="t-label muted">{title}</h3>
      {children}
    </section>
  )
}

// Cards sit side by side and wrap, so nothing hides off to the side.
function Tiles({ children }: { children: ReactNode }): React.JSX.Element {
  return <div className="decision-tiles">{children}</div>
}

// A small card: a source behind the why, another decision, or a file.
function Tile({
  icon: Icon,
  label,
  sub,
  onClick
}: {
  icon: LucideIcon
  label: string
  sub?: string | null
  onClick?: () => void
}): React.JSX.Element {
  // The whole text on hover, for a label or quote too long for the card.
  const hint = sub ? `${label}\n${sub}` : label
  return (
    <button
      className="decision-tile"
      type="button"
      title={hint}
      disabled={!onClick}
      onClick={onClick}
    >
      <Icon aria-hidden="true" />
      <span className="decision-tile-text">
        <span className="decision-tile-label">{label}</span>
        {sub && <span className="decision-tile-sub">{sub}</span>}
      </span>
    </button>
  )
}
