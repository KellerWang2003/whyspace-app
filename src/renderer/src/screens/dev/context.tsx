import type { ReactNode } from 'react'
import { toast } from 'sonner'
import { ContextCardView } from '@/app/context-card'
import type { Saved } from '@/app/context-docs'
import type { ContextVersionRow } from '@/lib/data'
import { ME, PEOPLE } from '@/lib/workspace'
import { Group, Specimen } from './kit'

// The Context card (app/context-card.tsx) in every state: the short doc on top of the lists in Decisions and artifacts,
// the project's on Home and the thread's in a thread. Made up here, so every state shows without a database. Saving
// only says what it would do.

const WORDS =
  'Making the swipe card something a cat will actually use.\n\nThe swipe card fills the whole screen. A moving dot shows cats where to swipe, and it purrs.\n\nKelly is still adding the moving dot to the swipe card.'
const EDITED =
  'Making the swipe card something a cat will actually use. Cats come first, owners second.\n\nThe swipe card fills the whole screen. A moving dot shows cats where to swipe, and it purrs.'
const INTENT = 'Make the swipe card something a cat will actually use.'

// As wide as the Decisions and artifacts panel.
function Wide({ children }: { children: ReactNode }) {
  return <div className="w-full max-w-(--library-w) px-3">{children}</div>
}

export function ContextSection() {
  const now = new Date()
  const ago = (minutes: number) => new Date(now.getTime() - minutes * 60_000).toISOString()
  const teammate = Object.values(PEOPLE).find((p) => p.id !== ME.id && !p.left)?.id ?? ME.id
  const versions: ContextVersionRow[] = [
    {
      id: 'v3',
      number: 3,
      body: WORDS,
      by_whyspace: true,
      written_by: ME.id,
      restored_from: null,
      note: 'After 2 new decisions',
      written_at: ago(5)
    },
    {
      id: 'v2',
      number: 2,
      body: EDITED,
      by_whyspace: false,
      written_by: teammate,
      restored_from: null,
      note: null,
      written_at: ago(60 * 26)
    },
    {
      id: 'v1',
      number: 1,
      body: 'Making the swipe card something a cat will actually use.\n\nThe swipe card fills the whole screen.',
      by_whyspace: true,
      written_by: ME.id,
      restored_from: null,
      note: 'First version',
      written_at: ago(60 * 24 * 4)
    }
  ]
  const byWhyspace = {
    body: WORDS,
    number: 3,
    byWhyspace: true,
    writtenBy: ME.id,
    writtenAt: ago(5)
  }
  const save = async (_: string, basedOn: number): Promise<Saved> => {
    toast(`Saves it as v${basedOn + 1}`)
    return { saved: basedOn + 1 }
  }
  const load = () => Promise.resolve(versions)
  const card = {
    scope: 'thread' as const,
    compact: true,
    title: 'App',
    onSave: save,
    onRetry: () => toast('Asks Whyspace again'),
    now
  }
  return (
    <>
      <Group
        title="Card"
        note="On top of the lists in Decisions and artifacts: the project's on Home, the thread's in a thread, cut to four lines with Show all. Whyspace writes it, and writes it again a couple of quiet minutes after the work changes. The pencil edits it. While you search the lists, it steps aside."
      >
        <div className="flex flex-col gap-8">
          <Specimen name="Written by Whyspace" className="block w-full">
            <Wide>
              <ContextCardView {...card} doc={byWhyspace} state="ready" loadVersions={load} />
            </Wide>
          </Specimen>
          <Specimen name="Edited by a teammate" className="block w-full">
            <Wide>
              <ContextCardView
                {...card}
                doc={{
                  body: EDITED,
                  number: 2,
                  byWhyspace: false,
                  writtenBy: teammate,
                  writtenAt: ago(120)
                }}
                state="ready"
                loadVersions={load}
              />
            </Wide>
          </Specimen>
          <Specimen
            name="Updating"
            note="The words stay while Whyspace writes it again."
            className="block w-full"
          >
            <Wide>
              <ContextCardView {...card} doc={byWhyspace} state="updating" loadVersions={load} />
            </Wide>
          </Specimen>
          <Specimen
            name="Decisions and artifacts at full size"
            note="Every word, at the reading size."
            className="block w-full"
          >
            <div className="w-full max-w-2xl">
              <ContextCardView
                {...card}
                compact={false}
                doc={byWhyspace}
                state="ready"
                loadVersions={load}
              />
            </div>
          </Specimen>
          <Specimen name="Read only" note="An archived project or thread." className="block w-full">
            <Wide>
              <ContextCardView
                {...card}
                doc={byWhyspace}
                state="ready"
                readOnly
                loadVersions={load}
              />
            </Wide>
          </Specimen>
        </div>
      </Group>
      <Group
        title="Before its first version"
        note="Whyspace writes the first version as soon as there's something to write about. Until then, the thread's “what it's for” or the project's brief, or a line to click and write."
      >
        <div className="flex flex-col gap-8">
          <Specimen name="Writing" className="block w-full">
            <Wide>
              <ContextCardView {...card} state="writing" />
            </Wide>
          </Specimen>
          <Specimen
            name="Nothing to write about yet"
            note="Its intent shows."
            className="block w-full"
          >
            <Wide>
              <ContextCardView {...card} state="empty" fallback={INTENT} />
            </Wide>
          </Specimen>
          <Specimen name="Nothing at all" className="block w-full">
            <Wide>
              <ContextCardView {...card} state="empty" />
            </Wide>
          </Specimen>
          <Specimen name="A project's" className="block w-full">
            <Wide>
              <ContextCardView {...card} scope="project" title="Whole project" state="empty" />
            </Wide>
          </Specimen>
          <Specimen name="Couldn’t write it" className="block w-full">
            <Wide>
              <ContextCardView {...card} state="failed" />
            </Wide>
          </Specimen>
        </div>
      </Group>
      <Group
        title="Editing"
        note="⌘↩ saves and Esc cancels. Words that are the doc's already make no new version. When a teammate saved meanwhile, nothing is written over: you keep theirs or yours."
      >
        <div className="flex flex-col gap-8">
          <Specimen name="Editing" className="block w-full">
            <Wide>
              <ContextCardView
                {...card}
                doc={byWhyspace}
                state="ready"
                start={{ editing: WORDS }}
              />
            </Wide>
          </Specimen>
          <Specimen name="A teammate saved meanwhile" className="block w-full">
            <Wide>
              <ContextCardView
                {...card}
                doc={{
                  body: EDITED,
                  number: 4,
                  byWhyspace: false,
                  writtenBy: teammate,
                  writtenAt: ago(1)
                }}
                state="ready"
                start={{
                  editing: `${WORDS}\n\nThe dot moves slower on small phones.`,
                  newer: true
                }}
              />
            </Wide>
          </Specimen>
        </div>
      </Group>
      <Group
        title="History"
        note="Every version, newest first: who wrote it and why. An older one reads in the card's place, with Restore, which saves it as the newest version."
      >
        <div className="flex flex-col gap-8">
          <Specimen name="Open" className="block w-full">
            <Wide>
              <ContextCardView
                {...card}
                doc={byWhyspace}
                state="ready"
                loadVersions={load}
                start={{ history: true }}
              />
            </Wide>
          </Specimen>
          <Specimen name="Reading an older version" className="block w-full">
            <Wide>
              <ContextCardView
                {...card}
                doc={byWhyspace}
                state="ready"
                loadVersions={load}
                start={{ history: true, older: versions[1] }}
              />
            </Wide>
          </Specimen>
          <Specimen name="Loading" className="block w-full">
            <Wide>
              <ContextCardView
                {...card}
                doc={byWhyspace}
                state="ready"
                loadVersions={() => new Promise<ContextVersionRow[]>(() => undefined)}
                start={{ history: true }}
              />
            </Wide>
          </Specimen>
          <Specimen name="Won’t load" className="block w-full">
            <Wide>
              <ContextCardView
                {...card}
                doc={byWhyspace}
                state="ready"
                loadVersions={() => Promise.reject(new Error('Check your connection.'))}
                start={{ history: true }}
              />
            </Wide>
          </Specimen>
        </div>
      </Group>
    </>
  )
}
