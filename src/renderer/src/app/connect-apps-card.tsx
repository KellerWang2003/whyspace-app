import { X } from 'lucide-react'
import { ToolLogo } from '@/components/app/tool-logo'
import { navigate } from '@/lib/router'
import { markSeen, unmarkSeen, useSeen } from './onboarding'
import { toastUndo } from './undo'

// Connect apps (Keller, Dec 15, like Notion's): a card at the bottom of the nav, above you, that opens Settings ›
// Connectors. Resting the pointer on it shows an X in its corner that puts it away for good, with Undo in the toast;
// Connectors is still in the account menu. Kept per person on this computer, like onboarding's tips (app/onboarding.ts),
// so the practice account (Debug › Reset onboarding) shows it again.

/** The marks on the card: the AI tools people know best. */
const MARKS = ['Claude', 'ChatGPT', 'Gemini']

export function ConnectAppsCard({
  onOpen = () => navigate('/settings/connectors'),
  onDismiss
}: {
  onOpen?: () => void
  onDismiss?: () => void
}) {
  return (
    <div className="group/connect relative mt-2 shrink-0">
      <button
        type="button"
        onClick={onOpen}
        className="flex h-10 w-full items-center gap-2 rounded-xl border bg-background/60 pr-2 pl-3 text-left text-sm outline-none hover:bg-background focus-ring"
      >
        <span className="min-w-0 flex-1 truncate">Connect apps</span>
        <span aria-hidden className="flex shrink-0 -space-x-1">
          {MARKS.map((tool) => (
            <span
              key={tool}
              className="flex size-5 items-center justify-center rounded-md bg-paper ring-1 ring-border"
            >
              <ToolLogo tool={tool} className="size-3" />
            </span>
          ))}
        </span>
      </button>
      {onDismiss && (
        <button
          type="button"
          aria-label="Hide Connect apps"
          onClick={onDismiss}
          className="absolute -top-1.5 -right-1.5 flex size-5 items-center justify-center rounded-full border bg-paper text-muted-foreground opacity-0 outline-none group-focus-within/connect:opacity-100 group-hover/connect:opacity-100 hover:text-foreground focus-ring [@media(hover:none)]:opacity-100"
        >
          <X className="size-3" />
        </button>
      )}
    </div>
  )
}

/** The card in the nav, until you put it away. */
export function NavConnectApps() {
  const hidden = useSeen('connect-apps')
  if (hidden) return null
  return (
    <ConnectAppsCard
      onDismiss={() => {
        markSeen('connect-apps')
        toastUndo('Connect apps is hidden. Connectors is still in your account menu.', () =>
          unmarkSeen('connect-apps')
        )
      }}
    />
  )
}
