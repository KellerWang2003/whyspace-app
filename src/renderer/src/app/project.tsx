import { AppShell } from '@/components/app/app-shell'
import { PROJECTS, useDataVersion } from '@/lib/workspace'
import { useRoute } from '@/lib/router'
import { ProjectFrame } from './content-bar'
import { ProjectHome, type HomeTab } from './home'
import { ProjectSettings } from './project-settings'
import { NoAccess } from './rare-states'
import { ThreadPage, type ThreadTab } from './thread-page'
import { useAnyThread } from './threads'

const PAGE_NAME = { tasks: 'Knots', decisions: 'Decisions', artifacts: 'Artifacts' } as const

// A project's routes:
//   /p/<id>/home | tasks | decisions(/<decision>) | artifacts(/<artifact>)   Home and its tabs
//   /p/<id>/t/<thread>(/decisions | /artifacts(/<artifact>))                 a thread: Home with its Thread filter on
//   /p/<id>/settings/<general | people>                                      its settings
// The access rules only return projects you're in, so a link to any other project shows No access.
export function ProjectPage() {
  useDataVersion()
  const [, id, asked = 'home', a, b, c] = useRoute()
  const project = PROJECTS.find((p) => p.id === id)
  const thread = useAnyThread(project?.id ?? '', asked === 't' ? a : undefined)
  if (!project) return <NoAccess />
  if (asked === 'settings') {
    return (
      <AppShell
        crumbs={[
          { label: project.name, to: `/p/${project.id}/home` },
          { label: 'Project settings' }
        ]}
      >
        <ProjectFrame project={project} crumb="Project settings" library={false}>
          <ProjectSettings key={project.id} project={project} tab={a} />
        </ProjectFrame>
      </AppShell>
    )
  }

  const home = { label: project.name, to: `/p/${project.id}/home` }

  if (asked === 't') {
    const tab: ThreadTab = b === 'decisions' || b === 'artifacts' ? b : 'tasks'
    return (
      <AppShell crumbs={[home, { label: thread?.name ?? 'Thread' }]}>
        <ProjectFrame
          project={project}
          thread={thread}
          crumb={tab === 'tasks' ? undefined : tab === 'decisions' ? 'Decisions' : 'Artifacts'}
          library={tab === 'tasks'}
        >
          <ThreadPage
            key={`${project.id}/${a}`}
            project={project}
            threadId={a ?? ''}
            tab={tab}
            sub={c}
          />
        </ProjectFrame>
      </AppShell>
    )
  }

  // Catch up, Ask and Overview became Home; old links still land there.
  const tab: HomeTab =
    asked === 'tasks' || asked === 'decisions' || asked === 'artifacts' ? asked : 'home'
  return (
    <AppShell
      crumbs={[
        home,
        {
          label:
            tab === 'home'
              ? 'Home'
              : tab === 'tasks'
                ? 'Knots'
                : tab[0].toUpperCase() + tab.slice(1)
        }
      ]}
    >
      <ProjectFrame
        project={project}
        crumb={tab === 'home' ? undefined : PAGE_NAME[tab]}
        library={tab === 'home'}
      >
        <ProjectHome key={project.id} project={project} tab={tab} sub={a} />
      </ProjectFrame>
    </AppShell>
  )
}
