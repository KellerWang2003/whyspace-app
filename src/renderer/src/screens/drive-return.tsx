import { useEffect, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { Pair } from '@/components/app/tool-pair'
import { Button } from '@/components/ui/button'
import { describeDrive } from '@/app/drive-model'
import { errorText, finishDrive, type DriveFinish } from '@/lib/data'
import { driveBackFrom, type DriveReturn as Returned } from '@/lib/drive-return'

// The page Google sends people back to, app.whyspace.app/drive, after they chose an account and allowed Whyspace. It
// finishes as the person signed in to Whyspace here, who must be the person who started (the drive Edge Function
// checks), then sends them back to the page they were on. Started in the desktop app, it hands over to the app instead
// (App.tsx, screens/open-in-app.tsx), unless they chose to finish here.

type Shown =
  | { at: 'finishing' }
  | { at: 'done'; finish: DriveFinish }
  | { at: 'cancelled' }
  | { at: 'failed'; problem: string }

// Each code works once, so a second look at the page (React's strict mode) reuses the first answer.
const finishing = new Map<string, Promise<DriveFinish>>()

export function DriveReturn({ returned }: { returned: Returned }) {
  const [shown, setShown] = useState<Shown>(() =>
    returned.cancelled || !returned.code || !returned.state
      ? { at: 'cancelled' }
      : { at: 'finishing' }
  )

  useEffect(() => {
    document.title = 'Google Drive · Whyspace'
    const { code, state } = returned
    if (returned.cancelled || !code || !state) return
    let live = true
    let asking = finishing.get(code)
    if (!asking) {
      asking = finishDrive({ code, state })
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
    shown.at === 'done' && shown.finish.back ? shown.finish.back : driveBackFrom(returned.state)
  const desktop = back === 'desktop'

  let title: string
  let text: string | null = null
  let action: string | null = desktop ? null : 'Back to Whyspace'
  if (shown.at === 'finishing') {
    title = 'Connecting Google Drive'
    action = null
  } else if (shown.at === 'cancelled') {
    title = 'Google Drive wasn’t connected'
  } else if (shown.at === 'failed') {
    title = 'Google Drive wasn’t connected'
    text = shown.problem
  } else {
    ;({ title, text } = describeDrive(shown.finish.result))
  }
  const finished = shown.at === 'done' && describeDrive(shown.finish.result).done
  if (desktop && shown.at !== 'finishing') {
    text = finished
      ? 'You can close this tab and go back to the Whyspace app.'
      : (text ?? 'Go back to the Whyspace app to try again.')
  }

  return (
    <div className="flex min-h-svh items-start justify-center bg-background px-6 py-16 text-foreground">
      <main className="flex w-full max-w-sm flex-col items-center gap-6 text-center">
        <Pair name="Google Drive" />
        <div className="flex flex-col gap-2">
          <h1 className="flex items-center justify-center gap-2 type-title">
            {shown.at === 'finishing' && (
              <Loader2 className="size-5 animate-spin text-muted-foreground" />
            )}
            {title}
          </h1>
          {text && <p className="text-sm text-muted-foreground">{text}</p>}
        </div>
        {action && (
          <Button
            onClick={() => window.location.assign(`/#${desktop ? '/settings/connectors' : back}`)}
          >
            {action}
          </Button>
        )}
      </main>
    </div>
  )
}
