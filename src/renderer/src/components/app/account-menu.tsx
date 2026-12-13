import {
  Check,
  Globe,
  LogIn as JoinIcon,
  LogOut,
  Plug,
  Plus,
  Settings,
  UserPlus
} from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import {
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator
} from '@/components/ui/dropdown-menu'
import { errorText, signOut, type MyInvite } from '@/lib/data'
import { INVITE_ONLY } from '@/lib/invite-only'
import { platform, type UpdateState } from '@/lib/platform'
import { navigate } from '@/lib/router'
import { useStore } from '@/lib/store'
import { useUpdates } from '@/lib/use-updates'
import { cn } from '@/lib/utils'
import {
  ACCOUNT_EMAIL,
  MEMBERS,
  MY_INVITES,
  PEOPLE,
  joinWorkspace,
  switchWorkspace
} from '@/lib/workspace'

// Whyspace's own site, which "Home page" opens in the browser.
const HOME_PAGE = 'https://whyspace.app'

// Logging out leaves the page behind too. Whoever signs in next starts on Today, not on a page
// that may not be theirs to see. If logging out doesn't work, a toast says why.
const logOut = (): void =>
  void signOut().then(
    () => navigate('/today'),
    (e) => toast.error(errorText(e))
  )

// Taking an invite opens its workspace on Today.
const join = (invite: MyInvite): void =>
  void joinWorkspace(invite).then((ok) => ok && navigate('/today'))

// The account menu under your photo: the workspace you're in, Settings, Connectors (Settings
// opened on its Connectors section, Keller, Dec 5) and inviting people, then
// your workspaces to switch between, the ones you're invited to and a new one, then the home page
// and logging out. Creating a workspace is closed for now, so "New workspace" says "Coming soon".
// With limited access the workspace says so where its members are counted, and there is no
// "Invite people": only members invite. The overlay has its own window over other apps, set up in
// Settings › Overlay. In the desktop app the version sits at the bottom, with Restart once an update is ready.
export function AccountMenuContent({
  side,
  align
}: {
  side: 'top' | 'right'
  align: 'start' | 'end'
}) {
  const { current, workspaces, setInviteOpen, setWorkspaceOpen } = useStore()
  const members = MEMBERS.filter((id) => !PEOPLE[id]?.limited).length
  return (
    <DropdownMenuContent className="w-72" side={side} align={align}>
      {current && (
        <>
          <DropdownMenuLabel className="flex items-center gap-3 py-2">
            <WorkspaceMark name={current.name} className="size-9 text-base" />
            <div className="grid leading-tight">
              <span className="truncate">{current.name}</span>
              <span className="text-xs font-normal text-muted-foreground">
                {current.limited
                  ? 'Limited access'
                  : `${members} ${members === 1 ? 'member' : 'members'}`}
              </span>
            </div>
          </DropdownMenuLabel>
          <DropdownMenuItem onClick={() => navigate('/settings/profile')}>
            <Settings />
            Settings
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => navigate('/settings/connectors')}>
            <Plug />
            Connectors
          </DropdownMenuItem>
          {!current.limited && (
            <DropdownMenuItem onClick={() => setInviteOpen(true)}>
              <UserPlus />
              Invite people
            </DropdownMenuItem>
          )}
          <DropdownMenuSeparator />
        </>
      )}
      <DropdownMenuLabel className="truncate text-xs font-normal text-muted-foreground">
        {ACCOUNT_EMAIL}
      </DropdownMenuLabel>
      {workspaces.map((w) => (
        <DropdownMenuItem
          key={w.id}
          onClick={() => {
            if (w.id === current?.id) return
            switchWorkspace(w.id)
            navigate('/projects')
          }}
        >
          <WorkspaceMark name={w.name} className="size-5 text-[10px]" />
          <span className="truncate">{w.name}</span>
          {w.id === current?.id && <Check className="ml-auto" />}
        </DropdownMenuItem>
      ))}
      {MY_INVITES.map((invite) => (
        <DropdownMenuItem key={invite.id} onClick={() => join(invite)}>
          <JoinIcon />
          <span className="truncate">Join {invite.workspace_name}</span>
        </DropdownMenuItem>
      ))}
      <DropdownMenuItem disabled={INVITE_ONLY} onClick={() => setWorkspaceOpen(true)}>
        <Plus />
        New workspace
        {INVITE_ONLY && <span className="ml-auto text-xs">Coming soon</span>}
      </DropdownMenuItem>
      <DropdownMenuSeparator />
      <DropdownMenuItem onClick={() => platform.openExternal(HOME_PAGE)}>
        <Globe />
        Home page
      </DropdownMenuItem>
      <DropdownMenuItem onClick={logOut}>
        <LogOut />
        Log out
      </DropdownMenuItem>
      <AppVersion />
    </DropdownMenuContent>
  )
}

// The bottom of the account menu in the desktop app (Keller, Dec 6, look A): the version running, quiet. Once a new
// version has downloaded (src/main/updates.ts) it says which, with Restart to install it. Nothing shows while it
// checks or downloads, and nothing at all on the web. A small update (src/main/screens/) has no version of its own:
// it says An update is ready, with Reload.
function AppVersion() {
  const update = useUpdates()
  if (!platform.hasUpdates || !update.version) return null
  return (
    <>
      <DropdownMenuSeparator />
      <VersionRow update={update} onRestart={() => platform.updates.install()} />
    </>
  )
}

// Also on the Components screen (#/dev), in every state.
export function VersionRow({ update, onRestart }: { update: UpdateState; onRestart: () => void }) {
  if (update.status === 'ready' && (update.small || update.next))
    return (
      <div className="flex items-center gap-2 py-1 pr-1 pl-2">
        <span className="min-w-0 flex-1 truncate text-sm text-foreground">
          {update.small ? 'An update is ready' : `Version ${update.next} is ready`}
        </span>
        <Button size="sm" onClick={onRestart}>
          {update.small ? 'Reload' : 'Restart'}
        </Button>
      </div>
    )
  return (
    <div className="px-2 py-1.5 type-caption text-muted-foreground">Whyspace {update.version}</div>
  )
}

export function WorkspaceMark({ name, className }: { name?: string; className?: string }) {
  return (
    <div
      className={cn(
        'flex aspect-square shrink-0 items-center justify-center rounded-md bg-sidebar-primary font-semibold text-sidebar-primary-foreground',
        className
      )}
    >
      {name?.[0] ?? '?'}
    </div>
  )
}
