import { toast } from 'sonner'

// Copies a link and says so. Where the browser won't copy, the toast shows the link to copy by
// hand. Tells the caller whether it worked.
export function copyLink(link: string): Promise<boolean> {
  const copied = navigator.clipboard?.writeText(link) ?? Promise.reject(new Error('No clipboard'))
  return copied.then(
    () => {
      toast('Link copied')
      return true
    },
    () => {
      toast.error('Copying didn’t work. Copy the link from here.', { description: link })
      return false
    }
  )
}
