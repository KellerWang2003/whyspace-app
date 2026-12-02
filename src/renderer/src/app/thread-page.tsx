import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Empty, EmptyContent, EmptyHeader, EmptyTitle } from '@/components/ui/empty'
import { Illo } from '@/components/brand/illo/pieces'
import { DECISIONS, type Project } from '@/lib/workspace'
import { navigate } from '@/lib/router'
import { ThreadArtifacts, artifactMatches } from './artifact-views'
import { DecisionList, DecisionsFooter, decisionMatches } from './decision-list'
import { ArchivedProjectNote } from './archived-project-note'
import { ProjectSearch } from './project-search'
import { Count, ProjectHome } from './home'
import { ArchivedThreadNote } from './thread-ui'
import { useAnyThread } from './threads'
import { useArtifacts } from './work'

// A thread's page. Its Knots tab is Home with the Thread filter on (Keller, Nov 29: "threads dont need sub navs. it
// should behave the same as in home. but with filters pre-selected"), and the project's bar says which thread is on
// (app/project-header.tsx). Its decisions and artifacts sit in the Library; their full lists are still pages here,
// under "See all".

export type ThreadTab = 'tasks' | 'decisions' | 'artifacts'

export function ThreadPage({
  project,
  threadId,
  tab,
  sub
}: {
  project: Project
  threadId: string
  tab: ThreadTab
  sub?: string
}) {
  const thread = useAnyThread(project.id, threadId)
  // One search for the thread's tabs; it clears when you go to another thread.
  const [found, setFound] = useState({ id: threadId, q: '' })
  const search = found.id === threadId ? found.q : ''
  const query = search.trim().toLowerCase()
  const artifacts = useArtifacts(project.id)
  if (!thread) {
    return (
      <div className="p-6 sm:p-8">
        <Empty className="border border-dashed py-16">
          <EmptyHeader>
            <Illo name="went-wrong" className="mb-3 h-20" />
            <EmptyTitle>This thread isn’t here anymore</EmptyTitle>
          </EmptyHeader>
          <EmptyContent>
            <Button size="sm" variant="outline" onClick={() => navigate(`/p/${project.id}/home`)}>
              Go to Home
            </Button>
          </EmptyContent>
        </Empty>
      </div>
    )
  }
  if (tab === 'tasks') return <ProjectHome project={project} tab="home" thread={thread} />
  const decisions = DECISIONS.filter((d) => d.project === project.id && d.part === thread.part)
  const mine = artifacts.filter((a) => a.part === thread.part)

  // The full lists, one click from the Library's "See all".
  return (
    <>
      <div className="@container min-h-0 flex-1 overflow-y-auto">
        <div className="flex w-full flex-col gap-6 p-6 sm:p-8">
          <header className="flex items-center gap-3">
            <h1 className="flex min-w-0 items-baseline gap-2 type-title">
              {tab === 'decisions' ? 'Decisions' : 'Artifacts'}
              <Count
                n={
                  tab === 'decisions'
                    ? decisions.filter((d) => decisionMatches(d, query)).length
                    : mine.filter((a) => artifactMatches(a, query)).length
                }
              />
            </h1>
            <div className="ml-auto">
              <ProjectSearch
                label={`Search ${thread.name}`}
                value={search}
                onChange={(q) => setFound({ id: threadId, q })}
              />
            </div>
          </header>
          <ArchivedProjectNote project={project} />
          <ArchivedThreadNote projectId={project.id} thread={thread} />
          {tab === 'decisions' ? (
            <DecisionList
              key={thread.id}
              projectId={project.id}
              decisions={decisions}
              thread={thread}
              search={search}
            />
          ) : (
            <ThreadArtifacts
              key={thread.id}
              projectId={project.id}
              thread={thread}
              selectedId={sub}
              search={search}
            />
          )}
        </div>
      </div>
      {tab === 'decisions' && <DecisionsFooter />}
    </>
  )
}
