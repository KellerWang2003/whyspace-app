import { ArtifactDrawer } from '@/components/app/artifact-drawer'
import { navigate, useRoute } from '@/lib/router'
import { ARTIFACTS, useDataVersion } from '@/lib/workspace'
import { closeArtifact, useOpenedArtifact } from './artifact-open'
import { useArtifactActions } from './artifact-views'
import { useThreads } from './threads'
import { useArtifacts } from './work'

// The one artifact overlay (Keller, Dec 6), beside the decision window in App. Whatever opens an artifact
// (openArtifact in ./artifact-open.ts) opens it here, over the page you're on, and that page stays as it was. A
// link to an artifact (#/p/<project>/artifacts/<id>, or a thread's) opens it over the Artifacts page it names,
// and closing it goes back to that page.
export function ArtifactOverlayHost() {
  useDataVersion()
  const [first, second, third, fourth, fifth, sixth] = useRoute()
  const routed =
    first === 'p' && third === 'artifacts' && fourth
      ? { id: fourth, back: `/p/${second}/artifacts` }
      : first === 'p' && third === 't' && fifth === 'artifacts' && sixth
        ? { id: sixth, back: `/p/${second}/t/${fourth}/artifacts` }
        : null
  const opened = useOpenedArtifact()
  const id = routed?.id ?? opened
  const project = ARTIFACTS.find((a) => a.id === id)?.project ?? ''
  return <Overlay project={project} id={id} back={routed?.back} />
}

function Overlay({ project, id, back }: { project: string; id?: string; back?: string }) {
  const threads = useThreads(project)
  const all = useArtifacts(project)
  const { move, remove } = useArtifactActions(project)
  const selected = id ? all.find((a) => a.id === id) : undefined
  const close = () => (back ? navigate(back) : closeArtifact())
  return (
    <ArtifactDrawer
      artifact={selected}
      onClose={close}
      threads={threads}
      onMove={(p) => selected && move(selected.id, p)}
      onRemove={() => selected && remove(selected, close)}
    />
  )
}
