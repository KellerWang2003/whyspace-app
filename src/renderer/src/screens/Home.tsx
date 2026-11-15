import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { errorText, loadMe, loadProjects, type Profile, type Project } from '../lib/data'
import Button from '../components/Button'
import ProjectView from '../components/ProjectView'

type Props = { userId: string }

export default function Home({ userId }: Props): React.JSX.Element {
  const [me, setMe] = useState<Profile | null>(null)
  const [projects, setProjects] = useState<Project[] | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let live = true
    Promise.all([loadMe(userId), loadProjects()])
      .then(([profile, list]) => {
        if (!live) return
        setMe(profile)
        setProjects(list)
      })
      .catch((e) => {
        if (live) setError(errorText(e))
      })
    return () => {
      live = false
    }
  }, [userId])

  const list = projects ?? []
  const project = list.find((p) => p.id === selectedId) ?? list[0] ?? null
  const workspaces = [...new Set(list.map((p) => p.workspace))]

  return (
    <div className="home">
      <aside className="sidebar">
        {workspaces.map((workspace) => (
          <nav key={workspace} className="sidebar-section" aria-label={workspace}>
            <p className="sidebar-heading t-label muted">{workspace}</p>
            {list
              .filter((p) => p.workspace === workspace)
              .map((p) => (
                <button
                  key={p.id}
                  type="button"
                  className="nav-row"
                  aria-current={p.id === project?.id || undefined}
                  onClick={() => setSelectedId(p.id)}
                >
                  {p.name}
                </button>
              ))}
          </nav>
        ))}

        <div className="sidebar-foot">
          {me && (
            <div>
              <p className="t-section">{me.name}</p>
              {me.title && <p className="t-caption muted">{me.title}</p>}
            </div>
          )}
          {/* 'local' signs out this computer first, so it works even when offline. */}
          <Button
            variant="link"
            className="inline-link"
            onClick={() => supabase.auth.signOut({ scope: 'local' })}
          >
            Sign out
          </Button>
          {import.meta.env.DEV && (
            <a className="dev-link" href="#/dev">
              Components
            </a>
          )}
        </div>
      </aside>

      <main className="sheet">
        {error ? (
          <Message title="Whyspace couldn't load your projects" text={error} />
        ) : projects === null ? null : !me ? (
          <Message
            title="Your account isn't on a team yet"
            text="Ask a teammate for an invite code, then sign out and join with it."
          />
        ) : project ? (
          <ProjectView key={project.id} project={project} />
        ) : (
          <Message
            title="You're not in a project yet"
            text="Ask a teammate to invite you to one."
          />
        )}
      </main>
    </div>
  )
}

function Message({ title, text }: { title: string; text: string }): React.JSX.Element {
  return (
    <div className="sheet-inner">
      <div className="stack">
        <h1 className="t-title">{title}</h1>
        <p className="muted">{text}</p>
      </div>
    </div>
  )
}
