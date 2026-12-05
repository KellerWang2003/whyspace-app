import { Dialog as DialogPrimitive } from '@base-ui/react/dialog'
import { X } from 'lucide-react'
import { useRef, useState } from 'react'
import { PageHeader } from '@/components/app/app-shell'
import { Dialog, DialogClose, DialogContent } from '@/components/ui/dialog'
import { DuetSettingsPage } from '@/app/duet-settings'
import { platform } from '@/lib/platform'
import { closeSettings, showInstead, useSettingsRoute } from '@/lib/router'
import { useStore } from '@/lib/store'
import { cn } from '@/lib/utils'
import { useDataVersion } from '@/lib/workspace'
import { AiTools, Notifications, Profile } from '@/screens/account'
import { NavSettings } from '@/screens/nav-settings'
import { OverlaySettings } from '@/screens/overlay-settings'
import { PlanSettings } from '@/screens/plan-settings'
import { General, Members } from '@/screens/settings'

// Settings for everything (Keller, Nov 11): your account (profile, connectors, Duet,
// notifications) and the workspace you're in. Connectors are yours, so they reach every project.
// It opens over the page you're on, like Notion's (Keller, Nov 17): one paper sheet with its
// sections down the left, behind a hairline, and the open one on a gray tile. Settings in the
// account menu opens it, and so does a link to one of its sections (#/settings/<section>, see
// lib/router.ts), like the ones in Whyspace's emails. Closing it goes back to the page under it.
// Navigation picks between the two versions of the nav, for this computer (screens/nav-settings.tsx).
// Overlay is only in the desktop app: the web app has no overlay (screens/overlay-settings.tsx).
const SECTIONS: { group: 'account' | 'workspace'; id: string; label: string }[] = [
  { group: 'account', id: 'profile', label: 'Profile' },
  { group: 'account', id: 'connectors', label: 'Connectors' },
  { group: 'account', id: 'duet', label: 'Bobbin' },
  { group: 'account', id: 'notifications', label: 'Notifications' },
  { group: 'account', id: 'navigation', label: 'Navigation' },
  ...(platform.hasOverlay ? [{ group: 'account' as const, id: 'overlay', label: 'Overlay' }] : []),
  { group: 'workspace', id: 'workspace', label: 'General' },
  { group: 'workspace', id: 'members', label: 'Members' },
  { group: 'workspace', id: 'plan', label: 'Plan' }
]

// Older names for two sections (/settings/ai-tools, /settings/general) land on them.
const ALIAS: Record<string, string> = { 'ai-tools': 'connectors', general: 'workspace' }
const sectionOf = (tab?: string) =>
  SECTIONS.find((s) => s.id === (ALIAS[tab ?? ''] ?? tab)) ?? SECTIONS[0]
// With limited access there is no Members section: you see only the people in your projects,
// and can't invite anyone. A link to it lands on the workspace's General.
const sectionsFor = (limited: boolean) =>
  limited ? SECTIONS.filter((s) => s.id !== 'members') : SECTIONS
const shownSection = (tab: string | undefined, limited: boolean) => {
  const section = sectionOf(tab)
  return limited && section.id === 'members' ? sectionOf('workspace') : section
}

export function SettingsDialog() {
  useDataVersion()
  const { current } = useStore()
  const route = useSettingsRoute()
  const open = route.length > 0
  // The section showing, kept while Settings closes so it doesn't change on the way out.
  const [tab, setTab] = useState(route[1])
  if (open && route[1] !== tab) setTab(route[1])
  const limited = !!current?.limited
  const section = shownSection(tab, limited)
  // Opening puts the keyboard on Settings itself, so nothing in it shows a focus ring until Tab.
  const popup = useRef<HTMLDivElement>(null)
  const groups = [
    ['account', 'Account'],
    ['workspace', current?.name ?? 'Workspace']
  ] as const
  return (
    <Dialog open={open} onOpenChange={(o) => !o && closeSettings()}>
      <DialogContent
        ref={popup}
        data-settings
        showCloseButton={false}
        initialFocus={popup}
        aria-describedby={undefined}
        className="flex h-(--settings-h) w-(--settings-w) max-w-none flex-col overflow-hidden sm:max-w-none md:flex-row"
      >
        {/* The sections. In a narrow window they're a row across the top instead. */}
        <nav
          aria-label="Settings"
          className="flex shrink-0 flex-col border-b border-foreground/5 p-2 md:w-52 md:border-r md:border-b-0 lg:w-60"
        >
          <div className="flex h-9 items-center px-3 md:mb-3">
            <DialogPrimitive.Title className="text-sm font-medium">Settings</DialogPrimitive.Title>
          </div>
          <div className="-mx-2 flex gap-0.5 overflow-x-auto px-2 py-0.5 md:mx-0 md:flex-col md:gap-0 md:overflow-visible md:p-0">
            {groups.map(([g, label], i) => (
              <div key={g} className={cn('contents md:block', i > 0 && 'md:mt-4')}>
                <div
                  id={`settings-${g}`}
                  className="hidden h-7 items-center truncate px-3 text-xs text-muted-foreground md:flex"
                >
                  {label}
                </div>
                <ul
                  aria-labelledby={`settings-${g}`}
                  className="contents md:flex md:flex-col md:gap-0.5"
                >
                  {sectionsFor(limited)
                    .filter((s) => s.group === g)
                    .map((s) => {
                      const on = s.id === section.id
                      return (
                        <li key={s.id} className="shrink-0">
                          <button
                            type="button"
                            aria-current={on ? 'page' : undefined}
                            onClick={() => showInstead(`/settings/${s.id}`)}
                            className={cn(
                              'flex h-9 w-full items-center rounded-md px-3 text-left text-sm whitespace-nowrap outline-none focus-ring',
                              on ? 'bg-muted' : 'hover:bg-muted'
                            )}
                          >
                            {s.label}
                          </button>
                        </li>
                      )
                    })}
                </ul>
              </div>
            ))}
          </div>
        </nav>

        {/* The open section. Switching sections starts it at the top. */}
        <div key={section.id} className="min-h-0 min-w-0 flex-1 overflow-y-auto">
          <div className="mx-auto flex w-full max-w-2xl flex-col gap-6 px-6 py-8 md:px-8 md:py-12">
            <PageHeader title={section.label} />
            {section.id === 'profile' && <Profile />}
            {section.id === 'connectors' && <AiTools />}
            {section.id === 'duet' && <DuetSettingsPage />}
            {section.id === 'notifications' && <Notifications />}
            {section.id === 'navigation' && <NavSettings />}
            {section.id === 'overlay' && <OverlaySettings />}
            {section.id === 'workspace' && <General />}
            {section.id === 'members' && <Members />}
            {section.id === 'plan' && <PlanSettings />}
          </div>
        </div>

        <DialogClose
          aria-label="Close"
          className="absolute top-(--settings-close-inset) right-(--settings-close-inset) flex size-8 items-center justify-center rounded-settings-close text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-ring"
        >
          <X className="size-4" />
        </DialogClose>
      </DialogContent>
    </Dialog>
  )
}
