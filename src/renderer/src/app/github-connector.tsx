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
import { errorText } from '@/lib/data'
import { platform } from '@/lib/platform'
import { ME, WORKSPACE } from '@/lib/workspace'
import { githubJustFinished, goToGitHub } from './app-links'
import { accountOf, disconnect, installsOf, reloadGitHub, useGitHub } from './github-model'

// Settings › Connectors: your GitHub account. You sign in to GitHub once, for your account, so
// your pull requests, pushes and reviews show as yours in every project. Repos are linked per
// project (Project settings › GitHub), from the GitHub accounts Whyspace's App is on for the
// workspace. While it's on none, Connect adds it too, so one trip to GitHub does both (Keller,
// Dec 5): there you pick the account and its repos, and that signs you in. Otherwise Connect signs
// you in, and goes on to add it to your own account when it isn't there yet (the github function's
// next), so your repos link in one tap afterwards.
export function GitHubConnector() {
  const github = useGitHub()
  const account = github.loaded ? accountOf(ME.id) : null
  const installs = github.loaded ? installsOf(WORKSPACE.id).length : 0
  const [waiting, setWaiting] = useState(false)
  const [starting, setStarting] = useState(false)
  const [asking, setAsking] = useState(false)
  const was = useRef({ account, installs })

  // Done in the browser while this waited: say so, unless the app just said it.
  useEffect(() => {
    const before = was.current
    if (waiting && ((account && !before.account) || installs > before.installs)) {
      setWaiting(false)
      if (!githubJustFinished()) toast('GitHub connected')
    }
    was.current = { account, installs }
  }, [account, installs, waiting])
  // While it waits, look every few seconds too: the browser is in front, so focus doesn't come back.
  useEffect(() => {
    if (!waiting) return
    const every = window.setInterval(() => void reloadGitHub(), 4000)
    return () => window.clearInterval(every)
  }, [waiting])

  const go = async (kind: 'connect' | 'install'): Promise<void> => {
    setStarting(true)
    try {
      if (await goToGitHub(kind, '/settings/connectors')) setWaiting(true)
    } catch (e) {
      toast.error(errorText(e))
    } finally {
      setStarting(false)
    }
  }
  // Connected before Connect did both: one more trip, to pick the repos Whyspace can read.
  const pickRepos = !!account && installs === 0

  return (
    <>
      <Item variant="outline">
        <ItemMedia variant="icon">
          <GitHubMark />
        </ItemMedia>
        <ItemContent>
          <ItemTitle>GitHub</ItemTitle>
          {waiting ? (
            <ItemDescription>Finish in your browser.</ItemDescription>
          ) : (
            account && (
              <ItemDescription>
                {pickRepos
                  ? `Connected as @${account.login}. Pick the repos Whyspace can read.`
                  : `Connected as @${account.login}`}
              </ItemDescription>
            )
          )}
        </ItemContent>
        <ItemActions>
          {waiting ? (
            <Button size="sm" variant="outline" onClick={() => setWaiting(false)}>
              Cancel
            </Button>
          ) : account ? (
            <>
              {pickRepos && (
                <Button size="sm" disabled={starting} onClick={() => void go('install')}>
                  Pick repos
                </Button>
              )}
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
                  {!pickRepos && (
                    <DropdownMenuItem onClick={() => void go('install')}>
                      <GitHubMark className="size-4" />
                      Pick repos on GitHub
                    </DropdownMenuItem>
                  )}
                  <DropdownMenuSeparator />
                  <DropdownMenuItem variant="destructive" onClick={() => setAsking(true)}>
                    Disconnect
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </>
          ) : (
            <Button
              size="sm"
              disabled={!github.loaded || starting}
              onClick={() => void go(installs ? 'connect' : 'install')}
            >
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
