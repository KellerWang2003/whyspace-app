import { useEffect } from 'react'
import { GitHubPair } from '@/components/app/github'
import { Pair } from '@/components/app/tool-pair'
import { WhyspaceIcon } from '@/components/brand/logo'
import { Button } from '@/components/ui/button'

// The web app's page for something started in the desktop app that had to finish in the browser:
// signing in to GitHub, Granola or Google Drive, or a link from an account email. It opens the desktop app with a
// whyspace:// link right away (src/main/app-links.ts), and the app finishes there
// (app/app-links.ts). Open Whyspace tries again. The web app is the way out when the desktop app
// isn't on this computer: GitHub finishes here after signing in, and an email link goes to signing
// in (a confirmed email stays confirmed).

export function OpenInApp({
  appLink,
  github,
  granola,
  drive,
  onWeb
}: {
  appLink: string
  github?: boolean
  granola?: boolean
  drive?: boolean
  onWeb: () => void
}) {
  useEffect(() => {
    document.title = 'Opening Whyspace'
    window.location.href = appLink
  }, [appLink])

  return (
    <div className="flex min-h-svh items-start justify-center bg-background px-6 py-16 text-foreground">
      <main className="flex w-full max-w-sm flex-col items-center gap-6 text-center">
        {github ? (
          <GitHubPair />
        ) : granola ? (
          <Pair name="Granola" />
        ) : drive ? (
          <Pair name="Google Drive" />
        ) : (
          <WhyspaceIcon className="size-10" />
        )}
        <h1 className="type-title">Opening Whyspace</h1>
        <div className="flex flex-col items-center gap-2">
          <Button onClick={() => (window.location.href = appLink)}>Open Whyspace</Button>
          <Button variant="ghost" size="sm" onClick={onWeb}>
            Use the web app instead
          </Button>
        </div>
      </main>
    </div>
  )
}
