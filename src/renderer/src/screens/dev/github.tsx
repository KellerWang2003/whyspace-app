import type { Work } from '@/app/github-model'
import { CodeThumb, GitHubMark, GitHubPair, WorkRow, WorkStateMark } from '@/components/app/github'
import { Group, Row, Specimen } from './kit'

// GitHub's parts (components/app/github.tsx) in every state: a public repo's pull requests and
// branches as they show in Decisions and artifacts, and the marks on GitHub's return page. Made up
// here, so every state shows without a repo. Someone who connected GitHub shows with their face and
// first name; anyone else by their GitHub login.

const ago = (minutes: number): string => new Date(Date.now() - minutes * 60_000).toISOString()

function work(over: Partial<Work>): Work {
  return {
    id: over.key ?? 'w',
    project_id: '',
    project_repo_id: '',
    key: 'pull:14',
    kind: 'pull',
    number: 14,
    branch: 'moving-dot',
    title: 'Add the moving dot to the swipe card',
    state: 'open',
    url: 'https://github.com',
    author_github_id: null,
    author_login: 'kelly-k',
    last_github_id: null,
    last_login: 'kelly-k',
    last_action: 'pushed',
    last_at: ago(20),
    thread_id: null,
    thread_from: null,
    decision_ids: [],
    created_at: ago(200),
    updated_at: ago(20),
    ...over
  }
}

const ROWS: [string, Work][] = [
  ['Open', work({})],
  [
    'Draft',
    work({
      key: 'pull:13',
      number: 13,
      title: 'Purr when a cat touches the dot',
      state: 'draft',
      last_login: 'trevor-t',
      last_at: ago(120)
    })
  ],
  [
    'Branch, no pull request yet',
    work({
      key: 'branch:onboarding-flow',
      kind: 'branch',
      number: null,
      branch: 'onboarding-flow',
      title: 'onboarding-flow',
      state: 'active',
      last_login: 'kellerwang',
      last_at: ago(60)
    })
  ],
  [
    'Merged',
    work({
      key: 'pull:12',
      number: 12,
      title: 'Make the swipe card fill the screen',
      state: 'merged',
      last_action: 'merged',
      last_login: 'kellerwang',
      last_at: ago(60 * 50)
    })
  ],
  [
    'Closed',
    work({
      key: 'pull:9',
      number: 9,
      title: 'Profile page first pass',
      state: 'closed',
      last_action: 'closed',
      last_login: 'trevor-t',
      last_at: ago(60 * 24 * 9)
    })
  ]
]

export function GitHubSection() {
  return (
    <>
      <Group
        title="Pull request rows"
        note="In Decisions and artifacts: going ones above the artifacts, the newest done ones below. The menu puts one on a thread."
      >
        <div className="flex w-full max-w-(--library-w) flex-col gap-6">
          {ROWS.map(([name, w]) => (
            <Specimen key={name} name={name} className="block w-full">
              <WorkRow work={w} threads className="px-3 py-2" onOpen={() => undefined} />
            </Specimen>
          ))}
        </div>
      </Group>
      <Group title="States">
        <Row>
          {(['open', 'draft', 'active', 'merged', 'closed'] as const).map((s) => (
            <Specimen key={s} name={s}>
              <WorkStateMark state={s} className="text-xs" />
            </Specimen>
          ))}
        </Row>
      </Group>
      <Group title="Marks">
        <Row>
          <Specimen name="GitHubMark">
            <GitHubMark />
          </Specimen>
          <Specimen name="CodeThumb">
            <CodeThumb />
          </Specimen>
          <Specimen name="GitHubPair" note="GitHub's return page">
            <GitHubPair />
          </Specimen>
        </Row>
      </Group>
    </>
  )
}
