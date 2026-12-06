import { useRef, useState } from 'react'
import { toast } from 'sonner'
import { pictureProblem, pictureTypes, removeCover, uploadCover } from '@/lib/data'
import { change, previewRows, type Project } from '@/lib/workspace'
import { changeLater } from './undo'

// Picking a project's cover picture: `pick` opens the file picker, `input` is the hidden picker to render, and the
// picture saves as soon as it's picked. Project settings' Cover and the edit button on a card in All projects
// (Keller, Nov 21) both use it.
export function useCoverPicker(project: Project) {
  const [busy, setBusy] = useState<'uploading' | 'removing' | null>(null)
  const file = useRef<HTMLInputElement>(null)
  const upload = async (picked: File | undefined) => {
    if (!picked) return
    const problem = pictureProblem('project-covers', picked)
    if (problem) return void toast.error(problem)
    setBusy('uploading')
    await change(() => uploadCover(project.id, picked), 'Cover changed')
    setBusy(null)
  }
  // Back to the painted cover at once, with Undo: the picture is deleted only once the toast has gone.
  const remove = async () => {
    await changeLater('Picture removed', () => removeCover(project.id), {
      preview: previewRows('projects', (ps) =>
        ps.map((p) => (p.id === project.id ? { ...p, cover_path: null } : p))
      ),
      failed: 'Couldn’t remove the picture. Try again.'
    })
  }
  const input = (
    <input
      ref={file}
      type="file"
      accept={pictureTypes('project-covers')}
      aria-label="Cover picture"
      className="hidden"
      onChange={(e) => {
        void upload(e.target.files?.[0])
        e.target.value = ''
      }}
    />
  )
  return { busy, pick: () => file.current?.click(), remove, input }
}
