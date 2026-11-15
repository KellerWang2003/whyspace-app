import { useCallback, useEffect, useState } from 'react'
import { errorText, loadProjectData, type Project, type ProjectData } from '../lib/data'
import { useDecisionDetails } from '../lib/useDecisionDetails'
import Button from './Button'
import DecisionList from './DecisionList'
import DecisionSheet from './DecisionSheet'
import InviteSomeone from './InviteSomeone'
import LogDecision from './LogDecision'

type Props = { project: Project }

// One project: log a decision, see the project's decisions and open one with its why,
// invite someone.
export default function ProjectView({ project }: Props): React.JSX.Element {
  const [data, setData] = useState<ProjectData | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [inviting, setInviting] = useState(false)
  const [openId, setOpenId] = useState<string | null>(null)

  const refresh = useCallback(() => {
    loadProjectData(project.id)
      .then((next) => {
        setData(next)
        setError(null)
      })
      .catch((e) => setError(errorText(e)))
  }, [project.id])

  useEffect(refresh, [refresh])

  const details = useDecisionDetails(project.id, openId, refresh)

  return (
    <div className="sheet-inner">
      <header className="stack">
        <div className="row row-between">
          <div className="stack-tight">
            <p className="t-label muted">{project.workspace}</p>
            <h1 className="t-title">{project.name}</h1>
          </div>
          <Button
            variant="outline"
            aria-expanded={inviting}
            onClick={() => setInviting((open) => !open)}
          >
            Invite someone
          </Button>
        </div>
        {project.brief && <p className="t-prose muted">{project.brief}</p>}
      </header>

      {inviting && <InviteSomeone project={project} onClose={() => setInviting(false)} />}

      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}

      {data ? (
        <>
          <LogDecision projectId={project.id} threads={data.threads} onLogged={refresh} />
          <section className="stack" aria-labelledby="decisions-heading">
            <h2 id="decisions-heading" className="t-heading">
              Decisions <span className="muted">{data.decisions.length}</span>
            </h2>
            <DecisionList data={data} onOpen={setOpenId} />
          </section>
          <DecisionSheet
            project={project}
            data={data}
            decisionId={openId}
            files={details.files}
            fileError={details.fileError}
            gone={details.gone}
            onOpen={setOpenId}
            onOpenFile={details.openFile}
            onClose={() => setOpenId(null)}
          />
        </>
      ) : (
        !error && <p className="muted">Loading decisions…</p>
      )}
    </div>
  )
}
