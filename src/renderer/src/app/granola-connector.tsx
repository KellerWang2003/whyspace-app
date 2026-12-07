import { useEffect, useRef, useState } from 'react'
import { ExternalLink } from 'lucide-react'
import { toast } from 'sonner'
import { ToolLogo } from '@/components/app/tool-logo'
import { Pair } from '@/components/app/tool-pair'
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
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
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
import { cn } from '@/lib/utils'
import { granolaJustFinished } from './app-links'
import { disconnectGranolaNow, goToGranola, reloadGranola, useGranola } from './granola-model'

// Settings › Connectors: Granola, which your Bobbin reads your meetings from (Keller, Dec 7). It sits
// with GitHub, under the AI tools. Connect opens a short dialog with one step, Sign in to Granola, on
// Granola's own page; from then on your Bobbin reads the meetings you have, and nothing is logged
// until you say. Connected, the row says since when and how many meetings it read. When Granola stops
// taking the sign-in (you removed Whyspace there), it asks you to reconnect.
export function GranolaConnector() {
  const { link, loaded } = useGranola()
  const [open, setOpen] = useState(false)
  const [waiting, setWaiting] = useState(false)
  const [starting, setStarting] = useState(false)
  const [asking, setAsking] = useState(false)
  const was = useRef(link)

  // Done in the browser while this waited: say so, unless the app just said it.
  useEffect(() => {
    const before = was.current
    if (waiting && link && !link.broken && (!before || before.broken)) {
      setWaiting(false)
      setOpen(false)
      if (!granolaJustFinished()) toast('Granola connected')
    }
    was.current = link
  }, [link, waiting])
  // While it waits, look every few seconds too: the browser is in front, so focus doesn't come back.
  useEffect(() => {
    if (!waiting) return
    const every = window.setInterval(() => void reloadGranola(), 4000)
    return () => window.clearInterval(every)
  }, [waiting])

  const go = async (): Promise<void> => {
    setStarting(true)
    try {
      if (await goToGranola('/settings/connectors')) setWaiting(true)
    } catch (e) {
      toast.error(errorText(e))
    } finally {
      setStarting(false)
    }
  }

  const read = link?.read ?? 0
  return (
    <>
      <Item variant="outline">
        <ItemMedia variant="icon">
          <ToolLogo tool="Granola" className="size-5" />
        </ItemMedia>
        <ItemContent>
          <ItemTitle>Granola</ItemTitle>
          {link && (
            <ItemDescription>
              {link.broken
                ? 'Granola stopped taking Whyspace. Reconnect to keep reading meetings.'
                : `Connected ${formatDate(link.connectedAt)} · ${read} ${read === 1 ? 'meeting' : 'meetings'} read`}
            </ItemDescription>
          )}
        </ItemContent>
        <ItemActions>
          {link ? (
            <>
              {link.broken && (
                <Button size="sm" disabled={starting} onClick={() => setOpen(true)}>
                  Reconnect
                </Button>
              )}
              <DropdownMenu>
                <DropdownMenuTrigger render={<Button size="sm" variant="outline" />}>
                  Manage
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem
                    onClick={() => platform.openExternal('https://notes.granola.ai')}
                  >
                    <ExternalLink />
                    Open Granola
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem variant="destructive" onClick={() => setAsking(true)}>
                    Disconnect
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </>
          ) : (
            <Button size="sm" disabled={!loaded} onClick={() => setOpen(true)}>
              Connect
            </Button>
          )}
        </ItemActions>
      </Item>
      <GranolaDialog
        open={open}
        waiting={waiting}
        starting={starting}
        onSignIn={() => void go()}
        onOpenChange={(o) => {
          setOpen(o)
          if (!o) setWaiting(false)
        }}
      />
      <AlertDialog open={asking} onOpenChange={setAsking}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Disconnect Granola?</AlertDialogTitle>
            <AlertDialogDescription>
              Your Bobbin stops reading your meetings. Decisions you logged stay.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                setAsking(false)
                void disconnectGranolaNow()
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

// Connect Granola: Granola and Whyspace on one thread, then the one step, signing in on Granola's
// page, and what happens after (the mockup Keller saw, Dec 7).
export function GranolaDialog({
  open,
  waiting = false,
  starting = false,
  onSignIn,
  onOpenChange
}: {
  open: boolean
  waiting?: boolean
  starting?: boolean
  onSignIn: () => void
  onOpenChange: (open: boolean) => void
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader className="items-center gap-5 pt-2 text-center sm:text-center">
          <Pair name="Granola" />
          <DialogTitle className="type-heading">Connect Granola</DialogTitle>
          <DialogDescription className="sr-only">
            Sign in to Granola, and your Bobbin reads your meetings from today on.
          </DialogDescription>
        </DialogHeader>
        <ol className="grid gap-5">
          <Step mark="1" title="Sign in to Granola">
            <Button className="w-full" disabled={starting || waiting} onClick={onSignIn}>
              {waiting ? 'Finish in your browser' : 'Sign in to Granola'}
              {!waiting && <ExternalLink className="size-3.5" />}
            </Button>
          </Step>
          <Step mark="2" title="Your Bobbin reads meetings from today on" muted>
            <p className="-mt-2 text-xs text-muted-foreground">
              It only reads. Nothing is logged until you say.
            </p>
          </Step>
        </ol>
      </DialogContent>
    </Dialog>
  )
}

function Step({
  mark,
  title,
  muted = false,
  children
}: {
  mark: string
  title: string
  muted?: boolean
  children?: React.ReactNode
}) {
  return (
    <li className="flex gap-3">
      <span
        className={cn(
          'flex size-6 shrink-0 items-center justify-center rounded-full border text-xs font-medium',
          muted && 'text-muted-foreground'
        )}
      >
        {mark}
      </span>
      <div className="grid min-w-0 flex-1 gap-3 pt-0.5">
        <p className={cn('text-sm', muted ? 'text-muted-foreground' : 'font-medium')}>{title}</p>
        {children}
      </div>
    </li>
  )
}
