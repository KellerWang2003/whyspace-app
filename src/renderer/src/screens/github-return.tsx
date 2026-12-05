import { useEffect, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { GitHubPair } from '@/components/app/github'
import { Button } from '@/components/ui/button'
import { errorText, finishGitHub, type GitHubFinish } from '@/lib/data'
import type { GitHubReturn as Returned } from '@/lib/github-return'

// The page GitHub sends people back to, app.whyspace.app/github, after they signed in there or
// added Whyspace's GitHub App. It finishes as the person signed in to Whyspace here, who must be
// the person who started (the github Edge Function checks), then sends them back to where they
// were: the page in the web app, or the desktop app, which reads the change when it's back in front.

type Shown =
  | { at: 'finishing' }
  | { at: 'done'; finish: GitHubFinish }
  | { at: 'cancelled' }
  | { at: 'failed'; problem: string }

// Each code works once, so a second look at the page (React's strict mode) reuses the first answer.
const finishing = new Map<string, Promise<GitHubFinish>>()

// Where it started, from the note GitHub brought back. Only for the way back: the function checks
// the note before it does anything with it.
function backFrom(state: string | null): string {
  try {
    const body = (state ?? '').split('.')[0].replace(/-/g, '+').replace(/_/g, '/')
    const b = JSON.parse(atob(body)).b
    if (b === 'desktop' || (typeof b === 'string' && /^\/[A-Za-z0-9/_-]*$/.test(b))) return b
  } catch {
    // no note: Settings
  }
  return '/settings/connectors'
}

export function GitHubReturn({ returned }: { returned: Returned }) {
  const [shown, setShown] = useState<Shown>(() =>
    returned.cancelled || !returned.code || !returned.state
      ? { at: 'cancelled' }
      : { at: 'finishing' }
  )

  useEffect(() => {
    document.title = 'GitHub · Whyspace'
    const { code, state } = returned
    if (returned.cancelled || !code || !state) return
    let live = true
    let asking = finishing.get(code)
    if (!asking) {
      asking = finishGitHub({
        code,
        state,
        installationId: returned.installationId,
        setupAction: returned.setupAction
      })
      finishing.set(code, asking)
    }
    asking.then(
      (finish) => live && setShown({ at: 'done', finish }),
      (e) => live && setShown({ at: 'failed', problem: errorText(e) })
    )
    return () => {
      live = false
    }
  }, [returned])

  const back =
    shown.at === 'done' && shown.finish.back ? shown.finish.back : backFrom(returned.state)
  const desktop = back === 'desktop'
  const goBack = (): void => window.location.assign(`/#${desktop ? '/settings/connectors' : back}`)

  let title: string
  let text: string | null = null
  let action: string | null = desktop ? null : 'Back to Whyspace'
  if (shown.at === 'finishing') {
    title = 'Connecting GitHub'
    action = null
  } else if (shown.at === 'cancelled') {
    title = 'GitHub wasn’t connected'
  } else if (shown.at === 'failed') {
    title = 'GitHub wasn’t connected'
    text = shown.problem
  } else {
    const { result, login, account } = shown.finish
    switch (result) {
      case 'connected':
        title = 'GitHub is connected'
        break
      case 'installed':
        title = account ? `Whyspace is on GitHub for ${account}` : 'Whyspace is on GitHub'
        break
      case 'requested':
        title = 'Waiting for an owner on GitHub'
        text = 'GitHub asked the account’s owners to add Whyspace.'
        break
      case 'taken':
        title = `@${login} is already connected`
        text = 'Someone else in Whyspace connected this GitHub account.'
        break
      case 'wrong':
        title = 'This was started from another account'
        text = 'Sign in as the person who pressed Connect, or start again from here.'
        break
      default:
        title = 'That took too long'
    }
  }
  const finished = shown.at === 'done' && ['connected', 'installed'].includes(shown.finish.result)
  if (desktop && shown.at !== 'finishing') {
    text = finished
      ? 'You can close this tab and go back to the Whyspace app.'
      : (text ?? 'Go back to the Whyspace app to try again.')
  }

  return (
    <div className="flex min-h-svh items-start justify-center bg-background px-6 py-16 text-foreground">
      <main className="flex w-full max-w-sm flex-col items-center gap-6 text-center">
        <GitHubPair />
        <div className="flex flex-col gap-2">
          <h1 className="flex items-center justify-center gap-2 type-title">
            {shown.at === 'finishing' && (
              <Loader2 className="size-5 animate-spin text-muted-foreground" />
            )}
            {title}
          </h1>
          {text && <p className="text-sm text-muted-foreground">{text}</p>}
        </div>
        {action && <Button onClick={goBack}>{action}</Button>}
      </main>
    </div>
  )
}
