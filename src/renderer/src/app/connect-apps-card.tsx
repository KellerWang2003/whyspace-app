import { X } from 'lucide-react'
import { ToolLogo } from '@/components/app/tool-logo'
import { navigate } from '@/lib/router'
import { cn } from '@/lib/utils'
import { markSeen, useSeen } from './onboarding'

// Connect apps (Keller, Dec 15, like Notion's): a card at the bottom of the nav, above you, that opens Settings ›
// Connectors. Resting the pointer on it shows an X in place of its marks that puts it away for good, with no toast; Connectors
// is still in the account menu. Kept per person on this computer, like onboarding's tips (app/onboarding.ts), so the
// practice account (Debug › Reset onboarding) shows it again.

/** The marks on the card: the AI tools people know best. */
const MARKS = ['Claude', 'ChatGPT', 'Gemini']

export function ConnectAppsCard({
  onOpen = () => navigate('/settings/connectors'),
  onDismiss
}: {
  onOpen?: () => void
  onDismiss?: () => void
}) {
  // The nav's own tray look and corners (rounded-sheet, as the tray of Today and Bobbin), never a pill. Resting on it
  // swaps the marks for the X, in the nav's small-button look.
  return (
    <div className="group/connect relative mt-2 shrink-0">
      <button
        type="button"
        onClick={onOpen}
        className="flex h-10 w-full items-center gap-2 rounded-sheet bg-nav-tray pr-3 pl-3 text-left text-sm inset-ring inset-ring-foreground/12 outline-none hover:bg-background focus-ring"
      >
        <span className="min-w-0 flex-1 truncate">Connect apps</span>
        <span
          aria-hidden
          className={cn(
            'flex shrink-0 items-center gap-1.5',
            onDismiss &&
              'group-focus-within/connect:opacity-0 group-hover/connect:opacity-0 [@media(hover:none)]:opacity-0'
          )}
        >
          {MARKS.map((tool) => (
            <ToolLogo key={tool} tool={tool} className="size-3.5" />
          ))}
        </span>
      </button>
      {onDismiss && (
        <button
          type="button"
          aria-label="Hide Connect apps"
          onClick={onDismiss}
          className="absolute top-1/2 right-2 flex size-6 -translate-y-1/2 items-center justify-center rounded-nav-tray-inner text-muted-foreground opacity-0 outline-none group-focus-within/connect:opacity-100 group-hover/connect:opacity-100 hover:bg-foreground/5 hover:text-foreground focus-ring [@media(hover:none)]:opacity-100"
        >
          <X className="size-4" />
        </button>
      )}
    </div>
  )
}

/** The card in the nav, until you put it away. */
export function NavConnectApps() {
  const hidden = useSeen('connect-apps')
  if (hidden) return null
  return <ConnectAppsCard onDismiss={() => markSeen('connect-apps')} />
}
