import { useEffect, useRef, useState } from 'react'
import { ExternalLink } from 'lucide-react'
import { toast } from 'sonner'
import { GitHubMark } from '@/components/app/github'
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
import { errorText, startGitHub } from '@/lib/data'
import { platform } from '@/lib/platform'
import { ME, WORKSPACE } from '@/lib/workspace'
import { githubJustFinished, rememberGitHubStart } from './app-links'
import { accountOf, disconnect, reloadGitHub, useGitHub } from './github-model'

// Settings › Connectors: your GitHub account. You sign in to GitHub once, for your account, so
// your pull requests, pushes and reviews show as yours in every project. Repos are linked per
// project (Project settings › GitHub). The web app goes to GitHub in the same tab and comes back to
// app.whyspace.app/github; the desktop app opens it in the browser and waits, and the browser hands
// it back to the app when it's done (app/app-links.ts).
export function GitHubConnector() {
  const github = useGitHub()
  const account = github.loaded ? accountOf(ME.id) : null
  const [waiting, setWaiting] = useState(false)
  const [starting, setStarting] = useState(false)
  const [asking, setAsking] = useState(false)
  const was = useRef(account)

  // Connected in the browser while this waited: say so, unless the app just said it.
  useEffect(() => {
    if (account && !was.current && waiting) {
      setWaiting(false)
      if (!githubJustFinished()) toast('GitHub connected')
    }
    was.current = account
  }, [account, waiting])
  // While it waits, look every few seconds too: the browser is in front, so focus doesn't come back.
  useEffect(() => {
    if (!waiting) return
    const every = window.setInterval(() => void reloadGitHub(), 4000)
    return () => window.clearInterval(every)
  }, [waiting])

  const connect = async (): Promise<void> => {
    setStarting(true)
    try {
      const url = await startGitHub({
        kind: 'connect',
        workspaceId: WORKSPACE.id || null,
        back: platform.kind === 'web' ? '/settings/connectors' : 'desktop'
      })
      if (platform.kind === 'web') return window.location.assign(url)
      rememberGitHubStart('/settings/connectors')
      platform.openExternal(url)
      setWaiting(true)
    } catch (e) {
      toast.error(errorText(e))
    } finally {
      setStarting(false)
    }
  }

  return (
    <>
      <Item variant="outline">
        <ItemMedia variant="icon">
          <GitHubMark />
        </ItemMedia>
        <ItemContent>
          <ItemTitle>GitHub</ItemTitle>
          {account ? (
            <ItemDescription>Connected as @{account.login}</ItemDescription>
          ) : (
            waiting && <ItemDescription>Finish in your browser.</ItemDescription>
          )}
        </ItemContent>
        <ItemActions>
          {account ? (
            <DropdownMenu>
              <DropdownMenuTrigger render={<Button size="sm" variant="outline" />}>
                Manage
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem
                  onClick={() => platform.openExternal(`https://github.com/${account.login}`)}
                >
                  <ExternalLink />
                  Open GitHub profile
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem variant="destructive" onClick={() => setAsking(true)}>
                  Disconnect
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          ) : waiting ? (
            <Button size="sm" variant="outline" onClick={() => setWaiting(false)}>
              Cancel
            </Button>
          ) : (
            <Button size="sm" disabled={!github.loaded || starting} onClick={() => void connect()}>
              Connect
            </Button>
          )}
        </ItemActions>
      </Item>
      <AlertDialog open={asking} onOpenChange={setAsking}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Disconnect GitHub?</AlertDialogTitle>
            <AlertDialogDescription>
              Your work on GitHub stops showing as yours. Linked repos stay in their projects.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                setAsking(false)
                void disconnect(ME.id).then((ok) => ok && toast('GitHub disconnected'))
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
