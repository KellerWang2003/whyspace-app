import { useEffect, useRef, useState } from 'react'
import { ExternalLink } from 'lucide-react'
import { toast } from 'sonner'
import { ToolLogo } from '@/components/app/tool-logo'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemMedia,
  ItemTitle
} from '@/components/ui/item'
import { errorText } from '@/lib/data'
import { formatDate } from '@/lib/format'
import { platform } from '@/lib/platform'
import {
  disconnectDriveNow,
  driveJustFinished,
  goToDrive,
  reloadDrive,
  useDrive
} from './drive-model'

// Settings › Connectors: Google Drive (Keller, Dec 11), under Granola. Connect goes to Google's page to choose an
// account and allow Whyspace, which only opens the files someone picks. Connected, the row says since when and how many
// files you added, and Manage has Open Google Drive and Disconnect. When Google stops taking the sign-in (you removed
// Whyspace from your Google account), it asks you to reconnect.
export function DriveConnector() {
  const { link, loaded } = useDrive()
  const [waiting, setWaiting] = useState(false)
  const [starting, setStarting] = useState(false)
  const [asking, setAsking] = useState(false)
  const was = useRef(link)

  // Done in the browser while this waited: say so, unless the app just said it.
  useEffect(() => {
    const before = was.current
    if (waiting && link && !link.broken && (!before || before.broken)) {
      setWaiting(false)
      if (!driveJustFinished()) toast('Google Drive connected')
    }
    was.current = link
  }, [link, waiting])
  // While it waits, look every few seconds too: the browser is in front, so focus doesn't come back.
  useEffect(() => {
    if (!waiting) return
    const every = window.setInterval(() => void reloadDrive(), 4000)
    const stop = window.setTimeout(() => setWaiting(false), 10 * 60_000)
    return () => {
      window.clearInterval(every)
      window.clearTimeout(stop)
    }
  }, [waiting])

  const go = async (): Promise<void> => {
    setStarting(true)
    try {
      if (await goToDrive('/settings/connectors')) setWaiting(true)
    } catch (e) {
      toast.error(errorText(e))
    } finally {
      setStarting(false)
    }
  }

  const added = link?.added ?? 0
  const connect = (label: string) => (
    <Button size="sm" disabled={!loaded || starting || waiting} onClick={() => void go()}>
      {waiting ? 'Finish in your browser' : label}
    </Button>
  )
  return (
    <>
      <Item variant="outline">
        <ItemMedia variant="icon">
          <ToolLogo tool="Google Drive" className="size-5" />
        </ItemMedia>
        <ItemContent>
          <ItemTitle>Google Drive</ItemTitle>
          {link && (
            <ItemDescription>
              {link.broken
                ? 'Google stopped taking Whyspace. Reconnect to keep your files up to date.'
                : `Connected ${formatDate(link.connectedAt)} · ${added} ${added === 1 ? 'file' : 'files'} added`}
            </ItemDescription>
          )}
        </ItemContent>
        <ItemActions>
          {link ? (
            <>
              {link.broken && connect('Reconnect')}
              <DropdownMenu>
                <DropdownMenuTrigger render={<Button size="sm" variant="outline" />}>
                  Manage
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem
                    onClick={() => platform.openExternal('https://drive.google.com')}
                  >
                    <ExternalLink />
                    Open Google Drive
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem variant="destructive" onClick={() => setAsking(true)}>
                    Disconnect
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </>
          ) : (
            connect('Connect')
          )}
        </ItemActions>
      </Item>
      <AlertDialog open={asking} onOpenChange={setAsking}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Disconnect Google Drive?</AlertDialogTitle>
            <AlertDialogDescription>
              Files you added stay in Whyspace as they were last read. Your Bobbin stops reading and
              changing them.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                setAsking(false)
                void disconnectDriveNow()
              }}
            >
              Disconnect
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
