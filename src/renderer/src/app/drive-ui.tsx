import { ChevronRight } from 'lucide-react'
import { SourceLogo } from '@/components/app/source-logo'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { stopWaiting, useDriveWaiting } from './drive-model'

// Google Drive's parts of other screens (Keller, Dec 11): its row in Add artifact, and the desktop app's dialog while
// Google's picker is open in the browser.

// Add from Google Drive, under A GitHub repo: Google's picker once Drive is connected, and until then a button that says
// to connect it first, which opens Settings › Connectors.
export function DriveRow({
  connected,
  onPick,
  onConnect
}: {
  connected: boolean
  onPick: () => void
  onConnect: () => void
}) {
  const mark = (
    <span className="flex size-8 shrink-0 items-center justify-center rounded-sm border bg-muted [&_svg]:size-4">
      <SourceLogo source="Google Drive" />
    </span>
  )
  if (connected)
    return (
      <button
        type="button"
        onClick={onPick}
        className="flex items-center gap-3 rounded-md border px-3 py-2.5 text-left outline-none transition-colors hover:bg-muted/50 focus-ring"
      >
        {mark}
        <span className="min-w-0 flex-1 text-sm font-medium">Add from Google Drive</span>
        <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
      </button>
    )
  return (
    <div className="flex items-center gap-3 rounded-md border px-3 py-2.5">
      {mark}
      <span className="min-w-0 flex-1 text-sm font-medium">Add from Google Drive</span>
      <Button size="xs" variant="secondary" onClick={onConnect}>
        Connect Google Drive first
      </Button>
    </div>
  )
}

// The desktop app, while you pick in the browser (Google's picker only opens on a web page). It closes by itself when
// the picker's page hands the pick back; Cancel stops waiting here.
export function DriveWaitingDialog() {
  const waiting = useDriveWaiting()
  return (
    <Dialog
      open={!!waiting}
      onOpenChange={(o) => {
        if (!o) stopWaiting()
      }}
    >
      <DialogContent className="sm:max-w-sm" showCloseButton={false}>
        <DialogHeader>
          <DialogTitle className="type-heading">
            {waiting?.purpose === 'select'
              ? 'Select the file in the browser'
              : 'Pick your files in the browser'}
          </DialogTitle>
          <DialogDescription>You’ll come back here when you’re done.</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={stopWaiting}>
            Cancel
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
