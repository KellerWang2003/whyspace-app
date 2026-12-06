import { useEffect, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { GitHubPair } from '@/components/app/github'
import { Button } from '@/components/ui/button'
import { errorText, finishGitHub, type GitHubFinish } from '@/lib/data'
import {
  backFrom,
  describeGitHub,
  nextOf,
  type GitHubReturn as Returned
} from '@/lib/github-return'
import { forgetLinkAfterGitHub } from '@/app/github-model'

// The page GitHub sends people back to, app.whyspace.app/github, after they signed in there or
// added Whyspace's GitHub App. It finishes as the person signed in to Whyspace here, who must be
// the person who started (the github Edge Function checks), then sends them back to the page they
// were on. Started in the desktop app, it hands over to the app instead (App.tsx,
// screens/open-in-app.tsx), unless they chose to finish here.

type Shown =
  | { at: 'finishing' }
  | { at: 'done'; finish: GitHubFinish }
  | { at: 'cancelled' }
  | { at: 'failed'; problem: string }

// Each code works once, so a second look at the page (React's strict mode) reuses the first answer.
const finishing = new Map<string, Promise<GitHubFinish>>()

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
      (finish) => {
        if (!live) return
        // Signed in: on to adding Whyspace to their own account, in the same trip.
        const next = nextOf(finish)
        if (next) window.location.assign(next)
        else setShown({ at: 'done', finish })
      },
      (e) => live && setShown({ at: 'failed', problem: errorText(e) })
    )
    return () => {
      live = false
    }
  }, [returned])

  const back =
    shown.at === 'done' && shown.finish.back ? shown.finish.back : backFrom(returned.state)
  const desktop = back === 'desktop'
  const goBack = (): void => {
    // A repo picked before coming here links back on that page, unless GitHub didn't finish.
    if (shown.at !== 'done') forgetLinkAfterGitHub()
    window.location.assign(`/#${desktop ? '/settings/connectors' : back}`)
  }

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
    ;({ title, text } = describeGitHub(shown.finish))
  }
  const finished = shown.at === 'done' && describeGitHub(shown.finish).done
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
