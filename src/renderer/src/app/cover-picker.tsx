import { useRef, useState } from 'react'
import { toast } from 'sonner'
import { pictureProblem, pictureTypes, removeCover, uploadCover } from '@/lib/data'
import { change, type Project } from '@/lib/workspace'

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
  const remove = async () => {
    setBusy('removing')
    await change(() => removeCover(project.id), 'Picture removed')
    setBusy(null)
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
