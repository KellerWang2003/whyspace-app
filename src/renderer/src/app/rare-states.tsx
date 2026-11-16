import { Button } from '@/components/ui/button'
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle
} from '@/components/ui/empty'
import { AppShell } from '@/components/app/app-shell'
import { LoadingRibbon } from '@/components/brand/ribbons'
import { Illo } from '@/components/brand/illo/pieces'
import { setOffline, useOffline } from '@/lib/connection'
import { navigate } from '@/lib/router'

// The rare moments, each with its painted illustration (Float: on the paper, no frame).
// docs/states.md lists them and their words.

// Someone else's project, opened from a link. Just "No access" and a way back.
export function NoAccess() {
  return (
    <AppShell crumbs={[{ label: 'No access' }]}>
      <Rare
        art="no-access"
        title="No access"
        action={<Button onClick={() => navigate('/today')}>Back to Today</Button>}
      />
    </AppShell>
  )
}

// Something went wrong, and links to things that are gone: the knotted ribbon.
export function WentWrong({ title = 'Something went wrong' }: { title?: string }) {
  return (
    <AppShell crumbs={[{ label: title }]}>
      <Rare
        art="went-wrong"
        title={title}
        action={<Button onClick={() => navigate('/today')}>Back to Today</Button>}
      />
    </AppShell>
  )
}

// Opening Whyspace: the ribbon being drawn while your workspace loads. The allow page waits on a
// tool's request the same way, with its own label.
export function Opening({ label = 'Opening Whyspace' }: { label?: string }) {
  return (
    <div
      className="flex h-svh items-center justify-center bg-background"
      role="status"
      aria-label={label}
    >
      <LoadingRibbon className="w-64" />
    </div>
  )
}

// Before the app can reach Supabase: what's missing from .env.local.
export function NotSetUp({ problem }: { problem: string }) {
  return (
    <div className="flex h-svh bg-background">
      <Rare art="went-wrong" title="Whyspace can’t connect yet" description={problem} />
    </div>
  )
}

// Signed in, but the workspace didn't load.
export function CouldNotLoad({ reason, onRetry }: { reason: string; onRetry: () => void }) {
  return (
    <div className="flex h-svh bg-background">
      <Rare
        art="lost-connection"
        title="Whyspace couldn’t load your projects"
        description={reason}
        action={<Button onClick={onRetry}>Try again</Button>}
      />
    </div>
  )
}

// Signed in, but nobody has invited this account yet.
export function NotOnATeam({ onSignOut }: { onSignOut: () => void }) {
  return (
    <div className="flex h-svh bg-background">
      <Rare
        art="join"
        title="Your account isn’t on a team yet"
        description="Sign out, then join with the invite code a teammate sent you."
        action={
          <Button variant="outline" onClick={onSignOut}>
            Sign out
          </Button>
        }
      />
    </div>
  )
}

export function Rare({
  art,
  title,
  description,
  action
}: {
  art: 'no-access' | 'went-wrong' | 'lost-connection' | 'join'
  title: string
  description?: string
  action?: React.ReactNode
}) {
  return (
    <Empty className="flex-1">
      <EmptyHeader className="max-w-md">
        <Illo name={art} className="mb-3 h-24" />
        <EmptyTitle className="type-title">{title}</EmptyTitle>
        {description && <EmptyDescription>{description}</EmptyDescription>}
      </EmptyHeader>
      {action && <EmptyContent>{action}</EmptyContent>}
    </Empty>
  )
}

// Lost connection: a strip at the top of the page. Just the thread, broken. No syncing state after.
export function LostConnection() {
  const offline = useOffline()
  if (!offline) return null
  return (
    <div
      role="status"
      className="sticky top-0 z-20 flex items-center gap-3 border-b bg-background px-4 py-2 text-sm sm:px-6"
    >
      <Illo name="lost-connection" className="h-7" />
      <span className="min-w-0 flex-1 truncate font-medium">Lost connection</span>
      <Button size="sm" variant="outline" onClick={() => setOffline(!navigator.onLine)}>
        Try again
      </Button>
    </div>
  )
}
